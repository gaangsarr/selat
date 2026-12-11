# Supabase Database (`supabase/`)

Folder ini berisi skema PostgreSQL, kebijakan **Row-Level Security (RLS)** per Fakultas, konfigurasi **Supabase Realtime**, dan data awal (*seed*) pilot **Fakultas Ilmu Komputer (Fasilkom) Universitas Indonesia** + ruang lintas fakultas UI sesuai Figma `Prototype_V3`.

## Urutan Eksekusi di Supabase SQL Editor (2 Menit)

1. Buat project baru gratis di [supabase.com](https://supabase.com) (pilih region **Southeast Asia / Singapore**).
2. Buka menu **SQL Editor -> New query**.
3. Copy-paste dan jalankan seluruh isi [`migrations/001_init_selat.sql`](./migrations/001_init_selat.sql) -> klik **Run**.
4. Buat query baru, copy-paste dan jalankan seluruh isi [`seed.sql`](./seed.sql) -> klik **Run**.
5. Buka **Project Settings -> API**, lalu salin:
   - `Project URL` (`SUPABASE_URL`)
   - `anon public` key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - `service_role` secret key (`SUPABASE_SERVICE_ROLE_KEY` — khusus untuk environment FastAPI di `apps/api`, **jangan pernah** taruh di frontend!).

## Kunci API Uji (Fasilkom UI) dari `seed.sql`

- **Header:** `X-API-Key`
- **Plaintext Key:** `selat_fk_fasilkom_demo2026_stackitb`
- **Room ID Uji (`Ruang Baca Fasilkom` — status awal `Belum terhubung CCTV`):** `55555555-5555-4555-8555-555555555503`
- **Room ID Uji (`Study Area Gedung Baru` — status awal `Terhubung`):** `55555555-5555-4555-8555-555555555501`
