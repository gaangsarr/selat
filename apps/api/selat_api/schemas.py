"""Pydantic v2 OpenAPI 3.1 contracts for SELAT API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

RoomStatusLiteral = Literal[
    "Tutup",
    "Tidak Ada Data Terkini",
    "Kosong",
    "Sepi",
    "Ramai",
    "Penuh",
]

ConnectionStatusLiteral = Literal[
    "belum_terhubung",
    "terhubung",
    "tidur_terjadwal",
    "terputus",
]

CameraHealthLiteral = Literal["ok", "degraded", "error", "unknown"]

ReportCategoryLiteral = Literal[
    "Jumlah orang berbeda jauh",
    "Ruang tutup padahal tertulis buka",
    "Fasilitas tidak berfungsi",
    "Lainnya",
]

ReportStatusLiteral = Literal["baru", "diproses", "selesai"]

PublicationStatusLiteral = Literal["draft", "configured", "published"]
AdminPublicationStatusLiteral = Literal["draft", "published"]


class FacultyOut(BaseModel):
    id: str
    slug: str
    name: str
    short_name: str
    campus_name: str = "Universitas Indonesia"
    require_campus_login: bool = False


class AdminPrivacyUpdateRequest(BaseModel):
    require_campus_login: bool


class AdminPrivacyOut(BaseModel):
    faculty_id: str
    require_campus_login: bool


class RoomOut(BaseModel):
    id: str
    name: str
    faculty_id: str
    faculty_slug: str
    faculty_name: str
    faculty_short_name: str
    building_location: str
    capacity: int
    status: RoomStatusLiteral
    occupancy_count: int | None = Field(
        default=None,
        description="Jumlah orang terkini (bernilai null bila Tutup atau Tidak Ada Data Terkini).",
    )
    occupancy_pct: int | None = Field(
        default=None,
        description="Persentase keterisian 0-100 (bernilai null bila Tutup atau Tidak Ada Data Terkini).",
    )
    connection_status: ConnectionStatusLiteral
    connection_label: str
    is_paired: bool
    agent_instance_id: str | None = None
    agent_version: str | None = None
    camera_health: CameraHealthLiteral = "unknown"
    last_occupancy_count: int | None = Field(
        default=None,
        description="Angka deteksi mentah terakhir dari Edge Agent (tetap terisi walau di luar jam buka).",
    )
    last_captured_at: datetime | None = None
    minutes_since_update: int | None = None
    today_hours_label: str | None = None
    opening_hours: dict[str, Any]
    is_temporarily_closed: bool
    allowed_roles: list[str]
    access_method: str
    access_note: str | None = None
    facilities: list[str]
    photo_urls: list[str] = Field(
        default_factory=list,
        max_length=3,
        description="Daftar URL foto referensi ruangan opsional (maks. 3 foto).",
    )
    publication_status: PublicationStatusLiteral = Field(
        default="published",
        description="Siklus publikasi ruang: draft (baru dibuat), configured (otomatis setelah pairing), atau published (tayang di portal mahasiswa).",
    )


class RoomsListResponse(BaseModel):
    campus_name: str = "Universitas Indonesia"
    total_rooms: int
    summary: dict[str, int] = Field(
        description="Ringkasan jumlah ruang: sepi_atau_kosong, ramai_atau_penuh, tutup_atau_tanpa_data."
    )
    rooms: list[RoomOut]


# -----------------------------------------------------------------------------
# EDGE AGENT CONTRACTS (Authenticated via X-API-Key = Faculty API Key)
# -----------------------------------------------------------------------------
class AgentFacultyRoomsResponse(BaseModel):
    faculty: FacultyOut
    unconnected_count: int
    connected_count: int
    disconnected_count: int
    draft_count: int = 0
    configured_count: int = 0
    published_count: int = 0
    rooms: list[RoomOut]


class AgentConfigureRoomRequest(BaseModel):
    agent_instance_id: str | None = Field(default=None, examples=["PC-FASILKOM-01"])
    agent_version: str = Field(default="1.1.1", examples=["1.1.1"])


class AgentConfigureRoomResponse(BaseModel):
    room_id: str
    room_name: str
    previous_status: PublicationStatusLiteral
    publication_status: PublicationStatusLiteral
    is_paired: bool
    should_prompt_publish: bool


class AgentPublishRoomResponse(BaseModel):
    room_id: str
    room_name: str
    previous_status: PublicationStatusLiteral
    publication_status: PublicationStatusLiteral


class OccupancyIngestRequest(BaseModel):
    room_id: str = Field(
        ...,
        description="UUID ruang milik fakultas yang terasosiasi dengan X-API-Key.",
        examples=["55555555-5555-4555-8555-555555555503"],
    )
    occupancy_count: int = Field(
        ...,
        ge=0,
        description="Jumlah kepala/orang terdeteksi oleh model YOLO26n ONNX lokal.",
        examples=[14],
    )
    captured_at: datetime | None = Field(
        default=None,
        description="Waktu pengambilan snapshot (ISO-8601). Bila kosong, menggunakan waktu server.",
        examples=["2026-12-11T14:20:05+07:00"],
    )
    agent_version: str = Field(default="1.0.2", examples=["1.0.2"])
    agent_instance_id: str | None = Field(default=None, examples=["PC-FASILKOM-01"])
    camera_health: CameraHealthLiteral = Field(default="ok", examples=["ok"])
    source: str = Field(default="edge_agent", examples=["edge_agent"])


class OccupancyIngestResponse(BaseModel):
    room_id: str
    room_name: str
    faculty_short_name: str
    capacity: int
    raw_count: int
    effective_count: int
    occupancy_pct: int | None
    computed_status: RoomStatusLiteral
    connection_status: ConnectionStatusLiteral
    received_at: datetime


# -----------------------------------------------------------------------------
# STUDENT REPORT CONTRACTS
# -----------------------------------------------------------------------------
class CreateReportRequest(BaseModel):
    room_id: str = Field(..., examples=["55555555-5555-4555-8555-555555555501"])
    category: ReportCategoryLiteral = Field(..., examples=["Jumlah orang berbeda jauh"])
    note: str | None = Field(
        default=None,
        max_length=500,
        examples=["Di dalam ruang ramai sekitar 25 orang tapi di portal tertulis 12."],
    )
    reporter_email: str | None = Field(default=None, examples=["mahasiswa@ui.ac.id"])


class ReportOut(BaseModel):
    id: str
    room_id: str
    room_name: str
    faculty_id: str
    faculty_short_name: str
    category: ReportCategoryLiteral
    note: str | None = None
    reporter_email: str | None = None
    status: ReportStatusLiteral
    admin_note: str | None = None
    created_at: datetime


# -----------------------------------------------------------------------------
# FACULTY ADMIN GOVERNANCE CONTRACTS
# -----------------------------------------------------------------------------
def _validate_photo_urls_list(urls: list[str]) -> list[str]:
    cleaned = [u.strip() for u in urls if isinstance(u, str) and u.strip()]
    if len(cleaned) > 3:
        raise ValueError("Maksimal 3 foto per ruangan.")
    for u in cleaned:
        if not (u.startswith("https://") or u.startswith("http://")):
            raise ValueError("URL foto ruangan harus menggunakan skema http:// atau https://.")
    return cleaned


class AdminCreateRoomRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    building_location: str = Field(..., min_length=2, max_length=160)
    capacity: int = Field(..., ge=1, le=2000)
    opening_hours: dict[str, Any] = Field(
        default_factory=lambda: {
            "mon_fri": {"open": "07:30", "close": "21:00"},
            "sat": {"open": "08:00", "close": "16:00"},
            "sun": None,
        }
    )
    is_temporarily_closed: bool = False
    allowed_roles: list[str] = Field(default_factory=lambda: ["Mahasiswa UI"])
    access_method: str = "Tap KTM di gerbang pintu masuk"
    access_note: str | None = "Lupa KTM? Tunjukkan akun kampus di aplikasi ke petugas."
    facilities: list[str] = Field(default_factory=lambda: ["Wi-Fi", "Stopkontak", "AC"])
    photo_urls: list[str] = Field(default_factory=list, max_length=3)
    publication_status: AdminPublicationStatusLiteral = "draft"
    smoothing_enabled: bool = False

    @field_validator("photo_urls")
    @classmethod
    def check_photo_urls(cls, v: list[str]) -> list[str]:
        return _validate_photo_urls_list(v)


class AdminUpdateRoomRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    building_location: str | None = Field(default=None, min_length=2, max_length=160)
    capacity: int | None = Field(default=None, ge=1, le=2000)
    opening_hours: dict[str, Any] | None = None
    is_temporarily_closed: bool | None = None
    allowed_roles: list[str] | None = None
    access_method: str | None = None
    access_note: str | None = None
    facilities: list[str] | None = None
    photo_urls: list[str] | None = Field(default=None, max_length=3)
    publication_status: AdminPublicationStatusLiteral | None = None
    smoothing_enabled: bool | None = None

    @field_validator("photo_urls")
    @classmethod
    def check_photo_urls(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        return _validate_photo_urls_list(v)


class UpdateReportStatusRequest(BaseModel):
    status: ReportStatusLiteral
    admin_note: str | None = Field(default=None, max_length=500)


class FacultyApiKeyMaskedOut(BaseModel):
    id: str
    faculty_id: str
    label: str
    key_masked: str
    is_active: bool
    created_at: datetime
    last_used_at: datetime | None = None


class FacultyApiKeyCreatedOut(BaseModel):
    id: str
    faculty_id: str
    faculty_short_name: str
    label: str
    plaintext_key: str = Field(
        description="TAMPIL SATU KALI SAJA. Simpan sekarang karena server hanya menyimpan SHA-256 hash."
    )
    key_masked: str
    created_at: datetime
