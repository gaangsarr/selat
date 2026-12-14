# SELAT

**An Open Integration Platform for Campus Study-Space Occupancy**  
STACK 2026 by GDGoC ITB (Top 10 Finalist, Team Kata Fadly TGNF)  
Version: 12 December 2026

SELAT lets university students check live study-space seat availability before walking across campus, while letting faculty operators publish occupancy counts from existing webcams or IP CCTV cameras on standard CPU computers. All video frames stay in local volatile memory and are zeroed out immediately after counting; only integer headcounts leave the campus PC.

## Architecture

```mermaid
flowchart LR
  Cam["USB Webcam / OBS / RTSP Wi-Fi CCTV"] --> Edge["SELAT Edge Agent (.exe)\nONNX Runtime CPU + RAM Wipe"]
  Edge -->|"Count-only JSON + SHA-256 Faculty Key"| Cloud["Supabase PostgreSQL\nRLS + Scoped RPCs + Realtime"]
  Edge -.->|"Optional REST Ingest"| Api["FastAPI OpenAPI 3.1\n(/api/v1/occupancy)"]
  Api --> Cloud
  Cloud -->|"WebSocket postgres_changes"| Web["Next.js Web App\nStudent Portal (/) & Faculty Admin (/admin)"]
```

## Key Capabilities (12 December 2026 Release)

### 1. Student Web Portal (`apps/web`)
Students sign in with a passwordless 6-digit email OTP sent through Supabase Auth and custom SMTP to Indonesian academic domains (`*.ac.id`, including `@ui.ac.id`, `@itpln.ac.id`, `@apps.ipb.ac.id`, and `@mahasiswa.itb.ac.id`), or browse directly in guest mode or via the 1-click demo student account.

The portal subscribes to `public.rooms` over Supabase Realtime, sorting open rooms with free seats (`Kosong` and `Sepi`) first alongside faculty filters and WIB (`Asia/Jakarta`) freshness timestamps. Verified students can compare up to 3 rooms side by side (`/bandingkan`), sync favorite rooms across devices (`/favorit`), and submit room condition reports (`room_reports`).

### 2. Faculty Operator Governance (`/admin`)
PostgreSQL Row-Level Security (`private.is_faculty_admin`) scopes every operator account to its own faculty's rooms, keys, and reports. Operators generate or rotate one faculty API key shared across their CCTV computers; the full plaintext key is shown once upon creation while PostgreSQL stores only its SHA-256 digest and masked prefix.

From `/admin`, operators add or edit rooms, configure daily WIB opening hours (including a 1-click 24-hour preset), toggle temporary room closures, monitor live out-of-hours sensor counts, and update student report statuses.

### 3. Standalone Windows Edge Agent (`apps/edge-agent`)
`SelatEdgeAgent.exe` runs pure `onnxruntime` CPU inference with no GPU or Python installation required. It bundles a fine-tuned overhead head detector (`yolo26n-head.onnx`, `[1, 5, 8400]`) for dense study rooms and a toggleable `HYBRID_MODE` (`yolo26n-coco.onnx`, `[1, 84, 8400]`) that adds upper-body fallback while suppressing empty chairs.

The local control panel (`127.0.0.1:8765`, managed from the Windows System Tray) enumerates built-in laptop webcams, USB webcams, and OBS Virtual Camera via Windows DirectShow COM, scans the local `/24` LAN for ONVIF/RTSP cameras, and provides URL builders for 9 CCTV presets (TP-Link Tapo, Hikvision, Dahua, EZVIZ, Xiaomi, Reolink, Axis, and custom RTSP/HTTP streams). One PC can pair multiple cameras to different rooms at the same time.

Outside a room's WIB opening hours (or during a temporary admin closure), Schedule-Aware Auto-Sleep releases the camera, halts CPU inference, and stops database writes, then wakes up automatically when opening hours begin. Every captured frame is wiped in RAM (`frame.fill(0)`) right after counting, leaving `0` images on disk.

### 4. Deterministic Status Engine (`status-engine.ts` & `status_engine.py`)

