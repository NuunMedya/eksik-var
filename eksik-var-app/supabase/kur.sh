#!/usr/bin/env bash
# EKSİK VAR — KURULUM_SIRASI.txt'teki göçleri sırayla, ilk hatada durarak uygular.
#
#   bash kur.sh --yerel <veritabani>   Yerel Postgres (su postgres). Önce test/auth_stub.sql ve test/admin_stub.sql
#                                      saplamalarını kurar (Supabase'in auth şeması ve yönetici şeması yerine).
#   bash kur.sh <veritabani>           Saplamasız: auth şeması ve is_admin() zaten olan bir veritabanı için.
#
# Bağlantı: varsayılan `su postgres -c psql -d <veritabani>`. Başka bir yerel bağlantı için PSQL ortam değişkeni
# verin (ör. PSQL="psql -h localhost -U postgres"). Uzak (postgres://…) adresler REDDEDİLİR: canlı projede bu
# betik çalıştırılmaz — önce envanter.sql ile eksikleri bulun, eksik dosyaları SQL Editor'de sırayla çalıştırın.
set -euo pipefail
cd "$(dirname "$0")"

YEREL=0
if [[ "${1:-}" == "--yerel" ]]; then YEREL=1; shift; fi
DB="${1:-}"
if [[ -z "$DB" ]]; then echo "Kullanım: bash kur.sh [--yerel] <veritabani>" >&2; exit 2; fi
if [[ "$DB" == *"://"* || "$DB" == *"supabase"* ]]; then
  echo "✗ Uzak/canlı adres reddedildi ($DB). Canlıda envanter.sql + SQL Editor kullanın." >&2; exit 2
fi

uygula() {
  local f="$1"
  if [[ ! -f "$f" ]]; then echo "✗ KURULUM_SIRASI.txt'te geçen dosya yok: $f" >&2; exit 1; fi
  local out
  if [[ -n "${PSQL:-}" ]]; then
    out=$($PSQL -q -X -v ON_ERROR_STOP=1 -d "$DB" -f "$PWD/$f" 2>&1) || { echo "✗ $f" >&2; echo "$out" | grep -v skipping >&2; exit 1; }
  else
    out=$(su postgres -c "psql -q -X -v ON_ERROR_STOP=1 -d '$DB' -f '$PWD/$f'" 2>&1) || { echo "✗ $f" >&2; echo "$out" | grep -v skipping >&2; exit 1; }
  fi
  # Göçlerin kendi uyarıları (raise warning) görünür kalsın
  echo "$out" | grep -E 'WARNING' | sed "s|^psql:[^ ]* ||; s|^|  ⚠ $f: |" || true
  echo "  ✓ $f"
}

if (( YEREL )); then
  uygula test/auth_stub.sql
  uygula test/admin_stub.sql
fi

n=0
while IFS= read -r satir; do
  f="${satir%%#*}"; f="$(echo "$f" | xargs)"
  [[ -z "$f" ]] && continue
  uygula "$f"; n=$((n + 1))
done < KURULUM_SIRASI.txt
echo "✓ kur.sh: $n göç sırayla uygulandı ($DB)"
