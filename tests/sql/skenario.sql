-- Skenario uji hak akses dan aturan bisnis di database, per peran.
-- Dijalankan oleh jalankan.sh setelah semua berkas SQL aplikasi terpasang.
\set ON_ERROR_STOP on

create schema uji;
create table uji.hasil (id serial primary key, nama text not null, lulus boolean not null, rincian text);

-- jalankan SQL sebagai peran tertentu; galat ditangkap, bukan menghentikan uji
create function uji.jalankan(p_peran text, p_uid text, p_sql text, out galat text, out nilai text)
language plpgsql as $$
begin
  perform set_config('app.uid', coalesce(p_uid, ''), true);
  execute format('set local role %I', p_peran);
  begin
    execute p_sql into nilai;
  exception when others then
    galat := sqlerrm;
  end;
  execute 'reset role';
end $$;

create function uji.harapkan(p_nama text, p_kondisi boolean, p_rincian text default null) returns void
language sql as $$ insert into uji.hasil (nama, lulus, rincian) values (p_nama, coalesce(p_kondisi, false), p_rincian) $$;

-- "Hari ini" harus sama dengan yang dipakai aplikasi: tanggal WITA (Asia/Makassar), bukan tanggal server (UTC).
-- Tanpa ini uji gagal tiap pukul 00.00-08.00 WITA, ketika tanggal UTC masih hari sebelumnya.
create function uji.hari_ini() returns date language sql stable as $$ select (now() at time zone 'Asia/Makassar')::date $$;
grant usage on schema uji to anon, authenticated;
grant execute on function uji.hari_ini() to anon, authenticated;

-- Bantuan penulisan asersi
create function uji.galat_berisi(p_peran text, p_uid text, p_sql text, p_pola text) returns boolean
language sql as $$ select coalesce(galat ilike p_pola, false) from uji.jalankan(p_peran, p_uid, p_sql) $$;
create function uji.nilai_sama(p_peran text, p_uid text, p_sql text, p_nilai text) returns boolean
language sql as $$ select galat is null and nilai is not distinct from p_nilai from uji.jalankan(p_peran, p_uid, p_sql) $$;
create function uji.nilai_cocok(p_peran text, p_uid text, p_sql text, p_regex text) returns boolean
language sql as $$ select galat is null and nilai ~ p_regex from uji.jalankan(p_peran, p_uid, p_sql) $$;

-- ====================================================================== DATA UJI
\set wa  '00000000-0000-0000-0000-00000000a0a1'
\set wb  '00000000-0000-0000-0000-00000000a0b1'
\set pa1 '00000000-0000-0000-0000-00000000aa01'
\set pa2 '00000000-0000-0000-0000-00000000aa02'
\set u_p1  '00000000-0000-0000-0000-00000000b001'
\set u_p2  '00000000-0000-0000-0000-00000000b002'
\set u_ptk '00000000-0000-0000-0000-00000000b003'
\set u_din '00000000-0000-0000-0000-00000000b004'
\set u_adm '00000000-0000-0000-0000-00000000b005'
\set u_baru '00000000-0000-0000-0000-00000000b006'
\set u_tanpa '00000000-0000-0000-0000-00000000b00f'

insert into public.wilayah (id, nama) values (:'wa', 'UJI Wilayah A'), (:'wb', 'UJI Wilayah B');
insert into public.puskesmas (id, nama, wilayah_id) values (:'pa1', 'UJI Puskesmas A1', :'wa'), (:'pa2', 'UJI Puskesmas A2', :'wb');

insert into auth.users (id, email) values
  (:'u_p1', 'p1@uji'), (:'u_p2', 'p2@uji'), (:'u_ptk', 'ptk@uji'), (:'u_din', 'dinas@uji'), (:'u_adm', 'admin@uji');
-- akun baru yang belum diatur Administrator
insert into auth.users (id, email) values (:'u_baru', 'baru@uji');

update public.profil_pengguna set role = 'petugas', puskesmas_id = :'pa1' where id = :'u_p1';
update public.profil_pengguna set role = 'petugas', puskesmas_id = :'pa2' where id = :'u_p2';
update public.profil_pengguna set role = 'petugas', puskesmas_id = null where id = :'u_ptk';
update public.profil_pengguna set role = 'dinas' where id = :'u_din';
update public.profil_pengguna set role = 'administrator' where id = :'u_adm';

