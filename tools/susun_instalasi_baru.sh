#!/usr/bin/env bash
# Menyusun supabase_instalasi_baru.sql dari supabase.sql + semua update_vN.sql (urutan angka).
# Pemakaian:  bash tools/susun_instalasi_baru.sh            -> menulis supabase_instalasi_baru.sql
#             bash tools/susun_instalasi_baru.sh <berkas>   -> menulis ke <berkas> (dipakai uji SQL)
set -eu
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$RAIZ/supabase_instalasi_baru.sql}"
cd "$RAIZ"
FILES=(supabase.sql $(ls update_v*.sql | sort -V))
N=${#FILES[@]}
{
cat <<'HEADER'
-- =====================================================================
-- SIMAR-NTT — INSTALASI BARU (satu berkas)
--
-- Untuk project Supabase yang BARU/KOSONG: jalankan berkas ini SEKALI di SQL Editor,
-- lalu jalankan cek_keamanan.sql (tidak boleh ada baris PERIKSA).
--
-- Berkas ini adalah gabungan otomatis dari supabase.sql dan semua update_vN.sql
-- (dibuat oleh tools/susun_instalasi_baru.sh), sehingga hasilnya identik dengan
-- memasang berkas-berkas itu satu per satu. Beberapa definisi di bagian awal
-- (mis. fungsi cek_jadwal_public versi lama, kebijakan insert langsung untuk warga)
-- sengaja ada lalu digantikan di bagian berikutnya; hasil akhirnya sudah benar.
--
-- JANGAN dijalankan pada database yang sudah berisi SIMAR-NTT (akan gagal karena
-- tabel sudah ada). Untuk memperbarui versi lama, jalankan hanya update_vN.sql
-- yang belum pernah dijalankan.
-- =====================================================================
HEADER
i=0
for f in "${FILES[@]}"; do
  i=$((i + 1))
  printf '\n\n-- #####################################################################\n'
  printf -- '-- BAGIAN %d dari %d: %s\n' "$i" "$N" "$f"
  printf -- '-- #####################################################################\n\n'
  cat "$f"
done
} > "$OUT"
echo "Ditulis: $OUT ($N berkas sumber)"
