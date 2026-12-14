---
description: Invarian arsitektur, kontrak Supabase RPC, Status Engine, dan Edge Agent untuk monorepo SELAT.
---

# SELAT Workspace Rules

## Struktur & Keamanan Repo
- Monorepo terdiri dari `apps/web` (Next.js 15 Portal Mahasiswa `/` & Panel Operator `/admin`), `apps/api` (FastAPI OpenAPI 3.1), `apps/edge-agent` (ONNX Runtime CPU + OpenCV + `pystray` + PyInstaller `.exe`), dan `supabase/` (migrasi SQL, RLS, & template email OTP).
- Pastikan folder `draft/`, `.env*`, `.next-dev/`, `apps/edge-agent/dist/`, dan `apps/edge-agent/build_exe/` selalu berada di `.gitignore` dan tidak pernah ikut ter-commit.

## Kontrak Supabase Cloud & Autentikasi
- Proyek Cloud aktif: `dmnxmgapcxssbhkeowoc` (`ap-southeast-1`).
- Fungsi `public.rpc_agent_ingest_occupancy` menerima `p_key_hash` (SHA-256 hex 64 karakter dari Kunci API Fakultas) dan `p_source`, bukan plaintext `p_raw_key`. Pembuatan/pengelolaan ruang hanya dilakukan melalui Admin Web (`/admin`); Edge Agent bersifat *read-only* terhadap daftar ruang (*Principle of Least Privilege*).
- OTP Mahasiswa menggunakan Supabase Auth (`signInWithOtp` + fallback `verifyOtp` untuk `type: "email"` lalu `type: "signup"`) dengan filter domain akademik resmi `*.ac.id` dan template HTML `{{ .Token }}` pada tab *Confirm signup* serta *Magic Link*.

## Status Engine & Schedule-Aware Auto-Sleep
- Urutan prioritas status ruang (`apps/web/src/lib/status-engine.ts` & `apps/api/selat_api/status_engine.py`) wajib identik:
  1. `Tutup` (di luar `opening_hours` WIB atau `is_temporarily_closed = true`). Bila ruang sudah dipasangkan (`is_paired`) namun agen sedang tidak mengirim karena di luar jam buka, status koneksi adalah `tidur_terjadwal` (`Tidur terjadwal`), bukan `terputus`, sehingga tidak memicu peringatan palsu di `/admin`. Bila agen sedang dipaksa aktif di luar jam buka, tetap tampilkan `last_occupancy_count` sebagai info sensor live bagi operator `/admin`.
  2. `Tidak Ada Data Terkini` (ruang sedang jam buka tetapi belum ada data <= 15 menit; status koneksi `belum_terhubung` atau `terputus`).
  3. `Kosong` (`0`), `Sepi` (`1-49%`), `Ramai` (`50-84%`), `Penuh` (`>= 85%`, tampilan dipatok maksimal `100%`).

## Edge Agent (`apps/edge-agent`)
- Pertahankan privasi tanpa kompromi: `0` frame disimpan ke disk, setiap array gambar wajib dihapus di RAM (`frame.fill(0)`) segera setelah inferensi.
- Saat **Preview Deteksi Live** (`preview.mjpeg`) sedang terbuka di UI `127.0.0.1:8765`, perbarui angka okupansi, hitung mundur, dan riwayat kiriman secara *in-place* di DOM tanpa me-render ulang elemen `<img>` MJPEG, serta jalankan pengiriman telemetri HTTPS di background thread agar FPS video tidak tersendat.
- Verifikasi perubahan dengan `npm run test:api`, `npm run test:edge`, dan `npx tsc --noEmit` (di `apps/web`).
