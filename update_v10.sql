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
