-- =============================================================================
-- SELAT (STACK 2026 Finalist) — PostgreSQL Schema, RLS, & Realtime Setup
-- Migration: 001_init_selat.sql
-- Hardened per Supabase Security & Performance Advisors
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. CAMPUSES
-- -----------------------------------------------------------------------------
create table if not exists public.campuses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  email_domain text not null unique,
  timezone text not null default 'Asia/Jakarta',
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. FACULTIES / MANAGING UNITS (e.g., Fasilkom UI, Perpustakaan Pusat UI)
-- -----------------------------------------------------------------------------
create table if not exists public.faculties (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses(id) on delete cascade,
  slug text not null,
  name text not null,
  short_name text not null,
  created_at timestamptz not null default now(),
  unique (campus_id, slug)
);

create index if not exists idx_faculties_campus_id on public.faculties(campus_id);

-- -----------------------------------------------------------------------------
-- 3. ADMIN USERS (Bound per Faculty / Unit)
-- -----------------------------------------------------------------------------
create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  campus_id uuid not null references public.campuses(id) on delete cascade,
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_users_campus_id on public.admin_users(campus_id);
create index if not exists idx_admin_users_faculty_id on public.admin_users(faculty_id);

-- -----------------------------------------------------------------------------
-- 4. FACULTY API KEYS (1 Key identifies a Faculty across its CCTV Edge Agents)
--    Plaintext key is shown ONLY ONCE on creation; only SHA-256 hash is stored.
-- -----------------------------------------------------------------------------
create table if not exists public.faculty_api_keys (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  label text not null default 'Kunci Utama Edge Agent',
  key_hash text not null unique,
  key_masked text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);

create index if not exists idx_faculty_api_keys_faculty_id on public.faculty_api_keys(faculty_id);
create index if not exists idx_faculty_api_keys_active_hash on public.faculty_api_keys(key_hash) where is_active = true;