insert into public.kasus_gigitan (id, kode_kasus, nama_pasien, kontak_pasien, lokasi_kejadian, wilayah_id, puskesmas_id, tanggal_gigitan, tanggal_suntikan_pertama, jenis_hewan, status, status_laporan, sumber_laporan) values
  ('00000000-0000-0000-0000-00000000c001', 'KAS-UJI-A1',     'UJI pasien A1',     '0', 'L', :'wa', :'pa1', uji.hari_ini() - 5, uji.hari_ini() - 5, 'Anjing', 'aktif', 'terverifikasi', 'petugas'),
  ('00000000-0000-0000-0000-00000000c002', 'KAS-UJI-A2',     'UJI pasien A2',     '0', 'L', :'wb', :'pa2', uji.hari_ini() - 5, uji.hari_ini() - 5, 'Anjing', 'aktif', 'terverifikasi', 'petugas'),
  ('00000000-0000-0000-0000-00000000c003', 'KAS-UJI-KOSONG', 'UJI pasien kosong', '0', 'L', :'wa', :'pa1', uji.hari_ini() - 1, null,              'Anjing', 'aktif', 'terverifikasi', 'petugas'),
  ('00000000-0000-0000-0000-00000000c004', 'KAS-UJI-TOLAK',  'UJI laporan warga', '0', 'L', :'wa', :'pa1', uji.hari_ini() - 1, null,              'Anjing', 'menunggu_verifikasi', 'menunggu_verifikasi', 'warga'),
  ('00000000-0000-0000-0000-00000000c005', 'KAS-UJI-HAPUS',  'UJI untuk dihapus', '0', 'L', :'wa', :'pa1', uji.hari_ini() - 1, null,              'Anjing', 'aktif', 'terverifikasi', 'petugas'),
  ('00000000-0000-0000-0000-00000000c006', 'KAS-UJI-CEK',    'UJI cek jadwal',    '0', 'L', :'wa', :'pa1', uji.hari_ini() - 5, uji.hari_ini() - 5, 'Anjing', 'aktif', 'terverifikasi', 'petugas'),
  ('00000000-0000-0000-0000-00000000c007', 'KAS-UJI-BATAS',  'UJI batas hari',    '0', 'L', :'wa', :'pa1', uji.hari_ini() - 5, uji.hari_ini() - 5, 'Anjing', 'aktif', 'terverifikasi', 'petugas');

insert into public.jadwal_var (kasus_id, tahap, nama_tahap, tanggal_jadwal, status_suntikan) values
  ('00000000-0000-0000-0000-00000000c001', 1, 'Suntikan pertama',      uji.hari_ini() - 5, 'diberikan'),
  ('00000000-0000-0000-0000-00000000c001', 2, 'Suntikan berikutnya 1', uji.hari_ini() - 2, 'belum'),
  ('00000000-0000-0000-0000-00000000c001', 3, 'Suntikan berikutnya 2', uji.hari_ini() + 2, 'belum'),
  ('00000000-0000-0000-0000-00000000c006', 1, 'Suntikan pertama',      uji.hari_ini() - 5, 'diberikan'),
  ('00000000-0000-0000-0000-00000000c006', 2, 'Suntikan berikutnya 1', uji.hari_ini() - 2, 'belum'),
  ('00000000-0000-0000-0000-00000000c006', 3, 'Suntikan berikutnya 2', uji.hari_ini() + 2, 'belum'),
  ('00000000-0000-0000-0000-00000000c007', 1, 'Hari ini belum',        uji.hari_ini(),     'belum'),
  ('00000000-0000-0000-0000-00000000c007', 2, 'Kemarin belum',         uji.hari_ini() - 1, 'belum'),
  ('00000000-0000-0000-0000-00000000c007', 3, 'Kemarin diberikan',     uji.hari_ini() - 1, 'diberikan');

-- ====================================================================== 1. AKUN BARU
select uji.harapkan('akun baru otomatis berprofil petugas tanpa puskesmas',
  (select role = 'petugas' and puskesmas_id is null from public.profil_pengguna where id = :'u_baru'));
select uji.harapkan('akun baru belum dapat melihat kasus apa pun',
  uji.nilai_sama('authenticated', :'u_baru', 'select count(*)::text from public.kasus_gigitan', '0'));

-- ====================================================================== 2. INSERT KASUS (RLS)
\set sisip_a1 'insert into public.kasus_gigitan(nama_pasien,kontak_pasien,lokasi_kejadian,wilayah_id,tanggal_gigitan,jenis_hewan,puskesmas_id,status,status_laporan,sumber_laporan%s) values (''UJI baru'',''1'',''L'',%L,uji.hari_ini(),''Anjing'',%L,''aktif'',''terverifikasi'',''petugas''%s)'
select uji.harapkan('petugas: tambah kasus TANPA created_by ditolak RLS',
  uji.galat_berisi('authenticated', :'u_p1', format('with x as (' || :'sisip_a1' || ' returning 1) select count(*)::text from x', '', :'wa', :'pa1', ''), '%row-level security%'));
select uji.harapkan('petugas: tambah kasus dengan created_by = dirinya berhasil',
  uji.nilai_sama('authenticated', :'u_p1', format('with x as (' || :'sisip_a1' || ' returning 1) select count(*)::text from x', ',created_by', :'wa', :'pa1', format(',%L', :'u_p1')), '1'));
select uji.harapkan('petugas: tambah kasus untuk puskesmas LAIN ditolak',
  uji.galat_berisi('authenticated', :'u_p1', format('with x as (' || :'sisip_a1' || ' returning 1) select count(*)::text from x', ',created_by', :'wb', :'pa2', format(',%L', :'u_p1')), '%row-level security%'));
select uji.harapkan('administrator: tambah kasus tanpa created_by berhasil',
  uji.nilai_sama('authenticated', :'u_adm', format('with x as (' || :'sisip_a1' || ' returning 1) select count(*)::text from x', '', :'wa', :'pa1', ''), '1'));
select uji.harapkan('dinas: tambah kasus ditolak',
  uji.galat_berisi('authenticated', :'u_din', format('with x as (' || :'sisip_a1' || ' returning 1) select count(*)::text from x', '', :'wa', :'pa1', ''), '%row-level security%'));

