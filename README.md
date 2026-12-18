# SELAT

**An Open Integration Platform for Campus Study-Space Occupancy**  
STACK 2026 by GDGoC ITB (Top 10 Finalist, Team Kata Fadly TGNF)  
Release: `v1.1.1`

- Student Portal: https://selat.site
- Faculty Operator Panel: https://operator.selat.site
- Windows Edge Agent Releases: https://github.com/gaangsarr/selat/releases/latest

SELAT lets university students check live study-space seat availability before walking across campus, while letting faculty operators publish occupancy counts from existing webcams or IP CCTV cameras on standard CPU computers. Every captured video frame stays in local volatile memory and is wiped right after counting (`frame.fill(0)`); only integer headcounts leave the campus PC.

## Architecture

```mermaid
flowchart LR
  Cam["USB Webcam / OBS / ONVIF & RTSP CCTV"] --> Edge["SELAT Edge Agent v1.1.1 (.exe)\nONNX Runtime CPU + ROI + RAM Wipe"]
  Edge -->|"Count-only JSON + SHA-256 Faculty Key"| Cloud["Supabase PostgreSQL\nRLS + Scoped RPCs + Realtime"]
  Edge -.->|"Optional REST Ingest"| Api["FastAPI OpenAPI 3.1\n(/api/v1/* & /docs)"]
  Api --> Cloud
  Cloud -->|"WebSocket postgres_changes"| Web["Next.js 15 Student Portal\n(selat.site)"]
  Cloud -->|"Supabase JWT + Faculty RLS"| Op["Faculty Operator Panel\n(operator.selat.site)"]
```

## Core Capabilities

### 1. Multi-Campus Student Portal (`apps/web`, `https://selat.site`)
The public landing page (`/`) pairs a campus directory selector with an interactive privacy simulator and status-engine workbench. Each campus has its own room directory (`/kampus/[slug]`) and room detail view (`/ruang/[id]`), with full Indonesian and English language switching (`ID` / `EN`) across the portal.

Students can browse open campuses in guest mode or register with an Indonesian academic email (`*.ac.id`) using email and password plus 6-digit email OTP verification (`/masuk`, `/reset-password`). Signed-in students subscribe to `public.rooms` over Supabase Realtime, bookmark rooms from their own campus (`/favorit`), submit room condition reports (`room_reports`), and compare up to 3 rooms side by side (`/bandingkan`) ranked with a Weighted Sum Model (60% occupancy level, 25% remaining WIB open time, and 15% remaining free seats, with open rooms always ranked ahead of stale or closed rooms).

### 2. Faculty Operator Panel (`https://operator.selat.site`)
The operator workspace runs on a dedicated `operator.` subdomain enforced by both Next.js middleware (`apps/web/src/middleware.ts`) and a server layout guard (`apps/web/src/app/admin/layout.tsx`). Requests to `/admin` on the main domain (`selat.site/admin` or `localhost:3000/admin`) return HTTP `404`. Operator responses include `X-Robots-Tag: noindex, nofollow, noarchive`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a host-specific `robots.txt` (`Disallow: /`), and exclude analytics scripts.

PostgreSQL Row-Level Security (`private.is_faculty_admin`) scopes each operator account to its own faculty's rooms, keys, privacy policy, and student reports. From `operator.selat.site`, operators can:

- Monitor room occupancy and CCTV connection health in real time.
- Add or edit rooms, configure daily WIB opening schedules (including a 24-hour preset), and toggle temporary closures.
- Rotate the faculty API key shared by campus CCTV PCs (the plaintext key is shown once upon creation; PostgreSQL stores only its SHA-256 digest and masked prefix).
- Download `SelatEdgeAgent-Windows-x64.zip` with guided setup steps directly from the **Download Edge Agent** tab.
- Toggle per-faculty room list visibility (`require_campus_login`) under **Privacy & Access** so restricted faculties require verified campus sign-in.
- Triage and resolve student room condition reports (`baru`, `diproses`, `selesai`).

### 3. Standalone Windows Edge Agent (`apps/edge-agent`, `v1.1.1`)
`SelatEdgeAgent.exe` is packaged with PyInstaller and runs pure `onnxruntime` CPU inference with no GPU or Python installation required. It bundles an overhead head detector (`yolo26n-head.onnx`, auto-detecting 640px or 960px model inputs) and a toggleable `HYBRID_MODE` (`yolo26n-coco.onnx`) that adds upper-body fallback with Chair and Bag-Aware Suppression (`person`, `chair`, `backpack`, `handbag`) and Anti Double-Count Fusion.

