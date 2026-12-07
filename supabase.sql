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
