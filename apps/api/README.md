# SELAT FastAPI Backend (`apps/api`)

OpenAPI 3.1 REST service untuk **SELAT** (*Tugas No. 2: Backend dan database jalan online*).

## Benchmark Fitur

1. **Swagger / OpenAPI 3.1 interaktif di `/docs`** (`/openapi.json` & `/redoc`).
2. **Ingest & Onboarding Edge Agent berbasis `Faculty API Key` (`X-API-Key`)**:
   - `GET /api/v1/agent/rooms` — mengenali identitas fakultas & menampilkan indikator `belum_terhubung` (`Belum terhubung CCTV`), `terhubung`, dan `terputus`.
   - `POST /api/v1/agent/rooms` — *Quick Create* ruang baru langsung dari Edge Agent.
   - `POST /api/v1/occupancy` — menerima `room_id` + `occupancy_count` (`202 Accepted`), memvalidasi kepemilikan ruang (`403`), batas kewajaran `0..3x kapasitas` (`422`), dan mengupdate status ruang.
3. **Urutan Prioritas Status Ruang (`selat_api/status_engine.py`)**:
   - `Tutup` -> `Tidak Ada Data Terkini` (`> 15 menit`) -> `Kosong` (`0%`) / `Sepi` (`1–49%`) / `Ramai` (`50–84%`) / `Penuh` (`>= 85%`).

## Menjalankan di Lokal

```powershell
cd apps/api
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn main:app --reload --port 8000
```

Buka `http://localhost:8000/docs`.  
> Catatan: Bila `.env` belum diisi `SUPABASE_URL`, server otomatis berjalan dalam mode `in_memory_demo` berisi *seed data* Fasilkom UI + lintas fakultas UI agar langsung bisa diuji.

## Deploy Gratis ke Vercel (3 Menit)

1. Push kode ke GitHub (`gaangsarr/selat`).
2. Buka [vercel.com/new](https://vercel.com/new) -> Import repo `gaangsarr/selat`.
3. Ubah **Root Directory** menjadi **`apps/api`** (Vercel otomatis mendeteksi **FastAPI** dari `main.py` & `requirements.txt`).
4. Isi **Environment Variables**:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_ANON_KEY`
5. Klik **Deploy** -> buka `https://nama-api-anda.vercel.app/docs`!
