# SELAT

**An Open Integration Platform for Campus Study-Space Occupancy**  
*STACK 2026 by GDGoC ITB — Top 10 Finalist (`Team: Kata Fadly TGNF`)*

SELAT helps university students check real-time study-space occupancy before walking across campus, while enabling campuses to publish occupancy counts from existing CCTV/IP cameras on standard CPU PCs **without sending a single image or camera credential outside the campus network**.

## Repository Structure

```text
selat/
├── apps/
│   ├── web/          # Next.js (App Router + TypeScript + Tailwind CSS) — Student Portal & Admin Dashboard
│   ├── api/          # FastAPI (Python) — OpenAPI 3.1 Ingest Contract (/api/v1/occupancy & /docs)
│   └── edge-agent/   # Python + ONNX Runtime (CPU) + OpenCV — Windows Edge Agent (.exe)
└── supabase/         # PostgreSQL Schema, Row-Level Security (RLS), & Seed Data
```

## Quick Start (Web Portal)

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.
