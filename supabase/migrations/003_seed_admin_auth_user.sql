-- =============================================================================
-- SELAT (STACK 2026 Finalist) - Provision Confirmed Fasilkom Admin Auth User
-- Migration: 003_seed_admin_auth_user.sql
-- Email: admin.fasilkom@ui.ac.id
-- Default Demo Password: FasilkomUI2026!
-- =============================================================================

do $$
declare
  v_user_id uuid;
  v_email text := 'admin.fasilkom@ui.ac.id';
  v_password text := 'FasilkomUI2026!';
begin
  select id into v_user_id
  from auth.users
  where lower(email) = lower(v_email)
  limit 1;

  if v_user_id is null then
    v_user_id := '77777777-7777-4777-8777-777777777701'::uuid;

    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    )
    values (
      '00000000-0000-0000-0000-000000000000',
      v_user_id,
      'authenticated',
      'authenticated',
      v_email,
      extensions.crypt(v_password, extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"],"faculty_slug":"fasilkom"}'::jsonb,
      '{"full_name":"Operator Fasilitas Fasilkom UI"}'::jsonb,
      now(),
      now(),
      '',
      '',
      '',
      ''
    );

    insert into auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    )
    values (
      gen_random_uuid(),
      v_user_id,
      v_user_id::text,
      jsonb_build_object(
        'sub', v_user_id::text,
        'email', v_email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      now(),
      now(),
      now()
    );
  end if;

  update public.admin_users
  set auth_user_id = v_user_id
  where lower(email) = lower(v_email);
end $$;
