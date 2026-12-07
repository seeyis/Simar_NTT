-- Meniru bagian Supabase yang dibutuhkan skema: peran, skema auth, auth.uid(), dan hak bawaan.
-- HANYA untuk pengujian pada PostgreSQL biasa. JANGAN dijalankan di Supabase.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema if not exists auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
-- auth.uid() membaca pengaturan sesi "app.uid" (di Supabase: klaim JWT)
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('app.uid', true), '')::uuid
$$;

grant usage on schema public, auth to anon, authenticated;

-- Keadaan bawaan Supabase: objek baru di skema public terbuka luas untuk anon/authenticated;
-- yang membatasi hanya RLS. update_v11.sql mengetatkan ini.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