Managed from the Windows System Tray with a local control console at `http://127.0.0.1:8765`, the agent supports:

- Automatic discovery of built-in laptop webcams, USB UVC cameras, capture cards, and virtual cameras (OBS Virtual Camera, DroidCam, Iriun, EShare) via Windows DirectShow COM with multi-backend fallback (`CAP_DSHOW`, `CAP_MSMF`, `CAP_ANY`).
- LAN camera discovery using ONVIF UDP WS-Discovery and parallel `/24` subnet port scans (`554`, `2020`, `8554`, `8080`, `81`), paired with 9 URL presets (TP-Link Tapo sub/HD, Hikvision/HiLook sub/main, Dahua/Imou, Ezviz/Bardi/Generic ONVIF, Xiaomi/Yi, HTTP IP Webcam, and ESP32-CAM) plus local `.mp4`/`.avi` test files.
- Interactive **Include Polygon ROI** editing so detections outside the study seating zone (such as corridors or walkways) are excluded from the count.
- Multi-camera pairing on a single PC and live MJPEG preview with in-place telemetry updates while HTTPS uploads run in a background thread.
- Schedule-Aware Auto-Sleep that releases the camera, halts inference, and stops database writes outside WIB opening hours or during temporary admin closures, waking up automatically when the room opens. Every frame is wiped in RAM (`frame.fill(0)`) right after counting, leaving `0` images on disk.

### 4. Deterministic Status Engine (`status-engine.ts` & `status_engine.py`)
Both the Next.js frontend and the FastAPI backend evaluate room state using the same priority order:

| Priority | Portal Status | Trigger Condition | Admin Connection Badge |
| :--- | :--- | :--- | :--- |
| 1 | `Tutup` | Current WIB time (`Asia/Jakarta`) is outside `opening_hours` or `is_temporarily_closed = true` | `Tidur terjadwal` (paired agent idle after hours) or `Terhubung` |
| 2 | `Tidak Ada Data Terkini` | Room is open, but no reading arrived within the 15-minute freshness TTL | `Belum terhubung CCTV` (never paired) or `Terputus` (stale while open) |
| 3 | `Kosong` | Fresh reading with `occupancy_count == 0` | `Terhubung` |
| 3 | `Sepi` | Fresh reading with `1%` to `49%` of room capacity | `Terhubung` |
| 3 | `Ramai` | Fresh reading with `50%` to `84%` of room capacity | `Terhubung` |
| 3 | `Penuh` | Fresh reading with `>= 85%` of room capacity (display clamped at `100%`) | `Terhubung` |

## FastAPI OpenAPI 3.1 Reference (`apps/api`)

Both `apps/web` and `apps/edge-agent` can talk directly to Supabase Cloud. Running `apps/api` exposes an optional OpenAPI 3.1 REST layer (Swagger UI at `/docs`, ReDoc at `/redoc`, OpenAPI JSON at `/openapi.json`):

| Group | Method & Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| System | `GET /health` | None | Service health, storage mode, and freshness TTL |
| Student Portal | `GET /api/v1/faculties` | None | List faculties and room-managing units |
| Student Portal | `GET /api/v1/rooms` | None | List rooms with live status (`?faculty=`, `?status=`, `?q=`) |
| Student Portal | `GET /api/v1/rooms/{room_id}` | None | Single room detail, schedule, facilities, and access policy |
| Student Portal | `POST /api/v1/reports` | None | Submit a student room condition report |
| Edge Agent | `GET /api/v1/agent/rooms` | `X-API-Key` | Verify faculty key and fetch read-only faculty room list |
| Edge Agent | `POST /api/v1/occupancy` | `X-API-Key` | Ingest count-only occupancy telemetry (`202 Accepted`) |
| Faculty Operator | `GET /api/v1/admin/me` | `Bearer JWT` | Current authenticated operator's faculty profile |
| Faculty Operator | `POST /api/v1/admin/rooms` | `Bearer JWT` | Create a room under the operator's faculty |
| Faculty Operator | `PATCH /api/v1/admin/rooms/{room_id}` | `Bearer JWT` | Update room attributes, schedule, or temporary closure |
| Faculty Operator | `DELETE /api/v1/admin/rooms/{room_id}` | `Bearer JWT` | Permanently remove a room (web operator only) |
| Faculty Operator | `GET /api/v1/admin/api-keys` | `Bearer JWT` | List masked faculty API keys |
| Faculty Operator | `POST /api/v1/admin/api-keys/rotate` | `Bearer JWT` | Create a new faculty API key and revoke previous keys |
| Faculty Operator | `GET /api/v1/admin/reports` | `Bearer JWT` | List student reports scoped to the operator's faculty |
| Faculty Operator | `PATCH /api/v1/admin/reports/{report_id}` | `Bearer JWT` | Update report status and operator note |
| Faculty Operator | `PATCH /api/v1/admin/privacy` | `Bearer JWT` | Toggle `require_campus_login` for the operator's faculty |

