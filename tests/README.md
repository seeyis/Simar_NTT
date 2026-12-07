# Pengujian SIMAR-NTT

Dua rangkaian uji otomatis. Keduanya **tidak menyentuh Supabase** dan tidak butuh internet.

| Rangkaian | Isi | Kebutuhan | Perintah |
|---|---|---|---|
| **JS (jsdom)** | Logika aplikasi di browser: mode demo dan Supabase tiruan, Leaflet tiruan | Node.js 18+ | `npm install` lalu `npm test` |
| **Tampilan (opsional)** | Halaman tidak melebar di ponsel (390px), semua kolom berlabel, menu ponsel terlipat dan tetap terlihat saat halaman digulir, banner tampil, tanpa galat JS; menyimpan screenshot | Chrome/Chromium/Edge di komputer + `npm install` | `CHROME_PATH="/path/chrome" npm run test:visual` |
| **SQL** | Hak akses per peran (RLS), fungsi, batas spam, `cek_keamanan.sql` | `psql` + PostgreSQL 13+ | `PGUSER=postgres npm run test:sql` |

`npm run test:semua` menjalankan keduanya. Uji SQL membuat database sementara (`simar_uji_<pid>`) lalu menghapusnya;
pengguna PostgreSQL harus boleh membuat database dan peran. Atur `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` bila perlu.
Hasil: `Lulus N, gagal M`; kode keluar bukan nol bila ada yang gagal.

## Isi uji JS (`tests/js/`)
| Berkas | Yang diuji |
|---|---|
| `cek_jadwal.test.js` | Cek Jadwal: "tidak ditemukan" vs "belum tersusun", penanda suntikan terlewat, penyaringan HTML, galat RPC |
| `status_terlambat_dan_created_by.test.js` | Status terlambat dari jadwal, Pasien Terlambat tanpa baris ganda, petugas menambah kasus (`created_by`), pesan galat RLS |
| `lapor_gigitan_warga.test.js` | Lapor Gigitan lewat RPC, layar kode yang menetap, kirim ganda, galat jaringan, parameter RPC |
| `filter_laporan_peta_klaster.test.js` | Filter periode dan wilayah di Laporan, Peta, Klaster; ambang dari Pengaturan |
| `tolak_laporan.test.js` | Tolak/Buka kembali laporan, laporan ditolak tidak dihitung, Cek Jadwal untuk laporan ditolak, pesan batas spam |
| `muat_semua_kasus.test.js` | Pemuatan kasus berhalaman: 2.500 kasus dengan batas server 1.000 atau 400, tepat 1.000, kosong, data berkurang di tengah pemuatan, galat server |
| `ponsel_dan_aksesibilitas.test.js` | Kartu ponsel (kasus dan pasien terlambat), tautan telepon, tabel kecil, label terhubung, th ber-scope, landmark, toast live region, fokus papan ketik, kontras warna WCAG dari `styles.css` |
| `banner_dan_menu.test.js` | Banner pertolongan pertama (bawaan, diganti lewat `config.js`, HTML di-escape, kontak darurat), menu ponsel yang bisa dilipat (aria, Escape, tutup setelah memilih, gulir ke atas), CSS panel menu dan kontras banner |
| `teks_antarmuka.test.js` | Teks untuk pengguna akhir: tanpa "SKPL"/"prototipe"/kode "UIxxx", catatan sesuai mode demo atau nyata, keterangan kartu Dashboard |
| `konfigurasi_kunci.test.js` | Penolakan kunci `service_role`/`sb_secret_…`, konfigurasi kosong, library hilang |
| `csv_dan_cdn.test.js` | Ekspor CSV tidak menjadi rumus (`= + - @`), skrip/CSS CDN di `index.html` terkunci versi penuh dengan SRI sha384 |
| `buat_akun.test.js` | Logika Edge Function `buat-akun` (otorisasi Administrator, validasi, pembatalan akun bila profil gagal) dengan dependensi tiruan; `app.js` tidak lagi memakai `signUp` dan menerjemahkan galat fungsi. Tidak memakai jsdom; butuh Node 22.18+ |