-- ====================================================================== 3. KEMAMPUAN MELIHAT DATA
\set hitung 'select count(*)::text from public.kasus_gigitan where nama_pasien like ''UJI pasien%'' or nama_pasien like ''UJI laporan%'' or nama_pasien like ''UJI untuk%'' or nama_pasien like ''UJI cek%'' or nama_pasien like ''UJI batas%'' or nama_pasien like ''UJI pasien kosong'''
select uji.harapkan('petugas A1 hanya melihat kasus puskesmasnya (A1, kosong, tolak, hapus, cek, batas = 6)', uji.nilai_sama('authenticated', :'u_p1', :'hitung', '6'));
select uji.harapkan('petugas A2 hanya melihat kasus puskesmasnya (1)', uji.nilai_sama('authenticated', :'u_p2', :'hitung', '1'));
select uji.harapkan('petugas tanpa puskesmas tidak melihat kasus (0)', uji.nilai_sama('authenticated', :'u_ptk', :'hitung', '0'));
select uji.harapkan('dinas melihat semua kasus (7)', uji.nilai_sama('authenticated', :'u_din', :'hitung', '7'));
select uji.harapkan('administrator melihat semua kasus (7)', uji.nilai_sama('authenticated', :'u_adm', :'hitung', '7'));
select uji.harapkan('anon tidak boleh membaca kasus', uji.galat_berisi('anon', null, 'select count(*)::text from public.kasus_gigitan', '%permission denied%'));
select uji.harapkan('anon tidak boleh membaca puskesmas', uji.galat_berisi('anon', null, 'select count(*)::text from public.puskesmas', '%permission denied%'));
select uji.harapkan('anon boleh membaca wilayah (untuk form warga)', uji.nilai_cocok('anon', null, 'select count(*)::text from public.wilayah', '^[1-9]'));
select uji.harapkan('anon tidak boleh membaca pengaturan', uji.galat_berisi('anon', null, 'select count(*)::text from public.pengaturan', '%permission denied%'));
select uji.harapkan('petugas boleh membaca pengaturan', uji.nilai_cocok('authenticated', :'u_p1', 'select count(*)::text from public.pengaturan', '^[1-9]'));

-- ====================================================================== 4. UBAH / HAPUS
\set ubah_c1 'with u as (update public.kasus_gigitan set catatan = ''diubah'' where id = ''00000000-0000-0000-0000-00000000c001'' returning 1) select count(*)::text from u'
select uji.harapkan('petugas A1 dapat mengubah kasus puskesmasnya', uji.nilai_sama('authenticated', :'u_p1', :'ubah_c1', '1'));
select uji.harapkan('petugas A2 tidak dapat mengubah kasus puskesmas lain (0 baris)', uji.nilai_sama('authenticated', :'u_p2', :'ubah_c1', '0'));
select uji.harapkan('dinas tidak dapat mengubah kasus (0 baris)', uji.nilai_sama('authenticated', :'u_din', :'ubah_c1', '0'));
\set hapus_c5 'with d as (delete from public.kasus_gigitan where id = ''00000000-0000-0000-0000-00000000c005'' returning 1) select count(*)::text from d'
select uji.harapkan('petugas tidak dapat menghapus kasus (0 baris)', uji.nilai_sama('authenticated', :'u_p1', :'hapus_c5', '0'));
select uji.harapkan('dinas tidak dapat menghapus kasus (0 baris)', uji.nilai_sama('authenticated', :'u_din', :'hapus_c5', '0'));
select uji.harapkan('administrator dapat menghapus kasus', uji.nilai_sama('authenticated', :'u_adm', :'hapus_c5', '1'));
\set ubah_set 'with u as (update public.pengaturan set nilai_angka = nilai_angka where kode = ''ambang_klaster'' returning 1) select count(*)::text from u'
select uji.harapkan('petugas tidak dapat mengubah pengaturan (0 baris)', uji.nilai_sama('authenticated', :'u_p1', :'ubah_set', '0'));
select uji.harapkan('administrator dapat mengubah pengaturan', uji.nilai_sama('authenticated', :'u_adm', :'ubah_set', '1'));

-- ====================================================================== 5. generate_jadwal_var
\set gen_c1 'select public.generate_jadwal_var(''00000000-0000-0000-0000-00000000c001'')::text'
select uji.harapkan('anon tidak dapat memanggil generate_jadwal_var', uji.galat_berisi('anon', null, :'gen_c1', '%permission denied%'));
select uji.harapkan('login tanpa profil: generate_jadwal_var ditolak ("Akses ditolak")', uji.galat_berisi('authenticated', :'u_tanpa', :'gen_c1', '%Akses ditolak%'));
select uji.harapkan('dinas: generate_jadwal_var ditolak', uji.galat_berisi('authenticated', :'u_din', :'gen_c1', '%Akses ditolak%'));
select uji.harapkan('petugas tanpa puskesmas: ditolak', uji.galat_berisi('authenticated', :'u_ptk', :'gen_c1', '%tidak memiliki akses%'));
select uji.harapkan('petugas puskesmas lain: ditolak', uji.galat_berisi('authenticated', :'u_p2', :'gen_c1', '%tidak memiliki akses%'));
select uji.harapkan('jadwal tidak berubah setelah semua percobaan ditolak (suntikan 1 tetap diberikan)',
  (select status_suntikan = 'diberikan' from public.jadwal_var where kasus_id = '00000000-0000-0000-0000-00000000c001' and tahap = 1));
-- c001 sudah memuat suntikan "diberikan": fungsi tidak boleh menghapus riwayat itu
select uji.harapkan('petugas puskesmas terkait: ditolak bila sudah ada suntikan diberikan', uji.galat_berisi('authenticated', :'u_p1', :'gen_c1', '%sudah ada suntikan%'));
select uji.harapkan('administrator: juga ditolak bila sudah ada suntikan diberikan', uji.galat_berisi('authenticated', :'u_adm', :'gen_c1', '%sudah ada suntikan%'));
select uji.harapkan('riwayat suntikan tetap utuh setelah percobaan ulang (suntikan 1 diberikan, 3 tahap)',
  (select count(*) = 3 and count(*) filter (where tahap = 1 and status_suntikan = 'diberikan') = 1 from public.jadwal_var where kasus_id = '00000000-0000-0000-0000-00000000c001'));
