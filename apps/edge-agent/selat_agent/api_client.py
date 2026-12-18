"""Count-only HTTPS/HTTP API client for SELAT Edge Agent (FastAPI + Supabase RPC fallback)."""

from __future__ import annotations

import hashlib
import os
import socket
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from . import __version__
from .config import PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL


def sha256_hex(raw_key: str) -> str:
    return hashlib.sha256(raw_key.strip().encode("utf-8")).hexdigest()


def _read_dotenv_value(env_path: Path, key: str) -> str | None:
    if not env_path.is_file():
        return None
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.strip() == key:
            return v.strip().strip('"').strip("'")
    return None


def resolve_supabase_fallback_config() -> tuple[str | None, str | None]:
    """Read public SUPABASE_URL and SUPABASE_ANON_KEY from env or repo .env files."""
    url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    key = (
        os.getenv("SUPABASE_ANON_KEY")
        or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        or os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
    )
    if url and key:
        return url.rstrip("/"), key

    repo_root = Path(__file__).resolve().parents[3]
    candidates = [
        repo_root / "apps" / "api" / ".env",
        repo_root / "apps" / "web" / ".env.local",
    ]
    for env_file in candidates:
        url = (
            url
            or _read_dotenv_value(env_file, "SUPABASE_URL")
            or _read_dotenv_value(env_file, "NEXT_PUBLIC_SUPABASE_URL")
        )
        key = (
            key
            or _read_dotenv_value(env_file, "SUPABASE_ANON_KEY")
            or _read_dotenv_value(env_file, "NEXT_PUBLIC_SUPABASE_ANON_KEY")
            or _read_dotenv_value(
                env_file, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
            )
        )

    return (
        (url.rstrip("/") if url else PUBLIC_SUPABASE_URL),
        (key if key else PUBLIC_SUPABASE_ANON_KEY),
    )