`helpers.js` memuat `app.js` di jsdom dengan klien Supabase tiruan (`from().select()/insert()/update()`, `rpc()`)
dan Leaflet tiruan. Tanggal selalu relatif terhadap hari ini, jadi uji tidak lapuk.

## Isi uji SQL (`tests/sql/`)
- `stub_supabase.sql` meniru peran `anon`/`authenticated`, skema `auth`, `auth.uid()`, dan hak bawaan Supabase
  (hanya untuk PostgreSQL biasa; **jangan** dijalankan di Supabase).
- `skenario.sql` (105 asersi): akun baru, tambah/ubah/hapus kasus per peran, siapa melihat apa, `generate_jadwal_var`
  (termasuk pemanggil tanpa peran), Cek Jadwal, tolak laporan beserta constraint-nya, Lapor Gigitan (validasi, kirim ganda,
  batas 5 per kontak, retry bentrok kode, batas 200 per jam), dan hak istimewa `anon`.
  Bagian 10 (v13): `generate_jadwal_var` tidak menghapus riwayat suntikan, antrean laporan warga per wilayah dan pengambilalihan,
  kunci kolom audit (`verified_by`, `kode_kasus`, `created_by`, `sumber_laporan`), `audit_log` (hanya Administrator yang membaca,
  tanpa menyalin data pribadi), kode kasus 10 karakter, dan indeks `lower(kode_kasus)`.
  Tanggal "hari ini" memakai WITA seperti aplikasi, sehingga hasilnya sama di jam berapa pun.
- `jalankan.sh` menguji **dua cara pemasangan**, masing-masing di database sementara: (A) `supabase.sql` + `update_vN.sql` berurutan,
  dipasang **dua kali** (harus idempoten); (B) satu berkas `supabase_instalasi_baru.sql`. Keduanya menjalankan skenario dan
  `cek_keamanan.sql` (tidak boleh ada baris PERIKSA). Lalu skema A dan B dibandingkan lewat `pg_dump` (harus identik, termasuk hak akses,
  pemicu `auth.users`, dan data awal), dan berkas B diperiksa tidak usang terhadap penyusunnya (`npm run susun:sql`).

## Pemeriksaan tampilan (`tests/visual/`)
`periksa_tampilan.js` menjalankan mode demo di Chrome lewat `puppeteer-core` (tanpa mengunduh browser; Anda menunjuk Chrome sendiri
lewat `CHROME_PATH`). Hasil gambar ada di `tests/visual/hasil/`. Tabel lebar (> 5 kolom) di halaman Pengguna & Wilayah
memang masih digeser ke samping di ponsel; ini dilaporkan sebagai info, bukan kegagalan.

## Yang TIDAK tercakup
- **Supabase sungguhan:** Auth, PostgREST, JWT, dan hak bawaan asli. Stub hanya meniru; perilaku di Supabase bisa berbeda.
- **Browser nyata di perangkat sungguhan:** uji jsdom hanya memeriksa logika dan isi halaman. `npm run test:visual` memeriksa tata letak di Chrome (desktop dan ukuran ponsel), tetapi bukan di ponsel fisik, pembaca layar, atau cetak.
- **Pengaturan dashboard** (pendaftaran akun, login anonim, URL): lihat `PENGATURAN_AKUN.md`.
- Beban dan serangan nyata terhadap form warga.

## Menambah uji
- JS: buat `tests/js/<nama>.test.js`, `require('./helpers')`, tutup dengan `selesai();`. Berkas `*.test.js` otomatis ikut dijalankan.
- SQL: tambahkan `select uji.harapkan('nama', <kondisi>);` di `skenario.sql`. Pembantu: `uji.galat_berisi`, `uji.nilai_sama`,
  `uji.nilai_cocok` (menjalankan SQL sebagai peran tertentu).
- Uji yang baik **gagal pada kode lama**. Seluruh uji di sini sudah dicek gagal pada versi sebelum perbaikan terkait.
- Bila uji jsdom sesekali gagal di komputer lambat, jalankan ulang (ada jeda waktu pendek antar langkah).
