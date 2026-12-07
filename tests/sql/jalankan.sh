#!/usr/bin/env bash
# Uji SQL: hak akses per peran dan aturan bisnis di database, untuk DUA cara pemasangan:
#   A) berurutan: supabase.sql + update_vN.sql (pemasangan kedua kali harus aman / idempoten)
#   B) satu berkas: supabase_instalasi_baru.sql
# Lalu membandingkan skema A dan B (harus identik) dan memastikan berkas B tidak usang.
# Membutuhkan PostgreSQL 13+ yang dapat dihubungi dengan psql, memakai variabel standar
# PGHOST / PGPORT / PGUSER / PGPASSWORD. Pengguna harus boleh membuat database dan peran.
# Database sementara dibuat lalu dihapus; Supabase TIDAK disentuh.
set -u
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
DB_A="simar_uji_a_$$"
DB_B="simar_uji_b_$$"
GABUNG="${TMPDIR:-/tmp}/simar_gabungan_$$.sql"
export PGOPTIONS='-c client_min_messages=warning'
P=(psql -X -q -v ON_ERROR_STOP=1)
GAGAL=0

command -v psql >/dev/null || { echo "psql tidak ditemukan. Pasang PostgreSQL client."; exit 2; }
bersih() { for d in "$DB_A" "$DB_B"; do "${P[@]}" -d postgres -c "drop database if exists \"$d\"" >/dev/null 2>&1; done; rm -f "$GABUNG"; }
trap bersih EXIT
for d in "$DB_A" "$DB_B"; do
  "${P[@]}" -d postgres -c "create database \"$d\"" || { echo "Tidak dapat membuat database sementara."; exit 2; }
done

terapkan() { "${P[@]}" -d "$1" -f "$2" || { echo "GAGAL menerapkan $(basename "$2") pada $1"; exit 1; }; }
UPDATE=( $(cd "$RAIZ" && ls update_v*.sql | sort -V) )

skenario() {   # $1 = database, $2 = nama cara pemasangan
  local out status gagal
  out="$("${P[@]}" -d "$1" -A -t -f "$RAIZ/tests/sql/skenario.sql" 2>&1)"; status=$?
  echo "$out" | grep -v '^$' | grep -E '^( {2}GAGAL|Lulus|ERROR|psql:)' || true
  [ $status -ne 0 ] && { echo "Skenario ($2) berhenti karena galat SQL."; exit 1; }
  gagal=$(echo "$out" | grep -c '^  GAGAL'); GAGAL=$((GAGAL + gagal))
  local k; k="$("${P[@]}" -d "$1" -A -t -F ' | ' -f "$RAIZ/cek_keamanan.sql" 2>&1)"
  if echo "$k" | grep -q '| PERIKSA |'; then echo "cek_keamanan.sql ($2) menandai PERIKSA:"; echo "$k" | grep '| PERIKSA |'; GAGAL=$((GAGAL + 1)); fi
}

echo "== A) Pemasangan berurutan: supabase.sql + ${UPDATE[*]}"
terapkan "$DB_A" "$RAIZ/tests/sql/stub_supabase.sql"
terapkan "$DB_A" "$RAIZ/supabase.sql"
for f in "${UPDATE[@]}"; do terapkan "$DB_A" "$RAIZ/$f"; done
echo "   pemasangan ulang pembaruan (harus aman dijalankan dua kali)"
for f in "${UPDATE[@]}"; do terapkan "$DB_A" "$RAIZ/$f"; done
skenario "$DB_A" "berurutan"

echo "== B) Instalasi baru: satu berkas supabase_instalasi_baru.sql"
[ -f "$RAIZ/supabase_instalasi_baru.sql" ] || { echo "supabase_instalasi_baru.sql tidak ada. Jalankan: npm run susun:sql"; exit 1; }
bash "$RAIZ/tools/susun_instalasi_baru.sh" "$GABUNG" >/dev/null
if cmp -s "$GABUNG" "$RAIZ/supabase_instalasi_baru.sql"; then echo "   berkas gabungan sesuai dengan sumbernya"
else echo "  GAGAL  supabase_instalasi_baru.sql USANG terhadap supabase.sql/update_vN.sql. Jalankan: npm run susun:sql"; GAGAL=$((GAGAL + 1)); fi
terapkan "$DB_B" "$RAIZ/tests/sql/stub_supabase.sql"
terapkan "$DB_B" "$RAIZ/supabase_instalasi_baru.sql"
skenario "$DB_B" "satu berkas"

echo "== Perbandingan A dan B (harus identik)"
sidik() {  # sidik jari skema + hal di luar skema public yang ikut dipasang
  local db="$1"
  if command -v pg_dump >/dev/null; then
    pg_dump -s -n public --no-owner -d "$db" 2>/dev/null | grep -vE '^--|^\\(un)?restrict|^$'
  else
    echo "(pg_dump tidak ada: perbandingan skema lengkap dilewati)"
  fi
  "${P[@]}" -d "$db" -A -t -c "select 'pemicu auth.users: ' || coalesce(string_agg(tgname, ',' order by tgname), '-') from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal"
  "${P[@]}" -d "$db" -A -t -c "select 'wilayah=' || (select count(*) from public.wilayah) || ' puskesmas=' || (select count(*) from public.puskesmas) || ' pengaturan=' || (select string_agg(kode || ':' || nilai_angka, ',' order by kode) from public.pengaturan)"
}
sidik "$DB_A" > "${GABUNG}.a"; sidik "$DB_B" > "${GABUNG}.b"
if diff -q "${GABUNG}.a" "${GABUNG}.b" >/dev/null; then echo "   skema, pemicu, dan data awal identik ($(wc -l < "${GABUNG}.a") baris dibandingkan)"
else echo "  GAGAL  skema A dan B berbeda:"; diff "${GABUNG}.a" "${GABUNG}.b" | head -20; GAGAL=$((GAGAL + 1)); fi
rm -f "${GABUNG}.a" "${GABUNG}.b"

[ "$GAGAL" -eq 0 ] && { echo "UJI SQL LULUS"; exit 0; } || { echo "UJI SQL GAGAL ($GAGAL masalah)"; exit 1; }
