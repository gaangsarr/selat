-- =============================================================================
-- SELAT - Same-Campus Favorite Guard (RLS Hardened)
-- Migration: 007_favorites_same_campus_rls.sql
--
-- Memastikan mahasiswa hanya dapat menyimpan (INSERT/UPDATE) favorit untuk
-- ruang belajar yang berasal dari kampus sesuai domain email resminya.
-- =============================================================================

create or replace function public.can_favorite_room(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rooms r
    join public.faculties f on f.id = r.faculty_id
    join public.campuses c on c.id = f.campus_id
    where r.id = target_room_id
      and (select auth.uid()) is not null
      and coalesce((select auth.jwt()) ->> 'email', '') <> ''
      and (
        lower(split_part((select auth.jwt()) ->> 'email', '@', 2)) = lower(c.email_domain)
        or lower(split_part((select auth.jwt()) ->> 'email', '@', 2)) like ('%.' || lower(c.email_domain))
      )
  );
$$;

revoke execute on function public.can_favorite_room(uuid) from public;
grant execute on function public.can_favorite_room(uuid) to authenticated, service_role;

drop policy if exists student_favorites_own on public.student_favorites;
drop policy if exists student_favorites_select_own on public.student_favorites;
drop policy if exists student_favorites_delete_own on public.student_favorites;
drop policy if exists student_favorites_insert_same_campus on public.student_favorites;
drop policy if exists student_favorites_update_same_campus on public.student_favorites;

create policy student_favorites_select_own on public.student_favorites
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy student_favorites_delete_own on public.student_favorites
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy student_favorites_insert_same_campus on public.student_favorites
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select public.can_favorite_room(room_id))
  );

create policy student_favorites_update_same_campus on public.student_favorites
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (select public.can_favorite_room(room_id))
  );