| Priority | Portal Status | Trigger Condition | Admin Connection Badge |
| :--- | :--- | :--- | :--- |
| 1 | `Tutup` | Current WIB time is outside `opening_hours` or `is_temporarily_closed = true` | `Tidur terjadwal` (when paired agent is idle after hours) or `Terhubung` |
| 2 | `Tidak Ada Data Terkini` | Room is open, but no reading arrived within the 15-minute freshness TTL | `Belum terhubung CCTV` (never paired) or `Terputus` (stale during open hours) |
| 3 | `Kosong` | Fresh reading with `occupancy_count == 0` | `Terhubung` |
| 3 | `Sepi` | Fresh reading with `1%` to `49%` of room capacity | `Terhubung` |
| 3 | `Ramai` | Fresh reading with `50%` to `84%` of room capacity | `Terhubung` |
| 3 | `Penuh` | Fresh reading with `>= 85%` of room capacity (display clamped at `100%`) | `Terhubung` |

## Repository Structure

```text
selat/
├── apps/
│   ├── web/                  # Next.js 15 (App Router, TypeScript, Tailwind CSS v4)
│   ├── api/                  # FastAPI OpenAPI 3.1 service (/api/v1/* & /docs)
│   └── edge-agent/           # Standalone Windows Edge Agent (ONNX Runtime, OpenCV, pystray, PyInstaller)
│       ├── models/           # yolo26n-head.onnx & yolo26n-coco.onnx
│       ├── selat_agent/      # Detector, universal camera discovery, scheduler, local UI (127.0.0.1:8765)
│       └── build_exe.ps1     # Builds dist/SelatEdgeAgent/SelatEdgeAgent.exe & Windows x64 .zip
└── supabase/
    ├── migrations/           # 001..004 PostgreSQL schema, RLS policies, scoped agent RPCs, auth hook
    ├── email-templates/      # Branded HTML OTP template ({{ .Token }}) for Supabase Auth
    └── seed.sql              # Initial Universitas Indonesia faculties, rooms, and demo key hash
```

## Running Locally

### 1. Web Portal & Faculty Admin (`http://localhost:3000`)

Install dependencies inside `apps/web` (if not yet installed) and create `apps/web/.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-or-publishable-key>
```

Start the development server from the repository root:

```powershell
npm run dev
```

- Student Portal: `http://localhost:3000`
- Faculty Operator Panel: `http://localhost:3000/admin` (Demo Fasilkom operator: `admin.fasilkom@ui.ac.id`)

### 2. Optional FastAPI OpenAPI Server (`http://localhost:8000/docs`)

The web app and Edge Agent connect directly to Supabase Cloud out of the box. To run the standalone FastAPI OpenAPI 3.1 server locally:

```powershell
npm run dev:api
```

### 3. Edge Agent (Source Mode or Standalone `.exe` Build)

Run from Python virtual environment (`apps/edge-agent/.venv`):

```powershell
npm run dev:edge
```

Build the standalone Windows 64-bit `.exe` and distributable `.zip` archive (`apps/edge-agent/dist/SelatEdgeAgent-Windows-x64.zip`):

```powershell
npm run build:edge
```

### 4. Automated Test Suites

```powershell
npm run test:api
npm run test:edge
```

## Deploying `apps/web` to Vercel

1. Import the GitHub repository into Vercel and set **Root Directory** to `apps/web` (Framework Preset: `Next.js`).
2. Add two Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. After deployment, set your Vercel domain as **Site URL** under **Supabase Dashboard -> Authentication -> URL Configuration**.

## Running `SelatEdgeAgent-Windows-x64.zip` on Another Windows PC

1. Download and **Extract All** from `SelatEdgeAgent-Windows-x64.zip` (do not launch directly inside an unextracted archive preview).
2. Open `SelatEdgeAgent/SelatEdgeAgent.exe` (if Windows SmartScreen prompts, click **More info -> Run anyway**).
3. Paste the Faculty API Key from `/admin` (for Fasilkom demo testing: `selat_fk_fasilkom_demo2026_stackitb`), click **Verifikasi & Simpan Kunci**, and select a registered room from the server list (create rooms exclusively from `/admin`).
4. Choose any local webcam, USB camera, OBS Virtual Camera, or RTSP/Wi-Fi CCTV camera, then click **Simpan & Jalankan**. To force live transmissions during late-night testing outside the room's scheduled hours, uncheck **Hemat Energi & DB (Tidur di luar jam buka)** on the stream card.

## Team Kata Fadly TGNF

| Member | Program & Institution |
| :--- | :--- |
| Gangsar Anjasmoro | Informatics Engineering, Institut Teknologi Perusahaan Listrik Negara |
| Nazwa Zahra Sausan | Information Systems, Universitas Indonesia |
| Talitha Handayani | Information Systems, Universitas Indonesia |
| Fadly Syabani Ardiansyah | Statistics and Data Science, IPB University |
