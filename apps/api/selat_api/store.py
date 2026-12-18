"""Storage & authentication layer for SELAT API.

Uses Supabase PostgREST + Auth REST endpoints via async `httpx` when
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured (keeping the
Vercel serverless bundle tiny and fast with zero heavy C dependencies).
Falls back to an in-memory store pre-loaded with the Fasilkom UI + UI cross-faculty
seed data for instant local testing and automated CI/pytest runs.
"""

from __future__ import annotations

import copy
import hashlib
import secrets
import statistics
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import HTTPException, status

from . import Settings
from .schemas import (
    AdminCreateRoomRequest,
    AdminPrivacyOut,
    AdminPrivacyUpdateRequest,
    AdminUpdateRoomRequest,
    AgentConfigureRoomRequest,
    AgentConfigureRoomResponse,
    AgentFacultyRoomsResponse,
    AgentPublishRoomResponse,
    CreateReportRequest,
    FacultyApiKeyCreatedOut,
    FacultyApiKeyMaskedOut,
    FacultyOut,
    OccupancyIngestRequest,
    OccupancyIngestResponse,
    ReportOut,
    RoomOut,
    RoomsListResponse,
    UpdateReportStatusRequest,
)
from .status_engine import evaluate_room_state, parse_iso_dt

UI_CAMPUS_ID = "11111111-1111-4111-8111-111111111101"
FASILKOM_FACULTY_ID = "22222222-2222-4222-8222-222222222201"
DEMO_FASILKOM_KEY = "selat_fk_fasilkom_demo2026_stackitb"


def sha256_hex(raw_key: str) -> str:
    return hashlib.sha256(raw_key.strip().encode("utf-8")).hexdigest()


def generate_faculty_api_key(faculty_slug: str) -> tuple[str, str, str]:
    """Return (plaintext_key, key_hash, key_masked)."""
    token = secrets.token_urlsafe(20).replace("-", "").replace("_", "")[:20]
    plaintext = f"selat_fk_{faculty_slug}_{token}"
    digest = sha256_hex(plaintext)
    masked = f"selat_fk_{faculty_slug}_{token[:4]}••••••••••••{token[-4:]}"
    return plaintext, digest, masked


