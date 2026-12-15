-- =============================================================================
-- SELAT — Multi-Campus Directory & Per-Faculty Privacy Gate (RLS Hardened)
-- Migration: 006_multi_campus_faculty_privacy.sql
--
-- Mencakup:
--   1. Kolom public.faculties.require_campus_login (toggle privasi per fakultas/unit)
--   2. Fungsi RLS public.can_view_faculty_rooms(uuid) yang memeriksa:
--      - Publik (require_campus_login = false), ATAU
--      - Admin fakultas terkait (is_faculty_admin), ATAU
--      - User Supabase Auth terverifikasi dengan domain email sesuai campus.email_domain
--   3. Penegakan RLS SELECT pada public.rooms dan public.occupancy_readings
--   4. Hak UPDATE khusus kolom require_campus_login pada public.faculties untuk admin fakultas
--   5. RPC aman public.get_public_campus_directory() & public.get_room_access_gate(uuid)
--   6. Publikasi Realtime pada public.faculties
--   7. Seed 3 kampus (UI, IPB University, ITPLN), seluruh fakultas/sekolah, & ruang contoh
--      (dengan tetap mempertahankan 3 ruang pilot demo Edge Agent Fasilkom UI).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SCHEMA: Per-Faculty Privacy Toggle
-- -----------------------------------------------------------------------------
alter table public.faculties
  add column if not exists require_campus_login boolean not null default false;

create index if not exists idx_faculties_privacy
  on public.faculties(campus_id, require_campus_login);

-- -----------------------------------------------------------------------------
-- 2. RLS HELPERS: Ensure is_faculty_admin exists & add can_view_faculty_rooms
-- -----------------------------------------------------------------------------
create or replace function public.is_faculty_admin(target_faculty_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.faculty_id = target_faculty_id
      and (select auth.uid()) is not null
      and (
        au.auth_user_id = (select auth.uid())
        or (
          coalesce((select auth.jwt()) ->> 'email', '') <> ''
          and lower(au.email) = lower((select auth.jwt()) ->> 'email')
        )
      )
  );
$$;

revoke execute on function public.is_faculty_admin(uuid) from public;
grant execute on function public.is_faculty_admin(uuid) to authenticated, service_role;

create or replace function public.can_view_faculty_rooms(target_faculty_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.faculties f
    join public.campuses c on c.id = f.campus_id
    where f.id = target_faculty_id
      and (
        f.require_campus_login = false
        or public.is_faculty_admin(f.id)
        or (
          (select auth.uid()) is not null
          and coalesce((select auth.jwt()) ->> 'email', '') <> ''
          and (
            lower(split_part((select auth.jwt()) ->> 'email', '@', 2)) = lower(c.email_domain)
            or lower(split_part((select auth.jwt()) ->> 'email', '@', 2)) like ('%.' || lower(c.email_domain))
          )
        )
      )
  );
$$;