insert into public.kasus_gigitan (id, kode_kasus, nama_pasien, kontak_pasien, lokasi_kejadian, wilayah_id, puskesmas_id, tanggal_gigitan, tanggal_suntikan_pertama, jenis_hewan, status, status_laporan, sumber_laporan)
values ('00000000-0000-0000-0000-00000000c008', 'KAS-UJI-GEN', 'UJI jadwal baru', '0', 'L', :'wa', :'pa1', uji.hari_ini() - 5, uji.hari_ini() - 5, 'Anjing', 'aktif', 'terverifikasi', 'petugas');
\set gen_c8 'select public.generate_jadwal_var(''00000000-0000-0000-0000-00000000c008'')::text'
select uji.harapkan('petugas puskesmas terkait dapat membuat jadwal (kasus tanpa suntikan diberikan)', uji.nilai_sama('authenticated', :'u_p1', :'gen_c8', ''));
select uji.harapkan('jadwal dibuat 3 tahap: hari 0, +3, +7 (pengaturan bawaan)',
  (select string_agg((tanggal_jadwal - (uji.hari_ini() - 5))::text, ',' order by tahap) = '0,3,7' and count(*) = 3 from public.jadwal_var where kasus_id = '00000000-0000-0000-0000-00000000c008'));
select uji.harapkan('administrator dapat membuat ulang jadwal (belum ada suntikan diberikan)', uji.nilai_sama('authenticated', :'u_adm', :'gen_c8', ''));
select uji.harapkan('tanpa tanggal suntikan pertama: ditolak dengan pesan jelas',
  uji.galat_berisi('authenticated', :'u_adm', 'select public.generate_jadwal_var(''00000000-0000-0000-0000-00000000c003'')::text', '%Tanggal suntikan pertama belum diisi%'));

-- ====================================================================== 6. cek_jadwal_public
select uji.harapkan('Cek Jadwal: kode tidak ada -> 0 baris', uji.nilai_sama('anon', null, 'select count(*)::text from public.cek_jadwal_public(''KAS-UJI-NOPE'')', '0'));
select uji.harapkan('Cek Jadwal: kode ada tanpa jadwal -> 1 baris, tahap kosong',
  uji.nilai_sama('anon', null, 'select count(*)::text from public.cek_jadwal_public(''KAS-UJI-KOSONG'') where tahap is null', '1'));
select uji.harapkan('Cek Jadwal: hanya tahap 2 terlewat (huruf kecil + spasi tetap cocok)',
  uji.nilai_sama('anon', null, 'select string_agg(tahap::text, '','') from public.cek_jadwal_public(''  kas-uji-cek '') where terlewat', '2'));
select uji.harapkan('Cek Jadwal: batas - hari ini belum terlewat; kemarin belum = terlewat; kemarin diberikan = tidak',
  uji.nilai_sama('anon', null, 'select string_agg(tahap::text, '','') from public.cek_jadwal_public(''KAS-UJI-BATAS'') where terlewat', '2'));
select uji.harapkan('Cek Jadwal: kasus biasa tidak bertanda ditolak',
  uji.nilai_sama('anon', null, 'select bool_or(ditolak)::text from public.cek_jadwal_public(''KAS-UJI-CEK'')', 'false'));

-- ====================================================================== 7. TOLAK LAPORAN
\set tolak 'with u as (update public.kasus_gigitan set status_laporan = ''ditolak'', alasan_penolakan = ''Laporan palsu'' where id = ''00000000-0000-0000-0000-00000000c004'' returning 1) select count(*)::text from u'
select uji.harapkan('petugas puskesmas lain tidak dapat menolak laporan (0 baris)', uji.nilai_sama('authenticated', :'u_p2', :'tolak', '0'));
select uji.harapkan('dinas tidak dapat menolak laporan (0 baris)', uji.nilai_sama('authenticated', :'u_din', :'tolak', '0'));
select uji.harapkan('petugas puskesmas terkait dapat menolak laporan', uji.nilai_sama('authenticated', :'u_p1', :'tolak', '1'));
select uji.harapkan('alasan penolakan > 300 karakter ditolak constraint',
  uji.galat_berisi('authenticated', :'u_p1', 'update public.kasus_gigitan set alasan_penolakan = repeat(''x'', 301) where id = ''00000000-0000-0000-0000-00000000c004''', '%kasus_alasan_penolakan_panjang_check%'));
select uji.harapkan('alasan tanpa status ditolak ditolak constraint',
  uji.galat_berisi('authenticated', :'u_p1', 'update public.kasus_gigitan set status_laporan = ''terverifikasi'' where id = ''00000000-0000-0000-0000-00000000c004''', '%kasus_alasan_hanya_ditolak_check%'));
select uji.harapkan('Cek Jadwal: laporan ditolak ditandai ditolak = true',
  uji.nilai_sama('anon', null, 'select bool_or(ditolak)::text from public.cek_jadwal_public(''KAS-UJI-TOLAK'')', 'true'));
