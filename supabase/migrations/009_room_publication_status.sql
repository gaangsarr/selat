-- =============================================================================
-- SELAT: Room Publication Lifecycle (draft -> configured -> published)
-- Migration: 009_room_publication_status.sql
--
-- Covers:
--   1. public.rooms.publication_status (backfill existing -> 'published', new default -> 'draft')
--   2. DB-level guard trigger preventing manual selection of 'configured'
--   3. RLS & public RPC filtering so students/guests only see 'published' rooms
--   4. Scoped Edge Agent RPCs (SHA-256 Faculty API Key):
--      - public.rpc_agent_list_rooms(p_key_hash)
--      - public.rpc_agent_mark_room_configured(p_key_hash, p_room_id, ...)
--      - public.rpc_agent_publish_room(p_key_hash, p_room_id)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SCHEMA: Add publication_status (backfill existing = published, new = draft)
-- -----------------------------------------------------------------------------
alter table public.rooms
  add column if not exists publication_status text not null default 'published';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_rooms_publication_status'
      and conrelid = 'public.rooms'::regclass
  ) then
    alter table public.rooms
      add constraint chk_rooms_publication_status
      check (publication_status in ('draft', 'configured', 'published'));
  end if;
end $$;

alter table public.rooms
  alter column publication_status set default 'draft';

create index if not exists idx_rooms_faculty_pub_status
  on public.rooms(faculty_id, publication_status);

-- -----------------------------------------------------------------------------
-- 2. TRIGGER GUARD: 'configured' can only be entered automatically via Edge Agent
-- -----------------------------------------------------------------------------
create or replace function public.guard_room_configured_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_allow text;
begin
  v_allow := pg_catalog.current_setting('selat.allow_configured_transition', true);
  if tg_op = 'INSERT' then
    if new.publication_status = 'configured' and coalesce(v_allow, '') <> '1' then
      raise exception 'CONFIGURED_STATUS_IS_AUTOMATIC_ONLY';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.publication_status = 'configured'
       and old.publication_status is distinct from 'configured'
       and coalesce(v_allow, '') <> '1' then
      raise exception 'CONFIGURED_STATUS_IS_AUTOMATIC_ONLY';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_rooms_guard_configured_status on public.rooms;
create trigger trg_rooms_guard_configured_status
  before insert or update on public.rooms
  for each row execute function public.guard_room_configured_status();

-- -----------------------------------------------------------------------------
-- 3. RLS & PUBLIC DIRECTORY / GATE: Hide draft & configured rooms from students
-- -----------------------------------------------------------------------------
drop policy if exists rooms_select_by_faculty_privacy on public.rooms;
create policy rooms_select_by_faculty_privacy on public.rooms
  for select to anon, authenticated
  using (
    (select public.is_faculty_admin(faculty_id))
    or (
      publication_status = 'published'
      and (select public.can_view_faculty_rooms(faculty_id))
    )
  );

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
  left join public.rooms r
    on r.faculty_id = f.id
   and r.publication_status = 'published'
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
    and r.publication_status = 'published'
  limit 1;
$$;

revoke execute on function public.get_room_access_gate(uuid) from public;
grant execute on function public.get_room_access_gate(uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. SCOPED EDGE AGENT RPCs (Authenticated via SHA-256 Faculty API Key)
-- -----------------------------------------------------------------------------
create or replace function public.rpc_agent_list_rooms(p_key_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_faculty_id uuid;
  v_rooms jsonb;
begin
  if p_key_hash is null or length(trim(p_key_hash)) <> 64 then
    raise exception 'INVALID_API_KEY';
  end if;

  select k.faculty_id
    into v_faculty_id
  from public.faculty_api_keys k
  where k.key_hash = lower(trim(p_key_hash))
    and k.is_active = true
  limit 1;

  if not found then
    raise exception 'INVALID_API_KEY';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'campus_id', r.campus_id,
        'faculty_id', r.faculty_id,
        'name', r.name,
        'building_location', r.building_location,
        'capacity', r.capacity,
        'opening_hours', r.opening_hours,
        'is_temporarily_closed', r.is_temporarily_closed,
        'is_paired', r.is_paired,
        'agent_instance_id', r.agent_instance_id,
        'agent_version', r.agent_version,
        'camera_health', r.camera_health,
        'last_occupancy_count', r.last_occupancy_count,
        'last_captured_at', r.last_captured_at,
        'publication_status', r.publication_status
      )
      order by r.name asc
    ),
    '[]'::jsonb
  )
  into v_rooms
  from public.rooms r
  where r.faculty_id = v_faculty_id;

  return v_rooms;