## Supabase Schema, Migrations & Auth (`supabase/`)

Run the SQL migrations in order inside the Supabase SQL Editor (followed by `supabase/seed.sql` for initial sample campuses and rooms):

| File | Responsibility |
| :--- | :--- |
| `001_init_selat.sql` | Core tables (`campuses`, `faculties`, `admin_users`, `faculty_api_keys`, `rooms`, `occupancy_readings`, `room_reports`, `student_favorites`), triggers, RLS policies, and Realtime |
| `002_agent_rpc_functions.sql` | Hardened `private.is_faculty_admin` RLS helper and scoped `SECURITY DEFINER` RPCs (`rpc_verify_faculty_key`, `rpc_agent_ingest_occupancy`) using SHA-256 `p_key_hash` |
| `003_seed_admin_auth_user.sql` | Provisions an initial confirmed faculty operator account in `auth.users` linked to `public.admin_users` (rotate credentials before production use) |
| `004_campus_email_auth_hook.sql` | Optional database-level "Before User Created" Auth Hook (`public.hook_restrict_campus_email`) restricting signups to `*.ac.id` domains |
| `005_drop_agent_quick_create_room.sql` | Enforces least-privilege separation by removing room creation from Edge Agent RPCs |
| `006_multi_campus_faculty_privacy.sql` | Multi-campus directory schema and per-faculty `require_campus_login` RLS guard (`public.can_view_faculty_rooms`) |
| `007_favorites_same_campus_rls.sql` | RLS policy restricting student favorites to rooms matching the student's verified campus email domain |

Email templates under `supabase/email-templates/`:
- `selat-otp-email.html`: Branded 6-digit OTP email (`{{ .Token }}`) for Supabase Auth **Confirm signup** and **Magic Link** templates.
- `selat-reset-password-email.html`: Branded recovery email for Supabase Auth **Reset Password**.

## Repository Structure

```text
selat/
├── apps/
│   ├── web/                        # Next.js 15 (App Router, TypeScript, Tailwind CSS v4)
│   │   └── src/
│   │       ├── middleware.ts       # operator.* subdomain rewrite, /admin 404 guard, security headers
│   │       ├── app/                # Landing (/), /kampus/[slug], /ruang/[id], /masuk, /favorit, /bandingkan, /admin, robots.ts
│   │       ├── components/         # Student portal UI, landing modules, and Faculty Operator panels
│   │       └── lib/                # Status engine, WSM comparison ranking, operator host helpers, i18n, Supabase clients
│   ├── api/                        # FastAPI OpenAPI 3.1 service (/api/v1/* & /docs)
│   │   ├── main.py
│   │   ├── selat_api/              # Schemas, status_engine.py, Supabase/memory store
│   │   └── tests/
│   └── edge-agent/                 # Standalone Windows Edge Agent (ONNX Runtime, OpenCV, pystray, PyInstaller)
│       ├── models/                 # yolo26n-head.onnx & yolo26n-coco.onnx
│       ├── selat_agent/            # detector.py (head/hybrid + ROI), camera.py, worker.py, server.py (127.0.0.1:8765)
│       ├── tests/
│       └── build_exe.ps1           # Builds dist/SelatEdgeAgent/SelatEdgeAgent.exe & SelatEdgeAgent-Windows-x64.zip
└── supabase/
    ├── migrations/                 # 001..007 PostgreSQL migrations
    ├── email-templates/            # OTP and password-reset HTML templates for Supabase Auth
    └── seed.sql                    # Sample campuses, faculties, and rooms
```

## Environment Variables (`apps/web/.env.local`)

