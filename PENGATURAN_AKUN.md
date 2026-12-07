# Pengaturan pembuatan akun (Edge Function `buat-akun`)

Tombol **+ Tambah akun** di menu Pengguna memanggil Edge Function `buat-akun`. Fungsi ini berjalan di server
Supabase dengan kunci rahasia `service_role` yang tidak pernah dikirim ke browser. Fungsi hanya mau bekerja bila
pemanggilnya sudah login **dan** berperan Administrator. Dengan begitu, pendaftaran publik Supabase bisa dimatikan.

Urutannya penting: **deploy fungsi dulu, baru matikan pendaftaran publik.**

## 1. Deploy fungsi

### Cara A - Supabase CLI (disarankan)

```bash
npm i -g supabase            # atau: npx supabase ...
supabase login
supabase link --project-ref <ref-proyek>      # ref ada di URL dashboard / Project Settings > General
supabase functions deploy buat-akun
```

Jalankan dari folder proyek ini (yang berisi folder `supabase/`).

### Cara B - lewat dashboard (tanpa CLI)

1. Di terminal: `bash tools/susun_fungsi.sh` (menghasilkan `supabase/functions/buat-akun/satu_berkas.ts`).
   Jika tidak bisa menjalankan skrip, berkas itu sudah ada di ZIP.
2. Supabase Dashboard -> **Edge Functions** -> **Deploy a new function** -> **Via Editor**.
3. Beri nama persis `buat-akun`, tempel seluruh isi `satu_berkas.ts`, lalu **Deploy**.
4. Pada pengaturan fungsi, biarkan **Verify JWT** menyala.

Tidak ada rahasia yang perlu diisi: `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` disediakan otomatis oleh Supabase.

## 2. Coba dulu sebelum mematikan pendaftaran

1. Buka aplikasi, masuk sebagai Administrator, menu **Pengguna** -> **+ Tambah akun**.
2. Isi data akun uji (kata sandi minimal 8 karakter). Akun harus muncul di daftar dengan peran dan puskesmas yang dipilih.
3. Masuk dengan akun uji itu untuk memastikan login berfungsi, lalu hapus profilnya bila tidak dipakai.

Jika muncul pesan "Fungsi buat-akun belum di-deploy", ulangi langkah 1. Log fungsi ada di
Dashboard -> Edge Functions -> `buat-akun` -> Logs.

## 3. Matikan pendaftaran publik

Dashboard -> **Authentication** -> **Sign In / Providers** -> matikan **Allow new users to sign up**.
(Edge Function memakai jalur admin, jadi tidak terpengaruh.)

Cek hasilnya: panggilan `signUp` dari luar aplikasi sekarang harus ditolak ("Signups not allowed").

## Yang dicek fungsi di server

| Pemeriksaan | Bila gagal |
|---|---|
| Ada token login yang sah | 401 |
| Pemanggil berperan Administrator di `profil_pengguna` | 403 |
| Nama, email, peran valid; kata sandi 8-72 karakter | 400 |
| Petugas Puskesmas wajib punya puskesmas; puskesmas/wilayah harus ada | 400 |
| Email belum terdaftar | 409 |
| Profil gagal disimpan | akun Auth dibatalkan (tidak ada akun tanpa peran), 500 |

## Catatan keamanan dan batasan

- Aturan kata sandi di Supabase (Authentication -> Policies) tetap berlaku di atas minimal 8 karakter dari aplikasi.
  Pertimbangkan minimal 10-12 karakter dan perlindungan kata sandi bocor bila tersedia di paketmu.
- `Access-Control-Allow-Origin` di `index.ts` bernilai `*`. Aman karena fungsi tetap menuntut token Administrator,
  tetapi bisa diganti dengan alamat situs aplikasimu.
- Hapus pengguna di aplikasi masih hanya menghapus profil; akun di Authentication tetap ada (tidak punya akses data
  tanpa profil, tetapi sebaiknya dihapus manual di Authentication -> Users). Ini belum ditangani fungsi ini.
- Belum diuji di Supabase asli dari sandbox penyusun; yang diuji adalah logikanya dengan dependensi tiruan.
