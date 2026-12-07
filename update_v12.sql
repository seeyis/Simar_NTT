-- =====================================================================
-- SIMAR-NTT v12 — jalankan SEKALI di Supabase > SQL Editor
-- (setelah supabase.sql dan update_v4..v11.sql)
--
-- Penyesuaian kolom dengan dokumen SKPL/DPPL (Class Diagram):
--  1) kasus_gigitan.umur: usia pasien (integer, opsional, 0..150).
--  2) jadwal_var.catatan: catatan tambahan saat pencatatan suntikan VAR.
--  3) wilayah.latitude & wilayah.longitude: koordinat pusat wilayah untuk peta sebaran.
-- =====================================================================

alter table public.kasus_gigitan
  add column if not exists umur integer;

do $$ begin
  alter table public.kasus_gigitan
    add constraint kasus_umur_check check (umur is null or (umur >= 0 and umur <= 150));
exception when duplicate_object then null; end $$;

alter table public.jadwal_var
  add column if not exists catatan text;

alter table public.wilayah
  add column if not exists latitude numeric(10,7),
  add column if not exists longitude numeric(10,7);

do $$ begin
  alter table public.wilayah
    add constraint wilayah_lat_check check (latitude is null or latitude between -90 and 90);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.wilayah
    add constraint wilayah_lng_check check (longitude is null or longitude between -180 and 180);
exception when duplicate_object then null; end $$;

update public.wilayah set latitude = -10.1718, longitude = 123.6075 where lower(nama) = 'kota kupang' and latitude is null;
update public.wilayah set latitude = -10.0725, longitude = 123.8617 where lower(nama) = 'kabupaten kupang' and latitude is null;
update public.wilayah set latitude = -9.8667, longitude = 124.2833 where lower(nama) = 'timor tengah selatan' and latitude is null;
update public.wilayah set latitude = -8.6194, longitude = 122.2122 where lower(nama) = 'sikka' and latitude is null;
update public.wilayah set latitude = -8.3447, longitude = 122.9817 where lower(nama) = 'flores timur' and latitude is null;
