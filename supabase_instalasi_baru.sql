-- =====================================================================
-- SIMAR-NTT — INSTALASI BARU (satu berkas)
--
-- Untuk project Supabase yang BARU/KOSONG: jalankan berkas ini SEKALI di SQL Editor,
-- lalu jalankan cek_keamanan.sql (tidak boleh ada baris PERIKSA).
--
-- Berkas ini adalah gabungan otomatis dari supabase.sql dan semua update_vN.sql
-- (dibuat oleh tools/susun_instalasi_baru.sh), sehingga hasilnya identik dengan
-- memasang berkas-berkas itu satu per satu. Beberapa definisi di bagian awal
-- (mis. fungsi cek_jadwal_public versi lama, kebijakan insert langsung untuk warga)
-- sengaja ada lalu digantikan di bagian berikutnya; hasil akhirnya sudah benar.
--
-- JANGAN dijalankan pada database yang sudah berisi SIMAR-NTT (akan gagal karena
-- tabel sudah ada). Untuk memperbarui versi lama, jalankan hanya update_vN.sql
-- yang belum pernah dijalankan.
-- =====================================================================


-- #####################################################################
-- BAGIAN 1 dari 9: supabase.sql
-- #####################################################################

-- ============================================================
-- SIMAR-NTT / SKPL-SIMAR-01
-- Struktur Database PostgreSQL untuk Supabase
-- ============================================================
-- Sumber kebutuhan: SKPL-SIMAR-01.
-- Tabel utama yang dipertahankan sesuai SKPL:
--   puskesmas, profil_pengguna, wilayah, kasus_gigitan,
--   jadwal_var, pengaturan.
-- Catatan penting:
--   1) Nilai jadwal VAR pada bagian seed hanyalah DATA DEMO.
--   2) SKPL tidak menetapkan angka interval medis; nilai produksi
--      wajib disesuaikan dengan parameter resmi instansi/dosen.
--   3) Laporan/rekap dan peringatan klaster dihitung dari data kasus,
--      sehingga tidak perlu tabel laporan terpisah untuk prototipe ini.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- ENUM
-- ------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('administrator','petugas','dinas');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.case_status as enum ('menunggu_verifikasi','aktif','terlambat','selesai');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.injection_status as enum ('belum','diberikan','terlambat');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.animal_condition as enum ('tidak_diketahui','hidup','mati','diamati');
exception when duplicate_object then null; end $$;