Copy `apps/web/.env.example` to `apps/web/.env.local` and configure the required values:

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | | Supabase anon or publishable key |
| `NEXT_PUBLIC_API_BASE_URL` | No | `http://localhost:8000` | Optional local or deployed FastAPI server URL |
| `NEXT_PUBLIC_OPERATOR_SUBDOMAIN` | No | `operator` | Subdomain prefix routed to the Faculty Operator Panel |
| `NEXT_PUBLIC_PORTAL_URL` | No | Auto-derived from host | Optional override for links returning from `operator.*` to the main portal |
| `NEXT_PUBLIC_ENABLE_ADMIN_DEMO` | No | `true` | Enables demo quick-fill on the operator login screen; set to `false` in production |
| `NEXT_PUBLIC_CLARITY_PROJECT_ID` | No | `ztm2jjrfbk` | Optional Microsoft Clarity ID (disabled on `localhost` and `operator.*`) |
| `NEXT_PUBLIC_EDGE_AGENT_DOWNLOAD_URL` | No | GitHub Releases latest ZIP | Custom download link for the Windows Edge Agent archive |

## Running Locally

### 1. Web Portal & Faculty Operator Panel

Install dependencies inside `apps/web` (if needed), configure `apps/web/.env.local`, and start Next.js from the repository root:

```powershell
npm run dev
```

- Student Portal: `http://localhost:3000`
- Faculty Operator Panel: `http://operator.localhost:3000` (works directly in Chrome and Edge without editing the Windows `hosts` file; `http://localhost:3000/admin` returns `404` by design)

### 2. Optional FastAPI OpenAPI Server (`http://localhost:8000/docs`)

```powershell
npm run dev:api
```

### 3. Edge Agent (Source Mode & Standalone `.exe` Build)

Run from the Python virtual environment (`apps/edge-agent/.venv`):

```powershell
npm run dev:edge
```

Build the standalone Windows 64-bit executable and `.zip` archive (`apps/edge-agent/dist/SelatEdgeAgent-Windows-x64.zip`):

```powershell
npm run build:edge
```

### 4. Verification & Automated Test Suites

```powershell
npm run test:web
npm run test:api
npm run test:edge
npx --prefix apps/web tsc --noEmit -p apps/web/tsconfig.json
```

`apps/web/next.config.ts` isolates `.next-dev` (`npm run dev`) from `.next` (`npm run build`), so running `npm run build` will not corrupt an active development server.

## Deploying `apps/web` to Vercel

1. Import the repository into Vercel and set **Root Directory** to `apps/web` (Framework Preset: `Next.js`).
2. Configure the environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_ENABLE_ADMIN_DEMO=false` once evaluation or demo testing ends).
3. Under **Vercel Project Settings -> Domains**, attach both your primary domain (`selat.site`) and the operator subdomain (`operator.selat.site`), then point the `operator` `CNAME` record in your DNS provider to Vercel.
4. Under **Supabase Dashboard -> Authentication -> URL Configuration**, set `https://selat.site` as **Site URL** and add your production callback and password-reset URLs (`https://selat.site/**`) to **Redirect URLs**.

## Running `SelatEdgeAgent-Windows-x64.zip` on Another Windows PC

1. Download `SelatEdgeAgent-Windows-x64.zip` from [GitHub Releases](https://github.com/gaangsarr/selat/releases/latest) or from the **Download Edge Agent** tab inside `https://operator.selat.site`, then right-click and choose **Extract All** (do not run the `.exe` directly inside an unextracted ZIP preview).
2. Launch `SelatEdgeAgent/SelatEdgeAgent.exe`. If Windows SmartScreen prompts because the build is unsigned, select **More info -> Run anyway**. The local control panel opens at `http://127.0.0.1:8765`.
3. Sign in to `https://operator.selat.site`, generate or copy your faculty's active API key from **Rooms & API Keys**, paste it into Edge Agent, and select a room registered by your faculty operator.
4. Pick a discovered webcam, virtual camera, or LAN/RTSP CCTV camera (or build the stream URL using one of the 9 presets), optionally draw an **Include Polygon ROI** counting zone, and start monitoring. To test live uploads outside scheduled WIB opening hours, uncheck **Hemat Energi & DB (Tidur di luar jam buka)** on the stream card.

## Team Kata Fadly TGNF

| Member | Program & Institution |
| :--- | :--- |
| Gangsar Anjasmoro | Informatics Engineering, Institut Teknologi Perusahaan Listrik Negara |
| Nazwa Zahra Sausan | Information Systems, Universitas Indonesia |
| Talitha Handayani | Information Systems, Universitas Indonesia |
| Fadly Syabani Ardiansyah | Statistics and Data Science, IPB University |
