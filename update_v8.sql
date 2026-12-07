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
