# Struktur Database SIMAR-NTT

Sumber: `supabase_instalasi_baru.sql` (gabungan `supabase.sql` + semua `update_vN.sql`, sampai `update_v13.sql`), disusun dari database yang menjalankan semuanya.
Enam tabel utama mengikuti SKPL; laporan/rekap dan peringatan klaster dihitung dari data, bukan tabel tersendiri.
Satu tabel tambahan, `audit_log` (v13), mencatat perubahan penting (lihat di bawah).

## Tabel
| Tabel | Kolom utama |
|---|---|
| `wilayah` | `id`, `nama` (unik), `latitude`, `longitude` (opsional via `update_v12.sql`) |
| `puskesmas` | `id`, `nama`, `wilayah_id`, `alamat`, `telepon` |
| `profil_pengguna` | `id` (= `auth.users.id`), `nama`, `email`, `role` (`administrator` / `petugas` / `dinas`), `puskesmas_id`, `wilayah_id` |
| `kasus_gigitan` | `id`, `kode_kasus` (unik), `nama_pasien`, `umur` (opsional via `update_v12.sql`), `kontak_pasien`, `alamat_pasien`, `lokasi_kejadian`, `wilayah_id`, `puskesmas_id`, `latitude`, `longitude`, `tanggal_gigitan`, `tanggal_suntikan_pertama`, `jenis_hewan`, `nama_hewan`, `pemilik_hewan`, `kondisi_hewan`, `keterangan_hewan`, `status`, `status_laporan`, `sumber_laporan`, `alasan_penolakan`, `created_by`, `verified_by`, `catatan` |
| `jadwal_var` | `id`, `kasus_id`, `tahap`, `nama_tahap`, `tanggal_jadwal`, `status_suntikan` (`belum` / `diberikan` / `terlambat`), `tanggal_realisasi`, `dicatat_oleh`, `catatan` (opsional via `update_v12.sql`) |
| `pengaturan` | `kode` (kunci), `nama`, `nilai_text`, `nilai_angka`, `satuan`, `catatan`, `updated_by` |
| `audit_log` (v13) | `id`, `waktu`, `user_id`, `peran`, `tabel`, `aksi` (INSERT/UPDATE/DELETE), `baris_id`, `kode_kasus`, `perubahan` (json: hanya kolom non-pribadi; perubahan data pribadi hanya ditandai `data_pribadi_diubah`) |

Semua tabel juga punya `created_at` dan `updated_at` (diisi otomatis).

## Relasi
- `wilayah` 1—N `puskesmas`, `profil_pengguna`, `kasus_gigitan`
- `puskesmas` 1—N `profil_pengguna`, `kasus_gigitan`
- `kasus_gigitan` 1—N `jadwal_var`
- `profil_pengguna` 1—N `kasus_gigitan` lewat `created_by` dan `verified_by`; 1—N `jadwal_var` lewat `dicatat_oleh`; 1—N `pengaturan` lewat `updated_by`

## Nilai penting
- **`kasus_gigitan.status`** (enum): `menunggu_verifikasi`, `aktif`, `terlambat`, `selesai`.
  Aplikasi menghitung status **efektif** dari jadwal: kasus aktif dengan suntikan yang belum diberikan dan
  tanggalnya sudah lewat dianggap `terlambat`, walau kolomnya masih `aktif`.
- **`status_laporan`**: `menunggu_verifikasi`, `terverifikasi`, `ditolak`.
  Laporan ditolak tetap memakai `status = menunggu_verifikasi` di database; aplikasi menampilkannya sebagai "ditolak".
  `alasan_penolakan` (maks 300 karakter) hanya boleh terisi bila `status_laporan = 'ditolak'`.
- **`sumber_laporan`**: `warga` atau `petugas`.
- **`kode_kasus`**: `KAS-YYMMDD-XXXXXXXXXX` (10 karakter heksadesimal acak dari `gen_random_uuid()`), dibuat database sejak v13. Kode lama (5 karakter, `KAS-YYMMDD-XXXXX`) tetap berlaku. Kode tidak dapat diubah lewat API; indeks `lower(kode_kasus)` mempercepat Cek Jadwal.
- **`pengaturan`** bawaan: `jadwal_var_2` (3 hari), `jadwal_var_3` (7 hari), `ambang_klaster` (5 kasus). Semuanya contoh.
  `jadwal_var_1` ada di tabel tetapi **tidak dipakai**: suntikan pertama selalu pada `tanggal_suntikan_pertama`.

## Fungsi (RPC) dan pemicu
| Nama | Dipanggil oleh | Fungsi |
|---|---|---|
| `lapor_gigitan_public(...)` | warga (anon) | Menyimpan laporan, memvalidasi isian, membuat kode, membatasi spam, mengembalikan kode |
| `cek_jadwal_public(kode)` | warga (anon) | 0 baris = kode tidak ada; 1 baris `tahap` kosong = jadwal belum tersusun; kolom `terlewat` dan `ditolak` |
| `generate_jadwal_var(kasus_id)` | petugas puskesmas terkait, administrator | Membuat ulang 3 tahap jadwal dari tanggal suntikan pertama. **Ditolak bila sudah ada suntikan `diberikan`** (v13) agar riwayat tidak hilang |
| `my_role()`, `my_puskesmas_id()`, `my_puskesmas_wilayah_id()` | kebijakan RLS | Peran, puskesmas, dan wilayah puskesmas pengguna yang login |
| `set_kode_kasus`, `assign_puskesmas_laporan`, `set_updated_at`, `handle_new_user` | pemicu | Kode kasus; laporan warga otomatis ke puskesmas di wilayahnya; `updated_at`; membuat profil saat akun baru dibuat |
| `jaga_kolom_kasus` (v13) | pemicu `before update` pada `kasus_gigitan` | Mengunci `kode_kasus`, `created_by`, `created_at`, `sumber_laporan`; mengisi `verified_by` otomatis (pengubah status laporan); petugas yang menindaklanjuti laporan warga yang menunggu di wilayahnya otomatis menjadi puskesmas penangani. Tidak berlaku untuk SQL Editor/`service_role` |
| `catat_audit` (v13) | pemicu pada `kasus_gigitan` dan `jadwal_var` | Menulis `audit_log` |

Akun baru di Supabase Authentication otomatis mendapat profil berperan `petugas` tanpa puskesmas
(belum dapat melihat data sampai Administrator mengaturnya).

## Hak akses (RLS)
| | Warga (anon) | Petugas | Dinas | Administrator |
|---|---|---|---|---|
| `kasus_gigitan` | tanpa akses langsung (lewat RPC) | baca/tambah/ubah **puskesmasnya**; baca dan ambil alih **laporan warga yang menunggu** di wilayah puskesmasnya (v13) | baca semua | semua, termasuk **hapus** |
| `jadwal_var` | — | baca/tulis kasus puskesmasnya | baca semua | semua |
| `wilayah` | baca | baca | baca | semua |
| `puskesmas`, `pengaturan` | — | baca | baca | semua |
| `profil_pengguna` | — | profil sendiri | profil sendiri | semua |
| `audit_log` | — | — | — | baca saja (tidak dapat diubah/dihapus lewat API) |

Semua tabel memakai RLS. Hak `anon` hanya membaca `wilayah` dan menjalankan dua RPC publik.
`cek_keamanan.sql` memeriksa hal ini.

## Zona waktu
Hitungan "hari ini" di database memakai **WITA** (`Asia/Makassar`); di browser memakai jam perangkat.
