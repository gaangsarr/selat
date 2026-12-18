"""Shared-ONNX Multi-Stream Scheduler & In-Memory Live Preview Worker."""

from __future__ import annotations

import base64
import gc
import sys
import threading
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Iterator

import cv2

from . import __version__
from .api_client import SelatEdgeApiClient
from .camera import (
    _safe_release_capture,
    capture_single_snapshot,
    get_camera_source_lock,
    mask_camera_source,
    normalize_camera_source_key,
    open_video_capture,
    wipe_frame_from_ram,
)
from .config import AgentConfig, StreamAssignment, get_models_dir, normalize_roi_polygon
from .detector import DetectionResult, Yolo26OnnxDetector, draw_detections

WIB_TZ = timezone(timedelta(hours=7))
_LAST_WORKING_SET_TRIM_M: float = 0.0
_TRIM_LOCK = threading.Lock()


def trim_process_working_set(
    *, force: bool = False, min_interval_sec: float = 60.0
) -> None:
    """Reclaim unused Python GC objects & cold DirectShow/ONNX pages on 64-bit Windows with cooldown."""
    global _LAST_WORKING_SET_TRIM_M
    now_m = time.monotonic()
    with _TRIM_LOCK:
        if not force and (now_m - _LAST_WORKING_SET_TRIM_M) < min_interval_sec:
            return
        _LAST_WORKING_SET_TRIM_M = now_m

    gc.collect()
    if not sys.platform.startswith("win"):
        return
    try:
        import ctypes

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.GetCurrentProcess.argtypes = []
        k32.GetCurrentProcess.restype = ctypes.c_void_p
        psapi = ctypes.WinDLL("psapi", use_last_error=True)
        psapi.EmptyWorkingSet.argtypes = [ctypes.c_void_p]
        psapi.EmptyWorkingSet.restype = ctypes.c_int
        psapi.EmptyWorkingSet(k32.GetCurrentProcess())
    except Exception:
        pass


def now_wib_hm() -> str:
    return datetime.now(WIB_TZ).strftime("%H.%M")


def now_wib_iso() -> str:
    return datetime.now(WIB_TZ).isoformat(timespec="seconds")


def evaluate_wib_room_schedule(
    opening_hours: dict[str, Any] | None,
    is_temporarily_closed: bool,
    now_wib: datetime | None = None,
) -> tuple[bool, str]:
    """Return (is_open_now, schedule_hint_label) in Asia/Jakarta WIB."""
    if is_temporarily_closed:
        return False, "Ditutup sementara oleh Admin"
    if not opening_hours or not isinstance(opening_hours, dict):
        return True, "Jam operasional aktif"

    cur = now_wib or datetime.now(WIB_TZ)
    wd = cur.weekday()  # 0=Mon .. 4=Fri, 5=Sat, 6=Sun
    slot = (
        opening_hours.get("mon_fri")
        if wd < 5
        else (opening_hours.get("sat") if wd == 5 else opening_hours.get("sun"))
    )
    if not isinstance(slot, dict) or not slot.get("open") or not slot.get("close"):
        mon_slot = opening_hours.get("mon_fri")
        if isinstance(mon_slot, dict) and mon_slot.get("open"):
            return (
                False,
                f"Tutup hari ini · Buka Sen {str(mon_slot['open']).replace(':', '.')} WIB",
            )
        return False, "Tutup hari ini"

    open_str = str(slot["open"]).strip()
    close_str = str(slot["close"]).strip()
    try:
        o_h, o_m = [int(x) for x in open_str.split(":")[:2]]
        c_h, c_m = [int(x) for x in close_str.split(":")[:2]]
    except Exception:
        return True, "Jam operasional aktif"

    now_mins = cur.hour * 60 + cur.minute
    open_mins = o_h * 60 + o_m
    close_mins = c_h * 60 + c_m
    is_open = open_mins <= now_mins < close_mins
    if is_open:
        return (
            True,
            f"{open_str.replace(':', '.')} - {close_str.replace(':', '.')} WIB",
        )
    return False, f"Buka {open_str.replace(':', '.')} WIB"


@dataclass
class DeliveryLogEntry:
    time_wib: str
    status_text: str
    count: int | None
    ok: bool


@dataclass
class StreamRuntimeState:
    status: str = "menunggu"  # menunggu | berjalan | tidur_terjadwal | dijeda | gagal_kamera | gagal_server
    camera_health: str = "unknown"
    server_connected: bool = False
    last_count: int | None = None
    last_head_count: int | None = None
    last_body_count: int | None = None
    last_inference_ms: float | None = None
    last_sent_wib: str | None = None
    last_error: str | None = None
    sleep_hint: str | None = None
    force_once: bool = False
    next_due_monotonic: float = 0.0
    history: deque[DeliveryLogEntry] = field(
        default_factory=lambda: deque(maxlen=8)
    )


