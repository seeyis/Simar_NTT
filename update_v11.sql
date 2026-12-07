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