end;
$$;

create or replace function public.rpc_agent_mark_room_configured(
  p_key_hash text,
  p_room_id uuid,
  p_agent_instance_id text default null,
  p_agent_version text default '1.1.1'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_faculty_id uuid;
  v_room public.rooms;
  v_prev_status text;
begin
  if p_key_hash is null or length(trim(p_key_hash)) <> 64 then
    raise exception 'INVALID_API_KEY';
  end if;

  select k.faculty_id
    into v_faculty_id
  from public.faculty_api_keys k
  where k.key_hash = lower(trim(p_key_hash))
    and k.is_active = true
  limit 1;

  if not found then
    raise exception 'INVALID_API_KEY';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  limit 1;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if v_room.faculty_id <> v_faculty_id then
    raise exception 'FORBIDDEN_FACULTY_MISMATCH';
  end if;

  v_prev_status := v_room.publication_status;
  perform pg_catalog.set_config('selat.allow_configured_transition', '1', true);

  update public.rooms
     set is_paired = true,
         agent_version = coalesce(nullif(trim(coalesce(p_agent_version, '')), ''), agent_version),
         agent_instance_id = coalesce(
           nullif(trim(coalesce(p_agent_instance_id, '')), ''),
           agent_instance_id
         ),
         publication_status = case
           when publication_status = 'draft' then 'configured'
           else publication_status
         end
   where id = p_room_id
  returning * into v_room;

  return jsonb_build_object(
    'room_id', v_room.id,
    'room_name', v_room.name,
    'previous_status', v_prev_status,
    'publication_status', v_room.publication_status,
    'is_paired', v_room.is_paired
  );
end;
$$;

create or replace function public.rpc_agent_publish_room(
  p_key_hash text,
  p_room_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_faculty_id uuid;
  v_room public.rooms;
  v_prev_status text;
begin
  if p_key_hash is null or length(trim(p_key_hash)) <> 64 then
    raise exception 'INVALID_API_KEY';
  end if;

  select k.faculty_id
    into v_faculty_id
  from public.faculty_api_keys k
  where k.key_hash = lower(trim(p_key_hash))
    and k.is_active = true
  limit 1;

  if not found then
    raise exception 'INVALID_API_KEY';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  limit 1;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if v_room.faculty_id <> v_faculty_id then
    raise exception 'FORBIDDEN_FACULTY_MISMATCH';
  end if;

  v_prev_status := v_room.publication_status;

  if v_prev_status = 'draft' then
    raise exception 'ROOM_NOT_CONFIGURED_YET';
  end if;

  if v_prev_status = 'configured' then
    update public.rooms
       set publication_status = 'published'
     where id = p_room_id
    returning * into v_room;
  end if;

  return jsonb_build_object(
    'room_id', v_room.id,
    'room_name', v_room.name,
    'previous_status', v_prev_status,
    'publication_status', v_room.publication_status
  );
end;
$$;

revoke execute on function public.rpc_agent_list_rooms(text) from public;
revoke execute on function public.rpc_agent_mark_room_configured(text, uuid, text, text) from public;
revoke execute on function public.rpc_agent_publish_room(text, uuid) from public;

grant execute on function public.rpc_agent_list_rooms(text) to anon, authenticated, service_role;
grant execute on function public.rpc_agent_mark_room_configured(text, uuid, text, text) to anon, authenticated, service_role;
grant execute on function public.rpc_agent_publish_room(text, uuid) to anon, authenticated, service_role;