class SelatEdgeApiClient:
    """Sends count-only occupancy telemetry to FastAPI (/api/v1/*) or direct Supabase RPC."""

    def __init__(
        self,
        api_base_url: str = "http://127.0.0.1:8000",
        agent_instance_id: str | None = None,
    ) -> None:
        self.api_base_url = api_base_url.rstrip("/")
        self.agent_instance_id = agent_instance_id or socket.gethostname()
        self._sb_url, self._sb_anon_key = resolve_supabase_fallback_config()
        self._fastapi_down_until: float = 0.0
        self._http: httpx.Client | None = None

    def _client(self) -> httpx.Client:
        if self._http is None or self._http.is_closed:
            self._http = httpx.Client(
                limits=httpx.Limits(
                    max_connections=4,
                    max_keepalive_connections=2,
                    keepalive_expiry=30.0,
                )
            )
        return self._http

    def close(self) -> None:
        if self._http is not None and not self._http.is_closed:
            try:
                self._http.close()
            except Exception:
                pass
        self._http = None

    def _sb_headers(self) -> dict[str, str]:
        assert self._sb_anon_key is not None
        headers = {
            "apikey": self._sb_anon_key,
            "Content-Type": "application/json",
        }
        if self._sb_anon_key.count(".") == 2:
            headers["Authorization"] = f"Bearer {self._sb_anon_key}"
        return headers

    def verify_key_and_list_rooms(self, api_key: str) -> dict[str, Any]:
        cleaned_key = api_key.strip()
        if not cleaned_key:
            raise ValueError("Kunci API Fakultas belum diisi.")

        client = self._client()
        try:
            resp = client.get(
                f"{self.api_base_url}/api/v1/agent/rooms",
                headers={"X-API-Key": cleaned_key},
                timeout=3.0,
            )
            if resp.status_code == 401:
                raise PermissionError(
                    "Kunci API Fakultas tidak dikenali atau sudah dicabut."
                )
            if resp.is_success:
                return resp.json()
        except PermissionError:
            raise
        except httpx.HTTPError:
            pass

        if not self._sb_url or not self._sb_anon_key:
            raise ConnectionError(
                f"Tidak dapat menghubungi server SELAT di {self.api_base_url}. Pastikan npm run dev:api berjalan."
            )

        key_hash = sha256_hex(cleaned_key)
        sb_headers = self._sb_headers()

        verify_res = client.post(
            f"{self._sb_url}/rest/v1/rpc/rpc_verify_faculty_key",
            headers=sb_headers,
            json={"p_key_hash": key_hash},
            timeout=8.0,
        )
        if verify_res.status_code >= 400 or not verify_res.json():
            raise PermissionError(
                "Kunci API Fakultas tidak valid atau sudah di-reset."
            )

        fac_info = verify_res.json()
        if isinstance(fac_info, list):
            fac_info = fac_info[0]

        fac_id = fac_info["id"]
        campus_name = str(fac_info.get("campus_name") or "").strip()
        if not campus_name:
            try:
                fac_detail_res = client.get(
                    f"{self._sb_url}/rest/v1/faculties",
                    headers=sb_headers,
                    params={
                        "select": "id,campuses(name)",
                        "id": f"eq.{fac_id}",
                    },
                    timeout=6.0,
                )
                if fac_detail_res.is_success:
                    fac_rows = fac_detail_res.json()
                    if isinstance(fac_rows, list) and fac_rows:
                        c_obj = fac_rows[0].get("campuses")
                        if isinstance(c_obj, dict) and c_obj.get("name"):
                            campus_name = str(c_obj["name"]).strip()
                        elif isinstance(c_obj, list) and c_obj and c_obj[0].get("name"):
                            campus_name = str(c_obj[0]["name"]).strip()
            except Exception:
                pass
        rooms_res = client.post(
            f"{self._sb_url}/rest/v1/rpc/rpc_agent_list_rooms",
            headers=sb_headers,
            json={"p_key_hash": key_hash},
            timeout=8.0,
        )
        if rooms_res.status_code == 404:
            rooms_res = client.get(
                f"{self._sb_url}/rest/v1/rooms",
                headers=sb_headers,
                params={
                    "select": "id,name,building_location,capacity,opening_hours,is_paired,agent_instance_id,last_occupancy_count,last_captured_at,is_temporarily_closed,publication_status",
                    "faculty_id": f"eq.{fac_id}",
                    "order": "name.asc",
                },
                timeout=8.0,
            )
        rooms_res.raise_for_status()
        raw_rooms = rooms_res.json()
        if not isinstance(raw_rooms, list):
            raw_rooms = []

        now = datetime.now(timezone.utc)
        wib_now = now.astimezone(
            timezone(offset=__import__("datetime").timedelta(hours=7))
        )
        rooms_out = []
        unconnected = 0
        connected = 0
        disconnected = 0
        draft_count = 0
        configured_count = 0
        published_count = 0

        for r in raw_rooms:
            captured_str = r.get("last_captured_at")
            is_fresh = False
            if captured_str:
                dt = datetime.fromisoformat(captured_str.replace("Z", "+00:00"))
                is_fresh = (now - dt).total_seconds() <= 15 * 60

            oh = r.get("opening_hours") if isinstance(r.get("opening_hours"), dict) else {}
            temp_closed = bool(r.get("is_temporarily_closed"))
            is_open_now = not temp_closed
            if is_open_now and oh:
                wd = wib_now.weekday()
                slot = (
                    oh.get("mon_fri")
                    if wd < 5
                    else (oh.get("sat") if wd == 5 else oh.get("sun"))
                )
                if not isinstance(slot, dict) or not slot.get("open") or not slot.get("close"):
                    is_open_now = False
                else:
                    o_parts = str(slot["open"]).split(":")
                    c_parts = str(slot["close"]).split(":")
                    o_min = int(o_parts[0]) * 60 + int(o_parts[1])
                    c_min = int(c_parts[0]) * 60 + int(c_parts[1])
                    cur_min = wib_now.hour * 60 + wib_now.minute
                    is_open_now = o_min <= cur_min < c_min

            if not r.get("is_paired") and not captured_str:
                conn_status = "belum_terhubung"
                conn_label = "Belum terhubung CCTV"
                unconnected += 1
            elif is_fresh:
                conn_status = "terhubung"
                conn_label = "Terhubung"
                connected += 1
            elif not is_open_now:
                conn_status = "tidur_terjadwal"
                conn_label = "Tidur terjadwal"
                connected += 1
            else:
                conn_status = "terputus"
                conn_label = "Terputus"
                disconnected += 1

            pub_status = str(r.get("publication_status") or "published").lower()
            if pub_status == "draft":
                draft_count += 1
            elif pub_status == "configured":
                configured_count += 1
            else:
                pub_status = "published"
                published_count += 1

            rooms_out.append(
                {
                    "id": r["id"],
                    "name": r["name"],
                    "building_location": r["building_location"],
                    "capacity": r["capacity"],
                    "opening_hours": oh,
                    "is_temporarily_closed": temp_closed,
                    "publication_status": pub_status,
                    "connection_status": conn_status,
                    "connection_label": conn_label,
                    "is_paired": bool(r.get("is_paired")),
                    "agent_instance_id": r.get("agent_instance_id"),
                }
            )

        return {
            "faculty": {
                "id": fac_id,
                "slug": fac_info["slug"],
                "name": fac_info["name"],
                "short_name": fac_info["short_name"],
                "campus_name": campus_name or "Universitas Indonesia",
            },
            "unconnected_count": unconnected,
            "connected_count": connected,
            "disconnected_count": disconnected,
            "draft_count": draft_count,
            "configured_count": configured_count,
            "published_count": published_count,
            "rooms": rooms_out,
        }

    def mark_room_configured(
        self,
        api_key: str,
        *,
        room_id: str,
    ) -> dict[str, Any]:
        cleaned_key = api_key.strip()
        if not cleaned_key:
            raise ValueError("Kunci API Fakultas belum diisi.")

        import time

        client = self._client()
        if time.monotonic() >= self._fastapi_down_until:
            try:
                resp = client.post(
                    f"{self.api_base_url}/api/v1/agent/rooms/{room_id}/configure",
                    headers={"X-API-Key": cleaned_key},
                    json={
                        "agent_instance_id": self.agent_instance_id,
                        "agent_version": __version__,
                    },
                    timeout=1.2,
                )
                if resp.status_code in (401, 403, 404, 422):
                    detail = resp.json().get("detail", resp.text)
                    raise ValueError(f"Ditolak server ({resp.status_code}): {detail}")
                if resp.is_success:
                    return resp.json()
            except ValueError:
                raise
            except httpx.HTTPError:
                self._fastapi_down_until = time.monotonic() + 30.0

        if not self._sb_url or not self._sb_anon_key:
            raise ConnectionError(
                f"Gagal menghubungi server SELAT di {self.api_base_url}."
            )

        res = client.post(
            f"{self._sb_url}/rest/v1/rpc/rpc_agent_mark_room_configured",
            headers=self._sb_headers(),
            json={
                "p_key_hash": sha256_hex(cleaned_key),
                "p_room_id": room_id,
                "p_agent_instance_id": self.agent_instance_id,
                "p_agent_version": __version__,
            },
            timeout=8.0,
        )
        if res.status_code >= 400:
            raise ValueError(f"Supabase RPC gagal menandai Configured: {res.text}")
        data = res.json()
        row = data[0] if isinstance(data, list) and data else data
        pub_status = str((row or {}).get("publication_status") or "configured")
        return {
            "room_id": str((row or {}).get("room_id") or room_id),
            "room_name": str((row or {}).get("room_name") or ""),
            "previous_status": str((row or {}).get("previous_status") or "draft"),
            "publication_status": pub_status,
            "is_paired": bool((row or {}).get("is_paired", True)),
            "should_prompt_publish": pub_status == "configured",
        }

    def publish_room(
        self,
        api_key: str,
        *,
        room_id: str,
    ) -> dict[str, Any]:
        cleaned_key = api_key.strip()
        if not cleaned_key:
            raise ValueError("Kunci API Fakultas belum diisi.")

        import time

        client = self._client()
        if time.monotonic() >= self._fastapi_down_until:
            try:
                resp = client.post(
                    f"{self.api_base_url}/api/v1/agent/rooms/{room_id}/publish",
                    headers={"X-API-Key": cleaned_key},
                    timeout=1.5,
                )
                if resp.status_code in (401, 403, 404, 409, 422):
                    detail = resp.json().get("detail", resp.text)
                    raise ValueError(f"Ditolak server ({resp.status_code}): {detail}")
                if resp.is_success:
                    return resp.json()
            except ValueError:
                raise
            except httpx.HTTPError:
                self._fastapi_down_until = time.monotonic() + 30.0

        if not self._sb_url or not self._sb_anon_key:
            raise ConnectionError(
                f"Gagal menghubungi server SELAT di {self.api_base_url}."
            )

        res = client.post(
            f"{self._sb_url}/rest/v1/rpc/rpc_agent_publish_room",
            headers=self._sb_headers(),
            json={
                "p_key_hash": sha256_hex(cleaned_key),
                "p_room_id": room_id,
            },
            timeout=8.0,
        )
        if res.status_code >= 400:
            raise ValueError(f"Supabase RPC gagal mempublikasikan ruang: {res.text}")
        data = res.json()
        row = data[0] if isinstance(data, list) and data else data
        return {
            "room_id": str((row or {}).get("room_id") or room_id),
            "room_name": str((row or {}).get("room_name") or ""),
            "previous_status": str((row or {}).get("previous_status") or "configured"),
            "publication_status": str((row or {}).get("publication_status") or "published"),
        }

    def send_occupancy(
        self,
        api_key: str,
        *,
        room_id: str,
        occupancy_count: int,
        camera_health: str = "ok",
    ) -> dict[str, Any]:
        cleaned_key = api_key.strip()
        captured_iso = datetime.now(timezone.utc).isoformat()

        import time

        client = self._client()
        if time.monotonic() >= self._fastapi_down_until:
            try:
                resp = client.post(
                    f"{self.api_base_url}/api/v1/occupancy",
                    headers={"X-API-Key": cleaned_key},
                    json={
                        "room_id": room_id,
                        "occupancy_count": int(occupancy_count),
                        "captured_at": captured_iso,
                        "agent_version": __version__,
                        "agent_instance_id": self.agent_instance_id,
                        "camera_health": camera_health,
                        "source": "edge_agent",
                    },
                    timeout=0.8,
                )
                if resp.status_code in (401, 403, 422):
                    detail = resp.json().get("detail", resp.text)
                    raise ValueError(
                        f"Ditolak server ({resp.status_code}): {detail}"
                    )
                if resp.is_success:
                    out = resp.json()
                    out["transport"] = "fastapi_202"
                    return out
            except ValueError:
                raise
            except httpx.HTTPError:
                self._fastapi_down_until = time.monotonic() + 30.0

        if not self._sb_url or not self._sb_anon_key:
            raise ConnectionError(
                f"Gagal mengirim angka ke {self.api_base_url} dan kredensial Supabase tidak ditemukan."
            )

        key_hash = sha256_hex(cleaned_key)
        res = client.post(
            f"{self._sb_url}/rest/v1/rpc/rpc_agent_ingest_occupancy",
            headers=self._sb_headers(),
            json={
                "p_key_hash": key_hash,
                "p_room_id": room_id,
                "p_raw_count": int(occupancy_count),
                "p_effective_count": int(occupancy_count),
                "p_captured_at": captured_iso,
                "p_agent_version": __version__,
                "p_agent_instance_id": self.agent_instance_id,
                "p_camera_health": camera_health,
                "p_source": "edge_agent",
            },
            timeout=8.0,
        )
        if res.status_code >= 400:
            raise ValueError(f"Supabase RPC menolak kiriman: {res.text}")
        data = res.json()
        row = data[0] if isinstance(data, list) and data else data
        return {
            "room_id": room_id,
            "effective_count": int(occupancy_count),
            "received_at": captured_iso,
            "transport": "supabase_rpc_202",
            **(row if isinstance(row, dict) else {}),
        }