-- -----------------------------------------------------------------------------
-- 5. STUDY ROOMS
-- -----------------------------------------------------------------------------
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses(id) on delete cascade,
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  name text not null,
  building_location text not null,
  capacity integer not null check (capacity > 0 and capacity <= 2000),
  opening_hours jsonb not null default '{
    "mon_fri": {"open": "08:00", "close": "20:00"},
    "sat": {"open": "08:00", "close": "16:00"},
    "sun": null
  }'::jsonb,
  is_temporarily_closed boolean not null default false,
  allowed_roles text[] not null default array['Mahasiswa UI'],
  access_method text not null default 'Tap KTM di gerbang pintu masuk',
  access_note text default 'Lupa KTM? Tunjukkan akun kampus di aplikasi ke petugas.',
  facilities text[] not null default array['Wi-Fi', 'Stopkontak', 'AC'],

  -- Edge Agent pairing & live telemetry cache
  is_paired boolean not null default false,
  agent_instance_id text,
  agent_version text,
  camera_health text not null default 'unknown'
    check (camera_health in ('ok', 'degraded', 'error', 'unknown')),
  last_occupancy_count integer check (last_occupancy_count is null or last_occupancy_count >= 0),
  last_captured_at timestamptz,
  smoothing_enabled boolean not null default false,
  created_via text not null default 'admin_web'
    check (created_via in ('admin_web', 'edge_agent')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rooms_campus_id on public.rooms(campus_id);
create index if not exists idx_rooms_faculty_id on public.rooms(faculty_id);

-- -----------------------------------------------------------------------------
-- 6. OCCUPANCY READINGS (Count-only numerical audit trail — zero image data)
-- -----------------------------------------------------------------------------
create table if not exists public.occupancy_readings (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  raw_count integer not null check (raw_count >= 0),
  effective_count integer not null check (effective_count >= 0),
  captured_at timestamptz not null,
  received_at timestamptz not null default now(),
  agent_instance_id text,
  agent_version text,
  camera_health text not null default 'ok',
  source text not null default 'edge_agent'
);

create index if not exists idx_occupancy_readings_room_time
  on public.occupancy_readings(room_id, captured_at desc);
create index if not exists idx_occupancy_readings_faculty_id
  on public.occupancy_readings(faculty_id);

-- -----------------------------------------------------------------------------
-- 7. STUDENT CONDITION REPORTS (Exclusive moderation by Faculty Admin)
-- -----------------------------------------------------------------------------
create table if not exists public.room_reports (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  faculty_id uuid not null references public.faculties(id) on delete cascade,
  reporter_user_id uuid references auth.users(id) on delete set null,
  reporter_email text,
  category text not null check (category in (
    'Jumlah orang berbeda jauh',
    'Ruang tutup padahal tertulis buka',
    'Fasilitas tidak berfungsi',
    'Lainnya'
  )),
  note text,
  status text not null default 'baru'
    check (status in ('baru', 'diproses', 'selesai')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_room_reports_room_id on public.room_reports(room_id);
create index if not exists idx_room_reports_reporter_user_id on public.room_reports(reporter_user_id);
create index if not exists idx_room_reports_faculty_status
  on public.room_reports(faculty_id, status, created_at desc);

-- -----------------------------------------------------------------------------
-- 8. STUDENT FAVORITES
-- -----------------------------------------------------------------------------
create table if not exists public.student_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, room_id)
);

create index if not exists idx_student_favorites_room_id on public.student_favorites(room_id);

-- -----------------------------------------------------------------------------
-- UPDATED_AT TRIGGER (Fixed search_path = '' per Supabase Security Advisor)
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_rooms_updated_at on public.rooms;
create trigger trg_rooms_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

drop trigger if exists trg_room_reports_updated_at on public.room_reports;
create trigger trg_room_reports_updated_at
  before update on public.room_reports
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- ROW-LEVEL SECURITY (RLS) HELPER & POLICIES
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

alter table public.campuses enable row level security;
alter table public.faculties enable row level security;
alter table public.admin_users enable row level security;
alter table public.faculty_api_keys enable row level security;
alter table public.rooms enable row level security;
alter table public.occupancy_readings enable row level security;
alter table public.room_reports enable row level security;
alter table public.student_favorites enable row level security;

-- Explicit Data API grants (Supabase Principle #4)
grant usage on schema public to anon, authenticated;
grant select on public.campuses, public.faculties, public.rooms, public.occupancy_readings to anon, authenticated;
grant insert on public.room_reports to anon, authenticated;
grant select, update on public.room_reports to authenticated;
grant select on public.admin_users to authenticated;
grant select, insert, update, delete on public.faculty_api_keys, public.rooms, public.student_favorites to authenticated;

-- Campuses & Faculties: readable by students & guest mode
drop policy if exists campuses_select_public on public.campuses;
create policy campuses_select_public on public.campuses
  for select to anon, authenticated using (true);

drop policy if exists faculties_select_public on public.faculties;
create policy faculties_select_public on public.faculties
  for select to anon, authenticated using (true);

-- Admin users: each signed-in admin can inspect only their own faculty's admin profile
drop policy if exists admin_users_select_self on public.admin_users;
create policy admin_users_select_self on public.admin_users
  for select to authenticated
  using ((select public.is_faculty_admin(faculty_id)));

-- Faculty API Keys: strictly isolated to the owning Faculty Admin
drop policy if exists faculty_api_keys_admin_select on public.faculty_api_keys;
create policy faculty_api_keys_admin_select on public.faculty_api_keys
  for select to authenticated
  using ((select public.is_faculty_admin(faculty_id)));

drop policy if exists faculty_api_keys_admin_insert on public.faculty_api_keys;
create policy faculty_api_keys_admin_insert on public.faculty_api_keys
  for insert to authenticated
  with check ((select public.is_faculty_admin(faculty_id)));

drop policy if exists faculty_api_keys_admin_update on public.faculty_api_keys;
create policy faculty_api_keys_admin_update on public.faculty_api_keys
  for update to authenticated
  using ((select public.is_faculty_admin(faculty_id)))
  with check ((select public.is_faculty_admin(faculty_id)));

drop policy if exists faculty_api_keys_admin_delete on public.faculty_api_keys;
create policy faculty_api_keys_admin_delete on public.faculty_api_keys
  for delete to authenticated
  using ((select public.is_faculty_admin(faculty_id)));

-- Rooms: readable by everyone (Student Portal + Guest Mode DT-02G);
-- writable via client JWT only by that Faculty's Admin
drop policy if exists rooms_select_public on public.rooms;
create policy rooms_select_public on public.rooms
  for select to anon, authenticated using (true);

drop policy if exists rooms_admin_insert on public.rooms;
create policy rooms_admin_insert on public.rooms
  for insert to authenticated
  with check ((select public.is_faculty_admin(faculty_id)));

drop policy if exists rooms_admin_update on public.rooms;
create policy rooms_admin_update on public.rooms
  for update to authenticated
  using ((select public.is_faculty_admin(faculty_id)))
  with check ((select public.is_faculty_admin(faculty_id)));

drop policy if exists rooms_admin_delete on public.rooms;
create policy rooms_admin_delete on public.rooms
  for delete to authenticated
  using ((select public.is_faculty_admin(faculty_id)));

-- Occupancy Readings: readable for transparency/analytics; written by FastAPI Service Role
drop policy if exists occupancy_readings_select_public on public.occupancy_readings;
create policy occupancy_readings_select_public on public.occupancy_readings
  for select to anon, authenticated using (true);

-- Room Reports: anyone (student or guest) can submit a report referencing a valid room;
-- ONLY the owning Faculty Admin (or the signed-in reporter) can read/manage
drop policy if exists room_reports_insert_any on public.room_reports;
create policy room_reports_insert_any on public.room_reports
  for insert to anon, authenticated
  with check (
    room_id is not null
    and faculty_id is not null
    and length(coalesce(note, '')) <= 500
  );

drop policy if exists room_reports_admin_select on public.room_reports;
create policy room_reports_admin_select on public.room_reports
  for select to authenticated
  using (
    (select public.is_faculty_admin(faculty_id))
    or ((select auth.uid()) is not null and reporter_user_id = (select auth.uid()))
  );

drop policy if exists room_reports_admin_update on public.room_reports;
create policy room_reports_admin_update on public.room_reports
  for update to authenticated
  using ((select public.is_faculty_admin(faculty_id)))
  with check ((select public.is_faculty_admin(faculty_id)));

-- Student Favorites: private per student account
drop policy if exists student_favorites_own on public.student_favorites;
create policy student_favorites_own on public.student_favorites
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- SUPABASE REALTIME PUBLICATION (Instant live occupancy & report updates)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
    ) then
      alter publication supabase_realtime add table public.rooms;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_reports'
    ) then
      alter publication supabase_realtime add table public.room_reports;
    end if;
  end if;
end $$;
