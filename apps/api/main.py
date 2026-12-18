"""SELAT OpenAPI 3.1 REST Backend (FastAPI — Local & Vercel Serverless Ready)."""

from __future__ import annotations

from fastapi import Depends, FastAPI, Header, Query, Response, Security, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer

from selat_api import get_settings
from selat_api.schemas import (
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
from selat_api.store import SelatStore

settings = get_settings()
store = SelatStore(settings)

app = FastAPI(
    title="SELAT Open Integration API",
    version="1.0.0",
    summary="OpenAPI 3.1 REST contract for privacy-preserving campus study-space occupancy.",
    description=(
        "Backend resmi **SELAT** (*STACK 2026 Finalist — Team Kata Fadly TGNF*).\n\n"
        "### Urutan Prioritas Penentuan Status Ruang\n"
        "1. **`Tutup`** — di luar jam operasional kampus (`Asia/Jakarta`) atau ditutup sementara oleh Admin Fakultas.\n"
        "2. **`Tidak Ada Data Terkini`** — belum pernah terhubung ke CCTV atau tidak ada pembacaan baru > 15 menit.\n"
        "3. **`Kosong` (`0%`) / `Sepi` (`1–49%`) / `Ramai` (`50–84%`) / `Penuh` (`>=85%`)** — status okupansi *live*.\n\n"
        "### Autentikasi Edge Agent\n"
        "Gunakan tombol **Authorize** di kanan atas dan masukkan `Faculty API Key` pada `X-API-Key` "
        "(contoh key uji Fasilkom UI: `selat_fk_fasilkom_demo2026_stackitb`)."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

faculty_api_key_scheme = APIKeyHeader(
    name="X-API-Key",
    auto_error=False,
    description="Kunci API Fakultas untuk Selat Edge Agent (contoh: selat_fk_fasilkom_demo2026_stackitb)",
)
admin_bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Supabase Auth JWT Admin Fakultas (atau ADMIN_DEMO_SECRET untuk pengujian /docs)",
)


async def require_edge_faculty(
    api_key: str | None = Security(faculty_api_key_scheme),
) -> FacultyOut:
    return await store.verify_faculty_api_key(api_key)


async def require_faculty_admin(
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
    x_demo_faculty: str = Header(
        default="fasilkom",
        alias="X-Demo-Faculty-Slug",
        description="Slug fakultas saat memakai ADMIN_DEMO_SECRET di Swagger /docs (default: fasilkom).",
    ),
) -> FacultyOut:
    token = creds.credentials if creds else None
    return await store.verify_faculty_admin(token, demo_faculty_slug=x_demo_faculty)


# -----------------------------------------------------------------------------
# ROOT & HEALTH
# -----------------------------------------------------------------------------
@app.get("/", include_in_schema=False)
async def root_redirect() -> RedirectResponse:
    return RedirectResponse(url="/docs")


@app.get("/health", tags=["System"])
async def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "selat-openapi-backend",
        "version": "1.0.0",
        "storage_mode": store.storage_mode,
        "freshness_ttl_minutes": settings.freshness_ttl_minutes,
    }


# -----------------------------------------------------------------------------
# PUBLIC / STUDENT PORTAL ENDPOINTS
# -----------------------------------------------------------------------------
@app.get(
    "/api/v1/faculties",
    response_model=list[FacultyOut],
    tags=["Portal Mahasiswa"],
    summary="Daftar fakultas / unit pengelola ruang di kampus",
)
async def list_faculties() -> list[FacultyOut]:
    return await store.list_faculties()


@app.get(
    "/api/v1/rooms",
    response_model=RoomsListResponse,
    tags=["Portal Mahasiswa"],
    summary="Daftar seluruh ruang belajar beserta status prioritas live",
)
async def list_rooms(
    faculty: str | None = Query(
        default=None,
        description="Filter berdasarkan slug fakultas (misal: fasilkom, perpusat, fmipa, fib, ft, feb).",
    ),
    status_filter: str | None = Query(
        default=None,
        alias="status",
        description="Filter berdasarkan status (Kosong, Sepi, Ramai, Penuh, Tutup, Tidak Ada Data Terkini).",
    ),
    q: str | None = Query(
        default=None,
        description="Kata kunci pencarian nama ruang, gedung, lantai, atau fakultas.",
    ),
) -> RoomsListResponse:
    return await store.list_rooms(faculty_slug=faculty, status_filter=status_filter, search=q)


@app.get(
    "/api/v1/rooms/{room_id}",
    response_model=RoomOut,
    tags=["Portal Mahasiswa"],
    summary="Detail satu ruang belajar beserta status & kebijakan akses",
)
async def get_room_detail(room_id: str) -> RoomOut:
    return await store.get_room(room_id)


@app.post(
    "/api/v1/reports",
    response_model=ReportOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Portal Mahasiswa"],
    summary="Kirim laporan ketidaksesuaian kondisi ruang dari mahasiswa",
)
async def submit_room_report(payload: CreateReportRequest) -> ReportOut:
    return await store.create_report(payload)


# -----------------------------------------------------------------------------
# EDGE AGENT ENDPOINTS (Authenticated via X-API-Key = Faculty API Key)
# -----------------------------------------------------------------------------
@app.get(
    "/api/v1/agent/rooms",
    response_model=AgentFacultyRoomsResponse,
    tags=["Selat Edge Agent"],
    summary="Verifikasi Faculty API Key & ambil daftar ruang fakultas (beserta status publikasi Draft/Configured/Published)",
)
async def agent_get_faculty_rooms(
    faculty: FacultyOut = Depends(require_edge_faculty),
    raw_key: str | None = Security(faculty_api_key_scheme),
) -> AgentFacultyRoomsResponse:
    return await store.get_agent_faculty_rooms(faculty, raw_api_key=raw_key)


@app.post(
    "/api/v1/agent/rooms/{room_id}/configure",
    response_model=AgentConfigureRoomResponse,
    tags=["Selat Edge Agent"],
    summary="Tandai ruang berhasil dipasangkan kamera (otomatis ubah Draft -> Configured)",
)
async def agent_configure_room(
    room_id: str,
    payload: AgentConfigureRoomRequest,
    faculty: FacultyOut = Depends(require_edge_faculty),
    raw_key: str | None = Security(faculty_api_key_scheme),
) -> AgentConfigureRoomResponse:
    return await store.agent_configure_room(
        faculty, room_id, payload, raw_api_key=raw_key
    )


@app.post(
    "/api/v1/agent/rooms/{room_id}/publish",
    response_model=AgentPublishRoomResponse,
    tags=["Selat Edge Agent"],
    summary="Publikasikan ruang berstatus Configured ke Portal Mahasiswa (Configured -> Published)",
)
async def agent_publish_room(
    room_id: str,
    faculty: FacultyOut = Depends(require_edge_faculty),
    raw_key: str | None = Security(faculty_api_key_scheme),
) -> AgentPublishRoomResponse:
    return await store.agent_publish_room(faculty, room_id, raw_api_key=raw_key)


@app.post(
    "/api/v1/occupancy",
    response_model=OccupancyIngestResponse,
    status_code=status.HTTP_202_ACCEPTED,
    tags=["Selat Edge Agent"],
    summary="Ingest angka okupansi dari Selat Edge Agent (count-only, zero image egress)",
)
async def ingest_occupancy(
    payload: OccupancyIngestRequest,
    faculty: FacultyOut = Depends(require_edge_faculty),
    raw_key: str | None = Security(faculty_api_key_scheme),
) -> OccupancyIngestResponse:
    return await store.ingest_occupancy(faculty, payload, raw_api_key=raw_key)


# -----------------------------------------------------------------------------
# FACULTY ADMIN GOVERNANCE ENDPOINTS (Exclusive to Web Dashboard)
# -----------------------------------------------------------------------------
@app.get(
    "/api/v1/admin/me",
    response_model=FacultyOut,
    tags=["Admin Fakultas"],
    summary="Profil fakultas yang dikelola oleh Admin yang sedang login",
)
async def admin_get_my_faculty(
    faculty: FacultyOut = Depends(require_faculty_admin),
) -> FacultyOut:
    return faculty


def _extract_jwt(creds: HTTPAuthorizationCredentials | None) -> str | None:
    if not creds or not creds.credentials:
        return None
    return creds.credentials if creds.credentials.count(".") == 2 else None


@app.get(
    "/api/v1/admin/rooms",
    response_model=RoomsListResponse,
    tags=["Admin Fakultas"],
    summary="Daftar seluruh ruang fakultas termasuk Draft dan Configured khusus Admin Fakultas",
)
async def admin_list_rooms(
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> RoomsListResponse:
    return await store.admin_list_rooms(faculty, bearer_jwt=_extract_jwt(creds))


@app.post(
    "/api/v1/admin/rooms",
    response_model=RoomOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Admin Fakultas"],
    summary="Tambah ruangan baru dengan pengaturan kebijakan lengkap",
)
async def admin_create_room(
    payload: AdminCreateRoomRequest,
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> RoomOut:
    return await store.admin_create_room(
        faculty, payload, bearer_jwt=_extract_jwt(creds)
    )


@app.patch(
    "/api/v1/admin/rooms/{room_id}",
    response_model=RoomOut,
    tags=["Admin Fakultas"],
    summary="Ubah atribut, jam buka, atau status Tutup Sementara ruangan",
)
async def admin_update_room(
    room_id: str,
    payload: AdminUpdateRoomRequest,
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> RoomOut:
    return await store.admin_update_room(
        faculty, room_id, payload, bearer_jwt=_extract_jwt(creds)
    )


@app.delete(
    "/api/v1/admin/rooms/{room_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["Admin Fakultas"],
    summary="Hapus ruangan (eksklusif Admin Fakultas, tidak diizinkan dari Edge Agent)",
)
async def admin_delete_room(
    room_id: str,
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> Response:
    await store.admin_delete_room(
        faculty, room_id, bearer_jwt=_extract_jwt(creds)
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get(
    "/api/v1/admin/api-keys",
    response_model=list[FacultyApiKeyMaskedOut],
    tags=["Admin Fakultas"],
    summary="Daftar Kunci API Fakultas (hanya versi tersamar / masked)",
)
async def admin_list_keys(
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> list[FacultyApiKeyMaskedOut]:
    return await store.admin_list_api_keys(
        faculty, bearer_jwt=_extract_jwt(creds)
    )


@app.post(
    "/api/v1/admin/api-keys/rotate",
    response_model=FacultyApiKeyCreatedOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Admin Fakultas"],
    summary="Buat / Reset Kunci API Fakultas (kunci asli tampil SATU KALI saja)",
)
async def admin_rotate_key(
    label: str = Query(default="Kunci Utama Edge Agent"),
    revoke_previous: bool = Query(
        default=True,
        description="Cabut kunci aktif sebelumnya milik fakultas ini secara otomatis.",
    ),
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> FacultyApiKeyCreatedOut:
    return await store.admin_rotate_api_key(
        faculty,
        label=label,
        revoke_previous=revoke_previous,
        bearer_jwt=_extract_jwt(creds),
    )


@app.get(
    "/api/v1/admin/reports",
    response_model=list[ReportOut],
    tags=["Admin Fakultas"],
    summary="Daftar laporan kondisi mahasiswa khusus fakultas ini",
)
async def admin_list_reports(
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> list[ReportOut]:
    return await store.admin_list_reports(
        faculty, bearer_jwt=_extract_jwt(creds)
    )


@app.patch(
    "/api/v1/admin/reports/{report_id}",
    response_model=ReportOut,
    tags=["Admin Fakultas"],
    summary="Tindak lanjuti status laporan mahasiswa (baru / diproses / selesai)",
)
async def admin_update_report(
    report_id: str,
    payload: UpdateReportStatusRequest,
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> ReportOut:
    return await store.admin_update_report(
        faculty, report_id, payload, bearer_jwt=_extract_jwt(creds)
    )


@app.patch(
    "/api/v1/admin/privacy",
    response_model=AdminPrivacyOut,
    tags=["Admin Fakultas"],
    summary="Atur kebijakan privasi daftar ruang fakultas (publik vs wajib verifikasi domain kampus)",
)
async def admin_update_privacy(
    payload: AdminPrivacyUpdateRequest,
    faculty: FacultyOut = Depends(require_faculty_admin),
    creds: HTTPAuthorizationCredentials | None = Security(admin_bearer_scheme),
) -> AdminPrivacyOut:
    return await store.admin_update_privacy(
        faculty, payload, bearer_jwt=_extract_jwt(creds)
    )
