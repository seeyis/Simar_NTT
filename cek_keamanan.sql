-- =====================================================================
-- SIMAR-NTT — PEMERIKSAAN KEAMANAN (hanya membaca, aman dijalankan kapan saja)
-- Jalankan di Supabase > SQL Editor. Satu tabel hasil; kolom "status":
--   OK       = sesuai harapan
--   PERIKSA  = perlu diperbaiki (lihat kolom "keterangan")
--   INFO     = informasi, bukan kesalahan
--
-- Pengaturan di dashboard (pendaftaran akun, login anonim, URL) TIDAK bisa
-- diperiksa dari SQL; lihat PENGATURAN_SUPABASE.md.
-- =====================================================================
with
tabel as (
  select c.oid, c.relname, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
),
fungsi as (
  select p.oid, p.proname, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as nama
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
),
hasil as (
  select 1 as urut, 'Semua tabel memakai RLS' as pemeriksaan,
    case when count(*) filter (where not relrowsecurity) = 0 then 'OK' else 'PERIKSA' end as status,
    coalesce(nullif(string_agg(relname, ', ') filter (where not relrowsecurity), ''), count(*) || ' tabel, semuanya memakai RLS') as keterangan
  from tabel

  union all
  select 2, 'anon tidak punya hak tabel selain membaca wilayah',
    case when count(*) = 0 then 'OK' else 'PERIKSA' end,
    coalesce(nullif(string_agg(t.relname || ' (' || h.hak || ')', ', '), ''), 'tidak ada hak berlebih')
  from tabel t
  cross join lateral (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) h(hak)
  where has_table_privilege('anon', t.oid, h.hak)
    and not (t.relname = 'wilayah' and h.hak = 'SELECT')

  union all
  select 3, 'Fungsi yang dapat dipanggil anon hanya yang publik',
    case when count(*) = 0 then 'OK' else 'PERIKSA' end,
    coalesce(nullif(string_agg(nama, ', '), ''), 'hanya cek_jadwal_public dan lapor_gigitan_public')
  from fungsi
  where has_function_privilege('anon', oid, 'EXECUTE')
    and proname not in ('cek_jadwal_public', 'lapor_gigitan_public')

  union all
  select 4, 'Kebijakan RLS untuk anon hanya pada wilayah',
    case when count(*) = 0 then 'OK' else 'PERIKSA' end,
    coalesce(nullif(string_agg(tablename || '.' || policyname, ', '), ''), 'tidak ada kebijakan anon lain')
  from pg_policies
  where schemaname = 'public'
    and (roles && array['anon'::name, 'public'::name])
    and tablename <> 'wilayah'

  union all
  select 5, 'Ada minimal satu administrator',
    case when count(*) >= 1 then 'OK' else 'PERIKSA' end,
    count(*) || ' administrator'
  from public.profil_pengguna where role = 'administrator'

  union all
  select 6, 'Akun login tanpa profil pengguna',
    case when count(*) = 0 then 'OK' else 'PERIKSA' end,
    coalesce(nullif(string_agg(u.email, ', '), ''), 'semua akun punya profil')
  from auth.users u left join public.profil_pengguna p on p.id = u.id
  where p.id is null

  union all
  select 7, 'Petugas yang belum ditempatkan di puskesmas',
    case when count(*) = 0 then 'OK' else 'INFO' end,
    coalesce(nullif(string_agg(email, ', '), ''), 'tidak ada') || ' (akun baru belum dapat melihat data sampai diatur Administrator)'
  from public.profil_pengguna where role = 'petugas' and puskesmas_id is null

  union all
  select 8, 'Pengaman audit terpasang (penjaga kolom kasus dan audit log)',
    case when (select count(*) from pg_trigger t
               where not t.tgisinternal
                 and t.tgname in ('trg_jaga_kolom_kasus', 'trg_audit_kasus', 'trg_audit_jadwal')) = 3
      then 'OK' else 'PERIKSA' end,
    'jalankan update_v13.sql bila PERIKSA'

  union all
  select 9, 'Wilayah tanpa puskesmas (laporan warga di sana tidak punya penerima)',
    case when count(*) = 0 then 'OK' else 'INFO' end,
    coalesce(nullif(string_agg(w.nama, ', '), ''), 'semua wilayah punya puskesmas')
  from public.wilayah w
  where not exists (select 1 from public.puskesmas p where p.wilayah_id = w.id)

  union all
  select 10, 'Laporan warga yang belum punya puskesmas',
    case when count(*) = 0 then 'OK' else 'INFO' end,
    count(*) || ' laporan (hanya terlihat Administrator dan Dinas)'
  from public.kasus_gigitan
  where sumber_laporan = 'warga' and puskesmas_id is null
)
select pemeriksaan, status, keterangan from hasil order by urut;