revoke execute on function public.can_view_faculty_rooms(uuid) from public;
grant execute on function public.can_view_faculty_rooms(uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. RLS POLICIES: Rooms, Occupancy Readings, and Faculty Privacy Update
-- -----------------------------------------------------------------------------
drop policy if exists rooms_select_public on public.rooms;
drop policy if exists rooms_select_by_faculty_privacy on public.rooms;
create policy rooms_select_by_faculty_privacy on public.rooms
  for select to anon, authenticated
  using ((select public.can_view_faculty_rooms(faculty_id)));

drop policy if exists occupancy_readings_select_public on public.occupancy_readings;
drop policy if exists occupancy_readings_select_by_faculty_privacy on public.occupancy_readings;
create policy occupancy_readings_select_by_faculty_privacy on public.occupancy_readings
  for select to anon, authenticated
  using ((select public.can_view_faculty_rooms(faculty_id)));

-- Faculty Admin can update ONLY require_campus_login on their own faculty
grant update (require_campus_login) on public.faculties to authenticated;

drop policy if exists faculties_admin_update_privacy on public.faculties;
create policy faculties_admin_update_privacy on public.faculties
  for update to authenticated
  using ((select public.is_faculty_admin(id)))
  with check ((select public.is_faculty_admin(id)));

-- -----------------------------------------------------------------------------
-- 4. SAFE PUBLIC RPCs (No leak of room names or occupancy for private units)
-- -----------------------------------------------------------------------------
create or replace function public.get_public_campus_directory()
returns table (
  campus_id uuid,
  campus_slug text,
  campus_name text,
  email_domain text,
  faculty_id uuid,
  faculty_slug text,
  faculty_name text,
  faculty_short_name text,
  require_campus_login boolean,
  room_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id as campus_id,
    c.slug as campus_slug,
    c.name as campus_name,
    c.email_domain as email_domain,
    f.id as faculty_id,
    f.slug as faculty_slug,
    f.name as faculty_name,
    f.short_name as faculty_short_name,
    f.require_campus_login as require_campus_login,
    count(r.id)::integer as room_count
  from public.campuses c
  left join public.faculties f on f.campus_id = c.id
  left join public.rooms r on r.faculty_id = f.id
  group by c.id, c.slug, c.name, c.email_domain, f.id, f.slug, f.name, f.short_name, f.require_campus_login
  order by c.name asc, f.name asc;
$$;

revoke execute on function public.get_public_campus_directory() from public;
grant execute on function public.get_public_campus_directory() to anon, authenticated, service_role;

create or replace function public.get_room_access_gate(p_room_id uuid)
returns table (
  exists_in_db boolean,
  campus_slug text,
  campus_name text,
  email_domain text,
  faculty_id uuid,
  faculty_name text,
  faculty_short_name text,
  require_campus_login boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    true as exists_in_db,
    c.slug as campus_slug,
    c.name as campus_name,
    c.email_domain as email_domain,
    f.id as faculty_id,
    f.name as faculty_name,
    f.short_name as faculty_short_name,
    f.require_campus_login as require_campus_login
  from public.rooms r
  join public.faculties f on f.id = r.faculty_id
  join public.campuses c on c.id = r.campus_id
  where r.id = p_room_id
  limit 1;
$$;

revoke execute on function public.get_room_access_gate(uuid) from public;
grant execute on function public.get_room_access_gate(uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME FOR FACULTIES (Instant privacy toggle sync)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'faculties'
    ) then
      alter publication supabase_realtime add table public.faculties;
    end if;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. SEED 3 CAMPUSES: Universitas Indonesia, IPB University, ITPLN
-- -----------------------------------------------------------------------------
insert into public.campuses (id, slug, name, email_domain, timezone)
values
  ('11111111-1111-4111-8111-111111111101', 'ui', 'Universitas Indonesia', 'ui.ac.id', 'Asia/Jakarta'),
  ('11111111-1111-4111-8111-111111111102', 'ipb', 'IPB University', 'ipb.ac.id', 'Asia/Jakarta'),
  ('11111111-1111-4111-8111-111111111103', 'itpln', 'Institut Teknologi PLN', 'itpln.ac.id', 'Asia/Jakarta')
on conflict (slug) do update
set name = excluded.name,
    email_domain = excluded.email_domain,
    timezone = excluded.timezone;

-- -----------------------------------------------------------------------------
-- 7. SEED FACULTIES / SCHOOLS FOR ALL 3 CAMPUSES
-- -----------------------------------------------------------------------------
-- 7A. Universitas Indonesia (UI): 16 Fakultas/Sekolah + Perpustakaan Pusat
insert into public.faculties (id, campus_id, slug, name, short_name, require_campus_login)
values
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'fasilkom', 'Fakultas Ilmu Komputer', 'Fasilkom', false),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111101', 'perpusat', 'Perpustakaan Pusat', 'Perpusat', false),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111101', 'fmipa', 'Fakultas Matematika dan Ilmu Pengetahuan Alam', 'FMIPA', false),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111101', 'fib', 'Fakultas Ilmu Pengetahuan Budaya', 'FIB', false),
  ('22222222-2222-4222-8222-222222222205', '11111111-1111-4111-8111-111111111101', 'ft', 'Fakultas Teknik', 'FT', false),
  ('22222222-2222-4222-8222-222222222206', '11111111-1111-4111-8111-111111111101', 'feb', 'Fakultas Ekonomi dan Bisnis', 'FEB', false),
  ('22222222-2222-4222-8222-222222222207', '11111111-1111-4111-8111-111111111101', 'fk', 'Fakultas Kedokteran', 'FK', true),
  ('22222222-2222-4222-8222-222222222208', '11111111-1111-4111-8111-111111111101', 'fkg', 'Fakultas Kedokteran Gigi', 'FKG', false),
  ('22222222-2222-4222-8222-222222222209', '11111111-1111-4111-8111-111111111101', 'fh', 'Fakultas Hukum', 'FH', true),
  ('22222222-2222-4222-8222-222222222210', '11111111-1111-4111-8111-111111111101', 'fpsi', 'Fakultas Psikologi', 'FPsi', false),
  ('22222222-2222-4222-8222-222222222211', '11111111-1111-4111-8111-111111111101', 'fisip', 'Fakultas Ilmu Sosial dan Ilmu Politik', 'FISIP', false),
  ('22222222-2222-4222-8222-222222222212', '11111111-1111-4111-8111-111111111101', 'fkm', 'Fakultas Kesehatan Masyarakat', 'FKM', false),
  ('22222222-2222-4222-8222-222222222213', '11111111-1111-4111-8111-111111111101', 'fik', 'Fakultas Ilmu Keperawatan', 'FIK', false),
  ('22222222-2222-4222-8222-222222222214', '11111111-1111-4111-8111-111111111101', 'ff', 'Fakultas Farmasi', 'FF', false),
  ('22222222-2222-4222-8222-222222222215', '11111111-1111-4111-8111-111111111101', 'fia', 'Fakultas Ilmu Administrasi', 'FIA', false),
  ('22222222-2222-4222-8222-222222222216', '11111111-1111-4111-8111-111111111101', 'sppb', 'Sekolah Pascasarjana Pembangunan Berkelanjutan', 'SPPB', false),
  ('22222222-2222-4222-8222-222222222217', '11111111-1111-4111-8111-111111111101', 'vokasi', 'Sekolah Vokasi', 'Vokasi UI', false)
on conflict (campus_id, slug) do update
set name = excluded.name,
    short_name = excluded.short_name;

-- 7B. IPB University: 13 Fakultas/Sekolah
insert into public.faculties (id, campus_id, slug, name, short_name, require_campus_login)
values
  ('22222222-2222-4222-8222-333333333301', '11111111-1111-4111-8111-111111111102', 'faperta', 'Fakultas Pertanian', 'Faperta', false),
  ('22222222-2222-4222-8222-333333333302', '11111111-1111-4111-8111-111111111102', 'fkh', 'Fakultas Kedokteran Hewan', 'FKH', false),
  ('22222222-2222-4222-8222-333333333303', '11111111-1111-4111-8111-111111111102', 'fpik', 'Fakultas Perikanan dan Ilmu Kelautan', 'FPIK', false),
  ('22222222-2222-4222-8222-333333333304', '11111111-1111-4111-8111-111111111102', 'fapet', 'Fakultas Peternakan', 'Fapet', false),
  ('22222222-2222-4222-8222-333333333305', '11111111-1111-4111-8111-111111111102', 'fahutan', 'Fakultas Kehutanan dan Lingkungan', 'Fahutan', false),
  ('22222222-2222-4222-8222-333333333306', '11111111-1111-4111-8111-111111111102', 'fateta', 'Fakultas Teknik dan Teknologi', 'FTek', false),
  ('22222222-2222-4222-8222-333333333307', '11111111-1111-4111-8111-111111111102', 'fmipa', 'Fakultas Matematika dan Ilmu Pengetahuan Alam', 'FMIPA IPB', false),
  ('22222222-2222-4222-8222-333333333308', '11111111-1111-4111-8111-111111111102', 'fem', 'Fakultas Ekonomi dan Manajemen', 'FEM', false),
  ('22222222-2222-4222-8222-333333333309', '11111111-1111-4111-8111-111111111102', 'fema', 'Fakultas Ekologi Manusia', 'FEMA', false),
  ('22222222-2222-4222-8222-333333333310', '11111111-1111-4111-8111-111111111102', 'fk', 'Fakultas Kedokteran', 'FK IPB', true),
  ('22222222-2222-4222-8222-333333333311', '11111111-1111-4111-8111-111111111102', 'sb', 'Sekolah Bisnis', 'SB IPB', true),
  ('22222222-2222-4222-8222-333333333312', '11111111-1111-4111-8111-111111111102', 'skhb', 'Sekolah Kedokteran Hewan dan Biomedis', 'SKHB', false),
  ('22222222-2222-4222-8222-333333333313', '11111111-1111-4111-8111-111111111102', 'ssmi', 'Sekolah Sains Data, Matematika, dan Informatika', 'SSMI', true)
on conflict (campus_id, slug) do update
set name = excluded.name,
    short_name = excluded.short_name;

-- 7C. Institut Teknologi PLN (ITPLN): 6 Fakultas/Sekolah
insert into public.faculties (id, campus_id, slug, name, short_name, require_campus_login)
values
  ('22222222-2222-4222-8222-444444444401', '11111111-1111-4111-8111-111111111103', 'fket', 'Fakultas Ketenagalistrikan dan Energi Terbarukan', 'FKET', false),
  ('22222222-2222-4222-8222-444444444402', '11111111-1111-4111-8111-111111111103', 'ften', 'Fakultas Telematika Energi', 'FTEN', true),
  ('22222222-2222-4222-8222-444444444403', '11111111-1111-4111-8111-111111111103', 'ftik', 'Fakultas Teknologi Infrastruktur dan Kewilayahan', 'FTIK', false),
  ('22222222-2222-4222-8222-444444444404', '11111111-1111-4111-8111-111111111103', 'ftbe', 'Fakultas Teknologi dan Bisnis Energi', 'FTBE', false),
  ('22222222-2222-4222-8222-444444444405', '11111111-1111-4111-8111-111111111103', 'vokasi', 'Sekolah Vokasi', 'Vokasi ITPLN', false),
  ('22222222-2222-4222-8222-444444444406', '11111111-1111-4111-8111-111111111103', 'pascasarjana', 'Sekolah Pascasarjana', 'Pascasarjana', true)
on conflict (campus_id, slug) do update
set name = excluded.name,
    short_name = excluded.short_name;

-- -----------------------------------------------------------------------------
-- 8. SEED SAMPLE ACTIVE STUDY ROOMS (UI Fakultas Lain, IPB University, ITPLN)
--    Catatan: 3 ruang pilot Fasilkom UI (5555..5501..5503) TIDAK diubah di sini
--    agar tetap siap untuk Live Demo Edge Agent.
-- -----------------------------------------------------------------------------
insert into public.rooms (
  id, campus_id, faculty_id, name, building_location, capacity,
  opening_hours, is_temporarily_closed, allowed_roles, access_method, access_note, facilities,
  is_paired, agent_instance_id, agent_version, camera_health, last_occupancy_count, last_captured_at, created_via
)
values
  -- ===== UNIVERSITAS INDONESIA (Ruang tambahan lintas fakultas) =====
  (
    '55555555-5555-4555-8555-555555555511',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222207', -- FK (Privat)
    'Ruang Baca Rumpun Ilmu Kesehatan',
    'Gedung RIK UI Lt 2',
    45,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa FK UI', 'Mahasiswa RIK UI', 'Dosen UI'],
    'Tap KTM UI di gerbang perpustakaan RIK',
    'Area tenang khusus studi literatur medis.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-FKUI-01', '1.0.2', 'ok', 14, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555512',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222208', -- FKG
    'Student Lounge FKG',
    'Gedung FKG Kampus Salemba Lt 2',
    28,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "16:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa FKG UI', 'Mahasiswa UI'],
    'Akses terbuka jam operasional gedung',
    'Tersedia meja kelompok untuk diskusi kasus klinis.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area diskusi'],
    true, 'PC-FKGUI-01', '1.0.2', 'ok', 8, now() - interval '3 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555513',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222209', -- FH (Privat)
    'Ruang Riset Perpustakaan Hukum',
    'Gedung Balai Sidang FH UI Lt 2',
    50,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa FH UI', 'Dosen FH UI'],
    'Tap KTM FH UI di meja sirkulasi',
    'Harap simpan tas besar di loker depan.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-FHUI-01', '1.0.2', 'ok', 22, now() - interval '1 minute', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555514',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222210', -- FPsi
    'Taman Baca Psikologi',
    'Gedung D FPsi UI Lt 1',
    34,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": {"open": "08:00", "close": "17:00"}}'::jsonb,
    false,
    array['Mahasiswa UI', 'Dosen UI'],
    'Akses langsung selama gedung buka',
    'Pencahayaan alami menghadap taman fakultas.',
    array['Wi-Fi', 'Stopkontak', 'Area diskusi'],
    true, 'PC-FPSI-01', '1.0.2', 'ok', 11, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555515',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222211', -- FISIP
    'Co-Working Selasar FISIP',
    'Gedung B FISIP UI Lt 1',
    42,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa UI', 'Dosen UI'],
    'Akses terbuka tanpa reservasi',
    'Cocok untuk diskusi kelompok dan kerja tugas bersama.',
    array['Wi-Fi', 'Stopkontak', 'Area diskusi', 'Papan tulis'],
    true, 'PC-FISIP-01', '1.0.2', 'ok', 26, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555516',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222212', -- FKM
    'Ruang Belajar Gedung G FKM',
    'Gedung G FKM UI Lt 2',
    30,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "16:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa FKM UI', 'Mahasiswa UI'],
    'Tap KTM di pintu masuk lantai 2',
    'Meja individu tersedia di sisi barat.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-FKM-01', '1.0.2', 'ok', 6, now() - interval '3 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555517',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222213', -- FIK
    'Pojok Studi FIK',
    'Gedung Pendidikan FIK UI Lt 1',
    24,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "16:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa FIK UI', 'Mahasiswa UI'],
    'Akses langsung dengan KTM UI',
    'Stopkontak tersedia di setiap meja panjang.',
    array['Wi-Fi', 'Stopkontak', 'AC'],
    true, 'PC-FIK-01', '1.0.2', 'ok', 0, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555518',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222214', -- FF
    'Ruang Baca Farmasi',
    'Gedung Farmasi UI Lt 2',
    32,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa Farmasi UI', 'Mahasiswa UI'],
    'Tap KTM di resepsionis perpustakaan',
    'Ruang fokus hening untuk penyusunan laporan praktikum.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-FFUI-01', '1.0.2', 'ok', 10, now() - interval '1 minute', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555519',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222215', -- FIA
    'Ruang Kolaborasi FIA',
    'Gedung M FIA UI Lt 2',
    36,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": {"open": "08:00", "close": "17:00"}}'::jsonb,
    false,
    array['Mahasiswa FIA UI', 'Mahasiswa UI'],
    'Akses terbuka jam kuliah',
    'Tersedia papan tulis dan layar presentasi.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Papan tulis', 'Area diskusi'],
    true, 'PC-FIA-01', '1.0.2', 'ok', 15, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555520',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222216', -- SPPB
    'Ruang Riset Pascasarjana SPPB',
    'Gedung IASTH UI Salemba Lt 3',
    26,
    '{"mon_fri": {"open": "07:30", "close": "21:30"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa Pascasarjana UI', 'Dosen UI'],
    'Tap KTM di gerbang lantai 3',
    'Meja kerja luas untuk riset tesis dan disertasi.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-SPPB-01', '1.0.2', 'ok', 9, now() - interval '3 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-555555555521',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222217', -- Vokasi UI
    'Creative Study Hub Vokasi',
    'Gedung VA Program Vokasi UI Lt 1',
    40,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa Vokasi UI', 'Mahasiswa UI'],
    'Akses langsung selama jam buka gedung',
    'Cocok untuk pengerjaan proyek kelompok.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area diskusi'],
    true, 'PC-VOKUI-01', '1.0.2', 'ok', 18, now() - interval '2 minutes', 'admin_web'
  ),

  -- ===== IPB UNIVERSITY =====
  (
    '55555555-5555-4555-8555-666666666601',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333301', -- Faperta
    'Ruang Baca Agronomi',
    'Gedung Faperta Wing 18 Lt 2, Dramaga',
    40,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa IPB', 'Dosen IPB'],
    'Tap KTM IPB di pintu masuk ruang baca',
    'Area hening dilengkapi stopkontak tiap kursi.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-IPB-FAPERTA', '1.0.2', 'ok', 11, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666602',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333302', -- FKH
    'Ruang Diskusi FKH',
    'Gedung FKH IPB Lt 1, Dramaga',
    30,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa IPB'],
    'Akses terbuka dengan KTM IPB',
    'Meja kelompok untuk diskusi praktikum.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area diskusi'],
    true, 'PC-IPB-FKH', '1.0.2', 'ok', 0, now() - interval '1 minute', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666603',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333303', -- FPIK
    'Study Deck Kelautan',
    'Gedung FPIK IPB Lt 2, Dramaga',
    36,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa IPB', 'Dosen IPB'],
    'Akses langsung selama jam buka gedung',
    'Area semi-terbuka dengan meja kolaborasi.',
    array['Wi-Fi', 'Stopkontak', 'Area diskusi'],
    true, 'PC-IPB-FPIK', '1.0.2', 'ok', 21, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666604',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333304', -- Fapet
    'Pojok Literasi Peternakan',
    'Gedung Fapet IPB Lt 2, Dramaga',
    28,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "16:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa IPB'],
    'Tap KTM di pintu kaca lantai 2',
    'Dilengkapi papan tulis untuk belajar kelompok.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Papan tulis'],
    true, 'PC-IPB-FAPET', '1.0.2', 'ok', 7, now() - interval '3 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666605',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333305', -- Fahutan
    'Sylva Study Corner',
    'Gedung Fahutan IPB Lt 1, Dramaga',
    32,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa IPB', 'Dosen IPB'],
    'Akses terbuka jam operasional kampus',
    'Suasana teduh dekat arboretum fakultas.',
    array['Wi-Fi', 'Stopkontak', 'Area diskusi'],
    true, 'PC-IPB-FAHUTAN', '1.0.2', 'ok', 13, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666606',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333306', -- Fateta / FTek
    'Ruang Belajar Fateta',
    'Gedung Fateta IPB Lt 2, Dramaga',
    44,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa IPB'],
    'Tap KTM di gerbang koridor',
    'Meja panjang dengan jalur listrik lantai.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area diskusi'],
    true, 'PC-IPB-FATETA', '1.0.2', 'ok', 39, now() - interval '1 minute', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666607',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333307', -- FMIPA IPB
    'Co-Working FMIPA IPB',
    'Gedung FMIPA Wing 1 Lt 1, Dramaga',
    40,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa IPB', 'Dosen IPB'],
    'Akses langsung selama jam buka',
    'Zona tenang di bagian dalam, diskusi di depan.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang', 'Area diskusi'],
    true, 'PC-IPB-FMIPA', '1.0.2', 'ok', 16, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666608',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333308', -- FEM
    'Student Hub FEM',
    'Gedung FEM IPB Lt 2, Dramaga',
    38,
    '{"mon_fri": {"open": "07:00", "close": "21:30"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa IPB'],
    'Akses terbuka jam kuliah',
    'Dilengkapi ruang diskusi mini tanpa reservasi.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Papan tulis'],
    true, 'PC-IPB-FEM', '1.0.2', 'ok', 24, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666609',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333309', -- FEMA
    'Ruang Baca Ekologi Manusia',
    'Gedung FEMA IPB Lt 1, Dramaga',
    30,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "16:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa IPB'],
    'Tap KTM di pintu masuk',
    'Tersedia bilik baca individual.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-IPB-FEMA', '1.0.2', 'ok', 9, now() - interval '3 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666610',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333310', -- FK IPB (Privat)
    'Ruang Studi Klinis FK IPB',
    'Gedung Fakultas Kedokteran IPB Lt 2',
    34,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa FK IPB', 'Mahasiswa IPB'],
    'Tap KTM IPB di akses pintu utama',
    'Khusus sivitas IPB terverifikasi.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-IPB-FK', '1.0.2', 'ok', 12, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666611',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333311', -- SB IPB (Privat)
    'Executive Study Lounge SB IPB',
    'Kampus SB IPB Pajajaran Lt 2, Bogor',
    36,
    '{"mon_fri": {"open": "07:30", "close": "21:30"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "17:00"}}'::jsonb,
    false,
    array['Mahasiswa SB IPB', 'Mahasiswa IPB'],
    'Tap kartu mahasiswa SB IPB di resepsionis',
    'Tersedia proyektor mini untuk latihan presentasi.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Layar proyektor', 'Area diskusi'],
    true, 'PC-IPB-SB', '1.0.2', 'ok', 14, now() - interval '1 minute', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666612',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333312', -- SKHB
    'Ruang Baca Biomedis SKHB',
    'Gedung SKHB IPB Lt 2, Dramaga',
    32,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa IPB', 'Dosen IPB'],
    'Akses KTM IPB di lantai 2',
    'Zona fokus untuk membaca jurnal dan buku teks.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-IPB-SKHB', '1.0.2', 'ok', 8, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-666666666613',
    '11111111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-333333333313', -- SSMI (Privat)
    'Data Science Collaborative Lab',
    'Gedung SSMI IPB Lt 3, Dramaga',
    42,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa SSMI IPB', 'Mahasiswa IPB'],
    'Tap KTM IPB di pintu kaca lantai 3',
    'Dilengkapi monitor eksternal dan papan tulis kaca.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Papan tulis', 'Area diskusi'],
    true, 'PC-IPB-SSMI', '1.0.2', 'ok', 19, now() - interval '2 minutes', 'admin_web'
  ),

  -- ===== INSTITUT TEKNOLOGI PLN (ITPLN) =====
  (
    '55555555-5555-4555-8555-777777777701',
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-444444444401', -- FKET
    'Ruang Belajar Energi Terbarukan',
    'Menara PLN Kampus Duri Kosambi Lt 4',
    36,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa ITPLN', 'Dosen ITPLN'],
    'Tap KTM ITPLN di lobi lift',
    'Meja fokus dan stopkontak di setiap baris kursi.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-ITPLN-FKET', '1.0.2', 'ok', 10, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-777777777702',
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-444444444402', -- FTEN (Privat)
    'Telematika Innovation Space',
    'Menara PLN Kampus Duri Kosambi Lt 6',
    40,
    '{"mon_fri": {"open": "07:00", "close": "22:00"}, "sat": {"open": "08:00", "close": "18:00"}, "sun": {"open": "08:00", "close": "18:00"}}'::jsonb,
    false,
    array['Mahasiswa FTEN ITPLN', 'Mahasiswa ITPLN'],
    'Tap KTM ITPLN di pintu ruang FTEN',
    'Khusus sivitas terverifikasi @itpln.ac.id.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Papan tulis', 'Area diskusi'],
    true, 'PC-ITPLN-FTEN', '1.0.2', 'ok', 17, now() - interval '1 minute', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-777777777703',
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-444444444403', -- FTIK
    'Studio Baca Infrastruktur FTIK',
    'Menara PLN Kampus Duri Kosambi Lt 5',
    32,
    '{"mon_fri": {"open": "07:00", "close": "21:30"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa ITPLN'],
    'Akses terbuka jam operasional menara',
    'Meja lebar cocok untuk gambar teknik dan laptop.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area diskusi'],
    true, 'PC-ITPLN-FTIK', '1.0.2', 'ok', 20, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-777777777704',
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-444444444404', -- FTBE
    'Energy Business Lounge',
    'Menara PLN Kampus Duri Kosambi Lt 7',
    30,
    '{"mon_fri": {"open": "07:00", "close": "21:30"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": {"open": "08:00", "close": "17:00"}}'::jsonb,
    false,
    array['Mahasiswa ITPLN', 'Dosen ITPLN'],
    'Akses langsung selama jam buka',
    'Area diskusi bisnis energi dan kerja kelompok.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area diskusi'],
    true, 'PC-ITPLN-FTBE', '1.0.2', 'ok', 0, now() - interval '2 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-777777777705',
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-444444444405', -- Vokasi ITPLN
    'Ruang Belajar Praktik Vokasi',
    'Gedung Vokasi ITPLN Lt 2',
    28,
    '{"mon_fri": {"open": "07:00", "close": "21:00"}, "sat": {"open": "08:00", "close": "16:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa Vokasi ITPLN', 'Mahasiswa ITPLN'],
    'Tap KTM di meja petugas lantai 2',
    'Tersedia jalur listrik di setiap meja kerja.',
    array['Wi-Fi', 'Stopkontak', 'AC'],
    true, 'PC-ITPLN-VOK', '1.0.2', 'ok', 25, now() - interval '3 minutes', 'admin_web'
  ),
  (
    '55555555-5555-4555-8555-777777777706',
    '11111111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-444444444406', -- Pascasarjana ITPLN (Privat)
    'Ruang Riset Pascasarjana ITPLN',
    'Menara PLN Kampus Duri Kosambi Lt 10',
    24,
    '{"mon_fri": {"open": "07:30", "close": "21:30"}, "sat": {"open": "08:00", "close": "17:00"}, "sun": null}'::jsonb,
    false,
    array['Mahasiswa Pascasarjana ITPLN', 'Dosen ITPLN'],
    'Tap KTM Pascasarjana di akses lantai 10',
    'Zona fokus hening khusus sivitas ITPLN.',
    array['Wi-Fi', 'Stopkontak', 'AC', 'Area tenang'],
    true, 'PC-ITPLN-PASCA', '1.0.2', 'ok', 7, now() - interval '2 minutes', 'admin_web'
  )
on conflict (id) do update
set name = excluded.name,
    building_location = excluded.building_location,
    capacity = excluded.capacity,
    opening_hours = excluded.opening_hours,
    is_temporarily_closed = excluded.is_temporarily_closed,
    allowed_roles = excluded.allowed_roles,
    access_method = excluded.access_method,
    access_note = excluded.access_note,
    facilities = excluded.facilities,
    is_paired = excluded.is_paired,
    agent_instance_id = excluded.agent_instance_id,
    agent_version = excluded.agent_version,
    camera_health = excluded.camera_health,
    last_occupancy_count = excluded.last_occupancy_count,
    last_captured_at = excluded.last_captured_at;