-- ------------------------------------------------------------
-- 1. WILAYAH
-- Menyimpan provinsi/kabupaten/kota/wilayah operasional.
-- Untuk prototipe, nama dibuat sederhana dan unik.
-- ------------------------------------------------------------
create table if not exists public.wilayah (
  id uuid primary key default gen_random_uuid(),
  nama text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 2. PUSKESMAS
-- Satu puskesmas berada pada satu wilayah.
-- ------------------------------------------------------------
create table if not exists public.puskesmas (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  wilayah_id uuid not null references public.wilayah(id) on delete restrict,
  alamat text,
  telepon text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (nama, wilayah_id)
);

-- ------------------------------------------------------------
-- 3. PROFIL_PENGGUNA
-- Menghubungkan auth.users Supabase dengan role aplikasi.
-- Role sesuai SKPL: administrator, petugas, dinas.
-- ------------------------------------------------------------
create table if not exists public.profil_pengguna (
  id uuid primary key references auth.users(id) on delete cascade,
  nama text not null,
  email text not null,
  role public.user_role not null default 'petugas',
  puskesmas_id uuid references public.puskesmas(id) on delete set null,
  wilayah_id uuid references public.wilayah(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 4. KASUS_GIGITAN
-- Pusat data kasus: pasien, hewan penggigit, lokasi, dan VAR.
-- ------------------------------------------------------------
create table if not exists public.kasus_gigitan (
  id uuid primary key default gen_random_uuid(),
  kode_kasus text not null unique,

  -- Data pasien
  nama_pasien text not null,
  kontak_pasien text not null,
  alamat_pasien text,

  -- Data lokasi kasus
  lokasi_kejadian text not null,
  wilayah_id uuid not null references public.wilayah(id) on delete restrict,
  puskesmas_id uuid references public.puskesmas(id) on delete set null,
  latitude numeric(10,7),
  longitude numeric(10,7),

  -- Data kejadian
  tanggal_gigitan date not null,
  tanggal_suntikan_pertama date,

  -- Data hewan penggigit
  jenis_hewan text not null,
  nama_hewan text,
  pemilik_hewan text,
  kondisi_hewan public.animal_condition not null default 'tidak_diketahui',
  keterangan_hewan text,

  -- Status dan sumber laporan
  status public.case_status not null default 'menunggu_verifikasi',
  status_laporan text not null default 'menunggu_verifikasi',
  sumber_laporan text not null default 'petugas',

  -- Audit
  created_by uuid references public.profil_pengguna(id) on delete set null,
  verified_by uuid references public.profil_pengguna(id) on delete set null,
  catatan text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint kasus_lokasi_lat_check check (latitude is null or latitude between -90 and 90),
  constraint kasus_lokasi_lng_check check (longitude is null or longitude between -180 and 180),
  constraint kasus_sumber_laporan_check check (sumber_laporan in ('warga','petugas')),
  constraint kasus_status_laporan_check check (status_laporan in ('menunggu_verifikasi','terverifikasi','ditolak'))
);

-- ------------------------------------------------------------
-- 5. JADWAL_VAR
-- Satu kasus memiliki beberapa tahap jadwal.
-- Jadwal pertama mengikuti tanggal suntikan pertama.
-- ------------------------------------------------------------
create table if not exists public.jadwal_var (
  id uuid primary key default gen_random_uuid(),
  kasus_id uuid not null references public.kasus_gigitan(id) on delete cascade,
  tahap integer not null,
  nama_tahap text not null,
  tanggal_jadwal date not null,
  status_suntikan public.injection_status not null default 'belum',
  tanggal_realisasi date,
  dicatat_oleh uuid references public.profil_pengguna(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kasus_id, tahap),
  constraint jadwal_tahap_positive check (tahap > 0)
);

-- ------------------------------------------------------------
-- 6. PENGATURAN
-- Menyimpan parameter sistem yang perlu dapat diubah admin.
-- ------------------------------------------------------------
create table if not exists public.pengaturan (
  kode text primary key,
  nama text not null,
  nilai_text text not null,
  nilai_angka numeric,
  satuan text,
  catatan text,
  updated_by uuid references public.profil_pengguna(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- INDEX
-- ------------------------------------------------------------
create index if not exists idx_puskesmas_wilayah on public.puskesmas(wilayah_id);
create index if not exists idx_profil_role on public.profil_pengguna(role);
create index if not exists idx_profil_puskesmas on public.profil_pengguna(puskesmas_id);
create index if not exists idx_profil_wilayah on public.profil_pengguna(wilayah_id);
create index if not exists idx_kasus_wilayah on public.kasus_gigitan(wilayah_id);
create index if not exists idx_kasus_puskesmas on public.kasus_gigitan(puskesmas_id);
create index if not exists idx_kasus_tanggal on public.kasus_gigitan(tanggal_gigitan);
create index if not exists idx_kasus_status on public.kasus_gigitan(status);
create index if not exists idx_kasus_lokasi on public.kasus_gigitan(latitude, longitude);
create index if not exists idx_jadwal_kasus on public.jadwal_var(kasus_id);
create index if not exists idx_jadwal_tanggal_status on public.jadwal_var(tanggal_jadwal, status_suntikan);

-- ------------------------------------------------------------
-- TRIGGER UPDATED_AT
-- ------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_wilayah_updated_at on public.wilayah;
create trigger trg_wilayah_updated_at
before update on public.wilayah
for each row execute function public.set_updated_at();

drop trigger if exists trg_puskesmas_updated_at on public.puskesmas;
create trigger trg_puskesmas_updated_at
before update on public.puskesmas
for each row execute function public.set_updated_at();

drop trigger if exists trg_profil_updated_at on public.profil_pengguna;
create trigger trg_profil_updated_at
before update on public.profil_pengguna
for each row execute function public.set_updated_at();

drop trigger if exists trg_kasus_updated_at on public.kasus_gigitan;
create trigger trg_kasus_updated_at
before update on public.kasus_gigitan
for each row execute function public.set_updated_at();

drop trigger if exists trg_jadwal_updated_at on public.jadwal_var;
create trigger trg_jadwal_updated_at
before update on public.jadwal_var
for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- KODE KASUS OTOMATIS
-- ------------------------------------------------------------
create or replace function public.set_kode_kasus()
returns trigger
language plpgsql
as $$
begin
  if new.kode_kasus is null or trim(new.kode_kasus) = '' then
    new.kode_kasus := 'KAS-' || to_char(coalesce(new.created_at, now()), 'YYMMDD')
      || '-' || upper(substr(md5(random()::text), 1, 5));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_set_kode_kasus on public.kasus_gigitan;
create trigger trg_set_kode_kasus
before insert on public.kasus_gigitan
for each row execute function public.set_kode_kasus();

-- ------------------------------------------------------------
-- USER PROFILE OTOMATIS SETELAH SIGN UP SUPABASE AUTH
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
security definer
set search_path = public
language plpgsql
as $$
begin
  insert into public.profil_pengguna (id, nama, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nama', split_part(coalesce(new.email, 'user'), '@', 1)),
    coalesce(new.email, ''),
    'petugas'
  )
  on conflict (id) do update
    set email = excluded.email,
        nama = coalesce(public.profil_pengguna.nama, excluded.nama);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- HELPER ROLE/PUSKESMAS
-- ------------------------------------------------------------
create or replace function public.my_role()
returns public.user_role
security definer
set search_path = public
language sql
stable
as $$
  select role from public.profil_pengguna where id = auth.uid();
$$;

create or replace function public.my_puskesmas_id()
returns uuid
security definer
set search_path = public
language sql
stable
as $$
  select puskesmas_id from public.profil_pengguna where id = auth.uid();
$$;

-- ------------------------------------------------------------
-- GENERATE JADWAL VAR
-- Menggunakan parameter yang dapat disesuaikan di pengaturan.
-- Angka di seed hanya contoh prototipe, bukan rekomendasi medis.
-- ------------------------------------------------------------
create or replace function public.generate_jadwal_var(p_kasus_id uuid)
returns void
security definer
set search_path = public
language plpgsql
as $$
declare
  base_date date;
  d2 integer;
  d3 integer;
  case_puskesmas uuid;
begin
  if public.my_role() not in ('administrator','petugas') then
    raise exception 'Akses ditolak';
  end if;

  select tanggal_suntikan_pertama, puskesmas_id
    into base_date, case_puskesmas
  from public.kasus_gigitan
  where id = p_kasus_id;

  if base_date is null then
    raise exception 'Tanggal suntikan pertama belum diisi';
  end if;

  if public.my_role() = 'petugas' and case_puskesmas is distinct from public.my_puskesmas_id() then
    raise exception 'Petugas tidak memiliki akses ke kasus ini';
  end if;

  select coalesce((select nilai_angka from public.pengaturan where kode='jadwal_var_2'), 0)::integer into d2;
  select coalesce((select nilai_angka from public.pengaturan where kode='jadwal_var_3'), 0)::integer into d3;

  delete from public.jadwal_var where kasus_id = p_kasus_id;

  insert into public.jadwal_var
    (kasus_id, tahap, nama_tahap, tanggal_jadwal, status_suntikan)
  values
    (p_kasus_id, 1, 'Suntikan pertama', base_date, 'belum'),
    (p_kasus_id, 2, 'Suntikan berikutnya 1', base_date + d2, 'belum'),
    (p_kasus_id, 3, 'Suntikan berikutnya 2', base_date + d3, 'belum');
end;
$$;

-- ------------------------------------------------------------
-- API PUBLIK UNTUK WARGA: CEK JADWAL BERDASARKAN KODE KASUS
-- Hanya jadwal yang dikembalikan; data pasien/akun tidak dibuka.
-- ------------------------------------------------------------
create or replace function public.cek_jadwal_public(p_kode_kasus text)
returns table(
  tahap integer,
  nama_tahap text,
  tanggal_jadwal date,
  status_suntikan public.injection_status
)
security definer
set search_path = public
language sql
stable
as $$
  select j.tahap, j.nama_tahap, j.tanggal_jadwal, j.status_suntikan
  from public.jadwal_var j
  join public.kasus_gigitan k on k.id = j.kasus_id
  where lower(k.kode_kasus) = lower(trim(p_kode_kasus))
  order by j.tahap;
$$;

-- ------------------------------------------------------------
-- DATA DEMO
-- ------------------------------------------------------------
insert into public.wilayah (nama) values
  ('Kota Kupang'),
  ('Kabupaten Kupang'),
  ('Timor Tengah Selatan'),
  ('Sikka'),
  ('Flores Timur')
on conflict (nama) do nothing;

insert into public.puskesmas (nama, wilayah_id, alamat)
select v.nama_puskesmas, w.id, v.alamat
from (
  values
    ('Puskesmas Oesapa', 'Kota Kupang', 'Oesapa, Kota Kupang'),
    ('Puskesmas Baumata', 'Kabupaten Kupang', 'Baumata, Kabupaten Kupang'),
    ('Puskesmas Soe', 'Timor Tengah Selatan', 'Soe, TTS')
) as v(nama_puskesmas, nama_wilayah, alamat)
join public.wilayah w on w.nama = v.nama_wilayah
on conflict (nama, wilayah_id) do nothing;

insert into public.pengaturan (kode, nama, nilai_text, nilai_angka, satuan, catatan)
values
  ('jadwal_var_1', 'Parameter Jadwal VAR 1', '0', 0, 'hari', 'Contoh prototipe. Sesuaikan dengan parameter resmi instansi/dosen.'),
  ('jadwal_var_2', 'Parameter Jadwal VAR 2', '3', 3, 'hari', 'Contoh prototipe. Sesuaikan dengan parameter resmi instansi/dosen.'),
  ('jadwal_var_3', 'Parameter Jadwal VAR 3', '7', 7, 'hari', 'Contoh prototipe. Sesuaikan dengan parameter resmi instansi/dosen.'),
  ('ambang_klaster', 'Ambang klaster', '5', 5, 'kasus', 'Contoh prototipe. Nilai produksi ditentukan oleh kebijakan/parameter yang disepakati.')
on conflict (kode) do nothing;

-- ------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS)
-- ------------------------------------------------------------
alter table public.wilayah enable row level security;
alter table public.puskesmas enable row level security;
alter table public.profil_pengguna enable row level security;
alter table public.kasus_gigitan enable row level security;
alter table public.jadwal_var enable row level security;
alter table public.pengaturan enable row level security;

-- WILAYAH
 drop policy if exists wilayah_public_read on public.wilayah;
create policy wilayah_public_read
on public.wilayah for select to anon, authenticated
using (true);

drop policy if exists wilayah_admin_write on public.wilayah;
create policy wilayah_admin_write
on public.wilayah for all to authenticated
using (public.my_role()='administrator')
with check (public.my_role()='administrator');

-- PUSKESMAS
 drop policy if exists puskesmas_auth_read on public.puskesmas;
create policy puskesmas_auth_read
on public.puskesmas for select to authenticated
using (true);

drop policy if exists puskesmas_admin_write on public.puskesmas;
create policy puskesmas_admin_write
on public.puskesmas for all to authenticated
using (public.my_role()='administrator')
with check (public.my_role()='administrator');

-- PROFIL PENGGUNA
 drop policy if exists profil_self_read on public.profil_pengguna;
create policy profil_self_read
on public.profil_pengguna for select to authenticated
using (id = auth.uid() or public.my_role()='administrator');

drop policy if exists profil_admin_write on public.profil_pengguna;
create policy profil_admin_write
on public.profil_pengguna for all to authenticated
using (public.my_role()='administrator')
with check (public.my_role()='administrator');

-- KASUS GIGITAN: warga dapat membuat laporan tanpa login.
 drop policy if exists kasus_public_insert on public.kasus_gigitan;
create policy kasus_public_insert
on public.kasus_gigitan for insert to anon
with check (
  status = 'menunggu_verifikasi'
  and status_laporan = 'menunggu_verifikasi'
  and sumber_laporan = 'warga'
  and created_by is null
  and verified_by is null
);

-- Kasus yang sudah masuk hanya bisa dibaca sesuai role.
 drop policy if exists kasus_read_role on public.kasus_gigitan;
create policy kasus_read_role
on public.kasus_gigitan for select to authenticated
using (
  public.my_role() = 'administrator'
  or public.my_role() = 'dinas'
  or (
    public.my_role() = 'petugas'
    and puskesmas_id = public.my_puskesmas_id()
  )
);

-- Insert/update oleh petugas dibatasi pada puskesmasnya sendiri.
 drop policy if exists kasus_insert_role on public.kasus_gigitan;
create policy kasus_insert_role
on public.kasus_gigitan for insert to authenticated
with check (
  public.my_role() = 'administrator'
  or (
    public.my_role() = 'petugas'
    and puskesmas_id = public.my_puskesmas_id()
    and created_by = auth.uid()
  )
);

drop policy if exists kasus_update_role on public.kasus_gigitan;
create policy kasus_update_role
on public.kasus_gigitan for update to authenticated
using (
  public.my_role() = 'administrator'
  or (
    public.my_role() = 'petugas'
    and puskesmas_id = public.my_puskesmas_id()
  )
)
with check (
  public.my_role() = 'administrator'
  or (
    public.my_role() = 'petugas'
    and puskesmas_id = public.my_puskesmas_id()
  )
);

drop policy if exists kasus_admin_delete on public.kasus_gigitan;
create policy kasus_admin_delete
on public.kasus_gigitan for delete to authenticated
using (public.my_role()='administrator');

-- JADWAL VAR
 drop policy if exists jadwal_read_role on public.jadwal_var;
create policy jadwal_read_role
on public.jadwal_var for select to authenticated
using (
  public.my_role() in ('administrator','dinas')
  or exists (
    select 1
    from public.kasus_gigitan k
    where k.id = jadwal_var.kasus_id
      and public.my_role() = 'petugas'
      and k.puskesmas_id = public.my_puskesmas_id()
  )
);

drop policy if exists jadwal_write_role on public.jadwal_var;
create policy jadwal_write_role
on public.jadwal_var for all to authenticated
using (
  public.my_role() = 'administrator'
  or exists (
    select 1
    from public.kasus_gigitan k
    where k.id = jadwal_var.kasus_id
      and public.my_role() = 'petugas'
      and k.puskesmas_id = public.my_puskesmas_id()
  )
)
with check (
  public.my_role() = 'administrator'
  or exists (
    select 1
    from public.kasus_gigitan k
    where k.id = jadwal_var.kasus_id
      and public.my_role() = 'petugas'
      and k.puskesmas_id = public.my_puskesmas_id()
  )
);

-- PENGATURAN: hanya administrator yang dapat mengubah.
 drop policy if exists pengaturan_auth_read on public.pengaturan;
create policy pengaturan_auth_read
on public.pengaturan for select to authenticated
using (true);

drop policy if exists pengaturan_admin_write on public.pengaturan;
create policy pengaturan_admin_write
on public.pengaturan for all to authenticated
using (public.my_role()='administrator')
with check (public.my_role()='administrator');

-- ------------------------------------------------------------
-- GRANT
-- ------------------------------------------------------------
grant select on public.wilayah to anon, authenticated;
grant select on public.puskesmas to authenticated;
grant select on public.profil_pengguna to authenticated;
grant insert on public.kasus_gigitan to anon;
grant select, insert, update, delete on public.kasus_gigitan to authenticated;
grant select, insert, update, delete on public.jadwal_var to authenticated;
grant select, insert, update, delete on public.profil_pengguna to authenticated;
grant select, insert, update, delete on public.puskesmas to authenticated;
grant select, insert, update, delete on public.pengaturan to authenticated;
grant select, insert, update, delete on public.wilayah to authenticated;
grant execute on function public.cek_jadwal_public(text) to anon, authenticated;
grant execute on function public.generate_jadwal_var(uuid) to authenticated;

-- ------------------------------------------------------------
-- CONTOH: menaikkan user yang sudah dibuat di Supabase Auth
-- menjadi administrator.
-- Jalankan manual setelah akun dibuat:
-- update public.profil_pengguna
-- set role = 'administrator'
-- where email = 'admin@contoh.id';
-- ------------------------------------------------------------


-- #####################################################################
-- BAGIAN 2 dari 9: update_v4.sql
-- #####################################################################

-- =====================================================================
-- SIMAR-NTT v4 — jalankan SEKALI di Supabase > SQL Editor (setelah supabase.sql)
-- Tujuan: laporan dari warga otomatis diarahkan ke puskesmas di wilayahnya,
-- supaya petugas puskesmas bisa melihat dan memeriksanya (verifikasi).
-- Tanpa ini, laporan warga tidak punya puskesmas sehingga hanya terlihat
-- oleh Administrator dan Dinas, tidak oleh petugas.
-- =====================================================================

create or replace function public.assign_puskesmas_laporan()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.puskesmas_id is null and new.wilayah_id is not null then
    select p.id into new.puskesmas_id
    from public.puskesmas p
    where p.wilayah_id = new.wilayah_id
    order by p.nama
    limit 1;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_puskesmas_laporan on public.kasus_gigitan;
create trigger trg_assign_puskesmas_laporan
before insert on public.kasus_gigitan
for each row execute function public.assign_puskesmas_laporan();

-- Laporan lama yang belum punya puskesmas ikut dirapikan.
update public.kasus_gigitan k
set puskesmas_id = (
  select p.id from public.puskesmas p
  where p.wilayah_id = k.wilayah_id
  order by p.nama
  limit 1
)
where k.puskesmas_id is null and k.wilayah_id is not null;

-- Catatan: bila satu wilayah punya beberapa puskesmas, laporan diarahkan ke
-- puskesmas pertama (urut nama). Petugas/Administrator dapat mengubahnya
-- lewat tombol "Periksa laporan".


-- #####################################################################
-- BAGIAN 3 dari 9: update_v6.sql
-- #####################################################################

-- =====================================================================
-- SIMAR-NTT v6 — jalankan SEKALI di Supabase > SQL Editor
-- (setelah supabase.sql dan update_v4.sql)
--
-- Tujuan: fungsi Cek Jadwal untuk warga (cek_jadwal_public) sekarang
--   1) membedakan "kode kasus tidak ditemukan" dari "jadwal belum tersusun";
--   2) menandai suntikan yang sudah melewati tanggalnya (kolom terlewat).
--
-- Cara membaca hasilnya:
--   * 0 baris                    -> kode kasus TIDAK ditemukan.
--   * 1 baris, tahap = NULL      -> kode ditemukan, tetapi jadwal BELUM tersusun.
--   * 1+ baris, tahap terisi     -> jadwal tersedia; terlewat = true bila
--                                   suntikan belum diberikan dan tanggalnya
--                                   sudah lewat (menurut tanggal WITA).
--
-- Tipe kembalian berubah (ada kolom baru), sehingga fungsi lama harus
-- di-DROP dulu; "create or replace" saja akan ditolak PostgreSQL.
-- Hak eksekusi ikut hilang saat DROP, jadi di-GRANT ulang di bawah.
-- Jalankan berkas ini SEBELUM mengunggah app.js v6.
-- =====================================================================

drop function if exists public.cek_jadwal_public(text);

create function public.cek_jadwal_public(p_kode_kasus text)
returns table(
  tahap integer,
  nama_tahap text,
  tanggal_jadwal date,
  status_suntikan public.injection_status,
  terlewat boolean
)
security definer
set search_path = public
language sql
stable
as $$
  select
    j.tahap,
    j.nama_tahap,
    j.tanggal_jadwal,
    j.status_suntikan,
    coalesce(
      j.status_suntikan <> 'diberikan'
      and j.tanggal_jadwal < (now() at time zone 'Asia/Makassar')::date,
      false
    ) as terlewat
  from public.kasus_gigitan k
  left join public.jadwal_var j on j.kasus_id = k.id
  where lower(k.kode_kasus) = lower(trim(p_kode_kasus))
  order by j.tahap nulls last;
$$;

grant execute on function public.cek_jadwal_public(text) to anon, authenticated;

-- Catatan:
--  * Yang dikembalikan tetap hanya data jadwal; nama/kontak pasien tidak dibuka.
--  * "Hari ini" memakai zona Asia/Makassar (WITA, tempat NTT berada), bukan UTC,
--    agar suntikan tidak ditandai terlewat terlalu dini/terlambat pada dini hari WITA.


-- #####################################################################
-- BAGIAN 4 dari 9: update_v8.sql
-- #####################################################################

-- =====================================================================
-- SIMAR-NTT v8 — jalankan SEKALI di Supabase > SQL Editor
-- (setelah supabase.sql, update_v4.sql, dan update_v6.sql)
--
-- Tujuan: Lapor Gigitan oleh warga lewat fungsi di server.
--   * Kode kasus dibuat oleh database (bukan browser) dan dikembalikan ke warga.
--     Sebelumnya kode dibuat di browser dengan 3 karakter acak: bisa bentrok
--     dan mudah ditebak.
--   * Isian divalidasi di server (wajib diisi, panjang, tanggal, jenis hewan,
--     koordinat, wilayah).
--   * Kirim ganda (klik dua kali / coba ulang) dalam 10 menit dengan isian yang
--     sama mengembalikan kode yang sama, tidak membuat laporan baru.
--   * Insert langsung ke tabel oleh anon DITUTUP, sehingga warga tidak bisa
--     memilih kode sendiri atau mengisi kolom lain di luar formulir.
--
-- URUTAN PASANG: jalankan berkas ini, lalu unggah app.js v8. Setelah berkas ini
-- dijalankan, app.js lama tidak bisa lagi mengirim laporan warga.
-- =====================================================================

create or replace function public.lapor_gigitan_public(
  p_nama text,
  p_kontak text,
  p_lokasi text,
  p_wilayah_id uuid,
  p_tanggal date,
  p_hewan text,
  p_latitude numeric default null,
  p_longitude numeric default null,
  p_catatan text default null
)
returns text
security definer
set search_path = public
language plpgsql
as $$
declare
  v_hari_ini date := (now() at time zone 'Asia/Makassar')::date;
  v_kode text;
  v_coba integer := 0;
begin
  p_nama    := btrim(coalesce(p_nama, ''));
  p_kontak  := btrim(coalesce(p_kontak, ''));
  p_lokasi  := btrim(coalesce(p_lokasi, ''));
  p_catatan := nullif(btrim(coalesce(p_catatan, '')), '');

  if p_nama = '' then raise exception 'Nama pelapor wajib diisi.'; end if;
  if char_length(p_nama) > 100 then raise exception 'Nama pelapor terlalu panjang (maksimal 100 karakter).'; end if;
  if p_kontak = '' then raise exception 'Kontak pelapor wajib diisi.'; end if;
  if char_length(p_kontak) > 30 then raise exception 'Kontak pelapor terlalu panjang (maksimal 30 karakter).'; end if;
  if p_lokasi = '' then raise exception 'Lokasi kejadian wajib diisi.'; end if;
  if char_length(p_lokasi) > 200 then raise exception 'Lokasi kejadian terlalu panjang (maksimal 200 karakter).'; end if;
  if p_catatan is not null and char_length(p_catatan) > 1000 then raise exception 'Informasi tambahan terlalu panjang (maksimal 1000 karakter).'; end if;

  if p_tanggal is null then raise exception 'Tanggal kejadian wajib diisi.'; end if;
  if p_tanggal > v_hari_ini then raise exception 'Tanggal kejadian tidak boleh melewati hari ini.'; end if;
  if p_tanggal < v_hari_ini - 365 then raise exception 'Tanggal kejadian terlalu lama (lebih dari satu tahun). Hubungi puskesmas terdekat.'; end if;

  if p_hewan is null or p_hewan not in ('Anjing', 'Kucing', 'Hewan lain', 'Tidak diketahui') then
    raise exception 'Jenis hewan tidak valid.';
  end if;

  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'Isi latitude dan longitude bersamaan, atau kosongkan keduanya.';
  end if;
  if p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'Koordinat tidak valid.';
  end if;

  if p_wilayah_id is null or not exists (select 1 from public.wilayah w where w.id = p_wilayah_id) then
    raise exception 'Wilayah tidak valid.';
  end if;

  -- Kirim ganda: isian yang sama dalam 10 menit mengembalikan kode yang sama.
  select k.kode_kasus into v_kode
  from public.kasus_gigitan k
  where k.sumber_laporan = 'warga'
    and k.kontak_pasien = p_kontak
    and k.lokasi_kejadian = p_lokasi
    and k.tanggal_gigitan = p_tanggal
    and k.wilayah_id = p_wilayah_id
    and k.created_at > now() - interval '10 minutes'
  order by k.created_at desc
  limit 1;
  if v_kode is not null then return v_kode; end if;

  -- Kode dibuat oleh trigger set_kode_kasus; bila kebetulan bentrok, coba lagi.
  loop
    begin
      insert into public.kasus_gigitan (
        nama_pasien, kontak_pasien, lokasi_kejadian, wilayah_id, tanggal_gigitan,
        jenis_hewan, latitude, longitude, catatan,
        status, status_laporan, sumber_laporan
      ) values (
        p_nama, p_kontak, p_lokasi, p_wilayah_id, p_tanggal,
        p_hewan, p_latitude, p_longitude, p_catatan,
        'menunggu_verifikasi', 'menunggu_verifikasi', 'warga'
      )
      returning kode_kasus into v_kode;
      return v_kode;
    exception when unique_violation then
      v_coba := v_coba + 1;
      if v_coba >= 5 then
        raise exception 'Laporan belum dapat disimpan. Silakan coba kirim lagi.';
      end if;
    end;
  end loop;
end;
$$;

revoke all on function public.lapor_gigitan_public(text, text, text, uuid, date, text, numeric, numeric, text) from public;
grant execute on function public.lapor_gigitan_public(text, text, text, uuid, date, text, numeric, numeric, text) to anon, authenticated;

-- Tutup jalur insert langsung oleh warga (anon); semua laporan warga lewat fungsi di atas.
drop policy if exists kasus_public_insert on public.kasus_gigitan;
revoke insert on public.kasus_gigitan from anon;

-- Catatan:
--  * Belum ada pembatasan frekuensi (rate limit) terhadap pengiriman massal.
--  * Laporan dengan isian berbeda tetap membuat laporan baru; hanya isian identik
--    dalam 10 menit yang dianggap kirim ganda.


-- #####################################################################
-- BAGIAN 5 dari 9: update_v10.sql
-- #####################################################################

-- =====================================================================
-- SIMAR-NTT v10 — jalankan SEKALI di Supabase > SQL Editor
-- (setelah supabase.sql, update_v4.sql, update_v6.sql, dan update_v8.sql)
--
-- Isi:
--  1) Kolom alasan_penolakan: petugas/administrator dapat MENOLAK laporan warga
--     (status_laporan = 'ditolak') disertai alasan. Kolom status tetap
--     'menunggu_verifikasi' (enum case_status tidak diubah).
--  2) cek_jadwal_public mengembalikan kolom baru "ditolak", agar warga melihat
--     pesan yang jelas, bukan "jadwal belum tersusun". Alasan TIDAK dibuka ke publik.
--  3) lapor_gigitan_public diberi pembatas spam di server:
--       - maksimal 5 laporan per nomor kontak per 24 jam (nomor dinormalkan:
--         spasi, tanda hubung, dan tanda baca diabaikan);
--       - batas keselamatan 200 laporan warga per jam untuk seluruh sistem;
--       - kontak harus berisi minimal 5 karakter angka/huruf.
--     Kirim ganda identik dalam 10 menit tetap mengembalikan kode yang sama dan
--     tidak dihitung terhadap batas.
--
-- URUTAN PASANG: jalankan berkas ini, lalu unggah app.js v10.
-- app.js lama tetap bisa mengirim laporan, tetapi tidak mengenal laporan ditolak.
-- =====================================================================