select uji.harapkan('Cek Jadwal tidak membuka alasan penolakan (tidak ada kolomnya)',
  (select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cek_jadwal_public' and column_name = 'alasan_penolakan')) and
  not ('alasan_penolakan' = any (select unnest(proargnames) from pg_proc where proname = 'cek_jadwal_public')));
select uji.harapkan('petugas dapat membuka kembali laporan (alasan dikosongkan)',
  uji.nilai_sama('authenticated', :'u_p1', 'with u as (update public.kasus_gigitan set status_laporan = ''menunggu_verifikasi'', alasan_penolakan = null where id = ''00000000-0000-0000-0000-00000000c004'' returning 1) select count(*)::text from u', '1'));

-- ====================================================================== 8. LAPOR GIGITAN WARGA
\set lapor 'select public.lapor_gigitan_public(%L,%L,%L,%L,%s,%L%s)'
select uji.harapkan('Lapor: warga tanpa login mendapat kode KAS-YYMMDD-XXXXX',
  uji.nilai_cocok('anon', null, format(:'lapor', 'UJI Warga', '0811 100 001', 'Jl Uji', :'wa', 'uji.hari_ini()', 'Anjing', ''), '^KAS-[0-9]{6}-[0-9A-F]{10}$'));
select uji.harapkan('Lapor: baris tersimpan menunggu verifikasi, sumber warga, tanpa pembuat, ditetapkan ke puskesmas wilayahnya',
  (select status_laporan = 'menunggu_verifikasi' and status = 'menunggu_verifikasi' and sumber_laporan = 'warga' and created_by is null and puskesmas_id = :'pa1'
   from public.kasus_gigitan where kontak_pasien = '0811 100 001'));
select uji.harapkan('Lapor: kirim ganda identik mengembalikan kode yang sama dan tidak membuat baris baru',
  (select (uji.jalankan('anon', null, format(:'lapor', 'UJI Warga', '0811 100 001', 'Jl Uji', :'wa', 'uji.hari_ini()', 'Anjing', ''))).nilai = (select kode_kasus from public.kasus_gigitan where kontak_pasien = '0811 100 001')
     and (select count(*) from public.kasus_gigitan where kontak_pasien = '0811 100 001') = 1));
select uji.harapkan('Lapor: insert langsung ke tabel oleh anon ditolak',
  uji.galat_berisi('anon', null, 'insert into public.kasus_gigitan(kode_kasus,nama_pasien,kontak_pasien,lokasi_kejadian,wilayah_id,tanggal_gigitan,jenis_hewan,status,status_laporan,sumber_laporan) values (''KAS-PALSU'',''x'',''1'',''x'',''' || :'wa' || ''',uji.hari_ini(),''Anjing'',''menunggu_verifikasi'',''menunggu_verifikasi'',''warga'')', '%permission denied%'));
select uji.harapkan('Lapor: nama kosong ditolak',        uji.galat_berisi('anon', null, format(:'lapor', '  ', '0811 200 002', 'L', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%Nama pelapor wajib%'));
select uji.harapkan('Lapor: nama > 100 karakter ditolak', uji.galat_berisi('anon', null, format(:'lapor', repeat('a', 101), '0811 200 003', 'L', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%Nama pelapor terlalu panjang%'));
select uji.harapkan('Lapor: kontak kosong ditolak',      uji.galat_berisi('anon', null, format(:'lapor', 'A', '', 'L', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%Kontak pelapor wajib%'));
select uji.harapkan('Lapor: kontak < 5 karakter angka/huruf ditolak', uji.galat_berisi('anon', null, format(:'lapor', 'A', '--- 12', 'L', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%Kontak pelapor tidak valid%'));
select uji.harapkan('Lapor: lokasi kosong ditolak',      uji.galat_berisi('anon', null, format(:'lapor', 'A', '0811 200 004', '', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%Lokasi kejadian wajib%'));
select uji.harapkan('Lapor: tanggal masa depan ditolak', uji.galat_berisi('anon', null, format(:'lapor', 'A', '0811 200 005', 'L', :'wa', 'uji.hari_ini() + 1', 'Anjing', ''), '%tidak boleh melewati hari ini%'));
select uji.harapkan('Lapor: tanggal > 1 tahun lalu ditolak', uji.galat_berisi('anon', null, format(:'lapor', 'A', '0811 200 006', 'L', :'wa', 'uji.hari_ini() - 400', 'Anjing', ''), '%terlalu lama%'));
select uji.harapkan('Lapor: jenis hewan tidak valid ditolak', uji.galat_berisi('anon', null, format(:'lapor', 'A', '0811 200 007', 'L', :'wa', 'uji.hari_ini()', 'Naga', ''), '%Jenis hewan tidak valid%'));
select uji.harapkan('Lapor: latitude tanpa longitude ditolak', uji.galat_berisi('anon', null, format(:'lapor', 'A', '0811 200 008', 'L', :'wa', 'uji.hari_ini()', 'Anjing', ',-10.1,null'), '%latitude dan longitude%'));
select uji.harapkan('Lapor: koordinat di luar rentang ditolak', uji.galat_berisi('anon', null, format(:'lapor', 'A', '0811 200 009', 'L', :'wa', 'uji.hari_ini()', 'Anjing', ',99,123'), '%Koordinat tidak valid%'));
select uji.harapkan('Lapor: wilayah tidak ada ditolak', uji.galat_berisi('anon', null, format(:'lapor', 'A', '0811 200 010', 'L', '11111111-1111-1111-1111-111111111111', 'uji.hari_ini()', 'Anjing', ''), '%Wilayah tidak valid%'));

-- pembatas: 5 laporan per nomor kontak per 24 jam (format penulisan nomor diabaikan)
select uji.harapkan('Batas kontak: laporan ke-1 sampai ke-5 dengan format nomor berbeda diterima',
  (select bool_and((uji.jalankan('anon', null, format(:'lapor', 'UJI Spam', k, 'Lokasi ' || i, :'wa', 'uji.hari_ini()', 'Anjing', ''))).galat is null)
   from (values (1, '0822-100-002'), (2, '0822 100 002'), (3, '(0822) 100002'), (4, '0822100002'), (5, '0822.100.002')) v(i, k)));
select uji.harapkan('Batas kontak: laporan ke-6 dari nomor yang sama (format lain lagi) ditolak',
  uji.galat_berisi('anon', null, format(:'lapor', 'UJI Spam', '+0822 100 002', 'Lokasi 6', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%Terlalu banyak laporan dari nomor kontak%') or
  uji.galat_berisi('anon', null, format(:'lapor', 'UJI Spam', '0822 100 002', 'Lokasi 6', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%Terlalu banyak laporan dari nomor kontak%'));
select uji.harapkan('Batas kontak: nomor lain tetap boleh', uji.nilai_cocok('anon', null, format(:'lapor', 'UJI Lain', '0833 100 003', 'Lokasi Z', :'wa', 'uji.hari_ini()', 'Kucing', ''), '^KAS-'));
select uji.harapkan('Batas kontak: kirim ulang isian identik (di atas batas) tetap mengembalikan kode yang sama',
  uji.nilai_cocok('anon', null, format(:'lapor', 'UJI Spam', '0822-100-002', 'Lokasi 1', :'wa', 'uji.hari_ini()', 'Anjing', ''), '^KAS-'));

-- bentrok kode: dua percobaan pertama bentrok, ketiga berhasil (dibatalkan setelahnya agar fungsi pemicu asli utuh)
begin;
create sequence uji.bentrok;
create or replace function public.set_kode_kasus() returns trigger language plpgsql as $f$
begin
  if new.kode_kasus is null or trim(new.kode_kasus) = '' then
    if nextval('uji.bentrok') <= 2 then new.kode_kasus := 'KAS-UJI-A1';
    else new.kode_kasus := 'KAS-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(random()::text), 1, 5)); end if;
  end if;
  return new;
end $f$;
select uji.nilai_cocok('anon', null, format(:'lapor', 'UJI Retry', '0844 100 004', 'Lokasi retry', :'wa', 'uji.hari_ini()', 'Anjing', ''), '^KAS-[0-9]{6}-[0-9A-F]{5}$') as ok \gset retry_
select count(*) as jumlah from public.kasus_gigitan where kontak_pasien = '0844 100 004' \gset retry_
rollback;
select uji.harapkan('Lapor: bentrok kode dicoba ulang otomatis, hasilnya satu laporan', :'retry_ok'::boolean and :'retry_jumlah'::int = 1);

-- batas global: 200 laporan warga per jam (dijalankan terakhir karena mengisi banyak baris)
insert into public.kasus_gigitan (nama_pasien, kontak_pasien, lokasi_kejadian, wilayah_id, tanggal_gigitan, jenis_hewan, status, status_laporan, sumber_laporan)
select 'UJI banjir ' || g, '09' || lpad(g::text, 9, '0'), 'L', :'wa', uji.hari_ini(), 'Anjing', 'menunggu_verifikasi', 'menunggu_verifikasi', 'warga' from generate_series(1, 200) g;
select uji.harapkan('Batas global: setelah 200 laporan/jam, laporan baru ditolak dengan pesan ramah',
  uji.galat_berisi('anon', null, format(:'lapor', 'Warga Sah', '0855 100 005', 'Lokasi sah', :'wa', 'uji.hari_ini()', 'Anjing', ''), '%terlalu banyak laporan%'));
update public.kasus_gigitan set created_at = now() - interval '2 hours' where nama_pasien like 'UJI banjir%';
select uji.harapkan('Batas global: pulih setelah lewat satu jam', uji.nilai_cocok('anon', null, format(:'lapor', 'Warga Sah', '0855 100 005', 'Lokasi sah', :'wa', 'uji.hari_ini()', 'Anjing', ''), '^KAS-'));

-- ====================================================================== 9. HAK ISTIMEWA (DEFENSE IN DEPTH)
select uji.harapkan('anon tidak punya hak EXECUTE pada generate_jadwal_var', not has_function_privilege('anon', 'public.generate_jadwal_var(uuid)', 'execute'));
select uji.harapkan('anon tidak punya hak EXECUTE pada my_role', not has_function_privilege('anon', 'public.my_role()', 'execute'));
select uji.harapkan('anon punya hak EXECUTE pada dua fungsi publik',
  has_function_privilege('anon', 'public.cek_jadwal_public(text)', 'execute')
  and has_function_privilege('anon', 'public.lapor_gigitan_public(text,text,text,uuid,date,text,numeric,numeric,text)', 'execute'));
select uji.harapkan('anon tidak punya hak tulis pada kasus_gigitan', not has_table_privilege('anon', 'public.kasus_gigitan', 'insert') and not has_table_privilege('anon', 'public.kasus_gigitan', 'select'));

-- ====================================================================== 10. v13: ANTREAN WILAYAH, KUNCI KOLOM, AUDIT, KODE
\set pa3 '00000000-0000-0000-0000-00000000aa03'
\set u_p3 '00000000-0000-0000-0000-00000000b007'
insert into public.puskesmas (id, nama, wilayah_id) values (:'pa3', 'UJI Puskesmas A3', :'wa');
insert into auth.users (id, email) values (:'u_p3', 'p3@uji');
update public.profil_pengguna set role = 'petugas', puskesmas_id = :'pa3' where id = :'u_p3';

insert into public.kasus_gigitan (id, kode_kasus, nama_pasien, kontak_pasien, lokasi_kejadian, wilayah_id, puskesmas_id, tanggal_gigitan, jenis_hewan, status, status_laporan, sumber_laporan) values
  ('00000000-0000-0000-0000-00000000c009', 'KAS-UJI-ANTRE1', 'UJI antre satu', '0', 'L', :'wa', :'pa1', uji.hari_ini() - 1, 'Anjing', 'menunggu_verifikasi', 'menunggu_verifikasi', 'warga'),
  ('00000000-0000-0000-0000-00000000c010', 'KAS-UJI-ANTRE2', 'UJI antre dua',  '0', 'L', :'wa', :'pa1', uji.hari_ini() - 1, 'Anjing', 'menunggu_verifikasi', 'menunggu_verifikasi', 'warga');

\set lihat_id 'select count(*)::text from public.kasus_gigitan where id = %L'
select uji.harapkan('antrean: petugas puskesmas lain di wilayah yang sama melihat laporan warga yang menunggu',
  uji.nilai_sama('authenticated', :'u_p3', format(:'lihat_id', '00000000-0000-0000-0000-00000000c009'), '1'));
select uji.harapkan('antrean: petugas puskesmas lain di wilayah yang sama TIDAK melihat kasus terverifikasi',
  uji.nilai_sama('authenticated', :'u_p3', format(:'lihat_id', '00000000-0000-0000-0000-00000000c001'), '0'));
select uji.harapkan('antrean: petugas di wilayah lain tidak melihat laporan itu',
  uji.nilai_sama('authenticated', :'u_p2', format(:'lihat_id', '00000000-0000-0000-0000-00000000c009'), '0'));
select uji.harapkan('antrean: petugas tanpa puskesmas tidak melihat laporan itu',
  uji.nilai_sama('authenticated', :'u_ptk', format(:'lihat_id', '00000000-0000-0000-0000-00000000c009'), '0'));

-- memeriksa laporan = mengambil alih
\set periksa 'with u as (update public.kasus_gigitan set status_laporan = ''terverifikasi'', status = ''aktif'', verified_by = %L where id = %L returning 1) select count(*)::text from u'
select uji.harapkan('antrean: petugas lain dapat memeriksa laporan (verifikasi berhasil)',
  uji.nilai_sama('authenticated', :'u_p3', format(:'periksa', :'u_p2', '00000000-0000-0000-0000-00000000c009'), '1'));
select uji.harapkan('antrean: laporan berpindah ke puskesmas yang memeriksa',
  (select puskesmas_id = :'pa3' from public.kasus_gigitan where id = '00000000-0000-0000-0000-00000000c009'));
select uji.harapkan('kunci kolom: verified_by diisi pemeriksa sebenarnya, bukan nilai kiriman klien',
  (select verified_by = :'u_p3' from public.kasus_gigitan where id = '00000000-0000-0000-0000-00000000c009'));
select uji.harapkan('antrean: setelah diambil alih, puskesmas semula tidak melihatnya lagi',
  uji.nilai_sama('authenticated', :'u_p1', format(:'lihat_id', '00000000-0000-0000-0000-00000000c009'), '0'));
select uji.harapkan('antrean: laporan yang sudah terverifikasi tidak dapat diambil alih puskesmas lain',
  uji.nilai_sama('authenticated', :'u_p1', 'with u as (update public.kasus_gigitan set catatan = ''curang'' where id = ''00000000-0000-0000-0000-00000000c009'' returning 1) select count(*)::text from u', '0'));

-- menolak juga mengambil alih
select uji.harapkan('antrean: petugas lain dapat menolak laporan warga',
  uji.nilai_sama('authenticated', :'u_p3', 'with u as (update public.kasus_gigitan set status_laporan = ''ditolak'', alasan_penolakan = ''Duplikat'' where id = ''00000000-0000-0000-0000-00000000c010'' returning 1) select count(*)::text from u', '1'));
select uji.harapkan('kunci kolom: verified_by penolak terisi otomatis',
  (select verified_by = :'u_p3' and puskesmas_id = :'pa3' from public.kasus_gigitan where id = '00000000-0000-0000-0000-00000000c010'));
select uji.nilai_sama('authenticated', :'u_p3', 'with u as (update public.kasus_gigitan set status_laporan = ''menunggu_verifikasi'', alasan_penolakan = null where id = ''00000000-0000-0000-0000-00000000c010'' returning 1) select count(*)::text from u', '1') as ok \gset buka_
select uji.harapkan('antrean: membuka kembali laporan menghapus verified_by',
  :'buka_ok'::boolean and (select verified_by is null from public.kasus_gigitan where id = '00000000-0000-0000-0000-00000000c010'));

-- petugas tidak dapat memalsukan kolom audit (pemeriksaan hasil dilakukan SETELAH update, sebagai pernyataan terpisah)
update public.kasus_gigitan set verified_by = :'u_p1', created_by = :'u_p1' where id = '00000000-0000-0000-0000-00000000c001';  -- nilai awal sah (sebagai superuser)
select uji.nilai_sama('authenticated', :'u_p1', 'with u as (update public.kasus_gigitan set verified_by = ''00000000-0000-0000-0000-00000000b002'' where id = ''00000000-0000-0000-0000-00000000c001'' returning 1) select count(*)::text from u', '1') as ok \gset palsu1_
select uji.harapkan('kunci kolom: petugas tidak dapat mengisi verified_by dengan orang lain',
  :'palsu1_ok'::boolean and (select verified_by = :'u_p1' from public.kasus_gigitan where id = '00000000-0000-0000-0000-00000000c001'));
select uji.nilai_sama('authenticated', :'u_p1', 'with u as (update public.kasus_gigitan set kode_kasus = ''KAS-PALSU2'', created_by = ''00000000-0000-0000-0000-00000000b002'', sumber_laporan = ''warga'' where id = ''00000000-0000-0000-0000-00000000c001'' returning 1) select count(*)::text from u', '1') as ok \gset palsu2_
select uji.harapkan('kunci kolom: kode_kasus, created_by, sumber_laporan tidak berubah lewat update',
  :'palsu2_ok'::boolean and (select kode_kasus = 'KAS-UJI-A1' and created_by = :'u_p1' and sumber_laporan = 'petugas' from public.kasus_gigitan where id = '00000000-0000-0000-0000-00000000c001'));
select uji.nilai_sama('authenticated', :'u_adm', 'with u as (update public.kasus_gigitan set kode_kasus = ''KAS-PALSU3'' where id = ''00000000-0000-0000-0000-00000000c001'' returning 1) select count(*)::text from u', '1') as ok \gset palsu3_
select uji.harapkan('kunci kolom: administrator juga tidak dapat mengubah kode_kasus lewat API',
  :'palsu3_ok'::boolean and (select kode_kasus = 'KAS-UJI-A1' from public.kasus_gigitan where id = '00000000-0000-0000-0000-00000000c001'));

-- audit log
select uji.harapkan('audit: perubahan status laporan tercatat dengan pelaku dan kode kasus',
  exists (select 1 from public.audit_log where tabel = 'kasus_gigitan' and aksi = 'UPDATE' and kode_kasus = 'KAS-UJI-ANTRE1' and user_id = :'u_p3' and peran = 'petugas' and perubahan -> 'status_laporan' = '["menunggu_verifikasi", "terverifikasi"]'::jsonb));
select uji.harapkan('audit: perubahan jadwal tercatat',
  exists (select 1 from public.audit_log where tabel = 'jadwal_var' and kode_kasus = 'KAS-UJI-GEN'));
select uji.harapkan('audit: laporan warga lewat form tercatat sebagai "sistem"',
  exists (select 1 from public.audit_log where tabel = 'kasus_gigitan' and aksi = 'INSERT' and peran = 'sistem'));
select uji.harapkan('audit: tidak menyalin data pribadi pasien',
  not exists (select 1 from public.audit_log where perubahan::text ilike '%UJI Warga%' or perubahan::text ilike '%0811 100 001%'));
select uji.harapkan('audit: administrator dapat membaca audit_log',
  uji.nilai_cocok('authenticated', :'u_adm', 'select count(*)::text from public.audit_log', '^[1-9]'));
select uji.harapkan('audit: petugas tidak melihat satu baris pun',
  uji.nilai_sama('authenticated', :'u_p1', 'select count(*)::text from public.audit_log', '0'));
select uji.harapkan('audit: dinas tidak melihat satu baris pun',
  uji.nilai_sama('authenticated', :'u_din', 'select count(*)::text from public.audit_log', '0'));
select uji.harapkan('audit: anon tidak dapat membaca audit_log', uji.galat_berisi('anon', null, 'select count(*)::text from public.audit_log', '%permission denied%'));
select uji.harapkan('audit: administrator tidak dapat menghapus atau mengubah audit_log lewat API',
  uji.galat_berisi('authenticated', :'u_adm', 'delete from public.audit_log', '%permission denied%')
  and uji.galat_berisi('authenticated', :'u_adm', 'update public.audit_log set tabel = ''x''', '%permission denied%'));
select uji.harapkan('audit: anon tidak punya EXECUTE pada fungsi baru',
  not has_function_privilege('anon', 'public.catat_audit()', 'execute')
  and not has_function_privilege('anon', 'public.jaga_kolom_kasus()', 'execute')
  and not has_function_privilege('anon', 'public.my_puskesmas_wilayah_id()', 'execute'));

-- kode kasus dan indeks
select uji.harapkan('kode kasus baru: 10 karakter heksadesimal acak',
  uji.nilai_cocok('anon', null, format(:'lapor', 'UJI Kode Panjang', '0866 100 006', 'Lokasi kode', :'wa', 'uji.hari_ini()', 'Anjing', ''), '^KAS-[0-9]{6}-[0-9A-F]{10}$'));
select uji.harapkan('kode kasus baru: Cek Jadwal menemukannya (huruf kecil tetap cocok)',
  (select count(*) = 1 from public.cek_jadwal_public((select lower(kode_kasus) from public.kasus_gigitan where kontak_pasien = '0866 100 006'))));
select uji.harapkan('indeks lower(kode_kasus) ada untuk Cek Jadwal',
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'idx_kasus_kode_lower'));

-- ====================================================================== HASIL
\echo
select case when lulus then '  ok     ' else '  GAGAL  ' end || nama || case when not lulus and rincian is not null then '  [' || rincian || ']' else '' end as hasil from uji.hasil order by id;
\echo
select 'Lulus ' || count(*) filter (where lulus) || ', gagal ' || count(*) filter (where not lulus) as ringkasan from uji.hasil;