def _build_initial_memory_state() -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    faculties = [
        {
            "id": FASILKOM_FACULTY_ID,
            "campus_id": UI_CAMPUS_ID,
            "slug": "fasilkom",
            "name": "Fakultas Ilmu Komputer",
            "short_name": "Fasilkom",
        },
        {
            "id": "22222222-2222-4222-8222-222222222202",
            "campus_id": UI_CAMPUS_ID,
            "slug": "perpusat",
            "name": "Perpustakaan Pusat",
            "short_name": "Perpusat",
        },
        {
            "id": "22222222-2222-4222-8222-222222222203",
            "campus_id": UI_CAMPUS_ID,
            "slug": "fmipa",
            "name": "Fakultas Matematika dan Ilmu Pengetahuan Alam",
            "short_name": "FMIPA",
        },
        {
            "id": "22222222-2222-4222-8222-222222222204",
            "campus_id": UI_CAMPUS_ID,
            "slug": "fib",
            "name": "Fakultas Ilmu Pengetahuan Budaya",
            "short_name": "FIB",
        },
        {
            "id": "22222222-2222-4222-8222-222222222205",
            "campus_id": UI_CAMPUS_ID,
            "slug": "ft",
            "name": "Fakultas Teknik",
            "short_name": "FT",
        },
        {
            "id": "22222222-2222-4222-8222-222222222206",
            "campus_id": UI_CAMPUS_ID,
            "slug": "feb",
            "name": "Fakultas Ekonomi dan Bisnis",
            "short_name": "FEB",
        },
    ]

    api_keys = [
        {
            "id": "44444444-4444-4444-8444-444444444401",
            "faculty_id": FASILKOM_FACULTY_ID,
            "label": "Kunci Utama Edge Agent Fasilkom UI",
            "key_hash": sha256_hex(DEMO_FASILKOM_KEY),
            "key_masked": "selat_fk_fasilkom_••••••••••••stackitb",
            "is_active": True,
            "created_at": now,
            "revoked_at": None,
            "last_used_at": None,
        }
    ]

    rooms = [
        {
            "id": "55555555-5555-4555-8555-555555555501",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": FASILKOM_FACULTY_ID,
            "name": "Study Area Gedung Baru",
            "building_location": "Gedung Baru Fasilkom Lt 2",
            "capacity": 36,
            "opening_hours": {
                "mon_fri": {"open": "07:00", "close": "22:00"},
                "sat": {"open": "08:00", "close": "18:00"},
                "sun": {"open": "08:00", "close": "18:00"},
            },
            "is_temporarily_closed": False,
            "allowed_roles": ["Mahasiswa Fasilkom", "Mahasiswa UI", "Dosen UI"],
            "access_method": "Akses terbuka jam kuliah; malam hari tap KTM Fasilkom",
            "access_note": "Harap menjaga ketenangan di area meja fokus.",
            "facilities": ["Wi-Fi", "Stopkontak", "AC", "Area diskusi"],
            "is_paired": True,
            "agent_instance_id": "PC-FASILKOM-01",
            "agent_version": "1.0.2",
            "camera_health": "ok",
            "last_occupancy_count": 12,
            "last_captured_at": now - timedelta(minutes=2),
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
        {
            "id": "55555555-5555-4555-8555-555555555502",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": FASILKOM_FACULTY_ID,
            "name": "Lab Komputer Terbuka",
            "building_location": "Gedung Baru Fasilkom Lt 3",
            "capacity": 30,
            "opening_hours": {
                "mon_fri": {"open": "07:30", "close": "21:00"},
                "sat": {"open": "08:00", "close": "16:00"},
                "sun": None,
            },
            "is_temporarily_closed": False,
            "allowed_roles": ["Mahasiswa Fasilkom", "Mahasiswa UI"],
            "access_method": "Tap KTM di pintu kaca lantai 3",
            "access_note": "Dilarang membawa makanan dan minuman ke meja komputer.",
            "facilities": ["Wi-Fi", "Stopkontak", "AC", "PC Desktop"],
            "is_paired": True,
            "agent_instance_id": "PC-FASILKOM-02",
            "agent_version": "1.0.1",
            "camera_health": "unknown",
            "last_occupancy_count": 9,
            "last_captured_at": now - timedelta(minutes=24),
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
        {
            "id": "55555555-5555-4555-8555-555555555503",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": FASILKOM_FACULTY_ID,
            "name": "Ruang Baca Fasilkom",
            "building_location": "Gedung A Fasilkom Lt 1",
            "capacity": 28,
            "opening_hours": {
                "mon_fri": {"open": "07:00", "close": "22:00"},
                "sat": {"open": "08:00", "close": "20:00"},
                "sun": {"open": "08:00", "close": "20:00"},
            },
            "is_temporarily_closed": False,
            "allowed_roles": ["Mahasiswa Fasilkom", "Dosen UI", "Staf UI"],
            "access_method": "Tap KTM di gerbang pintu masuk",
            "access_note": "Ruang fokus hening; tas di kursi tidak ikut dihitung.",
            "facilities": ["Wi-Fi", "Stopkontak", "AC", "Area tenang"],
            "is_paired": False,
            "agent_instance_id": None,
            "agent_version": None,
            "camera_health": "unknown",
            "last_occupancy_count": None,
            "last_captured_at": None,
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
        {
            "id": "55555555-5555-4555-8555-555555555504",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": "22222222-2222-4222-8222-222222222202",
            "name": "Ruang Baca Lantai 2",
            "building_location": "Perpustakaan Pusat Lt 2",
            "capacity": 40,
            "opening_hours": {
                "mon_fri": {"open": "07:00", "close": "21:00"},
                "sat": {"open": "08:00", "close": "17:00"},
                "sun": None,
            },
            "is_temporarily_closed": False,
            "allowed_roles": ["Mahasiswa UI", "Dosen UI", "Staf UI"],
            "access_method": "Tap KTM di gerbang pintu masuk",
            "access_note": "Lupa KTM? Tunjukkan akun UI di aplikasi ke petugas.",
            "facilities": ["Wi-Fi", "Stopkontak", "AC", "Area tenang"],
            "is_paired": True,
            "agent_instance_id": "PC-PERPUS-01",
            "agent_version": "1.0.2",
            "camera_health": "ok",
            "last_occupancy_count": 10,
            "last_captured_at": now - timedelta(minutes=2),
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
        {
            "id": "55555555-5555-4555-8555-555555555505",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": "22222222-2222-4222-8222-222222222203",
            "name": "Science Hub",
            "building_location": "Gedung B FMIPA Lt 1",
            "capacity": 32,
            "opening_hours": {
                "mon_fri": {"open": "07:00", "close": "21:00"},
                "sat": {"open": "08:00", "close": "17:00"},
                "sun": {"open": "08:00", "close": "17:00"},
            },
            "is_temporarily_closed": False,
            "allowed_roles": ["Mahasiswa UI", "Dosen UI"],
            "access_method": "Akses langsung dengan KTM UI",
            "access_note": "Tersedia papan tulis kaca untuk diskusi kelompok kecil.",
            "facilities": ["Wi-Fi", "Stopkontak", "Papan tulis", "Area diskusi"],
            "is_paired": True,
            "agent_instance_id": "PC-FMIPA-01",
            "agent_version": "1.0.2",
            "camera_health": "ok",
            "last_occupancy_count": 0,
            "last_captured_at": now - timedelta(minutes=1),
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
        {
            "id": "55555555-5555-4555-8555-555555555506",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": "22222222-2222-4222-8222-222222222204",
            "name": "Study Space FIB",
            "building_location": "Gedung IX FIB Lt 2",
            "capacity": 40,
            "opening_hours": {
                "mon_fri": {"open": "07:00", "close": "21:00"},
                "sat": {"open": "08:00", "close": "17:00"},
                "sun": {"open": "08:00", "close": "17:00"},
            },
            "is_temporarily_closed": False,
            "allowed_roles": ["Mahasiswa UI", "Dosen UI", "Staf UI"],
            "access_method": "Akses terbuka selama jam operasional gedung",
            "access_note": "Area semi-terbuka dekat taman fakultas.",
            "facilities": ["Wi-Fi", "Stopkontak", "Area diskusi"],
            "is_paired": True,
            "agent_instance_id": "PC-FIB-01",
            "agent_version": "1.0.2",
            "camera_health": "ok",
            "last_occupancy_count": 28,
            "last_captured_at": now - timedelta(minutes=3),
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
        {
            "id": "55555555-5555-4555-8555-555555555507",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": "22222222-2222-4222-8222-222222222205",
            "name": "Ruang Belajar Teknik",
            "building_location": "Gedung K FT Lt 3",
            "capacity": 40,
            "opening_hours": {
                "mon_fri": {"open": "07:00", "close": "22:00"},
                "sat": {"open": "08:00", "close": "18:00"},
                "sun": {"open": "08:00", "close": "18:00"},
            },
            "is_temporarily_closed": False,
            "allowed_roles": ["Mahasiswa UI", "Dosen UI"],
            "access_method": "Tap KTM di pintu utama Gedung K",
            "access_note": "Kapasitas cepat penuh menjelang jam ujian.",
            "facilities": ["Wi-Fi", "Stopkontak", "AC"],
            "is_paired": True,
            "agent_instance_id": "PC-FT-01",
            "agent_version": "1.0.1",
            "camera_health": "ok",
            "last_occupancy_count": 38,
            "last_captured_at": now - timedelta(minutes=2),
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
        {
            "id": "55555555-5555-4555-8555-555555555508",
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": "22222222-2222-4222-8222-222222222206",
            "name": "Ruang Diskusi FEB",
            "building_location": "Gedung FEB Lt 1",
            "capacity": 24,
            "opening_hours": {
                "mon_fri": {"open": "07:00", "close": "16:00"},
                "sat": None,
                "sun": None,
            },
            "is_temporarily_closed": True,
            "allowed_roles": ["Mahasiswa UI"],
            "access_method": "Reservasi atau tap KTM di resepsionis FEB",
            "access_note": "Sedang ditutup sementara untuk pemeliharaan AC.",
            "facilities": ["Wi-Fi", "Stopkontak", "AC", "Layar proyektor"],
            "is_paired": True,
            "agent_instance_id": "PC-FEB-01",
            "agent_version": "1.0.2",
            "camera_health": "ok",
            "last_occupancy_count": 0,
            "last_captured_at": now - timedelta(minutes=4),
            "smoothing_enabled": False,
            "created_via": "admin_web",
        },
    ]

    reports = [
        {
            "id": "66666666-6666-4666-8666-666666666601",
            "room_id": "55555555-5555-4555-8555-555555555502",
            "faculty_id": FASILKOM_FACULTY_ID,
            "reporter_email": "mahasiswa1@ui.ac.id",
            "category": "Lainnya",
            "note": "Status Lab Komputer Terbuka tidak update sejak 20 menit lalu.",
            "status": "baru",
            "admin_note": None,
            "created_at": now - timedelta(minutes=15),
        }
    ]

    return {
        "faculties": faculties,
        "api_keys": api_keys,
        "rooms": rooms,
        "readings": [],
        "reports": reports,
    }


class SelatStore:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._mem = _build_initial_memory_state()
        self._last_ingest_monotonic: dict[str, float] = {}

    @property
    def storage_mode(self) -> str:
        return "supabase" if self.settings.has_supabase else "in_memory_demo"

    def _sb_headers(self, prefer: str | None = None, bearer_jwt: str | None = None) -> dict[str, str]:
        apikey = self.settings.active_supabase_key
        headers = {
            "apikey": apikey,
            "Content-Type": "application/json",
        }
        token = bearer_jwt or self.settings.supabase_service_role_key
        if token and token.count(".") == 2:
            headers["Authorization"] = f"Bearer {token}"
        elif self.settings.supabase_anon_key and self.settings.supabase_anon_key.count(".") == 2:
            headers["Authorization"] = f"Bearer {self.settings.supabase_anon_key}"
        if prefer:
            headers["Prefer"] = prefer
        return headers

    async def _sb_request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: Any = None,
        prefer: str | None = None,
        bearer_jwt: str | None = None,
    ) -> Any:
        url = f"{self.settings.supabase_url}/rest/v1/{path.lstrip('/')}"
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.request(
                method,
                url,
                params=params,
                json=json_body,
                headers=self._sb_headers(prefer=prefer, bearer_jwt=bearer_jwt),
            )
        if resp.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Supabase error ({resp.status_code}): {resp.text}",
            )
        if not resp.text:
            return None
        return resp.json()

    # -------------------------------------------------------------------------
    # FORMATTING & STATUS HYDRATION
    # -------------------------------------------------------------------------
    def _hydrate_room(self, raw_room: dict[str, Any], faculty_map: dict[str, dict[str, Any]]) -> RoomOut:
        fac = faculty_map.get(raw_room["faculty_id"], {
            "id": raw_room["faculty_id"],
            "slug": "unknown",
            "name": "Fakultas",
            "short_name": "Fakultas",
        })
        ev = evaluate_room_state(
            capacity=raw_room["capacity"],
            opening_hours=raw_room.get("opening_hours"),
            is_temporarily_closed=bool(raw_room.get("is_temporarily_closed", False)),
            is_paired=bool(raw_room.get("is_paired", False)),
            last_occupancy_count=raw_room.get("last_occupancy_count"),
            last_captured_at=raw_room.get("last_captured_at"),
            freshness_ttl_minutes=self.settings.freshness_ttl_minutes,
            ignore_opening_hours=self.settings.ignore_opening_hours,
        )
        captured_dt = parse_iso_dt(raw_room.get("last_captured_at"))
        return RoomOut(
            id=str(raw_room["id"]),
            name=raw_room["name"],
            faculty_id=str(raw_room["faculty_id"]),
            faculty_slug=fac["slug"],
            faculty_name=fac["name"],
            faculty_short_name=fac["short_name"],
            building_location=raw_room["building_location"],
            capacity=int(raw_room["capacity"]),
            status=ev.status,  # type: ignore[arg-type]
            occupancy_count=ev.occupancy_count,
            occupancy_pct=ev.occupancy_pct,
            connection_status=ev.connection_status,  # type: ignore[arg-type]
            connection_label=ev.connection_label,
            is_paired=bool(raw_room.get("is_paired", False)),
            agent_instance_id=raw_room.get("agent_instance_id"),
            agent_version=raw_room.get("agent_version"),
            camera_health=raw_room.get("camera_health") or "unknown",
            last_occupancy_count=raw_room.get("last_occupancy_count"),
            last_captured_at=captured_dt,
            minutes_since_update=ev.minutes_since_update,
            today_hours_label=ev.today_hours_label,
            opening_hours=raw_room.get("opening_hours") or {},
            is_temporarily_closed=bool(raw_room.get("is_temporarily_closed", False)),
            allowed_roles=list(raw_room.get("allowed_roles") or []),
            access_method=raw_room.get("access_method") or "Tap KTM di gerbang pintu masuk",
            access_note=raw_room.get("access_note"),
            facilities=list(raw_room.get("facilities") or []),
            photo_urls=list(raw_room.get("photo_urls") or [])[:3],
            publication_status=raw_room.get("publication_status") or "published",  # type: ignore[arg-type]
        )

    # -------------------------------------------------------------------------
    # FACULTIES & PUBLIC ROOMS
    # -------------------------------------------------------------------------
    async def list_faculties(self) -> list[FacultyOut]:
        if self.settings.has_supabase:
            rows = await self._sb_request(
                "GET",
                "faculties",
                params={"select": "id,slug,name,short_name", "order": "short_name.asc"},
            )
        else:
            rows = self._mem["faculties"]

        return [
            FacultyOut(
                id=str(r["id"]),
                slug=r["slug"],
                name=r["name"],
                short_name=r["short_name"],
                require_campus_login=bool(r.get("require_campus_login", False)),
            )
            for r in rows
        ]

    async def _faculty_map(self) -> dict[str, dict[str, Any]]:
        facs = await self.list_faculties()
        return {f.id: f.model_dump() for f in facs}

    async def list_rooms(
        self,
        *,
        faculty_slug: str | None = None,
        status_filter: str | None = None,
        search: str | None = None,
        include_unpublished: bool = False,
        bearer_jwt: str | None = None,
    ) -> RoomsListResponse:
        fac_map = await self._faculty_map()

        if self.settings.has_supabase:
            raw_rooms = await self._sb_request(
                "GET",
                "rooms",
                params={"select": "*", "order": "name.asc"},
                bearer_jwt=bearer_jwt,
            )
        else:
            raw_rooms = copy.deepcopy(self._mem["rooms"])

        hydrated = [self._hydrate_room(r, fac_map) for r in raw_rooms]

        if not include_unpublished:
            hydrated = [r for r in hydrated if r.publication_status == "published"]

        if faculty_slug and faculty_slug.lower() != "semua":
            hydrated = [r for r in hydrated if r.faculty_slug.lower() == faculty_slug.lower()]

        if status_filter:
            hydrated = [r for r in hydrated if r.status.lower() == status_filter.lower()]

        if search:
            q = search.strip().lower()
            hydrated = [
                r
                for r in hydrated
                if q in r.name.lower()
                or q in r.building_location.lower()
                or q in r.faculty_short_name.lower()
                or q in r.faculty_name.lower()
            ]

        summary = {
            "sepi_atau_kosong": sum(1 for r in hydrated if r.status in ("Kosong", "Sepi")),
            "ramai_atau_penuh": sum(1 for r in hydrated if r.status in ("Ramai", "Penuh")),
            "tutup_atau_tanpa_data": sum(
                1 for r in hydrated if r.status in ("Tutup", "Tidak Ada Data Terkini")
            ),
        }
        return RoomsListResponse(
            total_rooms=len(hydrated),
            summary=summary,
            rooms=hydrated,
        )

    async def get_room(
        self,
        room_id: str,
        *,
        include_unpublished: bool = False,
        bearer_jwt: str | None = None,
    ) -> RoomOut:
        fac_map = await self._faculty_map()
        if self.settings.has_supabase:
            rows = await self._sb_request(
                "GET",
                "rooms",
                params={"select": "*", "id": f"eq.{room_id}", "limit": "1"},
                bearer_jwt=bearer_jwt,
            )
            raw = rows[0] if rows else None
        else:
            raw = next((r for r in self._mem["rooms"] if str(r["id"]) == room_id), None)

        if not raw:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Ruang dengan ID '{room_id}' tidak ditemukan.",
            )
        hydrated = self._hydrate_room(raw, fac_map)
        if not include_unpublished and hydrated.publication_status != "published":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Ruang dengan ID '{room_id}' tidak ditemukan.",
            )
        return hydrated

    # -------------------------------------------------------------------------
    # EDGE AGENT AUTHENTICATION (Faculty API Key -> SHA-256)
    # -------------------------------------------------------------------------
    async def verify_faculty_api_key(self, raw_api_key: str | None) -> FacultyOut:
        if not raw_api_key or not raw_api_key.strip():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Header X-API-Key wajib diisi dengan Kunci API Fakultas.",
            )

        digest = sha256_hex(raw_api_key)
        now_iso = datetime.now(timezone.utc).isoformat()

        if self.settings.has_supabase:
            fac_info = await self._sb_request(
                "POST",
                "rpc/rpc_verify_faculty_key",
                json_body={"p_key_hash": digest},
            )
            if not fac_info:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Kunci API Fakultas tidak valid atau sudah dicabut (revoked).",
                )
            campus_name = str(fac_info.get("campus_name") or "").strip()
            if not campus_name:
                try:
                    fac_rows = await self._sb_request(
                        "GET",
                        "faculties",
                        params={
                            "select": "id,campuses(name)",
                            "id": f"eq.{fac_info['id']}",
                        },
                    )
                    if isinstance(fac_rows, list) and fac_rows:
                        c_obj = fac_rows[0].get("campuses")
                        if isinstance(c_obj, dict) and c_obj.get("name"):
                            campus_name = str(c_obj["name"]).strip()
                        elif isinstance(c_obj, list) and c_obj and c_obj[0].get("name"):
                            campus_name = str(c_obj[0]["name"]).strip()
                except Exception:
                    pass
            return FacultyOut(
                id=str(fac_info["id"]),
                slug=fac_info["slug"],
                name=fac_info["name"],
                short_name=fac_info["short_name"],
                campus_name=campus_name or "Universitas Indonesia",
            )

        # In-memory verification
        key_row = next(
            (k for k in self._mem["api_keys"] if k["key_hash"] == digest and k["is_active"]),
            None,
        )
        if not key_row:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Kunci API Fakultas tidak valid atau sudah dicabut (revoked).",
            )
        key_row["last_used_at"] = datetime.now(timezone.utc)
        fac = next((f for f in self._mem["faculties"] if f["id"] == key_row["faculty_id"]), None)
        if not fac:
            raise HTTPException(status_code=401, detail="Fakultas tidak ditemukan.")
        return FacultyOut(
            id=str(fac["id"]),
            slug=fac["slug"],
            name=fac["name"],
            short_name=fac["short_name"],
        )

    async def get_agent_faculty_rooms(
        self,
        faculty: FacultyOut,
        *,
        raw_api_key: str | None = None,
    ) -> AgentFacultyRoomsResponse:
        if self.settings.has_supabase and raw_api_key:
            fac_map = await self._faculty_map()
            raw_rows = await self._sb_request(
                "POST",
                "rpc/rpc_agent_list_rooms",
                json_body={"p_key_hash": sha256_hex(raw_api_key)},
            )
            rooms = [
                self._hydrate_room(r, fac_map)
                for r in (raw_rows if isinstance(raw_rows, list) else [])
            ]
        else:
            all_for_faculty = await self.list_rooms(
                faculty_slug=faculty.slug,
                include_unpublished=True,
            )
            rooms = all_for_faculty.rooms

        return AgentFacultyRoomsResponse(
            faculty=faculty,
            unconnected_count=sum(1 for r in rooms if r.connection_status == "belum_terhubung"),
            connected_count=sum(
                1 for r in rooms if r.connection_status in ("terhubung", "tidur_terjadwal")
            ),
            disconnected_count=sum(1 for r in rooms if r.connection_status == "terputus"),
            draft_count=sum(1 for r in rooms if r.publication_status == "draft"),
            configured_count=sum(1 for r in rooms if r.publication_status == "configured"),
            published_count=sum(1 for r in rooms if r.publication_status == "published"),
            rooms=rooms,
        )

    async def agent_configure_room(
        self,
        faculty: FacultyOut,
        room_id: str,
        payload: AgentConfigureRoomRequest,
        *,
        raw_api_key: str | None = None,
    ) -> AgentConfigureRoomResponse:
        if self.settings.has_supabase and raw_api_key:
            result = await self._sb_request(
                "POST",
                "rpc/rpc_agent_mark_room_configured",
                json_body={
                    "p_key_hash": sha256_hex(raw_api_key),
                    "p_room_id": room_id,
                    "p_agent_instance_id": payload.agent_instance_id,
                    "p_agent_version": payload.agent_version,
                },
            )
            pub_status = result.get("publication_status") or "configured"
            prev_status = result.get("previous_status") or "draft"
            return AgentConfigureRoomResponse(
                room_id=str(result["room_id"]),
                room_name=str(result["room_name"]),
                previous_status=prev_status,  # type: ignore[arg-type]
                publication_status=pub_status,  # type: ignore[arg-type]
                is_paired=bool(result.get("is_paired", True)),
                should_prompt_publish=(pub_status == "configured"),
            )

        raw_room = next(
            (r for r in self._mem["rooms"] if str(r["id"]) == room_id),
            None,
        )
        if not raw_room:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Ruang '{room_id}' tidak ditemukan.",
            )
        if str(raw_room["faculty_id"]) != faculty.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Kunci API {faculty.short_name} tidak memiliki izin memasangkan ruang milik fakultas lain.",
            )

        prev_status = raw_room.get("publication_status") or "published"
        next_status = "configured" if prev_status == "draft" else prev_status
        raw_room["is_paired"] = True
        raw_room["publication_status"] = next_status
        raw_room["agent_version"] = payload.agent_version
        if payload.agent_instance_id:
            raw_room["agent_instance_id"] = payload.agent_instance_id

        return AgentConfigureRoomResponse(
            room_id=str(raw_room["id"]),
            room_name=str(raw_room["name"]),
            previous_status=prev_status,  # type: ignore[arg-type]
            publication_status=next_status,  # type: ignore[arg-type]
            is_paired=True,
            should_prompt_publish=(next_status == "configured"),
        )

    async def agent_publish_room(
        self,
        faculty: FacultyOut,
        room_id: str,
        *,
        raw_api_key: str | None = None,
    ) -> AgentPublishRoomResponse:
        if self.settings.has_supabase and raw_api_key:
            result = await self._sb_request(
                "POST",
                "rpc/rpc_agent_publish_room",
                json_body={
                    "p_key_hash": sha256_hex(raw_api_key),
                    "p_room_id": room_id,
                },
            )
            return AgentPublishRoomResponse(
                room_id=str(result["room_id"]),
                room_name=str(result["room_name"]),
                previous_status=result.get("previous_status") or "configured",  # type: ignore[arg-type]
                publication_status=result.get("publication_status") or "published",  # type: ignore[arg-type]
            )

        raw_room = next(
            (r for r in self._mem["rooms"] if str(r["id"]) == room_id),
            None,
        )
        if not raw_room:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Ruang '{room_id}' tidak ditemukan.",
            )
        if str(raw_room["faculty_id"]) != faculty.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Kunci API {faculty.short_name} tidak memiliki izin mempublikasikan ruang milik fakultas lain.",
            )

        prev_status = raw_room.get("publication_status") or "published"
        if prev_status == "draft":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Ruangan masih berstatus Draft dan belum dikonfigurasi kamera.",
            )

        raw_room["publication_status"] = "published"
        return AgentPublishRoomResponse(
            room_id=str(raw_room["id"]),
            room_name=str(raw_room["name"]),
            previous_status=prev_status,  # type: ignore[arg-type]
            publication_status="published",
        )

    # -------------------------------------------------------------------------
    # OCCUPANCY INGEST (POST /api/v1/occupancy)
    # -------------------------------------------------------------------------
    async def ingest_occupancy(
        self,
        faculty: FacultyOut,
        payload: OccupancyIngestRequest,
        raw_api_key: str | None = None,
    ) -> OccupancyIngestResponse:
        # 1. Fetch raw room
        if self.settings.has_supabase:
            rows = await self._sb_request(
                "GET",
                "rooms",
                params={"select": "*", "id": f"eq.{payload.room_id}", "limit": "1"},
            )
            raw_room = rows[0] if rows else None
        else:
            raw_room = next(
                (r for r in self._mem["rooms"] if str(r["id"]) == payload.room_id),
                None,
            )

        if not raw_room:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Ruang '{payload.room_id}' tidak ditemukan.",
            )

        # 2. Enforce strict faculty ownership boundary
        if str(raw_room["faculty_id"]) != faculty.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Kunci API {faculty.short_name} tidak memiliki izin mengirim data "
                    "ke ruangan milik fakultas/unit lain."
                ),
            )

        # 3. Plausibility bound check (0 <= count <= 3 * capacity -> HTTP 422)
        capacity = int(raw_room["capacity"])
        max_plausible = 3 * capacity
        if payload.occupancy_count < 0 or payload.occupancy_count > max_plausible:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Nilai occupancy_count ({payload.occupancy_count}) melebihi batas wajar "
                    f"(maksimum 3x kapasitas ruang = {max_plausible} orang)."
                ),
            )

        # 4. Per-room rate limit protection (default 3s so 5s Live Demo Mode runs smoothly)
        now_mono = time.monotonic()
        min_interval = self.settings.min_ingest_interval_seconds
        last_mono = self._last_ingest_monotonic.get(payload.room_id)
        if min_interval > 0 and last_mono is not None and (now_mono - last_mono) < min_interval:
            wait_sec = round(min_interval - (now_mono - last_mono), 1)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Terlalu cepat mengirim data untuk ruang ini. Tunggu {wait_sec} detik.",
            )
        self._last_ingest_monotonic[payload.room_id] = now_mono

        received_at = datetime.now(timezone.utc)
        captured_at = parse_iso_dt(payload.captured_at) or received_at

        # 5. Optional Median-3 smoothing if enabled on the room
        effective_count = payload.occupancy_count
        if raw_room.get("smoothing_enabled"):
            recent_raw = await self._get_recent_raw_counts(payload.room_id, limit=2)
            window = recent_raw + [payload.occupancy_count]
            effective_count = int(round(statistics.median(window)))

        # 6. Persist numerical reading + update room live state
        if self.settings.has_supabase and raw_api_key:
            updated_room = await self._sb_request(
                "POST",
                "rpc/rpc_agent_ingest_occupancy",
                json_body={
                    "p_key_hash": sha256_hex(raw_api_key),
                    "p_room_id": payload.room_id,
                    "p_raw_count": payload.occupancy_count,
                    "p_effective_count": effective_count,
                    "p_captured_at": captured_at.isoformat(),
                    "p_agent_version": payload.agent_version,
                    "p_agent_instance_id": payload.agent_instance_id,
                    "p_camera_health": payload.camera_health,
                    "p_source": payload.source,
                },
            )
        elif self.settings.has_supabase:
            await self._sb_request(
                "POST",
                "occupancy_readings",
                json_body={
                    "room_id": payload.room_id,
                    "faculty_id": faculty.id,
                    "raw_count": payload.occupancy_count,
                    "effective_count": effective_count,
                    "captured_at": captured_at.isoformat(),
                    "received_at": received_at.isoformat(),
                    "agent_instance_id": payload.agent_instance_id,
                    "agent_version": payload.agent_version,
                    "camera_health": payload.camera_health,
                    "source": payload.source,
                },
            )
            update_fields: dict[str, Any] = {
                "is_paired": True,
                "last_occupancy_count": effective_count,
                "last_captured_at": captured_at.isoformat(),
                "agent_version": payload.agent_version,
                "camera_health": payload.camera_health,
            }
            if payload.agent_instance_id:
                update_fields["agent_instance_id"] = payload.agent_instance_id

            updated_rows = await self._sb_request(
                "PATCH",
                "rooms",
                params={"id": f"eq.{payload.room_id}"},
                json_body=update_fields,
                prefer="return=representation",
            )
            updated_room = updated_rows[0]
        else:
            self._mem["readings"].append(
                {
                    "room_id": payload.room_id,
                    "faculty_id": faculty.id,
                    "raw_count": payload.occupancy_count,
                    "effective_count": effective_count,
                    "captured_at": captured_at,
                    "received_at": received_at,
                }
            )
            raw_room["is_paired"] = True
            raw_room["last_occupancy_count"] = effective_count
            raw_room["last_captured_at"] = captured_at
            raw_room["agent_version"] = payload.agent_version
            raw_room["camera_health"] = payload.camera_health
            if payload.agent_instance_id:
                raw_room["agent_instance_id"] = payload.agent_instance_id
            updated_room = raw_room

        ev = evaluate_room_state(
            capacity=capacity,
            opening_hours=updated_room.get("opening_hours"),
            is_temporarily_closed=bool(updated_room.get("is_temporarily_closed", False)),
            is_paired=True,
            last_occupancy_count=effective_count,
            last_captured_at=captured_at,
            freshness_ttl_minutes=self.settings.freshness_ttl_minutes,
            now_utc=received_at,
            ignore_opening_hours=self.settings.ignore_opening_hours,
        )

        return OccupancyIngestResponse(
            room_id=str(updated_room["id"]),
            room_name=updated_room["name"],
            faculty_short_name=faculty.short_name,
            capacity=capacity,
            raw_count=payload.occupancy_count,
            effective_count=effective_count,
            occupancy_pct=ev.occupancy_pct,
            computed_status=ev.status,  # type: ignore[arg-type]
            connection_status=ev.connection_status,  # type: ignore[arg-type]
            received_at=received_at,
        )

    async def _get_recent_raw_counts(self, room_id: str, limit: int = 2) -> list[int]:
        if self.settings.has_supabase:
            rows = await self._sb_request(
                "GET",
                "occupancy_readings",
                params={
                    "select": "raw_count",
                    "room_id": f"eq.{room_id}",
                    "order": "captured_at.desc",
                    "limit": str(limit),
                },
            )
            return [int(r["raw_count"]) for r in reversed(rows)]
        matching = [r["raw_count"] for r in self._mem["readings"] if r["room_id"] == room_id]
        return matching[-limit:]

    # -------------------------------------------------------------------------
    # STUDENT CONDITION REPORTS
    # -------------------------------------------------------------------------
    async def create_report(self, payload: CreateReportRequest) -> ReportOut:
        room = await self.get_room(payload.room_id)
        now = datetime.now(timezone.utc)

        if self.settings.has_supabase:
            created = await self._sb_request(
                "POST",
                "room_reports",
                json_body={
                    "room_id": room.id,
                    "faculty_id": room.faculty_id,
                    "reporter_email": payload.reporter_email,
                    "category": payload.category,
                    "note": payload.note,
                    "status": "baru",
                },
                prefer="return=representation",
            )
            row = created[0]
            created_dt = parse_iso_dt(row["created_at"]) or now
            report_id = str(row["id"])
        else:
            report_id = str(uuid.uuid4())
            created_dt = now
            self._mem["reports"].append(
                {
                    "id": report_id,
                    "room_id": room.id,
                    "faculty_id": room.faculty_id,
                    "reporter_email": payload.reporter_email,
                    "category": payload.category,
                    "note": payload.note,
                    "status": "baru",
                    "admin_note": None,
                    "created_at": created_dt,
                }
            )

        return ReportOut(
            id=report_id,
            room_id=room.id,
            room_name=room.name,
            faculty_id=room.faculty_id,
            faculty_short_name=room.faculty_short_name,
            category=payload.category,
            note=payload.note,
            reporter_email=payload.reporter_email,
            status="baru",
            admin_note=None,
            created_at=created_dt,
        )

    # -------------------------------------------------------------------------
    # FACULTY ADMIN VERIFICATION & GOVERNANCE
    # -------------------------------------------------------------------------
    async def verify_faculty_admin(
        self,
        bearer_token: str | None,
        demo_faculty_slug: str = "fasilkom",
    ) -> FacultyOut:
        if not bearer_token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token autentikasi Admin Fakultas (Bearer JWT) diperlukan.",
            )

        # 1. Support Demo Admin Secret for Swagger /docs & Judge evaluation
        if self.settings.admin_demo_secret and bearer_token == self.settings.admin_demo_secret:
            facs = await self.list_faculties()
            target = next((f for f in facs if f.slug == demo_faculty_slug.lower()), None)
            if not target:
                target = facs[0]
            return target

        # 2. Verify real Supabase Auth JWT
        if not self.settings.has_supabase:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token Admin tidak valid (gunakan ADMIN_DEMO_SECRET saat mode demo lokal).",
            )

        auth_url = f"{self.settings.supabase_url}/auth/v1/user"
        apikey = self.settings.supabase_anon_key or self.settings.supabase_service_role_key
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                auth_url,
                headers={"apikey": apikey, "Authorization": f"Bearer {bearer_token}"},
            )
        if resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sesi login Supabase Admin tidak valid atau telah kedaluwarsa.",
            )

        user_data = resp.json()
        email = (user_data.get("email") or "").lower()
        uid = user_data.get("id")

        admin_rows = await self._sb_request(
            "GET",
            "admin_users",
            params={"select": "id,faculty_id,email,auth_user_id"},
            bearer_jwt=bearer_token,
        )
        matched = next(
            (
                a
                for a in admin_rows
                if (uid and a.get("auth_user_id") == uid)
                or (email and (a.get("email") or "").lower() == email)
            ),
            None,
        )
        if not matched:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Akun ini tidak terdaftar sebagai Admin Fakultas di SELAT.",
            )

        facs = await self.list_faculties()
        fac = next((f for f in facs if f.id == str(matched["faculty_id"])), None)
        if not fac:
            raise HTTPException(status_code=403, detail="Data fakultas admin tidak ditemukan.")
        return fac

    async def admin_list_rooms(
        self,
        faculty: FacultyOut,
        *,
        bearer_jwt: str | None = None,
    ) -> RoomsListResponse:
        return await self.list_rooms(
            faculty_slug=faculty.slug,
            include_unpublished=True,
            bearer_jwt=bearer_jwt,
        )

    async def admin_create_room(
        self,
        faculty: FacultyOut,
        payload: AdminCreateRoomRequest,
        *,
        bearer_jwt: str | None = None,
    ) -> RoomOut:
        body = {
            "campus_id": UI_CAMPUS_ID,
            "faculty_id": faculty.id,
            "name": payload.name.strip(),
            "building_location": payload.building_location.strip(),
            "capacity": payload.capacity,
            "opening_hours": payload.opening_hours,
            "is_temporarily_closed": payload.is_temporarily_closed,
            "allowed_roles": payload.allowed_roles,
            "access_method": payload.access_method,
            "access_note": payload.access_note,
            "facilities": payload.facilities,
            "photo_urls": payload.photo_urls,
            "publication_status": payload.publication_status,
            "smoothing_enabled": payload.smoothing_enabled,
            "is_paired": False,
            "camera_health": "unknown",
            "created_via": "admin_web",
        }
        fac_map = await self._faculty_map()
        if self.settings.has_supabase:
            rows = await self._sb_request(
                "POST",
                "rooms",
                json_body=body,
                prefer="return=representation",
                bearer_jwt=bearer_jwt,
            )
            return self._hydrate_room(rows[0], fac_map)

        mem_row = {
            "id": str(uuid.uuid4()),
            **body,
            "agent_instance_id": None,
            "agent_version": None,
            "last_occupancy_count": None,
            "last_captured_at": None,
        }
        self._mem["rooms"].append(mem_row)
        return self._hydrate_room(mem_row, fac_map)

    async def admin_update_room(
        self,
        faculty: FacultyOut,
        room_id: str,
        payload: AdminUpdateRoomRequest,
        *,
        bearer_jwt: str | None = None,
    ) -> RoomOut:
        existing = await self.get_room(
            room_id, include_unpublished=True, bearer_jwt=bearer_jwt
        )
        if existing.faculty_id != faculty.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin hanya dapat mengubah ruangan di fakultasnya sendiri.",
            )

        updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items()}
        fac_map = await self._faculty_map()

        if self.settings.has_supabase:
            rows = await self._sb_request(
                "PATCH",
                "rooms",
                params={"id": f"eq.{room_id}"},
                json_body=updates,
                prefer="return=representation",
                bearer_jwt=bearer_jwt,
            )
            return self._hydrate_room(rows[0], fac_map)

        raw = next(r for r in self._mem["rooms"] if str(r["id"]) == room_id)
        raw.update(updates)
        return self._hydrate_room(raw, fac_map)

    async def admin_delete_room(
        self,
        faculty: FacultyOut,
        room_id: str,
        *,
        bearer_jwt: str | None = None,
    ) -> None:
        existing = await self.get_room(
            room_id, include_unpublished=True, bearer_jwt=bearer_jwt
        )
        if existing.faculty_id != faculty.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin hanya dapat menghapus ruangan di fakultasnya sendiri.",
            )
        if self.settings.has_supabase:
            await self._sb_request(
                "DELETE",
                "rooms",
                params={"id": f"eq.{room_id}"},
                bearer_jwt=bearer_jwt,
            )
        else:
            self._mem["rooms"] = [r for r in self._mem["rooms"] if str(r["id"]) != room_id]

    async def admin_list_api_keys(
        self,
        faculty: FacultyOut,
        *,
        bearer_jwt: str | None = None,
    ) -> list[FacultyApiKeyMaskedOut]:
        if self.settings.has_supabase:
            rows = await self._sb_request(
                "GET",
                "faculty_api_keys",
                params={
                    "select": "id,faculty_id,label,key_masked,is_active,created_at,last_used_at",
                    "faculty_id": f"eq.{faculty.id}",
                    "order": "created_at.desc",
                },
                bearer_jwt=bearer_jwt,
            )
        else:
            rows = [k for k in self._mem["api_keys"] if k["faculty_id"] == faculty.id]

        return [
            FacultyApiKeyMaskedOut(
                id=str(r["id"]),
                faculty_id=str(r["faculty_id"]),
                label=r["label"],
                key_masked=r["key_masked"],
                is_active=bool(r["is_active"]),
                created_at=parse_iso_dt(r["created_at"]) or datetime.now(timezone.utc),
                last_used_at=parse_iso_dt(r.get("last_used_at")),
            )
            for r in rows
        ]

    async def admin_rotate_api_key(
        self,
        faculty: FacultyOut,
        *,
        label: str = "Kunci Utama Edge Agent",
        revoke_previous: bool = True,
        bearer_jwt: str | None = None,
    ) -> FacultyApiKeyCreatedOut:
        plaintext, digest, masked = generate_faculty_api_key(faculty.slug)
        now = datetime.now(timezone.utc)

        if self.settings.has_supabase:
            if revoke_previous:
                await self._sb_request(
                    "PATCH",
                    "faculty_api_keys",
                    params={"faculty_id": f"eq.{faculty.id}", "is_active": "eq.true"},
                    json_body={"is_active": False, "revoked_at": now.isoformat()},
                    bearer_jwt=bearer_jwt,
                )
            rows = await self._sb_request(
                "POST",
                "faculty_api_keys",
                json_body={
                    "faculty_id": faculty.id,
                    "label": label,
                    "key_hash": digest,
                    "key_masked": masked,
                    "is_active": True,
                },
                prefer="return=representation",
                bearer_jwt=bearer_jwt,
            )
            created_id = str(rows[0]["id"])
            created_at = parse_iso_dt(rows[0]["created_at"]) or now
        else:
            if revoke_previous:
                for k in self._mem["api_keys"]:
                    if k["faculty_id"] == faculty.id and k["is_active"]:
                        k["is_active"] = False
                        k["revoked_at"] = now
            created_id = str(uuid.uuid4())
            created_at = now
            self._mem["api_keys"].append(
                {
                    "id": created_id,
                    "faculty_id": faculty.id,
                    "label": label,
                    "key_hash": digest,
                    "key_masked": masked,
                    "is_active": True,
                    "created_at": created_at,
                    "revoked_at": None,
                    "last_used_at": None,
                }
            )

        return FacultyApiKeyCreatedOut(
            id=created_id,
            faculty_id=faculty.id,
            faculty_short_name=faculty.short_name,
            label=label,
            plaintext_key=plaintext,
            key_masked=masked,
            created_at=created_at,
        )

    async def admin_list_reports(
        self,
        faculty: FacultyOut,
        *,
        bearer_jwt: str | None = None,
    ) -> list[ReportOut]:
        rooms_resp = await self.list_rooms(
            faculty_slug=faculty.slug,
            include_unpublished=True,
            bearer_jwt=bearer_jwt,
        )
        room_names = {r.id: r.name for r in rooms_resp.rooms}

        if self.settings.has_supabase:
            rows = await self._sb_request(
                "GET",
                "room_reports",
                params={
                    "select": "*",
                    "faculty_id": f"eq.{faculty.id}",
                    "order": "created_at.desc",
                },
                bearer_jwt=bearer_jwt,
            )
        else:
            rows = [r for r in self._mem["reports"] if r["faculty_id"] == faculty.id]

        return [
            ReportOut(
                id=str(r["id"]),
                room_id=str(r["room_id"]),
                room_name=room_names.get(str(r["room_id"]), "Ruang"),
                faculty_id=faculty.id,
                faculty_short_name=faculty.short_name,
                category=r["category"],
                note=r.get("note"),
                reporter_email=r.get("reporter_email"),
                status=r["status"],
                admin_note=r.get("admin_note"),
                created_at=parse_iso_dt(r["created_at"]) or datetime.now(timezone.utc),
            )
            for r in rows
        ]

    async def admin_update_report(
        self,
        faculty: FacultyOut,
        report_id: str,
        payload: UpdateReportStatusRequest,
        *,
        bearer_jwt: str | None = None,
    ) -> ReportOut:
        if self.settings.has_supabase:
            existing_rows = await self._sb_request(
                "GET",
                "room_reports",
                params={"select": "*", "id": f"eq.{report_id}", "limit": "1"},
                bearer_jwt=bearer_jwt,
            )
            if not existing_rows:
                raise HTTPException(status_code=404, detail="Laporan tidak ditemukan.")
            if str(existing_rows[0]["faculty_id"]) != faculty.id:
                raise HTTPException(status_code=403, detail="Laporan ini milik fakultas lain.")

            updated = await self._sb_request(
                "PATCH",
                "room_reports",
                params={"id": f"eq.{report_id}"},
                json_body={"status": payload.status, "admin_note": payload.admin_note},
                prefer="return=representation",
                bearer_jwt=bearer_jwt,
            )
            row = updated[0]
        else:
            row = next((r for r in self._mem["reports"] if str(r["id"]) == report_id), None)
            if not row:
                raise HTTPException(status_code=404, detail="Laporan tidak ditemukan.")
            if row["faculty_id"] != faculty.id:
                raise HTTPException(status_code=403, detail="Laporan ini milik fakultas lain.")
            row["status"] = payload.status
            row["admin_note"] = payload.admin_note

        room = await self.get_room(
            str(row["room_id"]),
            include_unpublished=True,
            bearer_jwt=bearer_jwt,
        )
        return ReportOut(
            id=str(row["id"]),
            room_id=room.id,
            room_name=room.name,
            faculty_id=faculty.id,
            faculty_short_name=faculty.short_name,
            category=row["category"],
            note=row.get("note"),
            reporter_email=row.get("reporter_email"),
            status=row["status"],
            admin_note=row.get("admin_note"),
            created_at=parse_iso_dt(row["created_at"]) or datetime.now(timezone.utc),
        )

    async def admin_update_privacy(
        self,
        faculty: FacultyOut,
        payload: AdminPrivacyUpdateRequest,
        *,
        bearer_jwt: str | None = None,
    ) -> AdminPrivacyOut:
        if self.settings.has_supabase:
            updated = await self._sb_request(
                "PATCH",
                "faculties",
                params={"id": f"eq.{faculty.id}"},
                json_body={"require_campus_login": payload.require_campus_login},
                prefer="return=representation",
                bearer_jwt=bearer_jwt,
            )
            if not updated:
                raise HTTPException(
                    status_code=404,
                    detail="Fakultas tidak ditemukan atau tidak memiliki izin ubah privasi.",
                )
            return AdminPrivacyOut(
                faculty_id=faculty.id,
                require_campus_login=bool(updated[0].get("require_campus_login", payload.require_campus_login)),
            )

        mem_fac = next((f for f in self._mem["faculties"] if str(f["id"]) == faculty.id), None)
        if not mem_fac:
            raise HTTPException(status_code=404, detail="Fakultas tidak ditemukan.")
        mem_fac["require_campus_login"] = payload.require_campus_login
        return AdminPrivacyOut(
            faculty_id=faculty.id,
            require_campus_login=payload.require_campus_login,
        )
