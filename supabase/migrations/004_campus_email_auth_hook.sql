-- =============================================================================
-- SELAT — Database-Level Campus Academic Domain Guard (Supabase Auth Hook)
-- Migration: 004_campus_email_auth_hook.sql
--
-- Cara mengaktifkan (opsional setelah menjalankan SQL ini di SQL Editor):
--   Supabase Dashboard -> Authentication -> Hooks -> "Before User Created"
--   Pilih Postgres Function: public.hook_restrict_campus_email
-- =============================================================================

create or replace function public.hook_restrict_campus_email(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_domain text;
begin
  v_email := lower(trim(coalesce(event->'user'->>'email', '')));
  if v_email = '' or position('@' in v_email) = 0 then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 400,
        'message', 'Alamat email kampus wajib diisi.'
      )
    );
  end if;

  v_domain := split_part(v_email, '@', 2);

  -- Allow official Indonesian academic domains (*.ac.id, e.g. ui.ac.id, itpln.ac.id, apps.ipb.ac.id, mahasiswa.itb.ac.id, sbm-itb.ac.id)
  if v_domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)*\.ac\.id$' then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Hanya email resmi kampus (.ac.id) yang diizinkan mendaftar di SELAT.'
    )
  );
end;
$$;

grant execute on function public.hook_restrict_campus_email(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_restrict_campus_email(jsonb) from authenticated, anon, public;