-- 1) Alasan penolakan --------------------------------------------------
alter table public.kasus_gigitan add column if not exists alasan_penolakan text;

do $$ begin
  alter table public.kasus_gigitan
    add constraint kasus_alasan_penolakan_panjang_check
    check (alasan_penolakan is null or char_length(alasan_penolakan) <= 300);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.kasus_gigitan
    add constraint kasus_alasan_hanya_ditolak_check
    check (status_laporan = 'ditolak' or alasan_penolakan is null);
exception when duplicate_object then null; end $$;

-- 2) Cek Jadwal: tambah kolom "ditolak" ---------------------------------
-- Tipe kembalian berubah, jadi fungsi lama di-DROP dulu lalu di-GRANT ulang.
drop function if exists public.cek_jadwal_public(text);

create function public.cek_jadwal_public(p_kode_kasus text)
returns table(
  tahap integer,
  nama_tahap text,
  tanggal_jadwal date,
  status_suntikan public.injection_status,
  terlewat boolean,
  ditolak boolean
)
security definer
set search_path = public
language sql
stable
as $$
  select
    j.tahap,
    j.nama_tahap,
    j.tanggal_jadwal,
    j.status_suntikan,
    coalesce(
      j.status_suntikan <> 'diberikan'
      and j.tanggal_jadwal < (now() at time zone 'Asia/Makassar')::date,
      false
    ) as terlewat,
    (k.status_laporan = 'ditolak') as ditolak
  from public.kasus_gigitan k
  left join public.jadwal_var j on j.kasus_id = k.id
  where lower(k.kode_kasus) = lower(trim(p_kode_kasus))
  order by j.tahap nulls last;
