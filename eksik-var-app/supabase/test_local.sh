#!/usr/bin/env bash
# Yerel güvenlik testi: temiz veritabanı → auth saplaması → setup → iller → testler
set -euo pipefail
cd "$(dirname "$0")"
DB=eksikvar_test
run() { su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f '$PWD/$1'"; }
su postgres -c "dropdb --if-exists $DB && createdb $DB"
run test/auth_stub.sql
run setup.sql 2>&1 | grep -v "skipping" || true
# Temiz kurulumda (tek çalıştırma) sonradan eklenen participants sütunları da okunabilmeli
su postgres -c "psql -tA -d $DB -c \"select has_column_privilege('authenticated', 'public.participants', 'checkin_kodlu', 'SELECT') and not has_column_privilege('authenticated', 'public.participants', 'payment_status', 'SELECT')\"" | grep -qx t \
  && echo "✓ temiz kurulum: checkin_kodlu okunur, payment_status okunmaz" || { echo "✗ temiz kurulumda participants sütun izinleri yanlış"; exit 1; }
run setup.sql > /dev/null 2>&1 && echo "✓ setup.sql ikinci kez de sorunsuz (yeniden çalıştırılabilir)"
run seed_iller.sql
for i in 1 2; do run chat-gizli.sql > /dev/null 2>&1 || run chat-gizli.sql; done   # hata olursa ikinci deneme çıktıyı gösterip durdurur
echo "✓ chat-gizli.sql iki kez de sorunsuz (yeniden çalıştırılabilir)"
run test/guvenlik_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
run test/chat_gizli_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Ödeme: kolay ödeme → güvenli "ödedim" yaması (iki kez: yeniden çalıştırılabilir olmalı)
run odeme-kolay.sql > /dev/null
run odeme-guvenli.sql > /dev/null 2>&1 && run odeme-guvenli.sql > /dev/null 2>&1 && echo "✓ odeme-guvenli.sql iki kez sorunsuz"
run test/odeme_guvenli_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Yoklama kodu: göç iki kez (yeniden çalıştırılabilir) → testler
run yoklama-kodu.sql > /dev/null 2>&1 && run yoklama-kodu.sql > /dev/null 2>&1 && echo "✓ yoklama-kodu.sql iki kez sorunsuz"
run test/yoklama_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Lig Vitrini: kişi başı günde 1 sayaç (iki kez: yeniden çalıştırılabilir olmalı)
run test/admin_stub.sql > /dev/null
run lig-vitrini.sql > /dev/null 2>&1 || run lig-vitrini.sql
run lig-sayac-tekil.sql > /dev/null 2>&1 && run lig-sayac-tekil.sql > /dev/null 2>&1 && echo "✓ lig-sayac-tekil.sql iki kez sorunsuz" || run lig-sayac-tekil.sql
run test/lig_sayac_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Push belirteci tek sahip (iki kez: yeniden çalıştırılabilir olmalı)
run push-belirteci.sql > /dev/null 2>&1 && run push-belirteci.sql > /dev/null 2>&1 && echo "✓ push-belirteci.sql iki kez sorunsuz"
run test/push_belirteci_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Görev alma koşulu: gorev-arayan → gorev-kosul (iki kez: yeniden çalıştırılabilir olmalı)
run gorev-arayan.sql > /dev/null 2>&1 || run gorev-arayan.sql
run gorev-kosul.sql > /dev/null 2>&1 && run gorev-kosul.sql > /dev/null 2>&1 && echo "✓ gorev-kosul.sql iki kez sorunsuz" || run gorev-kosul.sql
run test/gorev_kosul_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Katılım gizliliği: participants satır + sütun kuralı (iki kez: yeniden çalıştırılabilir olmalı)
run katilim-gizlilik.sql > /dev/null 2>&1 && run katilim-gizlilik.sql > /dev/null 2>&1 && echo "✓ katilim-gizlilik.sql iki kez sorunsuz" || run katilim-gizlilik.sql
run test/katilim_gizlilik_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
