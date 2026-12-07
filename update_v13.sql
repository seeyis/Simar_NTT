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