$$;

grant execute on function public.cek_jadwal_public(text) to anon, authenticated;

-- 3) Lapor Gigitan dengan pembatas spam --------------------------------
create or replace function public.lapor_gigitan_public(
  p_nama text,
  p_kontak text,
  p_lokasi text,
  p_wilayah_id uuid,
  p_tanggal date,
  p_hewan text,
  p_latitude numeric default null,
  p_longitude numeric default null,
  p_catatan text default null
)
returns text
security definer
set search_path = public
language plpgsql
as $$
declare
  c_maks_per_kontak constant integer := 5;     -- per nomor kontak per 24 jam
  c_maks_per_jam    constant integer := 200;   -- seluruh sistem per jam
  v_hari_ini date := (now() at time zone 'Asia/Makassar')::date;
  v_kontak_norm text;
  v_kode text;
  v_jumlah integer;
  v_coba integer := 0;
begin
  p_nama    := btrim(coalesce(p_nama, ''));
  p_kontak  := btrim(coalesce(p_kontak, ''));
  p_lokasi  := btrim(coalesce(p_lokasi, ''));
  p_catatan := nullif(btrim(coalesce(p_catatan, '')), '');
  v_kontak_norm := regexp_replace(p_kontak, '[^0-9A-Za-z+]', '', 'g');

  if p_nama = '' then raise exception 'Nama pelapor wajib diisi.'; end if;
  if char_length(p_nama) > 100 then raise exception 'Nama pelapor terlalu panjang (maksimal 100 karakter).'; end if;
  if p_kontak = '' then raise exception 'Kontak pelapor wajib diisi.'; end if;
  if char_length(p_kontak) > 30 then raise exception 'Kontak pelapor terlalu panjang (maksimal 30 karakter).'; end if;
  if char_length(v_kontak_norm) < 5 then raise exception 'Kontak pelapor tidak valid. Isi nomor telepon yang dapat dihubungi.'; end if;
  if p_lokasi = '' then raise exception 'Lokasi kejadian wajib diisi.'; end if;
  if char_length(p_lokasi) > 200 then raise exception 'Lokasi kejadian terlalu panjang (maksimal 200 karakter).'; end if;
  if p_catatan is not null and char_length(p_catatan) > 1000 then raise exception 'Informasi tambahan terlalu panjang (maksimal 1000 karakter).'; end if;

  if p_tanggal is null then raise exception 'Tanggal kejadian wajib diisi.'; end if;
  if p_tanggal > v_hari_ini then raise exception 'Tanggal kejadian tidak boleh melewati hari ini.'; end if;
  if p_tanggal < v_hari_ini - 365 then raise exception 'Tanggal kejadian terlalu lama (lebih dari satu tahun). Hubungi puskesmas terdekat.'; end if;

  if p_hewan is null or p_hewan not in ('Anjing', 'Kucing', 'Hewan lain', 'Tidak diketahui') then
    raise exception 'Jenis hewan tidak valid.';
  end if;

  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'Isi latitude dan longitude bersamaan, atau kosongkan keduanya.';
  end if;
  if p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'Koordinat tidak valid.';
  end if;

  if p_wilayah_id is null or not exists (select 1 from public.wilayah w where w.id = p_wilayah_id) then
    raise exception 'Wilayah tidak valid.';
  end if;

  -- Kirim ganda: isian yang sama dalam 10 menit mengembalikan kode yang sama (tidak dihitung ke batas).
  select k.kode_kasus into v_kode
  from public.kasus_gigitan k
  where k.sumber_laporan = 'warga'
    and k.kontak_pasien = p_kontak
    and k.lokasi_kejadian = p_lokasi
    and k.tanggal_gigitan = p_tanggal
    and k.wilayah_id = p_wilayah_id
    and k.created_at > now() - interval '10 minutes'
  order by k.created_at desc
  limit 1;
  if v_kode is not null then return v_kode; end if;

  -- Pembatas spam.
  select count(*) into v_jumlah
  from public.kasus_gigitan k
  where k.sumber_laporan = 'warga'
    and k.created_at > now() - interval '24 hours'
    and regexp_replace(k.kontak_pasien, '[^0-9A-Za-z+]', '', 'g') = v_kontak_norm;
  if v_jumlah >= c_maks_per_kontak then
    raise exception 'Terlalu banyak laporan dari nomor kontak ini dalam 24 jam. Hubungi puskesmas terdekat.';
  end if;

  select count(*) into v_jumlah
  from public.kasus_gigitan k
  where k.sumber_laporan = 'warga' and k.created_at > now() - interval '1 hour';
  if v_jumlah >= c_maks_per_jam then
    raise exception 'Layanan sedang menerima terlalu banyak laporan. Coba lagi beberapa menit lagi atau hubungi puskesmas terdekat.';
  end if;

  -- Kode dibuat oleh trigger set_kode_kasus; bila kebetulan bentrok, coba lagi.
  loop
    begin
      insert into public.kasus_gigitan (
        nama_pasien, kontak_pasien, lokasi_kejadian, wilayah_id, tanggal_gigitan,
        jenis_hewan, latitude, longitude, catatan,
        status, status_laporan, sumber_laporan
      ) values (
        p_nama, p_kontak, p_lokasi, p_wilayah_id, p_tanggal,
        p_hewan, p_latitude, p_longitude, p_catatan,
        'menunggu_verifikasi', 'menunggu_verifikasi', 'warga'
      )
      returning kode_kasus into v_kode;
      return v_kode;
    exception when unique_violation then
      v_coba := v_coba + 1;
      if v_coba >= 5 then
        raise exception 'Laporan belum dapat disimpan. Silakan coba kirim lagi.';
      end if;
    end;
  end loop;
