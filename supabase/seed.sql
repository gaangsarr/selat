-- =============================================================================
-- SELAT (STACK 2026 Finalist) — Seed Data
-- Pilot Utama: Fakultas Ilmu Komputer (Fasilkom) Universitas Indonesia
-- + Ruang Lintas Fakultas UI (sesuai Figma Prototype_V3 DT-02 & A-01)
-- =============================================================================
-- Demo Faculty API Key untuk Fasilkom UI (gunakan di Swagger /docs & Edge Agent):
--   Plaintext : selat_fk_fasilkom_demo2026_stackitb
--   SHA-256   : e00d09d4b9f9b07a6db5fd50209b677d9208935e95cf20d559e1774272118d4c
-- =============================================================================

-- 1. Campus: Universitas Indonesia
insert into public.campuses (id, slug, name, email_domain, timezone)
values (
  '11111111-1111-4111-8111-111111111101',
  'ui',
  'Universitas Indonesia',
  'ui.ac.id',
  'Asia/Jakarta'
)
on conflict (slug) do update
set name = excluded.name,
    email_domain = excluded.email_domain,
    timezone = excluded.timezone;

-- 2. Faculties / Managing Units at Universitas Indonesia
insert into public.faculties (id, campus_id, slug, name, short_name)
values
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'fasilkom', 'Fakultas Ilmu Komputer', 'Fasilkom'),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111101', 'perpusat', 'Perpustakaan Pusat', 'Perpusat'),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111101', 'fmipa', 'Fakultas Matematika dan Ilmu Pengetahuan Alam', 'FMIPA'),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111101', 'fib', 'Fakultas Ilmu Pengetahuan Budaya', 'FIB'),
  ('22222222-2222-4222-8222-222222222205', '11111111-1111-4111-8111-111111111101', 'ft', 'Fakultas Teknik', 'FT'),
  ('22222222-2222-4222-8222-222222222206', '11111111-1111-4111-8111-111111111101', 'feb', 'Fakultas Ekonomi dan Bisnis', 'FEB')
on conflict (campus_id, slug) do update
set name = excluded.name,
    short_name = excluded.short_name;

-- 3. Pilot Faculty Admin Account (Admin Fasilkom UI)
insert into public.admin_users (id, campus_id, faculty_id, email, full_name)
values (
  '33333333-3333-4333-8333-333333333301',
  '11111111-1111-4111-8111-111111111101',
  '22222222-2222-4222-8222-222222222201',
  'admin.fasilkom@ui.ac.id',
  'Operator Fasilitas Fasilkom UI'
)
on conflict (email) do update
set faculty_id = excluded.faculty_id,
    full_name = excluded.full_name;

-- 4. Active Demo Faculty API Key for Fasilkom UI
insert into public.faculty_api_keys (id, faculty_id, label, key_hash, key_masked, is_active)
values (
  '44444444-4444-4444-8444-444444444401',
  '22222222-2222-4222-8222-222222222201',
  'Kunci Utama Edge Agent Fasilkom UI',
  'e00d09d4b9f9b07a6db5fd50209b677d9208935e95cf20d559e1774272118d4c',
  'selat_fk_fasilkom_••••••••••••stackitb',
  true
)
on conflict (key_hash) do update
set is_active = true,
    revoked_at = null;

