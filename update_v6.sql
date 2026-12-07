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