end;
$$;

revoke all on function public.lapor_gigitan_public(text, text, text, uuid, date, text, numeric, numeric, text) from public;
grant execute on function public.lapor_gigitan_public(text, text, text, uuid, date, text, numeric, numeric, text) to anon, authenticated;

-- Catatan:
--  * Pembatas ini melindungi dari kiriman massal sederhana. Penyerang yang mengganti
--    nomor kontak tetap dibatasi hanya oleh batas 200 laporan/jam. Untuk pemakaian nyata,
--    pasang perlindungan di depan (mis. Cloudflare Turnstile / WAF) dan pantau tabel.
--  * Batas global juga berarti serangan massal dapat menutup form untuk sementara;
--    laporan tetap bisa disampaikan langsung ke puskesmas.


-- #####################################################################
-- BAGIAN 6 dari 9: update_v11.sql
-- #####################################################################

-- =====================================================================
-- SIMAR-NTT v11 — jalankan SEKALI di Supabase > SQL Editor
-- (setelah supabase.sql, update_v4.sql, update_v6.sql, update_v8.sql, update_v10.sql)
--
-- Penguatan keamanan:
--  1) generate_jadwal_var: pemeriksaan peran sebelumnya LOLOS bila pemanggil tidak
--     punya peran (peran = NULL, mis. pengunjung tanpa login atau akun tanpa profil),
--     karena "NULL NOT IN (...)" bernilai NULL, bukan benar. Akibatnya pemanggil tanpa
--     peran dapat membuat ulang jadwal kasus mana pun (status suntikan "diberikan"
--     kembali menjadi "belum"). Kini ditolak.
--  2) Hak EXECUTE fungsi: bawaan PostgreSQL memberi EXECUTE ke semua (PUBLIC), sehingga
--     fungsi internal bisa dipanggil lewat API oleh pengunjung. Kini hanya fungsi yang
--     memang publik yang bisa dipanggil anon.
--  3) Hak tabel untuk anon dicabut kecuali membaca daftar wilayah (untuk form warga).
--     RLS tetap menjadi pagar utama; ini lapisan tambahan.
--
-- Setelah menjalankan berkas ini, jalankan cek_keamanan.sql: semua baris harus "OK".
-- =====================================================================

-- 1) generate_jadwal_var: peran kosong ditolak -------------------------
create or replace function public.generate_jadwal_var(p_kasus_id uuid)
returns void
security definer
set search_path = public
language plpgsql
as $$
declare
  base_date date;
  d2 integer;
  d3 integer;
  case_puskesmas uuid;
begin
  if coalesce(public.my_role()::text, '') not in ('administrator', 'petugas') then
    raise exception 'Akses ditolak';
  end if;

  select tanggal_suntikan_pertama, puskesmas_id
    into base_date, case_puskesmas
  from public.kasus_gigitan
  where id = p_kasus_id;

  if base_date is null then
    raise exception 'Tanggal suntikan pertama belum diisi';
  end if;

  if public.my_role() = 'petugas' and case_puskesmas is distinct from public.my_puskesmas_id() then
    raise exception 'Petugas tidak memiliki akses ke kasus ini';
  end if;

  select coalesce((select nilai_angka from public.pengaturan where kode='jadwal_var_2'), 0)::integer into d2;
  select coalesce((select nilai_angka from public.pengaturan where kode='jadwal_var_3'), 0)::integer into d3;

  delete from public.jadwal_var where kasus_id = p_kasus_id;

  insert into public.jadwal_var
    (kasus_id, tahap, nama_tahap, tanggal_jadwal, status_suntikan)
  values
    (p_kasus_id, 1, 'Suntikan pertama', base_date, 'belum'),
    (p_kasus_id, 2, 'Suntikan berikutnya 1', base_date + d2, 'belum'),
    (p_kasus_id, 3, 'Suntikan berikutnya 2', base_date + d3, 'belum');
end;
$$;

-- 2) Hak EXECUTE fungsi --------------------------------------------------
revoke execute on all functions in schema public from public, anon;

-- Fungsi publik (warga tanpa login):
grant execute on function public.cek_jadwal_public(text) to anon, authenticated;
grant execute on function public.lapor_gigitan_public(text, text, text, uuid, date, text, numeric, numeric, text) to anon, authenticated;
-- Fungsi untuk pengguna yang login (juga dipakai oleh kebijakan RLS):
grant execute on function public.my_role() to authenticated;
grant execute on function public.my_puskesmas_id() to authenticated;
grant execute on function public.generate_jadwal_var(uuid) to authenticated;
-- Fungsi pemicu (trigger) tetap berjalan tanpa hak EXECUTE bagi pemanggil.

-- Fungsi yang dibuat di kemudian hari tidak otomatis bisa dipanggil anon:
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges revoke execute on functions from public;

-- 3) Hak tabel untuk anon --------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.wilayah to anon;          -- daftar wilayah di form Lapor Gigitan
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;


-- #####################################################################
-- BAGIAN 7 dari 9: update_v12.sql
-- #####################################################################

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


-- #####################################################################
-- BAGIAN 8 dari 9: update_v13.sql
-- #####################################################################