-- 5. Study Rooms (Pilot Fasilkom UI: 3 rooms covering all CCTV states + 5 cross-faculty UI rooms matching Figma V3)
insert into public.rooms (
  id, campus_id, faculty_id, name, building_location, capacity,
  opening_hours, is_temporarily_closed, allowed_roles, access_method, access_note, facilities,
  is_paired, agent_instance_id, agent_version, camera_health, last_occupancy_count, last_captured_at, created_via
)
values
  -- [FASILKOM 1] Aktif / Terhubung -> Sepi (12 / 36)
  (
    '55555555-5555-4555-8555-555555555501',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222201',
    'Study Area Gedung Baru',
    'Gedung Baru Fasilkom Lt 2',
    36,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa Fasilkom', 'Mahasiswa UI', 'Dosen UI'],
    'Akses terbuka jam kuliah; malam hari tap KTM Fasilkom',
    'Harap menjaga ketenangan di area meja fokus.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area diskusi'],
    true,
    'PC-FASILKOM-01',
    '1.0.2',
    'ok',
    12,
    now() - interval '2 minutes',
    'admin_web'
  ),

  -- [FASILKOM 2] Pernah terhubung tapi agen putus 24 menit -> Tidak Ada Data Terkini (persis Figma DT-02 & A-01)
  (
    '55555555-5555-4555-8555-555555555502',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222201',
    'Lab Komputer Terbuka',
    'Gedung Baru Fasilkom Lt 3',
    30,
    '{"mon_fri": {"open": "07:30", "close": "21:00"}, "sat": {"open": "08:00", "close": "16:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa Fasilkom', 'Mahasiswa UI'],
    'Tap KTM di pintu kaca lantai 3',
    'Dilarang membawa makanan dan minuman ke meja komputer.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'PC Desktop'],
    true,
    'PC-FASILKOM-02',
    '1.0.1',
    'unknown',
    9,
    now() - interval '24 minutes',
    'admin_web'
  ),

  -- [FASILKOM 3] BELUM TERHUBUNG CCTV -> Siap dipilih langsung saat Live Demo Edge Agent!
  (
    '55555555-5555-4555-8555-555555555503',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222201',
    'Ruang Baca Fasilkom',
    'Gedung A Fasilkom Lt 1',
    28,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "20:00"}, "sun": {"open": "08:00", "close": "20:00"}}'::jsonb,
    false,
    array['Mahasiswa Fasilkom', 'Dosen UI', 'Staf UI'],
    'Tap KTM di gerbang pintu masuk',
    'Ruang fokus hening; tas di kursi tidak ikut dihitung.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    false,
    null,
    null,
    'unknown',
    null,
    null,
    'admin_web'
  ),

  -- [PERPUSAT] Ruang Baca Lantai 2 -> Sepi (10 / 40, persis Figma DT-02 & DT-03)
  (
    '55555555-5555-4555-8555-555555555504',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222202',
    'Ruang Baca Lantai 2',
    'Perpustakaan Pusat Lt 2',
    40,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa UI', 'Dosen UI', 'Staf UI'],
    'Tap KTM di gerbang pintu masuk',
    'Lupa KTM? Tunjukkan akun UI di aplikasi ke petugas.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true,
    'PC-PERPUS-01',
    '1.0.2',
    'ok',
    10,
    now() - interval '2 minutes',
    'admin_web'
  ),

  -- [FMIPA] Science Hub -> Kosong (0 / 32, persis Figma DT-02)
  (
    '55555555-5555-4555-8555-555555555505',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222203',
    'Science Hub',
    'Gedung B FMIPA Lt 1',
    32,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": {"open": "08:00", "close": "17:00"}}'::jsonb,
    false,
    array['Mahasiswa UI', 'Dosen UI'],
    'Akses langsung dengan KTM UI',
    'Tersedia papan tulis kaca untuk diskusi kelompok kecil.',
    array['Wi-Fi', 'Stopkontak', 'Papan tulis', 'Area diskusi'],
    true,
    'PC-FMIPA-01',
    '1.0.2',
    'ok',
    0,
    now() - interval '1 minute',
    'admin_web'
  ),

  -- [FIB] Study Space FIB -> Ramai (28 / 40, persis Figma DT-02)
  (
    '55555555-5555-4555-8555-555555555506',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222204',
    'Study Space FIB',
    'Gedung IX FIB Lt 2',
    40,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": {"open": "08:00", "close": "17:00"}}'::jsonb,
    false,
    array['Mahasiswa UI', 'Dosen UI', 'Staf UI'],
    'Akses terbuka selama jam operasional gedung',
    'Area semi-terbuka dekat taman fakultas.',
    array['Wi-Fi', 'Stopkontak', 'Area diskusi'],
    true,
    'PC-FIB-01',
    '1.0.2',
    'ok',
    28,
    now() - interval '3 minutes',
    'admin_web'
  ),

  -- [FT] Ruang Belajar Teknik -> Penuh (38 / 40, persis Figma DT-02)
  (
    '55555555-5555-4555-8555-555555555507',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222205',
    'Ruang Belajar Teknik',
    'Gedung K FT Lt 3',
    40,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa UI', 'Dosen UI'],
    'Tap KTM di pintu utama Gedung K',
    'Kapasitas cepat penuh menjelang jam ujian.',
    array['Wi-Fi', 'Stopkontak', 'AC'],
    true,
    'PC-FT-01',
    '1.0.1',
    'ok',
    38,
    now() - interval '2 minutes',
    'admin_web'
  ),

  -- [FEB] Ruang Diskusi FEB -> Tutup (persis Figma DT-02)
  (
    '55555555-5555-4555-8555-555555555508',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222206',
    'Ruang Diskusi FEB',
    'Gedung FEB Lt 1',
    24,
    '{"mon_fri": {"open": "07:00", "close": "16:00"}, "sat": null, "sun": null}'::jsonb,
    true,
    array['Mahasiswa UI'],
    'Reservasi atau tap KTM di resepsionis FEB',
    'Sedang ditutup sementara untuk pemeliharaan AC.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Layar proyektor'],
    true,
    'PC-FEB-01',
    '1.0.2',
    'ok',
    0,
    now() - interval '4 minutes',
    'admin_web'
  )
on conflict (id) do update
set name = excluded.name,
    building_location = excluded.building_location,
    capacity = excluded.capacity,
    opening_hours = excluded.opening_hours,
    is_temporarily_closed = excluded.is_temporarily_closed,
    is_paired = excluded.is_paired,
    agent_instance_id = excluded.agent_instance_id,
    agent_version = excluded.agent_version,
    camera_health = excluded.camera_health,
    last_occupancy_count = excluded.last_occupancy_count,
    last_captured_at = excluded.last_captured_at;

-- 6. Sample Student Condition Reports for Fasilkom UI Admin Queue
insert into public.room_reports (id, room_id, faculty_id, reporter_email, category, note, status)
values
  (
    '66666666-6666-4666-8666-666666666601',
    '55555555-5555-4555-8555-555555555502',
    '22222222-2222-4222-8222-222222222201',
    'mahasiswa1@ui.ac.id',
    'Lainnya',
    'Status Lab Komputer Terbuka tidak update sejak 20 menit lalu.',
    'baru'
  ),
  (
    '66666666-6666-4666-8666-666666666602',
    '55555555-5555-4555-8555-555555555501',
    '22222222-2222-4222-8222-222222222201',
    'mahasiswa2@ui.ac.id',
    'Fasilitas tidak berfungsi',
    'Dua stopkontak di meja pojok kiri Study Area Gedung Baru longgar.',
    'baru'
  )
on conflict (id) do nothing;