class EdgeAgentSupervisor:
    """Coordinates 1 shared ONNX detector across N camera->room streams + local preview."""

    def __init__(self, config: AgentConfig | None = None) -> None:
        self._lock = threading.RLock()
        self._detector_lock = threading.Lock()
        self.config = config or AgentConfig.load()
        self.api_client = SelatEdgeApiClient(
            api_base_url=self.config.api_base_url,
            agent_instance_id=self.config.agent_instance_id,
        )

        self._detector: Yolo26OnnxDetector | None = None
        self._runtime: dict[str, StreamRuntimeState] = {}
        self._global_paused: bool = False
        self._stop_event = threading.Event()
        self._wakeup_event = threading.Event()
        self._scheduler_thread: threading.Thread | None = None

        self._active_preview_stream_id: str | None = None
        self._active_preview_camera_key: str | None = None
        self._total_frames_wiped: int = 0
        self._next_schedule_sync_monotonic: float = 0.0

        for s in self.config.streams:
            st = StreamRuntimeState(
                status="berjalan" if s.enabled else "dijeda",
                next_due_monotonic=time.monotonic() + 1.5,
            )
            self._runtime[s.stream_id] = st

    def _get_detector(self) -> Yolo26OnnxDetector:
        if self._detector is None:
            models_dir = get_models_dir()
            self._detector = Yolo26OnnxDetector(
                head_model_path=models_dir / "yolo26n-head.onnx",
                coco_model_path=models_dir / "yolo26n-coco.onnx",
                hybrid_mode=False,
            )
        return self._detector

    def _infer_frame(
        self,
        frame_bgr: Any,
        hybrid_mode: bool,
        roi_polygon: list[list[float]] | None = None,
    ) -> DetectionResult:
        with self._detector_lock:
            det = self._get_detector()
            det.hybrid_mode = bool(hybrid_mode)
            return det.infer(frame_bgr, roi_polygon=roi_polygon)

    def unload_detector(self, *, trim_ram: bool = True) -> bool:
        """Release ONNX Runtime sessions from RAM when entering Auto-Sleep or Paused mode."""
        unloaded = False
        with self._detector_lock:
            if self._detector is not None:
                self._detector.close()
                self._detector = None
                unloaded = True
        if unloaded and trim_ram:
            trim_process_working_set(force=True)
        return unloaded

    def _release_secondary_coco_if_unused(self) -> None:
        with self._detector_lock:
            if self._detector is not None and self._detector.hybrid_mode:
                self._detector.hybrid_mode = False

    def start(self) -> None:
        with self._lock:
            if (
                self._scheduler_thread is not None
                and self._scheduler_thread.is_alive()
            ):
                return
            self._stop_event.clear()
            self._scheduler_thread = threading.Thread(
                target=self._scheduler_loop,
                name="SelatMultiStreamScheduler",
                daemon=True,
            )
            self._scheduler_thread.start()

    def shutdown(self) -> None:
        self._stop_event.set()
        self._active_preview_stream_id = None
        self._wakeup_event.set()
        if (
            self._scheduler_thread is not None
            and self._scheduler_thread.is_alive()
        ):
            self._scheduler_thread.join(timeout=2.5)
        self.unload_detector(trim_ram=False)
        self.api_client.close()

    def set_global_paused(self, paused: bool) -> None:
        should_unload = False
        with self._lock:
            self._global_paused = bool(paused)
            for s in self.config.streams:
                rt = self._runtime.setdefault(
                    s.stream_id, StreamRuntimeState()
                )
                if paused:
                    rt.status = "dijeda"
                else:
                    rt.status = "berjalan" if s.enabled else "dijeda"
                    rt.next_due_monotonic = 0.0
            if paused and self._active_preview_stream_id is None:
                should_unload = True
        if should_unload:
            self.unload_detector(trim_ram=True)
        self._wakeup_event.set()

    def toggle_global_paused(self) -> bool:
        with self._lock:
            next_val = not self._global_paused
        self.set_global_paused(next_val)
        return next_val

    def verify_and_save_faculty_key(
        self, raw_api_key: str, api_base_url: str | None = None
    ) -> dict[str, Any]:
        cleaned_key = raw_api_key.strip()
        with self._lock:
            if api_base_url and api_base_url.strip():
                self.config.api_base_url = api_base_url.strip().rstrip("/")
            self.api_client.close()
            self.api_client = SelatEdgeApiClient(
                api_base_url=self.config.api_base_url,
                agent_instance_id=self.config.agent_instance_id,
            )

        verified = self.api_client.verify_key_and_list_rooms(cleaned_key)
        fac = verified["faculty"]

        with self._lock:
            self.config.api_key = cleaned_key
            self.config.faculty_id = fac["id"]
            self.config.faculty_slug = fac["slug"]
            self.config.faculty_name = fac["name"]
            self.config.faculty_short_name = fac["short_name"]
            self.config.campus_name = str(fac.get("campus_name") or "").strip()
            self.config.save()

        return verified

    def list_faculty_rooms(self) -> dict[str, Any]:
        with self._lock:
            key = self.config.api_key.strip()
        if not key:
            raise ValueError("Kunci API Fakultas belum dipasang.")
        res = self.api_client.verify_key_and_list_rooms(key)
        fac = res.get("faculty")
        if isinstance(fac, dict):
            self._apply_synced_faculty_identity(fac)
        self._apply_synced_rooms_metadata(res.get("rooms") or [])
        return res

    def _apply_synced_faculty_identity(self, fac: dict[str, Any]) -> None:
        new_name = str(fac.get("name") or "").strip()
        new_short = str(fac.get("short_name") or "").strip()
        new_campus = str(fac.get("campus_name") or "").strip()
        new_slug = str(fac.get("slug") or "").strip()
        with self._lock:
            changed = False
            if new_name and new_name != self.config.faculty_name:
                self.config.faculty_name = new_name
                changed = True
            if new_short and new_short != self.config.faculty_short_name:
                self.config.faculty_short_name = new_short
                changed = True
            if new_campus and new_campus != self.config.campus_name:
                self.config.campus_name = new_campus
                changed = True
            if new_slug and new_slug != self.config.faculty_slug:
                self.config.faculty_slug = new_slug
                changed = True
            if changed:
                self.config.save()

    def _apply_synced_rooms_metadata(self, rooms_list: list[dict[str, Any]]) -> None:
        if not rooms_list:
            return
        room_map = {
            str(r["id"]): r for r in rooms_list if isinstance(r, dict) and r.get("id")
        }
        changed = False
        with self._lock:
            for s in self.config.streams:
                rm = room_map.get(s.room_id)
                if not rm:
                    continue
                new_oh = (
                    dict(rm["opening_hours"])
                    if isinstance(rm.get("opening_hours"), dict)
                    else s.opening_hours
                )
                new_tc = bool(rm.get("is_temporarily_closed", False))
                new_pub = str(rm.get("publication_status") or s.publication_status or "published")
                new_cap = max(1, int(rm.get("capacity") or s.capacity))
                new_name = str(rm.get("name") or s.room_name)
                new_loc = str(rm.get("building_location") or s.building_location)
                if (
                    new_oh != s.opening_hours
                    or new_tc != s.is_temporarily_closed
                    or new_pub != s.publication_status
                    or new_cap != s.capacity
                    or new_name != s.room_name
                    or new_loc != s.building_location
                ):
                    s.opening_hours = new_oh
                    s.is_temporarily_closed = new_tc
                    s.publication_status = new_pub
                    s.capacity = new_cap
                    s.room_name = new_name
                    s.building_location = new_loc
                    changed = True
            if changed:
                self.config.save()

    def _is_stream_auto_sleeping(
        self, s: StreamAssignment, rt: StreamRuntimeState
    ) -> tuple[bool, str]:
        is_open, label = evaluate_wib_room_schedule(
            s.opening_hours, s.is_temporarily_closed
        )
        if (
            not s.enabled
            or self._global_paused
            or not s.auto_sleep_outside_hours
            or rt.force_once
        ):
            return False, label
        return (not is_open), label

    def capture_calibration_snapshot(
        self,
        camera_source: str,
    ) -> dict[str, Any]:
        """Capture 1 local RAM-only snapshot for Step 2 preview & ROI polygon drawing."""
        frame = capture_single_snapshot(camera_source)
        try:
            h, w = frame.shape[:2]
            out = frame
            if w > 960:
                scale = 960.0 / float(w)
                out = cv2.resize(
                    frame,
                    (960, int(round(h * scale))),
                    interpolation=cv2.INTER_AREA,
                )
            ok_jpg, buf = cv2.imencode(
                ".jpg", out, [int(cv2.IMWRITE_JPEG_QUALITY), 82]
            )
            if out is not frame:
                wipe_frame_from_ram(out)
            if not ok_jpg:
                raise RuntimeError("Gagal memproses gambar snapshot lokal.")
            b64 = base64.b64encode(buf.tobytes()).decode("ascii")
            return {
                "ok": True,
                "preview_data_url": f"data:image/jpeg;base64,{b64}",
                "width": int(w),
                "height": int(h),
                "camera_masked": mask_camera_source(camera_source),
            }
        finally:
            wipe_frame_from_ram(frame)
            with self._lock:
                self._total_frames_wiped += 1
            trim_process_working_set(force=False, min_interval_sec=120.0)

    def test_camera_and_connection(
        self,
        *,
        camera_source: str,
        hybrid_mode: bool = False,
        room_id: str | None = None,
        send_to_server: bool = True,
        include_snapshot_preview: bool = True,
        roi_polygon: list[list[float]] | None = None,
    ) -> dict[str, Any]:
        """Run Step 3 1-click connection test (E-01 success or E-01B actionable failure)."""
        clean_roi = normalize_roi_polygon(roi_polygon)
        frame = capture_single_snapshot(camera_source)
        preview_data_url: str | None = None

        try:
            det_res = self._infer_frame(
                frame, hybrid_mode=hybrid_mode, roi_polygon=clean_roi
            )
            if include_snapshot_preview:
                annotated = draw_detections(
                    frame,
                    det_res,
                    roi_polygon=clean_roi,
                    extra_subtitle="Gambar uji lokal - langsung dihapus dari RAM (0 byte keluar)",
                )
                h, w = annotated.shape[:2]
                if w > 760:
                    scale = 760.0 / w
                    annotated = cv2.resize(
                        annotated,
                        (760, int(round(h * scale))),
                        interpolation=cv2.INTER_AREA,
                    )
                ok_jpg, buf = cv2.imencode(
                    ".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 80]
                )
                wipe_frame_from_ram(annotated)
                if ok_jpg:
                    b64 = base64.b64encode(buf.tobytes()).decode("ascii")
                    preview_data_url = f"data:image/jpeg;base64,{b64}"
        finally:
            wipe_frame_from_ram(frame)
            with self._lock:
                self._total_frames_wiped += 1
            trim_process_working_set(force=False, min_interval_sec=120.0)

        captured_at_wib = now_wib_iso()
        server_resp: dict[str, Any] | None = None

        with self._lock:
            key = self.config.api_key.strip()
            masked_key = self.config.masked_api_key or "selat_fk_••••"
            instance_id = self.config.agent_instance_id

        if send_to_server and room_id and key:
            server_resp = self.api_client.send_occupancy(
                key,
                room_id=room_id,
                occupancy_count=det_res.total_count,
                camera_health="ok",
            )

        sample_payload = (
            f"POST /api/v1/occupancy\n"
            f"X-API-Key: {masked_key}\n"
            f'{{ "room_id": "{room_id or " dipilih"}", '
            f'"occupancy_count": {det_res.total_count}, '
            f'"captured_at": "{captured_at_wib}", '
            f'"agent_version": "{__version__}", '
            f'"agent_instance_id": "{instance_id}", '
            f'"camera_health": "ok" }}'
        )

        return {
            "ok": True,
            "total_count": det_res.total_count,
            "head_count": len(det_res.head_boxes),
            "body_fallback_count": len(det_res.fallback_body_boxes),
            "chair_suppressed": det_res.chair_suppressed,
            "roi_active": det_res.roi_active,
            "roi_ignored_count": len(det_res.ignored_head_boxes)
            + len(det_res.ignored_body_boxes),
            "hybrid_mode": det_res.hybrid_mode,
            "inference_ms": round(det_res.inference_ms, 1),
            "camera_masked": mask_camera_source(camera_source),
            "sent_to_server": Boolean(server_resp),
            "transport": server_resp.get("transport") if server_resp else None,
            "sample_payload": sample_payload,
            "preview_data_url": preview_data_url,
        }

    def upsert_stream(
        self,
        *,
        room_id: str,
        room_name: str,
        building_location: str,
        capacity: int,
        camera_source: str,
        camera_label: str,
        camera_kind: str = "local",
        hybrid_mode: bool = False,
        interval_seconds: int = 120,
        auto_sleep_outside_hours: bool = True,
        opening_hours: dict[str, Any] | None = None,
        is_temporarily_closed: bool = False,
        publication_status: str | None = None,
        roi_polygon: list[list[float]] | None = None,
        stream_id: str | None = None,
    ) -> StreamAssignment:
        clean_roi = normalize_roi_polygon(roi_polygon)
        with self._lock:
            existing = next(
                (
                    s
                    for s in self.config.streams
                    if (stream_id and s.stream_id == stream_id)
                    or s.room_id == room_id
                ),
                None,
            )
            if existing:
                existing.room_id = room_id
                existing.room_name = room_name
                existing.building_location = building_location
                existing.capacity = max(1, int(capacity))
                existing.camera_source = camera_source.strip()
                existing.camera_label = camera_label.strip() or mask_camera_source(
                    camera_source
                )
                existing.camera_kind = camera_kind
                existing.hybrid_mode = bool(hybrid_mode)
                existing.interval_seconds = max(5, int(interval_seconds))
                existing.auto_sleep_outside_hours = bool(
                    auto_sleep_outside_hours
                )
                if isinstance(opening_hours, dict) and opening_hours:
                    existing.opening_hours = dict(opening_hours)
                existing.is_temporarily_closed = bool(is_temporarily_closed)
                if publication_status:
                    existing.publication_status = str(publication_status)
                if roi_polygon is not None:
                    existing.roi_polygon = clean_roi
                existing.enabled = True
                target = existing
            else:
                target = StreamAssignment(
                    stream_id=stream_id or str(uuid.uuid4()),
                    room_id=room_id,
                    room_name=room_name,
                    building_location=building_location,
                    capacity=max(1, int(capacity)),
                    camera_source=camera_source.strip(),
                    camera_label=camera_label.strip()
                    or mask_camera_source(camera_source),
                    camera_kind=camera_kind,
                    hybrid_mode=bool(hybrid_mode),
                    interval_seconds=max(5, int(interval_seconds)),
                    enabled=True,
                    auto_sleep_outside_hours=bool(auto_sleep_outside_hours),
                    opening_hours=dict(opening_hours)
                    if isinstance(opening_hours, dict)
                    else {},
                    is_temporarily_closed=bool(is_temporarily_closed),
                    publication_status=str(publication_status or "published"),
                    roi_polygon=clean_roi,
                )
                self.config.streams.append(target)

            self._global_paused = False
            rt = self._runtime.setdefault(
                target.stream_id, StreamRuntimeState()
            )
            rt.last_error = None
            rt.next_due_monotonic = 0.0
            sleeping, hint = self._is_stream_auto_sleeping(target, rt)
            rt.sleep_hint = hint
            rt.status = "tidur_terjadwal" if sleeping else "berjalan"
            self.config.save()
        self._wakeup_event.set()
        return target

    def mark_room_configured_after_pair(self, room_id: str) -> dict[str, Any]:
        """Notify server that pairing succeeded so draft -> configured automatically."""
        with self._lock:
            key = self.config.api_key.strip()
            stream = next(
                (s for s in self.config.streams if s.room_id == room_id),
                None,
            )
            fallback_status = stream.publication_status if stream else "published"
            room_name = stream.room_name if stream else ""

        if not key:
            return {
                "ok": False,
                "room_id": room_id,
                "room_name": room_name,
                "previous_status": fallback_status,
                "publication_status": fallback_status,
                "should_prompt_publish": False,
                "error": "Kunci API Fakultas belum dipasang.",
            }

        try:
            res = self.api_client.mark_room_configured(key, room_id=room_id)
            next_status = str(res.get("publication_status") or "configured")
            with self._lock:
                for s in self.config.streams:
                    if s.room_id == room_id:
                        s.publication_status = next_status
                self.config.save()
            return {
                "ok": True,
                "room_id": str(res.get("room_id") or room_id),
                "room_name": str(res.get("room_name") or room_name),
                "previous_status": str(res.get("previous_status") or fallback_status),
                "publication_status": next_status,
                "is_paired": bool(res.get("is_paired", True)),
                "should_prompt_publish": bool(
                    res.get("should_prompt_publish", next_status == "configured")
                ),
            }
        except Exception as exc:
            return {
                "ok": False,
                "room_id": room_id,
                "room_name": room_name,
                "previous_status": fallback_status,
                "publication_status": fallback_status,
                "should_prompt_publish": False,
                "error": str(exc),
            }

    def publish_room_to_portal(self, room_id: str) -> dict[str, Any]:
        """Publish a configured room directly from the post-pairing modal."""
        with self._lock:
            key = self.config.api_key.strip()
        if not key:
            raise ValueError("Kunci API Fakultas belum dipasang.")
        res = self.api_client.publish_room(key, room_id=room_id)
        next_status = str(res.get("publication_status") or "published")
        with self._lock:
            for s in self.config.streams:
                if s.room_id == room_id:
                    s.publication_status = next_status
            self.config.save()
        return res

    def update_stream_settings(
        self,
        stream_id: str,
        *,
        enabled: bool | None = None,
        hybrid_mode: bool | None = None,
        interval_seconds: int | None = None,
        auto_sleep_outside_hours: bool | None = None,
        roi_polygon: list[list[float]] | None = None,
    ) -> StreamAssignment:
        with self._lock:
            target = next(
                (s for s in self.config.streams if s.stream_id == stream_id),
                None,
            )
            if not target:
                raise KeyError("Saluran kamera tidak ditemukan.")

            if enabled is not None:
                target.enabled = bool(enabled)
                if target.enabled:
                    self._global_paused = False
            if hybrid_mode is not None:
                target.hybrid_mode = bool(hybrid_mode)
            if interval_seconds is not None:
                target.interval_seconds = max(5, int(interval_seconds))
            if auto_sleep_outside_hours is not None:
                target.auto_sleep_outside_hours = bool(auto_sleep_outside_hours)
            if roi_polygon is not None:
                target.roi_polygon = normalize_roi_polygon(roi_polygon)

            rt = self._runtime.setdefault(stream_id, StreamRuntimeState())
            if not target.enabled or self._global_paused:
                rt.status = "dijeda"
            else:
                sleeping, hint = self._is_stream_auto_sleeping(target, rt)
                rt.sleep_hint = hint
                rt.status = "tidur_terjadwal" if sleeping else "berjalan"
                if not sleeping:
                    rt.next_due_monotonic = 0.0

            self.config.save()
        self._wakeup_event.set()
        return target

    def mark_room_configured_after_pair(self, room_id: str) -> dict[str, Any]:
        """Notify server that pairing succeeded so draft -> configured automatically."""
        with self._lock:
            key = self.config.api_key.strip()
            stream = next(
                (s for s in self.config.streams if s.room_id == room_id),
                None,
            )
            fallback_status = stream.publication_status if stream else "published"
            room_name = stream.room_name if stream else ""

        if not key:
            return {
                "ok": False,
                "room_id": room_id,
                "room_name": room_name,
                "previous_status": fallback_status,
                "publication_status": fallback_status,
                "should_prompt_publish": False,
                "error": "Kunci API Fakultas belum dipasang.",
            }

        try:
            res = self.api_client.mark_room_configured(key, room_id=room_id)
            next_status = str(res.get("publication_status") or "configured")
            with self._lock:
                for s in self.config.streams:
                    if s.room_id == room_id:
                        s.publication_status = next_status
                self.config.save()
            return {
                "ok": True,
                "room_id": str(res.get("room_id") or room_id),
                "room_name": str(res.get("room_name") or room_name),
                "previous_status": str(res.get("previous_status") or fallback_status),
                "publication_status": next_status,
                "is_paired": bool(res.get("is_paired", True)),
                "should_prompt_publish": bool(
                    res.get("should_prompt_publish", next_status == "configured")
                ),
            }
        except Exception as exc:
            return {
                "ok": False,
                "room_id": room_id,
                "room_name": room_name,
                "previous_status": fallback_status,
                "publication_status": fallback_status,
                "should_prompt_publish": False,
                "error": str(exc),
            }

    def publish_room_to_portal(self, room_id: str) -> dict[str, Any]:
        """Publish a configured room directly from the post-pairing modal."""
        with self._lock:
            key = self.config.api_key.strip()
        if not key:
            raise ValueError("Kunci API Fakultas belum dipasang.")
        res = self.api_client.publish_room(key, room_id=room_id)
        next_status = str(res.get("publication_status") or "published")
        with self._lock:
            for s in self.config.streams:
                if s.room_id == room_id:
                    s.publication_status = next_status
            self.config.save()
        return res

    def remove_stream(self, stream_id: str) -> None:
        with self._lock:
            if self._active_preview_stream_id == stream_id:
                self._active_preview_stream_id = None
            self.config.streams = [
                s for s in self.config.streams if s.stream_id != stream_id
            ]
            self._runtime.pop(stream_id, None)
            self.config.save()
        self._wakeup_event.set()

    def trigger_stream_now(self, stream_id: str) -> None:
        with self._lock:
            self._global_paused = False
            target = next(
                (s for s in self.config.streams if s.stream_id == stream_id),
                None,
            )
            if target:
                target.enabled = True
            rt = self._runtime.setdefault(stream_id, StreamRuntimeState())
            rt.force_once = True
            rt.status = "berjalan"
            rt.next_due_monotonic = 0.0
        self._wakeup_event.set()

    def trigger_all_streams_now(self) -> int:
        count = 0
        with self._lock:
            if not self.config.streams:
                return 0
            self._global_paused = False
            for s in self.config.streams:
                if not s.enabled:
                    continue
                rt = self._runtime.setdefault(
                    s.stream_id, StreamRuntimeState()
                )
                rt.force_once = True
                rt.status = "berjalan"
                rt.next_due_monotonic = 0.0
                count += 1
        if count > 0:
            self._wakeup_event.set()
        return count

    def _execute_one_stream_cycle(self, stream: StreamAssignment) -> None:
        hm_wib = now_wib_hm()

        with self._lock:
            key = self.config.api_key.strip()
            rt_init = self._runtime.setdefault(
                stream.stream_id, StreamRuntimeState()
            )
            rt_init.force_once = False

        if not key:
            with self._lock:
                rt = self._runtime.setdefault(
                    stream.stream_id, StreamRuntimeState()
                )
                rt.status = "gagal_server"
                rt.last_error = "Kunci API Fakultas belum diisi."
                rt.next_due_monotonic = (
                    time.monotonic() + stream.interval_seconds
                )
            return

        frame = None
        try:
            frame = capture_single_snapshot(stream.camera_source)
            det_res = self._infer_frame(
                frame,
                hybrid_mode=stream.hybrid_mode,
                roi_polygon=stream.roi_polygon,
            )
        except Exception as cam_exc:
            with self._lock:
                rt = self._runtime.setdefault(
                    stream.stream_id, StreamRuntimeState()
                )
                rt.status = "gagal_kamera"
                rt.camera_health = "error"
                rt.last_error = str(cam_exc)
                rt.history.appendleft(
                    DeliveryLogEntry(
                        time_wib=hm_wib,
                        status_text="Gagal kamera",
                        count=None,
                        ok=False,
                    )
                )
                rt.next_due_monotonic = (
                    time.monotonic() + min(30, stream.interval_seconds)
                )
            return
        finally:
            wipe_frame_from_ram(frame)
            with self._lock:
                self._total_frames_wiped += 1
            trim_process_working_set(force=False, min_interval_sec=120.0)

        try:
            self.api_client.send_occupancy(
                key,
                room_id=stream.room_id,
                occupancy_count=det_res.total_count,
                camera_health="ok",
            )
            with self._lock:
                rt = self._runtime.setdefault(
                    stream.stream_id, StreamRuntimeState()
                )
                rt.status = "berjalan"
                rt.camera_health = "ok"
                rt.server_connected = True
                rt.last_count = det_res.total_count
                rt.last_head_count = len(det_res.head_boxes)
                rt.last_body_count = len(det_res.fallback_body_boxes)
                rt.last_inference_ms = round(det_res.inference_ms, 1)
                rt.last_sent_wib = f"{hm_wib} WIB"
                rt.last_error = None
                rt.history.appendleft(
                    DeliveryLogEntry(
                        time_wib=hm_wib,
                        status_text="Terkirim",
                        count=det_res.total_count,
                        ok=True,
                    )
                )
                rt.next_due_monotonic = (
                    time.monotonic() + stream.interval_seconds
                )
        except Exception as srv_exc:
            with self._lock:
                rt = self._runtime.setdefault(
                    stream.stream_id, StreamRuntimeState()
                )
                rt.status = "gagal_server"
                rt.camera_health = "ok"
                rt.server_connected = False
                rt.last_count = det_res.total_count
                rt.last_error = str(srv_exc)
                rt.history.appendleft(
                    DeliveryLogEntry(
                        time_wib=hm_wib,
                        status_text="Gagal kirim",
                        count=det_res.total_count,
                        ok=False,
                    )
                )
                rt.next_due_monotonic = (
                    time.monotonic() + min(30, stream.interval_seconds)
                )

    def _scheduler_loop(self) -> None:
        while not self._stop_event.is_set():
            self._wakeup_event.clear()
            due_stream: StreamAssignment | None = None
            earliest_due: float | None = None
            has_sleeping_streams = False
            now_m = time.monotonic()

            should_sync_schedule = False
            with self._lock:
                if self.config.api_key.strip() and self.config.streams:
                    if now_m >= self._next_schedule_sync_monotonic:
                        self._next_schedule_sync_monotonic = now_m + 180.0
                        should_sync_schedule = True
                    else:
                        earliest_due = self._next_schedule_sync_monotonic

            if should_sync_schedule:
                try:
                    self.list_faculty_rooms()
                except Exception:
                    pass
                now_m = time.monotonic()

            has_awake_stream = False
            any_awake_hybrid = False
            preview_open = False
            with self._lock:
                preview_open = self._active_preview_stream_id is not None
                if not self._global_paused:
                    for s in self.config.streams:
                        if not s.enabled:
                            continue
                        rt = self._runtime.setdefault(
                            s.stream_id, StreamRuntimeState()
                        )
                        sleeping, hint = self._is_stream_auto_sleeping(s, rt)
                        rt.sleep_hint = hint
                        if sleeping:
                            rt.status = "tidur_terjadwal"
                            has_sleeping_streams = True
                            continue
                        has_awake_stream = True
                        if s.hybrid_mode:
                            any_awake_hybrid = True
                        if rt.status == "tidur_terjadwal":
                            rt.status = "berjalan"
                            rt.next_due_monotonic = 0.0

                        if (
                            self._active_preview_stream_id == s.stream_id
                            or (
                                self._active_preview_camera_key is not None
                                and normalize_camera_source_key(s.camera_source)
                                == self._active_preview_camera_key
                            )
                        ):
                            # Preview generator currently holds this camera device open
                            continue
                        if now_m >= rt.next_due_monotonic:
                            due_stream = s
                            break
                        if (
                            earliest_due is None
                            or rt.next_due_monotonic < earliest_due
                        ):
                            earliest_due = rt.next_due_monotonic

            if due_stream is not None:
                self._execute_one_stream_cycle(due_stream)
                continue

            # Auto-unload ONNX detector from RAM when all streams are sleeping, paused, or empty
            if not has_awake_stream and not preview_open:
                self.unload_detector(trim_ram=True)
            elif not any_awake_hybrid and not preview_open:
                self._release_secondary_coco_if_unused()

            # Pure event-driven sleep (0% CPU between scheduled snapshots)
            now_after = time.monotonic()
            if earliest_due is not None:
                wait_sec = max(0.25, earliest_due - now_after)
                if has_sleeping_streams:
                    # Check WIB opening-hour boundary at most once per 30s
                    wait_sec = min(wait_sec, 30.0)
                else:
                    wait_sec = min(wait_sec, 60.0)
            elif has_sleeping_streams:
                wait_sec = 30.0
            else:
                # Completely idle (no streams or global paused): block until user action
                wait_sec = 60.0

            self._wakeup_event.wait(timeout=wait_sec)

    def stop_preview(self) -> None:
        with self._lock:
            self._active_preview_stream_id = None
            self._active_preview_camera_key = None
        self._wakeup_event.set()

    def stream_live_preview_mjpeg(self, stream_id: str) -> Iterator[bytes]:
        """Yield in-memory annotated MJPEG frames (throttled & auto-stopped after 3 min for low CPU)."""
        with self._lock:
            target = next(
                (s for s in self.config.streams if s.stream_id == stream_id),
                None,
            )
            if not target:
                return
            cam_key = normalize_camera_source_key(target.camera_source)
            self._active_preview_stream_id = stream_id
            self._active_preview_camera_key = cam_key

        src_lock = get_camera_source_lock(target.camera_source)
        cap: cv2.VideoCapture | None = None
        with src_lock:
            try:
                cap = open_video_capture(target.camera_source)
            except Exception as open_exc:
                with self._lock:
                    rt_err = self._runtime.setdefault(
                        stream_id, StreamRuntimeState()
                    )
                    rt_err.status = "gagal_kamera"
                    rt_err.last_error = str(open_exc)
                    if self._active_preview_stream_id == stream_id:
                        self._active_preview_stream_id = None
                        self._active_preview_camera_key = None
                self._wakeup_event.set()
                return

        if cap is None or not cap.isOpened():
            _safe_release_capture(cap)
            with self._lock:
                if self._active_preview_stream_id == stream_id:
                    self._active_preview_stream_id = None
                    self._active_preview_camera_key = None
            self._wakeup_event.set()
            return

        preview_started_m = time.monotonic()
        max_preview_duration_sec = 180.0

        try:
            while not self._stop_event.is_set():
                frame_t0 = time.monotonic()
                if (frame_t0 - preview_started_m) >= max_preview_duration_sec:
                    # Auto-stop forgotten preview so background agent returns to ~0% CPU
                    break

                with self._lock:
                    if self._active_preview_stream_id != stream_id:
                        break
                    current_stream = next(
                        (
                            s
                            for s in self.config.streams
                            if s.stream_id == stream_id
                        ),
                        None,
                    )
                    key = self.config.api_key.strip()
                    global_paused = self._global_paused

                if current_stream is None:
                    break

                try:
                    ok, frame = cap.read()
                except Exception as read_exc:
                    with self._lock:
                        rt_err = self._runtime.setdefault(
                            stream_id, StreamRuntimeState()
                        )
                        rt_err.status = "gagal_kamera"
                        rt_err.last_error = str(read_exc)
                    break

                if not ok or frame is None:
                    if self._stop_event.wait(0.25):
                        break
                    continue

                det_res = self._infer_frame(
                    frame,
                    hybrid_mode=current_stream.hybrid_mode,
                    roi_polygon=current_stream.roi_polygon,
                )
                annotated = draw_detections(
                    frame,
                    det_res,
                    roi_polygon=current_stream.roi_polygon,
                    extra_subtitle=(
                        f"{current_stream.room_name} · Preview Lokal RAM (0 KB dikirim keluar)"
                    ),
                )
                wipe_frame_from_ram(frame)

                h, w = annotated.shape[:2]
                if w > 768:
                    scale = 768.0 / w
                    annotated = cv2.resize(
                        annotated,
                        (768, int(round(h * scale))),
                        interpolation=cv2.INTER_AREA,
                    )

                ok_jpg, buf = cv2.imencode(
                    ".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 75]
                )
                wipe_frame_from_ram(annotated)
                with self._lock:
                    self._total_frames_wiped += 1

                # Also honor scheduled occupancy telemetry sends while previewing live!
                now_m = time.monotonic()
                should_send = False
                with self._lock:
                    rt = self._runtime.setdefault(
                        stream_id, StreamRuntimeState()
                    )
                    rt.last_count = det_res.total_count
                    rt.last_head_count = len(det_res.head_boxes)
                    rt.last_body_count = len(det_res.fallback_body_boxes)
                    rt.last_inference_ms = round(det_res.inference_ms, 1)
                    sleeping, hint = self._is_stream_auto_sleeping(
                        current_stream, rt
                    )
                    rt.sleep_hint = hint
                    if sleeping:
                        rt.status = "tidur_terjadwal"
                    elif (
                        not global_paused
                        and current_stream.enabled
                        and key
                        and now_m >= rt.next_due_monotonic
                    ):
                        rt.force_once = False
                        rt.next_due_monotonic = (
                            now_m + current_stream.interval_seconds
                        )
                        should_send = True

                if should_send:
                    count_to_send = det_res.total_count
                    room_to_send = current_stream.room_id

                    def _bg_send() -> None:
                        hm_wib = now_wib_hm()
                        try:
                            self.api_client.send_occupancy(
                                key,
                                room_id=room_to_send,
                                occupancy_count=count_to_send,
                                camera_health="ok",
                            )
                            with self._lock:
                                rt_inner = self._runtime.setdefault(
                                    stream_id, StreamRuntimeState()
                                )
                                rt_inner.status = "berjalan"
                                rt_inner.camera_health = "ok"
                                rt_inner.server_connected = True
                                rt_inner.last_sent_wib = f"{hm_wib} WIB"
                                rt_inner.last_error = None
                                rt_inner.history.appendleft(
                                    DeliveryLogEntry(
                                        time_wib=hm_wib,
                                        status_text="Terkirim",
                                        count=count_to_send,
                                        ok=True,
                                    )
                                )
                        except Exception as exc:
                            with self._lock:
                                rt_inner = self._runtime.setdefault(
                                    stream_id, StreamRuntimeState()
                                )
                                rt_inner.status = "gagal_server"
                                rt_inner.last_error = str(exc)
                                rt_inner.history.appendleft(
                                    DeliveryLogEntry(
                                        time_wib=hm_wib,
                                        status_text="Gagal kirim",
                                        count=count_to_send,
                                        ok=False,
                                    )
                                )

                    threading.Thread(
                        target=_bg_send, daemon=True
                    ).start()

                if ok_jpg:
                    jpg_bytes = buf.tobytes()
                    yield (
                        b"--frame\r\n"
                        b"Content-Type: image/jpeg\r\n\r\n"
                        + jpg_bytes
                        + b"\r\n"
                    )

                # Adaptive CPU rest: cap at ~2.5 FPS on fast PCs, guarantee >= 75% idle gap on slow/battery PCs
                work_elapsed = time.monotonic() - frame_t0
                rest_sec = max(0.38, min(1.5, work_elapsed * 0.8))
                if self._stop_event.wait(rest_sec):
                    break
        finally:
            _safe_release_capture(cap)
            with self._lock:
                if self._active_preview_stream_id == stream_id:
                    self._active_preview_stream_id = None
                    self._active_preview_camera_key = None
            trim_process_working_set(force=False, min_interval_sec=15.0)
            self._wakeup_event.set()

    def get_snapshot_state(self) -> dict[str, Any]:
        now_m = time.monotonic()
        with self._lock:
            streams_payload = []
            for s in self.config.streams:
                rt = self._runtime.setdefault(
                    s.stream_id, StreamRuntimeState()
                )
                sleeping, hint = self._is_stream_auto_sleeping(s, rt)
                rt.sleep_hint = hint
                if self._global_paused or not s.enabled:
                    eff_status = "dijeda"
                elif sleeping:
                    eff_status = "tidur_terjadwal"
                elif rt.status == "tidur_terjadwal":
                    eff_status = "berjalan"
                else:
                    eff_status = rt.status

                rem_sec = max(0, int(round(rt.next_due_monotonic - now_m)))
                streams_payload.append(
                    {
                        "stream_id": s.stream_id,
                        "room_id": s.room_id,
                        "room_name": s.room_name,
                        "building_location": s.building_location,
                        "capacity": s.capacity,
                        "camera_source_masked": mask_camera_source(
                            s.camera_source
                        ),
                        "camera_source": s.camera_source,
                        "camera_label": s.camera_label,
                        "camera_kind": s.camera_kind,
                        "hybrid_mode": s.hybrid_mode,
                        "roi_polygon": s.roi_polygon,
                        "roi_active": len(s.roi_polygon) >= 3,
                        "auto_sleep_outside_hours": s.auto_sleep_outside_hours,
                        "sleep_hint": rt.sleep_hint,
                        "interval_seconds": s.interval_seconds,
                        "enabled": s.enabled,
                        "publication_status": s.publication_status,
                        "status": eff_status,
                        "camera_health": rt.camera_health,
                        "server_connected": rt.server_connected,
                        "last_count": rt.last_count,
                        "last_head_count": rt.last_head_count,
                        "last_body_count": rt.last_body_count,
                        "last_inference_ms": rt.last_inference_ms,
                        "last_sent_wib": rt.last_sent_wib,
                        "last_error": rt.last_error,
                        "seconds_until_next": rem_sec,
                        "is_previewing": self._active_preview_stream_id
                        == s.stream_id,
                        "history": [
                            {
                                "time_wib": h.time_wib,
                                "status_text": h.status_text,
                                "count": h.count,
                                "ok": h.ok,
                            }
                            for h in list(rt.history)[:5]
                        ],
                    }
                )

            return {
                "version": __version__,
                "global_paused": self._global_paused,
                "stored_images_on_disk": 0,
                "total_frames_wiped": self._total_frames_wiped,
                "config": self.config.to_public_dict(),
                "streams": streams_payload,
            }


def Boolean(val: Any) -> bool:
    return bool(val)