-- =====================================================================
-- SIMAR-NTT v13 — jalankan SEKALI di Supabase > SQL Editor
-- (setelah supabase.sql dan update_v4..v12.sql; aman dijalankan ulang)
--
-- Penguatan hasil analisis keamanan:
--  1) generate_jadwal_var tidak lagi menghapus jadwal yang sudah memuat suntikan
--     "diberikan". Sebelumnya fungsi ini menghapus SEMUA tahap lalu membuat ulang,
--     sehingga riwayat vaksinasi hilang bila dipanggil ulang (mis. langsung lewat API).
--  2) Laporan warga tidak lagi "terkunci" pada satu puskesmas.
--     Laporan warga yang MASIH MENUNGGU diperiksa terlihat oleh semua petugas puskesmas
--     di wilayah yang sama (antrean wilayah). Petugas yang memeriksa/menolaknya otomatis
--     menjadi puskesmas penangani (puskesmas_id diganti ke puskesmasnya).
--     Sebelumnya laporan hanya terlihat oleh puskesmas pertama (urut nama) di wilayah itu,
--     dan hanya Administrator yang dapat memindahkannya.
--  3) Kode kasus baru memakai 10 karakter heksadesimal acak dari gen_random_uuid()
--     (sebelumnya 5 karakter dari md5(random()), ~1 juta kemungkinan per tanggal).
--     Kode lama tetap berlaku. Indeks lower(kode_kasus) ditambahkan agar Cek Jadwal
--     memakai indeks, tidak memindai seluruh tabel pada setiap panggilan.
--  4) Kolom audit tidak dapat dipalsukan lewat API:
--       - kode_kasus, created_by, created_at, sumber_laporan tidak dapat diubah;
--       - verified_by diisi otomatis oleh database (pengguna yang mengubah status laporan
--         menjadi terverifikasi/ditolak), nilai kiriman klien diabaikan.
--     Dan tabel audit_log baru mencatat siapa mengubah apa (tanpa menyalin data pribadi
--     pasien). Hanya Administrator yang dapat membacanya.
--
-- Perubahan ini TIDAK memerlukan app.js baru.
-- Setelah dijalankan, jalankan cek_keamanan.sql: tidak boleh ada baris PERIKSA.
-- =====================================================================

-- 1) generate_jadwal_var: jangan hapus riwayat suntikan -----------------
create or replace function public.generate_jadwal_var(p_kasus_id uuid)
returns void
security definer
set search_path = public
language plpgsql
as $$
declare
  base_date date;
  d2 integer;
  d3 integer;
  case_puskesmas uuid;
begin
  if coalesce(public.my_role()::text, '') not in ('administrator', 'petugas') then
    raise exception 'Akses ditolak';
  end if;

  select tanggal_suntikan_pertama, puskesmas_id
    into base_date, case_puskesmas
  from public.kasus_gigitan
  where id = p_kasus_id;

  if base_date is null then
    raise exception 'Tanggal suntikan pertama belum diisi';
  end if;

  if public.my_role() = 'petugas' and case_puskesmas is distinct from public.my_puskesmas_id() then
    raise exception 'Petugas tidak memiliki akses ke kasus ini';
  end if;

  if exists (
    select 1 from public.jadwal_var
    where kasus_id = p_kasus_id and status_suntikan = 'diberikan'
  ) then
    raise exception 'Jadwal tidak dapat disusun ulang: sudah ada suntikan yang tercatat diberikan.';
  end if;

  select coalesce((select nilai_angka from public.pengaturan where kode='jadwal_var_2'), 0)::integer into d2;
  select coalesce((select nilai_angka from public.pengaturan where kode='jadwal_var_3'), 0)::integer into d3;

  delete from public.jadwal_var where kasus_id = p_kasus_id;

  insert into public.jadwal_var
    (kasus_id, tahap, nama_tahap, tanggal_jadwal, status_suntikan)
  values
    (p_kasus_id, 1, 'Suntikan pertama', base_date, 'belum'),
    (p_kasus_id, 2, 'Suntikan berikutnya 1', base_date + d2, 'belum'),
    (p_kasus_id, 3, 'Suntikan berikutnya 2', base_date + d3, 'belum');
end;
$$;

-- 2) Antrean laporan warga per wilayah ---------------------------------
create or replace function public.my_puskesmas_wilayah_id()
returns uuid
security definer
set search_path = public
language sql
stable
as $$
  select p.wilayah_id
  from public.profil_pengguna u
  join public.puskesmas p on p.id = u.puskesmas_id
  where u.id = auth.uid();
$$;

revoke execute on function public.my_puskesmas_wilayah_id() from public, anon;
grant execute on function public.my_puskesmas_wilayah_id() to authenticated;

-- Petugas melihat laporan warga yang masih menunggu di wilayah puskesmasnya.
drop policy if exists kasus_read_antrean_wilayah on public.kasus_gigitan;
create policy kasus_read_antrean_wilayah
on public.kasus_gigitan for select to authenticated
using (
  public.my_role() = 'petugas'
  and sumber_laporan = 'warga'
  and status_laporan = 'menunggu_verifikasi'
  and wilayah_id = public.my_puskesmas_wilayah_id()
);

-- ... dan dapat mengambil alihnya (memeriksa / menolak). Setelah diambil alih,
-- puskesmas_id sudah milik petugas itu (diatur pemicu jaga_kolom_kasus di bawah).
drop policy if exists kasus_update_antrean_wilayah on public.kasus_gigitan;
create policy kasus_update_antrean_wilayah
on public.kasus_gigitan for update to authenticated
using (
  public.my_role() = 'petugas'
  and sumber_laporan = 'warga'
  and status_laporan = 'menunggu_verifikasi'
  and wilayah_id = public.my_puskesmas_wilayah_id()
)
with check (
  public.my_role() = 'petugas'
  and sumber_laporan = 'warga'
  and puskesmas_id = public.my_puskesmas_id()
  and wilayah_id = public.my_puskesmas_wilayah_id()
);

-- 3) Kode kasus yang sulit ditebak --------------------------------------
create or replace function public.set_kode_kasus()
returns trigger
language plpgsql
as $$
begin
  if new.kode_kasus is null or trim(new.kode_kasus) = '' then
    new.kode_kasus := 'KAS-' || to_char(coalesce(new.created_at, now()), 'YYMMDD')
      || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  end if;
  return new;
end;
$$;

create index if not exists idx_kasus_kode_lower on public.kasus_gigitan (lower(kode_kasus));

-- 4a) Penjaga kolom kasus_gigitan ---------------------------------------
-- Berlaku untuk pengguna yang login lewat API (auth.uid() terisi). Perubahan lewat
-- SQL Editor / service_role (auth.uid() kosong) tidak dibatasi.
create or replace function public.jaga_kolom_kasus()
returns trigger
security definer
set search_path = public
language plpgsql
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;

  new.kode_kasus    := old.kode_kasus;
  new.created_by    := old.created_by;
  new.created_at    := old.created_at;
  new.sumber_laporan := old.sumber_laporan;

  -- verified_by ditentukan database, bukan klien.
  if new.status_laporan is distinct from old.status_laporan then
    if new.status_laporan in ('terverifikasi', 'ditolak') then
      new.verified_by := v_uid;
    else
      new.verified_by := null;
    end if;
  else
    new.verified_by := old.verified_by;
  end if;

  -- Petugas yang menindaklanjuti laporan warga yang masih menunggu di wilayahnya
  -- menjadi puskesmas penangani.
  if public.my_role() = 'petugas'
     and old.sumber_laporan = 'warga'
     and old.status_laporan = 'menunggu_verifikasi'
     and old.puskesmas_id is distinct from public.my_puskesmas_id()
     and old.wilayah_id = public.my_puskesmas_wilayah_id()
  then
    new.puskesmas_id := public.my_puskesmas_id();
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_kolom_kasus() from public, anon, authenticated;

drop trigger if exists trg_jaga_kolom_kasus on public.kasus_gigitan;
create trigger trg_jaga_kolom_kasus
before update on public.kasus_gigitan
for each row execute function public.jaga_kolom_kasus();

-- 4b) Audit log -----------------------------------------------------------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  waktu timestamptz not null default now(),
  user_id uuid,
  peran text,
  tabel text not null,
  aksi text not null,
  baris_id uuid,
  kode_kasus text,
  perubahan jsonb
);

create index if not exists idx_audit_waktu on public.audit_log (waktu desc);
create index if not exists idx_audit_kode on public.audit_log (kode_kasus);

alter table public.audit_log enable row level security;

drop policy if exists audit_admin_read on public.audit_log;
create policy audit_admin_read
on public.audit_log for select to authenticated
using (public.my_role() = 'administrator');

revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

-- Hanya kolom non-pribadi yang disalin. Perubahan pada data pribadi pasien hanya
-- ditandai (data_pribadi_diubah), isinya tidak disalin.
create or replace function public.catat_audit()
returns trigger
security definer
set search_path = public
language plpgsql
as $$
declare
  v_kunci text[];
  v_lama jsonb;
  v_baru jsonb;
  v_baris jsonb;
  v_diff jsonb := '{}'::jsonb;
  v_kunci_satu text;
  v_kode text;
