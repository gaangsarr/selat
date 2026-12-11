-- =============================================================================
-- SELAT — RLS Helper Hardening (`private` schema) & Scoped Edge Agent RPCs
-- Migration: 002_agent_rpc_functions.sql
-- =============================================================================

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.is_faculty_admin(target_faculty_id uuid)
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

revoke execute on function private.is_faculty_admin(uuid) from public;
grant execute on function private.is_faculty_admin(uuid) to authenticated, service_role;

drop policy if exists admin_users_select_self on public.admin_users;
create policy admin_users_select_self on public.admin_users
  for select to authenticated using ((select private.is_faculty_admin(faculty_id)));

drop policy if exists faculty_api_keys_admin_select on public.faculty_api_keys;
create policy faculty_api_keys_admin_select on public.faculty_api_keys
  for select to authenticated using ((select private.is_faculty_admin(faculty_id)));

drop policy if exists faculty_api_keys_admin_insert on public.faculty_api_keys;
create policy faculty_api_keys_admin_insert on public.faculty_api_keys
  for insert to authenticated with check ((select private.is_faculty_admin(faculty_id)));

drop policy if exists faculty_api_keys_admin_update on public.faculty_api_keys;
create policy faculty_api_keys_admin_update on public.faculty_api_keys
  for update to authenticated
  using ((select private.is_faculty_admin(faculty_id)))
  with check ((select private.is_faculty_admin(faculty_id)));

drop policy if exists faculty_api_keys_admin_delete on public.faculty_api_keys;
create policy faculty_api_keys_admin_delete on public.faculty_api_keys
  for delete to authenticated using ((select private.is_faculty_admin(faculty_id)));

drop policy if exists rooms_admin_insert on public.rooms;
create policy rooms_admin_insert on public.rooms
  for insert to authenticated with check ((select private.is_faculty_admin(faculty_id)));

drop policy if exists rooms_admin_update on public.rooms;
create policy rooms_admin_update on public.rooms
  for update to authenticated
  using ((select private.is_faculty_admin(faculty_id)))
  with check ((select private.is_faculty_admin(faculty_id)));

drop policy if exists rooms_admin_delete on public.rooms;
create policy rooms_admin_delete on public.rooms
  for delete to authenticated using ((select private.is_faculty_admin(faculty_id)));

drop policy if exists room_reports_admin_select on public.room_reports;
create policy room_reports_admin_select on public.room_reports
  for select to authenticated
  using (
    (select private.is_faculty_admin(faculty_id))
    or ((select auth.uid()) is not null and reporter_user_id = (select auth.uid()))
  );

drop policy if exists room_reports_admin_update on public.room_reports;
create policy room_reports_admin_update on public.room_reports
  for update to authenticated
  using ((select private.is_faculty_admin(faculty_id)))
  with check ((select private.is_faculty_admin(faculty_id)));

drop function if exists public.is_faculty_admin(uuid);

-- Scoped Edge Agent RPC endpoints
create or replace function public.rpc_verify_faculty_key(p_key_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  if p_key_hash is null or length(trim(p_key_hash)) <> 64 then
    return null;
  end if;

  select k.id as key_id, f.id as fac_id, f.slug, f.name, f.short_name
    into v_row
  from public.faculty_api_keys k
  join public.faculties f on f.id = k.faculty_id
  where k.key_hash = lower(trim(p_key_hash))
    and k.is_active = true
  limit 1;

  if not found then
    return null;
  end if;

  update public.faculty_api_keys
     set last_used_at = now()
   where id = v_row.key_id;

  return jsonb_build_object(
    'key_id', v_row.key_id,
    'id', v_row.fac_id,
    'slug', v_row.slug,
    'name', v_row.name,
    'short_name', v_row.short_name
  );
end;
$$;

create or replace function public.rpc_agent_quick_create_room(
  p_key_hash text,
  p_name text,
  p_building_location text,
  p_capacity integer,
  p_opening_hours jsonb,
  p_facilities text[],
  p_agent_instance_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fac record;
  v_room public.rooms;
begin
  select f.id, f.campus_id, f.short_name
    into v_fac
  from public.faculty_api_keys k
  join public.faculties f on f.id = k.faculty_id
  where k.key_hash = lower(trim(p_key_hash))
    and k.is_active = true
  limit 1;

  if not found then
    raise exception 'INVALID_API_KEY';
  end if;

  insert into public.rooms (
    campus_id, faculty_id, name, building_location, capacity,
    opening_hours, allowed_roles, access_method, access_note, facilities,
    is_paired, agent_instance_id, camera_health, created_via
  )
  values (
    v_fac.campus_id,
    v_fac.id,
    trim(p_name),
    trim(p_building_location),
    p_capacity,
    p_opening_hours,
    array['Mahasiswa ' || v_fac.short_name, 'Mahasiswa UI'],
    'Tap KTM di gerbang pintu masuk',
    'Ruangan didaftarkan melalui Selat Edge Agent.',
    coalesce(p_facilities, array['Wi-Fi', 'Stopkontak', 'AC']),
    (p_agent_instance_id is not null and length(trim(p_agent_instance_id)) > 0),
    nullif(trim(coalesce(p_agent_instance_id, '')), ''),
    'unknown',
    'edge_agent'
  )
  returning * into v_room;

  return to_jsonb(v_room);
end;
$$;

create or replace function public.rpc_agent_ingest_occupancy(
  p_key_hash text,
  p_room_id uuid,
  p_raw_count integer,
  p_effective_count integer,
  p_captured_at timestamptz,
  p_agent_version text default '1.0.2',
  p_agent_instance_id text default null,
  p_camera_health text default 'ok',
  p_source text default 'edge_agent'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_faculty_id uuid;
  v_room public.rooms;
begin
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

  insert into public.occupancy_readings (
    room_id, faculty_id, raw_count, effective_count, captured_at,
    agent_instance_id, agent_version, camera_health, source
  )
  values (
    p_room_id, v_faculty_id, p_raw_count, p_effective_count, p_captured_at,
    nullif(trim(coalesce(p_agent_instance_id, '')), ''),
    coalesce(p_agent_version, '1.0.2'),
    coalesce(p_camera_health, 'ok'),
    coalesce(p_source, 'edge_agent')
  );

  update public.rooms
     set is_paired = true,
         last_occupancy_count = p_effective_count,
         last_captured_at = p_captured_at,
         agent_version = coalesce(p_agent_version, agent_version),
         camera_health = coalesce(p_camera_health, 'ok'),
         agent_instance_id = coalesce(
           nullif(trim(coalesce(p_agent_instance_id, '')), ''),
           agent_instance_id
         )
   where id = p_room_id
  returning * into v_room;

  return to_jsonb(v_room);
end;
$$;

revoke execute on function public.rpc_verify_faculty_key(text) from public;
revoke execute on function public.rpc_agent_quick_create_room(text, text, text, integer, jsonb, text[], text) from public;
revoke execute on function public.rpc_agent_ingest_occupancy(text, uuid, integer, integer, timestamptz, text, text, text, text) from public;

grant execute on function public.rpc_verify_faculty_key(text) to anon, authenticated, service_role;
grant execute on function public.rpc_agent_quick_create_room(text, text, text, integer, jsonb, text[], text) to anon, authenticated, service_role;
grant execute on function public.rpc_agent_ingest_occupancy(text, uuid, integer, integer, timestamptz, text, text, text, text) to anon, authenticated, service_role;
