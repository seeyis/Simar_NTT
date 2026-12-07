#!/usr/bin/env bash
# Menggabungkan Edge Function buat-akun (index.ts + logika.ts) menjadi satu berkas,
# untuk ditempel di editor Supabase Dashboard (Edge Functions -> Deploy a new function -> Via Editor).
# Pemakaian:  bash tools/susun_fungsi.sh
set -euo pipefail
cd "$(dirname "$0")/../supabase/functions/buat-akun"
{
  echo "// BERKAS GABUNGAN - dibuat otomatis oleh tools/susun_fungsi.sh. Jangan diedit; ubah index.ts / logika.ts lalu susun ulang."
  grep "^import { createClient }" index.ts
  echo
  sed 's/^export //' logika.ts
  echo
  grep -v "^import " index.ts
} > satu_berkas.ts
echo "Dibuat: supabase/functions/buat-akun/satu_berkas.ts"
