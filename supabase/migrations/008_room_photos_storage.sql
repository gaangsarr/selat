-- =============================================================================
-- SELAT: Optional Room Photos (Max 3) + Supabase Storage Bucket & RLS
-- Migration: 008_room_photos_storage.sql
--
-- Covers:
--   1. public.rooms.photo_urls (text[] not null default '{}', max 3 items)
--   2. Public Storage bucket `room-photos` (2 MiB limit, JPG/PNG/WebP only)
--   3. Safe UUID path helper public.storage_object_faculty_id(text)
--   4. Scoped storage.objects RLS policies restricted to owning Faculty Admin
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SCHEMA: Optional room photo URLs array (max 3 photos per room)
-- -----------------------------------------------------------------------------
alter table public.rooms
  add column if not exists photo_urls text[] not null default '{}'::text[];

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_rooms_photo_urls_max3'
      and conrelid = 'public.rooms'::regclass
  ) then
    alter table public.rooms
      add constraint chk_rooms_photo_urls_max3
      check (cardinality(photo_urls) <= 3);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. STORAGE BUCKET: Public CDN bucket tuned for Supabase Free Tier quotas
--    2 MiB max per object (browser compresses to WebP/JPEG <= 2 MiB before upload)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'room-photos',
  'room-photos',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 3. HELPER: Extract faculty UUID from object path `<faculty_id>/<room_id>/<file>`
-- -----------------------------------------------------------------------------
create or replace function public.storage_object_faculty_id(object_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when pg_catalog.split_part(coalesce(object_name, ''), '/', 1)
         ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then pg_catalog.split_part(object_name, '/', 1)::uuid
    else null
  end;
$$;

revoke execute on function public.storage_object_faculty_id(text) from public;
grant execute on function public.storage_object_faculty_id(text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. STORAGE RLS POLICIES (SELECT public CDN; INSERT/UPDATE/DELETE Faculty Admin only)
-- -----------------------------------------------------------------------------
drop policy if exists room_photos_select_public on storage.objects;
create policy room_photos_select_public on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'room-photos');

drop policy if exists room_photos_admin_insert on storage.objects;
create policy room_photos_admin_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'room-photos'
    and (select public.is_faculty_admin(public.storage_object_faculty_id(name)))
  );

drop policy if exists room_photos_admin_update on storage.objects;
create policy room_photos_admin_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'room-photos'
    and (select public.is_faculty_admin(public.storage_object_faculty_id(name)))
  )
  with check (
    bucket_id = 'room-photos'
    and (select public.is_faculty_admin(public.storage_object_faculty_id(name)))
  );

drop policy if exists room_photos_admin_delete on storage.objects;
create policy room_photos_admin_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'room-photos'
    and (select public.is_faculty_admin(public.storage_object_faculty_id(name)))
  );
