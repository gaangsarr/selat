"""Persistent configuration, PyInstaller resource resolver, and Zero-Config Cloud defaults."""

from __future__ import annotations

import json
import os
import socket
import sys
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

# Public SELAT Cloud Endpoints (safe anon role, enforced by Postgres RLS + SHA-256 Faculty API Key RPCs)
PUBLIC_SUPABASE_URL = "https://dmnxmgapcxssbhkeowoc.supabase.co"
PUBLIC_SUPABASE_ANON_KEY = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
    "eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRtbnhtZ2FwY3hzc2Joa2Vvd29jIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5ODE0MzAsImV4cCI6MjExMjU1NzQzMH0."
    "uYP8sIaS7pLmIFKbAq1CEnCADrRia7EYcFzoNDh9dRo"
)
DEFAULT_API_BASE_URL = "http://127.0.0.1:8000"
LOCAL_UI_HOST = "127.0.0.1"
LOCAL_UI_PORT = 8765


def get_bundle_root() -> Path:
    """Return directory containing models/ and selat_agent/ui/ in source or PyInstaller .exe."""
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        return Path(meipass)
    return Path(__file__).resolve().parents[1]


def get_models_dir() -> Path:
    return get_bundle_root() / "models"


def get_ui_dir() -> Path:
    base = get_bundle_root()
    candidate = base / "selat_agent" / "ui"
    if candidate.is_dir():
        return candidate
    return Path(__file__).resolve().parent / "ui"


def get_config_file_path() -> Path:
    override = os.getenv("SELAT_AGENT_CONFIG_PATH")
    if override:
        return Path(override)

    appdata = os.getenv("APPDATA")
    if appdata:
        base_dir = Path(appdata) / "SelatEdgeAgent"
    else:
        base_dir = Path.home() / ".selat-edge-agent"
    base_dir.mkdir(parents=True, exist_ok=True)
    return base_dir / "config.json"


def normalize_roi_polygon(raw: Any) -> list[list[float]]:
    """Validate and clamp normalized [x, y] ROI polygon vertices to [0.0, 1.0]."""
    if not isinstance(raw, list) or len(raw) < 3:
        return []
    cleaned: list[list[float]] = []
    for pt in raw:
        if not isinstance(pt, (list, tuple)) or len(pt) < 2:
            continue
        try:
            x = max(0.0, min(1.0, float(pt[0])))
            y = max(0.0, min(1.0, float(pt[1])))
        except (TypeError, ValueError):
            continue
        cleaned.append([round(x, 4), round(y, 4)])
    return cleaned if len(cleaned) >= 3 else []


@dataclass
class StreamAssignment:
    stream_id: str
    room_id: str
    room_name: str
    building_location: str
    capacity: int
    camera_source: str
    camera_label: str
    camera_kind: str = "local"  # local | virtual | network | file
    hybrid_mode: bool = False
    interval_seconds: int = 120
    enabled: bool = True
    auto_sleep_outside_hours: bool = True
    opening_hours: dict[str, Any] = field(default_factory=dict)
    is_temporarily_closed: bool = False
    publication_status: str = "published"  # draft | configured | published
    roi_polygon: list[list[float]] = field(default_factory=list)

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> StreamAssignment:
        raw_hours = raw.get("opening_hours")
        return cls(
            stream_id=str(raw.get("stream_id") or uuid.uuid4()),
            room_id=str(raw["room_id"]),
            room_name=str(raw.get("room_name") or "Ruang Belajar"),
            building_location=str(raw.get("building_location") or "-"),
            capacity=max(1, int(raw.get("capacity") or 30)),
            camera_source=str(raw["camera_source"]),
            camera_label=str(raw.get("camera_label") or raw["camera_source"]),
            camera_kind=str(raw.get("camera_kind") or "local"),
            hybrid_mode=False,
            interval_seconds=max(5, int(raw.get("interval_seconds") or 120)),
            enabled=bool(raw.get("enabled", True)),
            auto_sleep_outside_hours=bool(
                raw.get("auto_sleep_outside_hours", True)
            ),
            opening_hours=dict(raw_hours) if isinstance(raw_hours, dict) else {},
            is_temporarily_closed=bool(raw.get("is_temporarily_closed", False)),
            publication_status=str(raw.get("publication_status") or "published"),
            roi_polygon=normalize_roi_polygon(raw.get("roi_polygon")),
        )


@dataclass
class AgentConfig:
    api_key: str = ""
    faculty_id: str = ""
    faculty_slug: str = ""
    faculty_name: str = ""
    faculty_short_name: str = ""
    campus_name: str = ""
    api_base_url: str = DEFAULT_API_BASE_URL
    agent_instance_id: str = field(default_factory=socket.gethostname)
    streams: list[StreamAssignment] = field(default_factory=list)

    @property
    def masked_api_key(self) -> str:
        k = self.api_key.strip()
        if not k:
            return ""
        if len(k) <= 14:
            return f"{k[:4]}••••••••"
        return f"{k[:12]}••••••••••••{k[-4:]}"

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "has_api_key": bool(self.api_key.strip()),
            "masked_api_key": self.masked_api_key,
            "faculty_id": self.faculty_id,
            "faculty_slug": self.faculty_slug,
            "faculty_name": self.faculty_name,
            "faculty_short_name": self.faculty_short_name,
            "campus_name": self.campus_name,
            "api_base_url": self.api_base_url,
            "agent_instance_id": self.agent_instance_id,
            "streams": [asdict(s) for s in self.streams],
        }

    @classmethod
    def load(cls, path: Path | None = None) -> AgentConfig:
        target = path or get_config_file_path()
        if not target.is_file():
            return cls()
        try:
            raw = json.loads(target.read_text(encoding="utf-8"))
            streams = [
                StreamAssignment.from_dict(item)
                for item in (raw.get("streams") or [])
                if isinstance(item, dict)
                and item.get("room_id")
                and item.get("camera_source") is not None
            ]
            return cls(
                api_key=str(raw.get("api_key") or ""),
                faculty_id=str(raw.get("faculty_id") or ""),
                faculty_slug=str(raw.get("faculty_slug") or ""),
                faculty_name=str(raw.get("faculty_name") or ""),
                faculty_short_name=str(raw.get("faculty_short_name") or ""),
                campus_name=str(raw.get("campus_name") or ""),
                api_base_url=str(
                    raw.get("api_base_url") or DEFAULT_API_BASE_URL
                ),
                agent_instance_id=str(
                    raw.get("agent_instance_id") or socket.gethostname()
                ),
                streams=streams,
            )
        except Exception:
            return cls()

    def save(self, path: Path | None = None) -> None:
        target = path or get_config_file_path()
        target.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "api_key": self.api_key,
            "faculty_id": self.faculty_id,
            "faculty_slug": self.faculty_slug,
            "faculty_name": self.faculty_name,
            "faculty_short_name": self.faculty_short_name,
            "campus_name": self.campus_name,
            "api_base_url": self.api_base_url,
            "agent_instance_id": self.agent_instance_id,
            "streams": [asdict(s) for s in self.streams],
        }
        tmp_path = target.with_suffix(".json.tmp")
        tmp_path.write_text(
            json.dumps(payload, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        tmp_path.replace(target)
