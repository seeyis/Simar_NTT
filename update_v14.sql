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