begin
  if tg_table_name = 'kasus_gigitan' then
    v_kunci := array['status', 'status_laporan', 'sumber_laporan', 'puskesmas_id', 'wilayah_id',
                     'verified_by', 'tanggal_suntikan_pertama'];
  else
    v_kunci := array['kasus_id', 'tahap', 'status_suntikan', 'tanggal_jadwal', 'tanggal_realisasi', 'dicatat_oleh'];
  end if;

  if tg_op = 'DELETE' then
    v_lama := to_jsonb(old);
    v_baris := v_lama;
  elsif tg_op = 'UPDATE' then
    v_lama := to_jsonb(old);
    v_baru := to_jsonb(new);
    v_baris := v_baru;
  else
    v_baru := to_jsonb(new);
    v_baris := v_baru;
  end if;

  foreach v_kunci_satu in array v_kunci loop
    if tg_op = 'UPDATE' then
      if v_lama -> v_kunci_satu is distinct from v_baru -> v_kunci_satu then
        v_diff := v_diff || jsonb_build_object(v_kunci_satu, jsonb_build_array(v_lama -> v_kunci_satu, v_baru -> v_kunci_satu));
      end if;
    elsif tg_op = 'INSERT' then
      v_diff := v_diff || jsonb_build_object(v_kunci_satu, v_baru -> v_kunci_satu);
    else
      v_diff := v_diff || jsonb_build_object(v_kunci_satu, v_lama -> v_kunci_satu);
    end if;
  end loop;

  if tg_table_name = 'kasus_gigitan' and tg_op = 'UPDATE'
     and (v_lama -> 'nama_pasien' is distinct from v_baru -> 'nama_pasien'
          or v_lama -> 'kontak_pasien' is distinct from v_baru -> 'kontak_pasien'
          or v_lama -> 'alamat_pasien' is distinct from v_baru -> 'alamat_pasien'
          or v_lama -> 'umur' is distinct from v_baru -> 'umur') then
    v_diff := v_diff || jsonb_build_object('data_pribadi_diubah', true);
  end if;

  -- Pembaruan yang tidak menyentuh kolom penting (mis. hanya catatan) tidak dicatat.
  if tg_op = 'UPDATE' and v_diff = '{}'::jsonb then
    return null;
  end if;

  if tg_table_name = 'kasus_gigitan' then
    v_kode := v_baris ->> 'kode_kasus';
  else
    select k.kode_kasus into v_kode
    from public.kasus_gigitan k
    where k.id = (v_baris ->> 'kasus_id')::uuid;
  end if;

  insert into public.audit_log (user_id, peran, tabel, aksi, baris_id, kode_kasus, perubahan)
  values (
    auth.uid(),
    case when auth.uid() is null then 'sistem' else coalesce(public.my_role()::text, 'tanpa_peran') end,
    tg_table_name,
    tg_op,
    (v_baris ->> 'id')::uuid,
    v_kode,
    v_diff
  );

  return null;
end;
$$;

revoke execute on function public.catat_audit() from public, anon, authenticated;

drop trigger if exists trg_audit_kasus on public.kasus_gigitan;
create trigger trg_audit_kasus
after insert or update or delete on public.kasus_gigitan
for each row execute function public.catat_audit();

drop trigger if exists trg_audit_jadwal on public.jadwal_var;
create trigger trg_audit_jadwal
after insert or update or delete on public.jadwal_var
for each row execute function public.catat_audit();

-- Catatan:
--  * Laporan warga yang sedang menunggu kini terlihat oleh semua petugas puskesmas di wilayah
--    yang sama (termasuk nama dan kontak pelapor) agar tidak ada laporan yang tertahan di satu
--    puskesmas. Setelah terverifikasi atau ditolak, hanya puskesmas penangani yang melihatnya.
--  * Wilayah TANPA puskesmas tetap tidak punya penerima; cek_keamanan.sql menandainya (INFO).
--  * Kode kasus lama (5 karakter) tetap berlaku dan masih lebih mudah ditebak. Untuk
--    pembatasan frekuensi pada Cek Jadwal, pasang perlindungan di depan (Cloudflare/WAF).
--  * audit_log tidak dibersihkan otomatis; arsipkan atau hapus entri lama secara berkala.


-- #####################################################################
-- BAGIAN 9 dari 9: update_v14.sql
-- #####################################################################

-- =====================================================================
-- SIMAR-NTT v14 — jalankan SEKALI di Supabase > SQL Editor
-- (setelah supabase.sql dan update_v4..v13.sql; aman dijalankan ulang)
--
-- Perbaikan bug & penguatan database:
--  1) jaga_kolom_kasus: tidak lagi memblokir aksi FK ON DELETE SET NULL saat
--     Administrator menghapus profil_pengguna lewat API (sebelumnya selalu gagal 23503).
--  2) jaga_kolom_kasus_insert (BEFORE INSERT): mengunci kolom audit saat INSERT lewat API
--     (sumber_laporan, verified_by, created_at, dan kode_kasus buatan server).
--  3) Foreign key puskesmas_id pada profil_pengguna dan kasus_gigitan diubah ke
--     ON DELETE RESTRICT (sama seperti wilayah_id) agar penghapusan puskesmas yang
--     masih dipakai ditolak database (23503) dan tidak meng-orphan kasus/petugas.
--  4) lapor_gigitan_public:
--       - normalisasi kontak mengabaikan tanda '+' dan case-insensitive (mencegah '+++++'
--         atau variasi '+' melewati batas 5 laporan/24 jam);
--       - deduplikasi 10 menit ikut mencocokkan nama_pasien agar pelaporan 2 korban
--         berbeda dari kejadian yang sama tidak menelan korban kedua.
--  5) catat_audit: saat jadwal_var terhapus karena ON DELETE CASCADE dari kasus_gigitan,
--     kode_kasus diambil dari entri DELETE kasus_gigitan di audit_log agar tidak NULL.
-- =====================================================================

-- 1) jaga_kolom_kasus: izinkan ON DELETE SET NULL saat profil sudah terhapus
create or replace function public.jaga_kolom_kasus()
returns trigger
security definer
set search_path = public
language plpgsql
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;

  new.kode_kasus     := old.kode_kasus;
  new.created_at     := old.created_at;
  new.sumber_laporan := old.sumber_laporan;

  -- Izinkan SET NULL hanya jika berasal dari FK ON DELETE SET NULL (profil sudah tidak ada).
  if new.created_by is null
     and old.created_by is not null
     and not exists (select 1 from public.profil_pengguna where id = old.created_by)
  then
    new.created_by := null;
  else
    new.created_by := old.created_by;
  end if;

  -- verified_by ditentukan database, bukan klien (tetap izinkan FK ON DELETE SET NULL).
  if new.status_laporan is distinct from old.status_laporan then
    if new.status_laporan in ('terverifikasi', 'ditolak') then
      new.verified_by := v_uid;
    else
      new.verified_by := null;
    end if;
  elsif new.verified_by is null
        and old.verified_by is not null
        and not exists (select 1 from public.profil_pengguna where id = old.verified_by)
  then
    new.verified_by := null;
  else
    new.verified_by := old.verified_by;
  end if;

  -- Petugas yang menindaklanjuti laporan warga yang masih menunggu di wilayahnya
  -- menjadi puskesmas penangani.
  if public.my_role() = 'petugas'
     and old.sumber_laporan = 'warga'
     and old.status_laporan = 'menunggu_verifikasi'
     and old.puskesmas_id is distinct from public.my_puskesmas_id()
     and old.wilayah_id = public.my_puskesmas_wilayah_id()
  then
    new.puskesmas_id := public.my_puskesmas_id();
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_kolom_kasus() from public, anon, authenticated;

-- 2) Penjaga kolom audit saat INSERT lewat API (berjalan sebelum trg_set_kode_kasus)
create or replace function public.jaga_kolom_kasus_insert()
returns trigger
security definer
set search_path = public
language plpgsql
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;

  new.kode_kasus     := null;
  new.created_at     := now();
  new.sumber_laporan := 'petugas';
  if new.status_laporan in ('terverifikasi', 'ditolak') then
    new.verified_by := v_uid;
  else
    new.verified_by := null;
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_kolom_kasus_insert() from public, anon, authenticated;

drop trigger if exists trg_jaga_kolom_kasus_insert on public.kasus_gigitan;
create trigger trg_jaga_kolom_kasus_insert
before insert on public.kasus_gigitan
for each row execute function public.jaga_kolom_kasus_insert();

-- 3) FK puskesmas_id: ON DELETE RESTRICT agar puskesmas aktif tidak meng-orphan data
alter table public.profil_pengguna drop constraint if exists profil_pengguna_puskesmas_id_fkey;
alter table public.profil_pengguna
  add constraint profil_pengguna_puskesmas_id_fkey
  foreign key (puskesmas_id) references public.puskesmas(id) on delete restrict;

alter table public.kasus_gigitan drop constraint if exists kasus_gigitan_puskesmas_id_fkey;
alter table public.kasus_gigitan
  add constraint kasus_gigitan_puskesmas_id_fkey
  foreign key (puskesmas_id) references public.puskesmas(id) on delete restrict;

