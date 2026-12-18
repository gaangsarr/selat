"""Local-only FastAPI Control Panel Server (127.0.0.1:8765) for SELAT Edge Agent."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

import anyio
import anyio.to_thread
from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import __version__

from .camera import (
    CCTV_BRAND_PRESETS,
    build_cctv_url,
    discover_all_cameras,
    mask_camera_source,
)
from .config import get_ui_dir
from .worker import EdgeAgentSupervisor


class VerifyKeyPayload(BaseModel):
    api_key: str = Field(..., min_length=4)
    api_base_url: str | None = None


class BuildCctvUrlPayload(BaseModel):
    preset_id: str
    host: str
    username: str = ""
    password: str = ""
    channel: int = 1


class SnapshotCameraPayload(BaseModel):
    camera_source: str


class TestStreamPayload(BaseModel):
    camera_source: str
    hybrid_mode: bool = False
    room_id: str | None = None
    send_to_server: bool = True
    roi_polygon: list[list[float]] | None = None


class UpsertStreamPayload(BaseModel):
    stream_id: str | None = None
    room_id: str
    room_name: str
    building_location: str
    capacity: int = Field(default=35, ge=1, le=2000)
    camera_source: str
    camera_label: str = ""
    camera_kind: str = "local"
    hybrid_mode: bool = False
    interval_seconds: int = Field(default=120, ge=5, le=3600)
    auto_sleep_outside_hours: bool = True
    opening_hours: dict | None = None
    is_temporarily_closed: bool = False
    publication_status: str | None = None
    roi_polygon: list[list[float]] | None = None


class PatchStreamPayload(BaseModel):
    enabled: bool | None = None
    hybrid_mode: bool | None = None
    interval_seconds: int | None = Field(default=None, ge=5, le=3600)
    auto_sleep_outside_hours: bool | None = None
    roi_polygon: list[list[float]] | None = None


class GlobalPausePayload(BaseModel):
    paused: bool


def create_local_agent_app(
    supervisor: EdgeAgentSupervisor | None = None,
) -> FastAPI:
    sup = supervisor or EdgeAgentSupervisor()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        try:
            anyio.to_thread.current_default_thread_limiter().total_tokens = 6
        except Exception:
            pass
        sup.start()
        try:
            yield
        finally:
            sup.shutdown()

    app = FastAPI(
        title="Selat Edge Agent Local Control Panel",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.supervisor = sup

    @app.get("/", response_class=HTMLResponse)
    def serve_ui() -> HTMLResponse:
        html_file = get_ui_dir() / "index.html"
        if not html_file.is_file():
            raise HTTPException(
                status_code=500, detail="File antarmuka UI tidak ditemukan."
            )
        return HTMLResponse(
            content=html_file.read_text(encoding="utf-8"),
            headers={"Cache-Control": "no-store"},
        )

    @app.get("/fonts/{filename}")
    def serve_font(filename: str) -> FileResponse:
        if (
            not filename.endswith(".woff2")
            or "/" in filename
            or "\\" in filename
            or ".." in filename
        ):
            raise HTTPException(status_code=404, detail="Font tidak ditemukan.")
        fonts_dir = (get_ui_dir() / "fonts").resolve()
        font_path = (fonts_dir / filename).resolve()
        if font_path.parent != fonts_dir or not font_path.is_file():
            raise HTTPException(status_code=404, detail="Font tidak ditemukan.")
        return FileResponse(
            path=font_path,
            media_type="font/woff2",
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )

    @app.get("/brand/{filename}")
    def serve_brand_asset(filename: str) -> FileResponse:
        if (
            not filename.endswith(".svg")
            or "/" in filename
            or "\\" in filename
            or ".." in filename
        ):
            raise HTTPException(status_code=404, detail="Aset brand tidak ditemukan.")
        brand_dir = (get_ui_dir() / "brand").resolve()
        asset_path = (brand_dir / filename).resolve()
        if asset_path.parent != brand_dir or not asset_path.is_file():
            raise HTTPException(status_code=404, detail="Aset brand tidak ditemukan.")
        return FileResponse(
            path=asset_path,
            media_type="image/svg+xml",
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )

    @app.get("/api/state")
    def get_state(response: Response) -> dict:
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
        state = sup.get_snapshot_state()
        state["cctv_presets"] = CCTV_BRAND_PRESETS
        return state

    @app.post("/api/verify-key")
    def verify_key(payload: VerifyKeyPayload) -> dict:
        try:
            return sup.verify_and_save_faculty_key(
                payload.api_key, api_base_url=payload.api_base_url
            )
        except PermissionError as exc:
            raise HTTPException(status_code=401, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/rooms")
    def list_rooms(response: Response) -> dict:
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
        try:
            return sup.list_faculty_rooms()
        except PermissionError as exc:
            raise HTTPException(status_code=401, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/cameras/discover")
    def discover_cameras(
        network: bool = Query(default=True),
    ) -> dict:
        cams = discover_all_cameras(include_network=network)
        return {
            "count": len(cams),
            "cameras": [c.to_dict() for c in cams],
        }

    @app.post("/api/cameras/build-url")
    def api_build_cctv_url(payload: BuildCctvUrlPayload) -> dict:
        try:
            url = build_cctv_url(
                preset_id=payload.preset_id,
                host=payload.host,
                username=payload.username,
                password=payload.password,
                channel=payload.channel,
            )
            return {
                "url": url,
                "masked": mask_camera_source(url),
            }
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/cameras/snapshot")
    def api_camera_snapshot(payload: SnapshotCameraPayload) -> dict:
        try:
            return sup.capture_calibration_snapshot(payload.camera_source)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/streams/test")
    def test_stream(payload: TestStreamPayload) -> dict:
        try:
            return sup.test_camera_and_connection(
                camera_source=payload.camera_source,
                hybrid_mode=payload.hybrid_mode,
                room_id=payload.room_id,
                send_to_server=payload.send_to_server,
                include_snapshot_preview=True,
                roi_polygon=payload.roi_polygon,
            )
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/streams")
    def upsert_stream(payload: UpsertStreamPayload) -> dict:
        created = sup.upsert_stream(
            stream_id=payload.stream_id,
            room_id=payload.room_id,
            room_name=payload.room_name,
            building_location=payload.building_location,
            capacity=payload.capacity,
            camera_source=payload.camera_source,
            camera_label=payload.camera_label,
            camera_kind=payload.camera_kind,
            hybrid_mode=payload.hybrid_mode,
            interval_seconds=payload.interval_seconds,
            auto_sleep_outside_hours=payload.auto_sleep_outside_hours,
            opening_hours=payload.opening_hours,
            is_temporarily_closed=payload.is_temporarily_closed,
            publication_status=payload.publication_status,
            roi_polygon=payload.roi_polygon,
        )
        pairing_result = sup.mark_room_configured_after_pair(created.room_id)
        return {
            "ok": True,
            "stream_id": created.stream_id,
            "pairing_result": pairing_result,
            "state": sup.get_snapshot_state(),
        }

    @app.post("/api/rooms/{room_id}/publish")
    def publish_room(room_id: str) -> dict:
        try:
            res = sup.publish_room_to_portal(room_id)
            return {
                "ok": True,
                "result": res,
                "state": sup.get_snapshot_state(),
            }
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.patch("/api/streams/{stream_id}")
    def patch_stream(stream_id: str, payload: PatchStreamPayload) -> dict:
        try:
            sup.update_stream_settings(
                stream_id,
                enabled=payload.enabled,
                hybrid_mode=payload.hybrid_mode,
                interval_seconds=payload.interval_seconds,
                auto_sleep_outside_hours=payload.auto_sleep_outside_hours,
                roi_polygon=payload.roi_polygon,
            )
            return {"ok": True, "state": sup.get_snapshot_state()}
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.post("/api/streams/trigger-all")
    def trigger_all_streams() -> dict:
        triggered = sup.trigger_all_streams_now()
        return {
            "ok": True,
            "triggered": triggered,
            "state": sup.get_snapshot_state(),
        }

    @app.post("/api/streams/{stream_id}/trigger")
    def trigger_stream(stream_id: str) -> dict:
        sup.trigger_stream_now(stream_id)
        return {"ok": True}

    @app.delete("/api/streams/{stream_id}")
    def delete_stream(stream_id: str) -> dict:
        sup.remove_stream(stream_id)
        return {"ok": True, "state": sup.get_snapshot_state()}

    @app.post("/api/global-pause")
    def set_global_pause(payload: GlobalPausePayload) -> dict:
        sup.set_global_paused(payload.paused)
        return {"ok": True, "state": sup.get_snapshot_state()}

    @app.post("/api/preview/stop")
    def stop_live_preview() -> dict:
        sup.stop_preview()
        return {"ok": True}

    @app.get("/api/streams/{stream_id}/preview.mjpeg")
    async def live_preview_mjpeg(
        stream_id: str, request: Request
    ) -> StreamingResponse:
        async def _guarded_mjpeg() -> AsyncIterator[bytes]:
            gen = sup.stream_live_preview_mjpeg(stream_id)
            try:
                while True:
                    if await request.is_disconnected():
                        break
                    chunk = await anyio.to_thread.run_sync(next, gen, None)
                    if chunk is None:
                        break
                    yield chunk
            finally:
                sup.stop_preview()
                await anyio.to_thread.run_sync(gen.close)

        return StreamingResponse(
            _guarded_mjpeg(),
            media_type="multipart/x-mixed-replace; boundary=frame",
            headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
        )

    return app
