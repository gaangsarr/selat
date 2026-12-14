"""Isolated FastAPI Sandbox Server for 2-Camera 2D Homography BEV Fusion (Port 8766).

Supports:
  - Live dual cameras (webcam indices, USB, IP Webcam HTTP, RTSP CCTV, OBS Virtual Cam)
  - Simulation mode with uploaded/local pair of photos or videos (Play/Pause/Step)
  - Interactive 4-point planar calibration + optional Polygon ROI per camera
  - Hot-swapping ONNX models (baseline B0 or Colab fine-tuned models in experiments/yolo-lab/models/)

Run locally:
  apps\\edge-agent\\.venv\\Scripts\\python experiments\\yolo-lab\\multicam\\demo_server.py
"""

from __future__ import annotations

import base64
import json
import sys
import threading
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import uvicorn
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

LAB_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = LAB_ROOT.parents[1]
if str(LAB_ROOT) not in sys.path:
    sys.path.insert(0, str(LAB_ROOT))

from multicam.geometry import (
    FusionResult,
    compute_homography,
    fuse_two_cameras_bev,
    render_annotated_camera,
    render_bev_map,
)
from multicam.onnx_runner import LabOnnxDetector

UI_HTML_PATH = Path(__file__).resolve().parent / "ui" / "index.html"
CALIBRATION_PATH = LAB_ROOT / "multicam" / "calibration.json"
SAMPLE_MEDIA_DIR = LAB_ROOT / "sample_media"
BASELINE_HEAD_ONNX = REPO_ROOT / "apps" / "edge-agent" / "models" / "yolo26n-head.onnx"
BASELINE_COCO_ONNX = REPO_ROOT / "apps" / "edge-agent" / "models" / "yolo26n-coco.onnx"
LAB_MODELS_DIR = LAB_ROOT / "models"
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def encode_jpg_data_url(frame_bgr: np.ndarray, *, max_width: int = 720, quality: int = 80) -> str:
    h, w = frame_bgr.shape[:2]
    if w > max_width:
        scale = max_width / float(w)
        frame_bgr = cv2.resize(frame_bgr, (max_width, int(round(h * scale))), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", frame_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        raise RuntimeError("Gagal encode JPEG preview.")
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def open_source_frame(source: str, cap_cache: dict[str, cv2.VideoCapture]) -> np.ndarray:
    """Read 1 BGR frame from image file, video file, integer webcam index, or RTSP/HTTP URL."""
    src = source.strip()
    if not src:
        raise ValueError("Sumber kamera/file belum diisi.")

    path_cand = Path(src)
    if path_cand.is_file() and path_cand.suffix.lower() in IMAGE_EXTS:
        im = cv2.imread(str(path_cand))
        if im is None:
            raise ValueError(f"Gagal membaca file gambar: {src}")
        return im

    cap = cap_cache.get(src)
    if cap is None or not cap.isOpened():
        if src.isdigit():
            cap = cv2.VideoCapture(int(src), cv2.CAP_DSHOW)
            if not cap.isOpened():
                cap = cv2.VideoCapture(int(src))
        else:
            cap = cv2.VideoCapture(src)
        if not cap.isOpened():
            raise ValueError(f"Tidak bisa membuka sumber kamera/video: {src}")
        cap_cache[src] = cap

    ok, frame = cap.read()
    if not ok or frame is None:
        # Loop video files smoothly back to frame 0
        if path_cand.is_file():
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ok, frame = cap.read()
    if not ok or frame is None:
        cap.release()
        cap_cache.pop(src, None)
        raise ValueError(f"Gagal membaca frame dari sumber: {src}")
    return frame


def norm_points_to_px(points_norm: list[list[float]], w: int, h: int) -> list[tuple[float, float]]:
    return [(float(pt[0]) * w, float(pt[1]) * h) for pt in points_norm]


class CalibrationPayload(BaseModel):
    room_width_m: float = Field(default=6.0, gt=0.5, le=100.0)
    room_height_m: float = Field(default=4.0, gt=0.5, le=100.0)
    merge_radius_m: float = Field(default=0.65, gt=0.1, le=5.0)
    points_a_norm: list[list[float]] = Field(default_factory=list)
    points_b_norm: list[list[float]] = Field(default_factory=list)
    roi_a_norm: list[list[float]] = Field(default_factory=list)
    roi_b_norm: list[list[float]] = Field(default_factory=list)


class RunFramePayload(BaseModel):
    source_a: str
    source_b: str
    model_id: str = "B0_baseline"
    conf: float = Field(default=0.25, ge=0.05, le=0.95)
    iou: float = Field(default=0.50, ge=0.10, le=0.95)
    hybrid_mode: bool = False
    calibration: CalibrationPayload | None = None


class SnapshotPairPayload(BaseModel):
    source_a: str
    source_b: str


class SandboxState:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.detectors: dict[str, LabOnnxDetector] = {}
        self.captures: dict[str, cv2.VideoCapture] = {}
        self.calibration = self._load_calibration()

    def _load_calibration(self) -> CalibrationPayload:
        if CALIBRATION_PATH.is_file():
            try:
                raw = json.loads(CALIBRATION_PATH.read_text(encoding="utf-8"))
                return CalibrationPayload(**raw)
            except Exception:
                pass
        return CalibrationPayload(
            room_width_m=6.0,
            room_height_m=4.0,
            merge_radius_m=0.65,
            points_a_norm=[[0.15, 0.25], [0.85, 0.25], [0.85, 0.80], [0.15, 0.80]],
            points_b_norm=[[0.15, 0.25], [0.85, 0.25], [0.85, 0.80], [0.15, 0.80]],
            roi_a_norm=[],
            roi_b_norm=[],
        )

    def save_calibration(self, payload: CalibrationPayload) -> None:
        self.calibration = payload
        CALIBRATION_PATH.parent.mkdir(parents=True, exist_ok=True)
        CALIBRATION_PATH.write_text(
            json.dumps(payload.model_dump(), indent=2), encoding="utf-8"
        )

    def list_models(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        if BASELINE_HEAD_ONNX.is_file():
            items.append(
                {
                    "id": "B0_baseline",
                    "label": "B0 Baseline Produksi (yolo26n-head.onnx)",
                    "path": str(BASELINE_HEAD_ONNX),
                    "size_mb": round(BASELINE_HEAD_ONNX.stat().st_size / 1e6, 2),
                }
            )
        if LAB_MODELS_DIR.is_dir():
            for p in sorted(LAB_MODELS_DIR.glob("*.onnx")):
                items.append(
                    {
                        "id": p.stem,
                        "label": f"Eksperimen Colab ({p.name})",
                        "path": str(p),
                        "size_mb": round(p.stat().st_size / 1e6, 2),
                    }
                )
        return items

    def get_detector(self, model_id: str) -> LabOnnxDetector:
        if model_id in self.detectors:
            return self.detectors[model_id]
        models = {m["id"]: Path(m["path"]) for m in self.list_models()}
        if model_id not in models:
            raise HTTPException(status_code=404, detail=f"Model '{model_id}' tidak ditemukan.")
        det = LabOnnxDetector(
            head_model_path=models[model_id],
            coco_model_path=BASELINE_COCO_ONNX if BASELINE_COCO_ONNX.is_file() else None,
            hybrid_mode=False,
        )
        self.detectors[model_id] = det
        return det

    def release_captures(self) -> None:
        for cap in self.captures.values():
            try:
                cap.release()
            except Exception:
                pass
        self.captures.clear()


state = SandboxState()
app = FastAPI(title="SELAT 2-Camera 2D Homography BEV Sandbox", version="0.1.0")


@app.get("/", response_class=HTMLResponse)
def index() -> HTMLResponse:
    if not UI_HTML_PATH.is_file():
        raise HTTPException(status_code=500, detail="ui/index.html tidak ditemukan.")
    return HTMLResponse(UI_HTML_PATH.read_text(encoding="utf-8"))


@app.get("/api/models")
def api_models() -> dict[str, Any]:
    return {"models": state.list_models()}


@app.get("/api/calibration")
def api_get_calibration() -> dict[str, Any]:
    return state.calibration.model_dump()


@app.post("/api/calibration")
def api_save_calibration(payload: CalibrationPayload) -> dict[str, Any]:
    with state.lock:
        state.save_calibration(payload)
    return {"ok": True, "calibration": payload.model_dump()}


@app.post("/api/release-cameras")
def api_release_cameras() -> dict[str, Any]:
    with state.lock:
        state.release_captures()
    return {"ok": True}


@app.post("/api/upload-sim")
async def api_upload_sim(
    request: Request,
    slot: str = Query(...),
    filename: str = Query(default="media.jpg"),
) -> dict[str, Any]:
    if slot not in ("a", "b"):
        raise HTTPException(status_code=400, detail="Slot harus 'a' atau 'b'.")
    SAMPLE_MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    ext = Path(filename).suffix.lower() or ".jpg"
    target = SAMPLE_MEDIA_DIR / f"sim_cam_{slot}{ext}"
    data = await request.body()
    if not data:
        raise HTTPException(status_code=400, detail="File kosong.")
    target.write_bytes(data)
    with state.lock:
        old = state.captures.pop(str(target), None)
        if old is not None:
            old.release()
    return {"ok": True, "slot": slot, "path": str(target)}


@app.post("/api/snapshot-pair")
def api_snapshot_pair(payload: SnapshotPairPayload) -> dict[str, Any]:
    with state.lock:
        try:
            fa = open_source_frame(payload.source_a, state.captures)
            fb = open_source_frame(payload.source_b, state.captures)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "ok": True,
        "cam_a_url": encode_jpg_data_url(fa, max_width=760),
        "cam_b_url": encode_jpg_data_url(fb, max_width=760),
        "size_a": [int(fa.shape[1]), int(fa.shape[0])],
        "size_b": [int(fb.shape[1]), int(fb.shape[0])],
    }


@app.post("/api/run-frame")
def api_run_frame(payload: RunFramePayload) -> dict[str, Any]:
    with state.lock:
        cal = payload.calibration or state.calibration
        try:
            fa = open_source_frame(payload.source_a, state.captures)
            fb = open_source_frame(payload.source_b, state.captures)
            det = state.get_detector(payload.model_id)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        res_a = det.infer(
            fa, conf_head=payload.conf, iou_thres=payload.iou, hybrid_mode=payload.hybrid_mode
        )
        res_b = det.infer(
            fb, conf_head=payload.conf, iou_thres=payload.iou, hybrid_mode=payload.hybrid_mode
        )

        boxes_a = list(res_a.head_boxes) + list(res_a.fallback_body_boxes)
        boxes_b = list(res_b.head_boxes) + list(res_b.fallback_body_boxes)

        ha_img, wa_img = fa.shape[:2]
        hb_img, wb_img = fb.shape[:2]
        dst_quad_m = [
            (0.0, 0.0),
            (cal.room_width_m, 0.0),
            (cal.room_width_m, cal.room_height_m),
            (0.0, cal.room_height_m),
        ]

        if len(cal.points_a_norm) < 4 or len(cal.points_b_norm) < 4:
            raise HTTPException(
                status_code=400,
                detail="Lengkapi 4 titik kalibrasi di Kamera A dan Kamera B terlebih dahulu.",
            )

        pts_a_px = norm_points_to_px(cal.points_a_norm, wa_img, ha_img)
        pts_b_px = norm_points_to_px(cal.points_b_norm, wb_img, hb_img)
        roi_a_px = norm_points_to_px(cal.roi_a_norm, wa_img, ha_img) if len(cal.roi_a_norm) >= 3 else None
        roi_b_px = norm_points_to_px(cal.roi_b_norm, wb_img, hb_img) if len(cal.roi_b_norm) >= 3 else None

        try:
            H_a, err_a = compute_homography(pts_a_px, dst_quad_m)
            H_b, err_b = compute_homography(pts_b_px, dst_quad_m)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        fusion: FusionResult = fuse_two_cameras_bev(
            boxes_a,
            boxes_b,
            H_a,
            H_b,
            merge_radius_m=cal.merge_radius_m,
            roi_a_px=roi_a_px,
            roi_b_px=roi_b_px,
        )

        matched_a_idx = {m.idx_a for m in fusion.matched_pairs}
        matched_b_idx = {m.idx_b for m in fusion.matched_pairs}

        ann_a = render_annotated_camera(
            fa,
            fusion.filtered_boxes_a,
            matched_a_idx,
            cam_label="A",
            single_color_bgr=(0, 145, 230),
            roi_px=roi_a_px,
            cal_points_px=pts_a_px,
        )
        ann_b = render_annotated_camera(
            fb,
            fusion.filtered_boxes_b,
            matched_b_idx,
            cam_label="B",
            single_color_bgr=(220, 110, 20),
            roi_px=roi_b_px,
            cal_points_px=pts_b_px,
        )
        bev_img = render_bev_map(fusion, cal.room_width_m, cal.room_height_m)

    return {
        "ok": True,
        "total_count": fusion.total_count,
        "cam_a_count": fusion.cam_a_count,
        "cam_b_count": fusion.cam_b_count,
        "matched_count": fusion.matched_count,
        "only_a_count": fusion.only_a_count,
        "only_b_count": fusion.only_b_count,
        "inference_ms_total": round(res_a.inference_ms + res_b.inference_ms, 1),
        "imgsz": res_a.imgsz,
        "reproj_err_a_m": round(err_a, 4),
        "reproj_err_b_m": round(err_b, 4),
        "cam_a_url": encode_jpg_data_url(ann_a, max_width=720),
        "cam_b_url": encode_jpg_data_url(ann_b, max_width=720),
        "bev_url": encode_jpg_data_url(bev_img, max_width=600),
    }


def main() -> None:
    print("SELAT 2-Camera 2D Homography BEV Sandbox berjalan di http://127.0.0.1:8766")
    uvicorn.run(app, host="127.0.0.1", port=8766, log_level="info")


if __name__ == "__main__":
    main()