-- 4) lapor_gigitan_public: normalisasi kontak lebih ketat & deduplikasi cek nama_pasien
create or replace function public.lapor_gigitan_public(
  p_nama text,
  p_kontak text,
  p_lokasi text,
  p_wilayah_id uuid,
  p_tanggal date,
  p_hewan text,
  p_latitude numeric default null,
  p_longitude numeric default null,
  p_catatan text default null
)
returns text
security definer
set search_path = public
language plpgsql
as $$
declare
  c_maks_per_kontak constant integer := 5;     -- per nomor kontak per 24 jam
  c_maks_per_jam    constant integer := 200;   -- seluruh sistem per jam
  v_hari_ini date := (now() at time zone 'Asia/Makassar')::date;
  v_kontak_norm text;
  v_kode text;
  v_jumlah integer;
  v_coba integer := 0;
begin
  p_nama    := btrim(coalesce(p_nama, ''));
  p_kontak  := btrim(coalesce(p_kontak, ''));
  p_lokasi  := btrim(coalesce(p_lokasi, ''));
  p_catatan := nullif(btrim(coalesce(p_catatan, '')), '');
  v_kontak_norm := lower(regexp_replace(p_kontak, '[^0-9A-Za-z]', '', 'g'));

  if p_nama = '' then raise exception 'Nama pelapor wajib diisi.'; end if;
  if char_length(p_nama) > 100 then raise exception 'Nama pelapor terlalu panjang (maksimal 100 karakter).'; end if;
  if p_kontak = '' then raise exception 'Kontak pelapor wajib diisi.'; end if;
  if char_length(p_kontak) > 30 then raise exception 'Kontak pelapor terlalu panjang (maksimal 30 karakter).'; end if;
  if char_length(v_kontak_norm) < 5 then raise exception 'Kontak pelapor tidak valid. Isi nomor telepon yang dapat dihubungi.'; end if;
  if p_lokasi = '' then raise exception 'Lokasi kejadian wajib diisi.'; end if;
  if char_length(p_lokasi) > 200 then raise exception 'Lokasi kejadian terlalu panjang (maksimal 200 karakter).'; end if;
  if p_catatan is not null and char_length(p_catatan) > 1000 then raise exception 'Informasi tambahan terlalu panjang (maksimal 1000 karakter).'; end if;

  if p_tanggal is null then raise exception 'Tanggal kejadian wajib diisi.'; end if;
  if p_tanggal > v_hari_ini then raise exception 'Tanggal kejadian tidak boleh melewati hari ini.'; end if;
  if p_tanggal < v_hari_ini - 365 then raise exception 'Tanggal kejadian terlalu lama (lebih dari satu tahun). Hubungi puskesmas terdekat.'; end if;

  if p_hewan is null or p_hewan not in ('Anjing', 'Kucing', 'Hewan lain', 'Tidak diketahui') then
    raise exception 'Jenis hewan tidak valid.';
  end if;

  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'Isi latitude dan longitude bersamaan, atau kosongkan keduanya.';
  end if;
  if p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then
    raise exception 'Koordinat tidak valid.';
  end if;

  if p_wilayah_id is null or not exists (select 1 from public.wilayah w where w.id = p_wilayah_id) then
    raise exception 'Wilayah tidak valid.';
  end if;

  -- Kirim ganda: isian identik (termasuk nama korban) dalam 10 menit mengembalikan kode yang sama.
  select k.kode_kasus into v_kode
  from public.kasus_gigitan k
  where k.sumber_laporan = 'warga'
    and lower(btrim(k.nama_pasien)) = lower(p_nama)
    and k.kontak_pasien = p_kontak
    and k.lokasi_kejadian = p_lokasi
    and k.tanggal_gigitan = p_tanggal
    and k.wilayah_id = p_wilayah_id
    and k.created_at > now() - interval '10 minutes'
  order by k.created_at desc
  limit 1;
  if v_kode is not null then return v_kode; end if;

  -- Pembatas spam.
  select count(*) into v_jumlah
  from public.kasus_gigitan k
  where k.sumber_laporan = 'warga'
    and k.created_at > now() - interval '24 hours'
    and lower(regexp_replace(k.kontak_pasien, '[^0-9A-Za-z]', '', 'g')) = v_kontak_norm;
  if v_jumlah >= c_maks_per_kontak then
    raise exception 'Terlalu banyak laporan dari nomor kontak ini dalam 24 jam. Hubungi puskesmas terdekat.';
  end if;

  select count(*) into v_jumlah
  from public.kasus_gigitan k
  where k.sumber_laporan = 'warga' and k.created_at > now() - interval '1 hour';
  if v_jumlah >= c_maks_per_jam then
    raise exception 'Layanan sedang menerima terlalu banyak laporan. Coba lagi beberapa menit lagi atau hubungi puskesmas terdekat.';
  end if;

  loop
    begin
      insert into public.kasus_gigitan (
        nama_pasien, kontak_pasien, lokasi_kejadian, wilayah_id, tanggal_gigitan,
        jenis_hewan, latitude, longitude, catatan,
        status, status_laporan, sumber_laporan
      ) values (
        p_nama, p_kontak, p_lokasi, p_wilayah_id, p_tanggal,
        p_hewan, p_latitude, p_longitude, p_catatan,
        'menunggu_verifikasi', 'menunggu_verifikasi', 'warga'
      )
      returning kode_kasus into v_kode;
      return v_kode;
    exception when unique_violation then
      v_coba := v_coba + 1;
      if v_coba >= 5 then
        raise exception 'Laporan belum dapat disimpan. Silakan coba kirim lagi.';
      end if;
    end;
  end loop;
end;
$$;

revoke all on function public.lapor_gigitan_public(text, text, text, uuid, date, text, numeric, numeric, text) from public;
grant execute on function public.lapor_gigitan_public(text, text, text, uuid, date, text, numeric, numeric, text) to anon, authenticated;

-- 5) catat_audit: pertahankan kode_kasus pada penghapusan cascade jadwal_var
create or replace function public.catat_audit()
returns trigger
security definer
set search_path = public
language plpgsql
as $$
declare
  v_kunci text[];
  v_lama jsonb;
  v_baru jsonb;
  v_baris jsonb;
  v_diff jsonb := '{}'::jsonb;
  v_kunci_satu text;
  v_kode text;
begin
  if tg_table_name = 'kasus_gigitan' then
    v_kunci := array['status', 'status_laporan', 'sumber_laporan', 'puskesmas_id', 'wilayah_id',
                     'verified_by', 'tanggal_suntikan_pertama'];
  else
    v_kunci := array['kasus_id', 'tahap', 'status_suntikan', 'tanggal_jadwal', 'tanggal_realisasi', 'dicatat_oleh'];
  end if;

  if tg_op = 'DELETE' then
    v_lama := to_jsonb(old);
    v_baris := v_lama;
  elsif tg_op = 'UPDATE' then
    v_lama := to_jsonb(old);
    v_baru := to_jsonb(new);
    v_baris := v_baru;
  else
    v_baru := to_jsonb(new);
    v_baris := v_baru;
  end if;

  foreach v_kunci_satu in array v_kunci loop
    if tg_op = 'UPDATE' then
      if v_lama -> v_kunci_satu is distinct from v_baru -> v_kunci_satu then
        v_diff := v_diff || jsonb_build_object(v_kunci_satu, jsonb_build_array(v_lama -> v_kunci_satu, v_baru -> v_kunci_satu));
      end if;
    elsif tg_op = 'INSERT' then
      v_diff := v_diff || jsonb_build_object(v_kunci_satu, v_baru -> v_kunci_satu);
    else
      v_diff := v_diff || jsonb_build_object(v_kunci_satu, v_lama -> v_kunci_satu);
    end if;
  end loop;

  if tg_table_name = 'kasus_gigitan' and tg_op = 'UPDATE'
     and (v_lama -> 'nama_pasien' is distinct from v_baru -> 'nama_pasien'
          or v_lama -> 'kontak_pasien' is distinct from v_baru -> 'kontak_pasien'
          or v_lama -> 'alamat_pasien' is distinct from v_baru -> 'alamat_pasien'
          or v_lama -> 'umur' is distinct from v_baru -> 'umur') then
    v_diff := v_diff || jsonb_build_object('data_pribadi_diubah', true);
  end if;

  if tg_op = 'UPDATE' and v_diff = '{}'::jsonb then
    return null;
  end if;

  if tg_table_name = 'kasus_gigitan' then
    v_kode := v_baris ->> 'kode_kasus';
  else
    select k.kode_kasus into v_kode
    from public.kasus_gigitan k
    where k.id = (v_baris ->> 'kasus_id')::uuid;

    if v_kode is null and tg_op = 'DELETE' then
      select a.kode_kasus into v_kode
      from public.audit_log a
      where a.tabel = 'kasus_gigitan'
        and a.aksi = 'DELETE'
        and a.baris_id = (v_baris ->> 'kasus_id')::uuid
      order by a.id desc
      limit 1;
    end if;
  end if;

  insert into public.audit_log (user_id, peran, tabel, aksi, baris_id, kode_kasus, perubahan)
  values (
    auth.uid(),
    case when auth.uid() is null then 'sistem' else coalesce(public.my_role()::text, 'tanpa_peran') end,
    tg_table_name,
    tg_op,
    (v_baris ->> 'id')::uuid,
    v_kode,
    v_diff
  );

  return null;
end;
$$;

revoke execute on function public.catat_audit() from public, anon, authenticated;
