#!/usr/bin/env bash
# EKSİK VAR · Kurulum sırası testi (yerel): KURULUM_SIRASI.txt boş veritabanında iki kez → tüm testler yeşil,
# envanter eksiksiz; yanlış sırada göçler hiçbir şey yazmadan durur; guven_hesapla yokken yoklama uyarı verir.
# Çalıştırma: supabase/test_local.sh (ya da tek başına: bash test/kurulum_sirasi_testi.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
KUR=eksikvar_kur; YARIM=eksikvar_yarim; KOPYA=eksikvar_kur_kopya
q()  { su postgres -c "psql -X -q -tA -v ON_ERROR_STOP=1 -d $1 -c \"$2\""; }
f()  { su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $1 -f '$PWD/$2'"; }
yeni() { su postgres -c "dropdb --if-exists $1 && createdb ${2:+-T $2} $1" > /dev/null 2>&1; }
n=0; gec() { n=$((n + 1)); printf '✓ s%02d %s\n' "$n" "$1"; }
dus() { echo "✗ $1" >&2; exit 1; }

# 1) Boş veritabanı → liste iki kez
yeni $KUR
bash kur.sh --yerel $KUR > /tmp/kur1.log 2>&1 || { cat /tmp/kur1.log; dus "kur.sh ilk kurulumda durdu"; }
gec "kur.sh boş veritabanında hatasız ($(tail -1 /tmp/kur1.log | grep -o '[0-9]* göç'))"
bash kur.sh --yerel $KUR > /tmp/kur2.log 2>&1 || { cat /tmp/kur2.log; dus "kur.sh ikinci koşuda durdu (yeniden çalıştırılamayan göç)"; }
gec "kur.sh ikinci kez de hatasız (her göç yeniden çalıştırılabilir)"
grep -q 'guven_hesapla kurulu değil' /tmp/kur2.log && dus "tam kurulumda guven_hesapla uyarısı çıktı"
grep -q 'Kurulum eksik' /tmp/kur2.log && dus "tam kurulumda setup.sql 'Kurulum eksik' uyarısı verdi"
gec "tam kurulumda setup.sql eksik-kurulum uyarısı vermiyor"

# 2) Envanter: üç kritik nesne ve her göçün izi var
[[ "$(q $KUR "select to_regprocedure('public.guven_hesapla(uuid)') is not null and to_regprocedure('public.kisa_ad(text)') is not null and pg_get_functiondef('public.public_event(uuid)'::regprocedure) like '%kisa_ad(u.full_name)%'")" == t ]] \
  || dus "guven_hesapla / kisa_ad / public_event eksik"
eksik=$(su postgres -c "psql -X -tA -F'|' -d $KUR -f '$PWD/envanter.sql'" | grep -c '|EKSİK|' || true)
[[ "$eksik" == 0 ]] || dus "envanter.sql tam kurulumda $eksik eksik göç gösteriyor"
satir=$(su postgres -c "psql -X -tA -F'|' -d $KUR -f '$PWD/envanter.sql'" | grep -c '|var|' || true)
liste=$(sed 's/#.*//' KURULUM_SIRASI.txt | xargs -n1 | grep -c '\.sql$')
[[ "$satir" == "$liste" ]] || dus "envanter.sql ($satir satır) KURULUM_SIRASI.txt ($liste dosya) ile aynı uzunlukta değil"
gec "envanter.sql: guven_hesapla, kisa_ad, public_event ve $liste göçün izi var"

# 3) Tüm testler tek listeyle kurulmuş veritabanında (her biri temiz kopyada)
for t in test/*_testleri.sql; do
  yeni $KOPYA $KUR
  f $KOPYA "$t" > /tmp/kur_test.log 2>&1 || { sed 's/^psql:.*NOTICE:  //' /tmp/kur_test.log; dus "$t tek listeli kurulumda başarısız"; }
done
for t in test/kadro_kilit_testi.sh test/hizli_kilit.sh test/yedek_kilit.sh test/son_cagri_kilit.sh; do
  yeni $KOPYA $KUR
  DB=$KOPYA bash "$t" > /tmp/kur_test.log 2>&1 || { cat /tmp/kur_test.log; dus "$t tek listeli kurulumda başarısız"; }
done
gec "$(ls test/*_testleri.sql | wc -l) SQL test dosyası + 3 eşzamanlılık testi tek listeli kurulumda yeşil"

# 4) Yanlış sıra: bağımlı göç ön koşulu yoksa hiçbir şey yazmadan durur
yeni $YARIM
for x in test/auth_stub.sql setup.sql seed_iller.sql; do f $YARIM $x > /dev/null 2>&1; done
for x in davet.sql guven-vitrini.sql bos-saat.sql gorev-kosul.sql lig-vitrini.sql lig-sayac-tekil.sql toplu-2026-11.sql koruma-duzelt.sql guven-duzelt.sql herkese-acik.sql; do
  out=$(f $YARIM $x 2>&1) && dus "$x ön koşulu yokken çalıştı"
  echo "$out" | grep -qE 'ERROR: +(Önce .*\.sql|is_admin\(\) yok)' || { echo "$out" | grep ERROR; dus "$x anlaşılır ön koşul hatası vermedi"; }
done
[[ "$(q $YARIM "select count(*) from information_schema.columns where table_schema = 'public' and column_name in ('davet_sayisi', 'guven_puani')")" == 0 ]] \
  || dus "ön koşul hatasından önce sütun eklendi"
[[ "$(q $YARIM "select to_regclass('public.bos_saatler') is null and to_regclass('public.lig_ilanlari') is null")" == t ]] \
  || dus "ön koşul hatasından önce tablo oluştu"
gec "yanlış sırada 10 göç 'Önce X.sql çalıştırın' ile durdu, hiçbir şey yazmadı"

# 5) guven_hesapla yoksa yoklama sessiz kalmaz: uyarı verir, sayaçlar yine güncellenir
uyari=$(su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $YARIM" 2>&1 <<'SQL'
insert into auth.users (phone, raw_user_meta_data) values
  ('+905329993001', '{"full_name":"Sira Org","username":"sira_org","city_id":"6"}'),
  ('+905329993002', '{"full_name":"Sira Oyuncu","username":"sira_oyn","city_id":"6"}');
with e as (
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  select id, 1, 6, 'Sıra testi', 'Test Saha', now() + interval '1 day', 10, 2, 0 from public.users where username = 'sira_org'
  returning id)
insert into public.participants (event_id, user_id) select e.id, u.id from e, public.users u where u.username = 'sira_oyn';
update public.events set event_date = now() - interval '1 hour' where title = 'Sıra testi';
update public.participants set attendance = 'katildi' where user_id = (select id from public.users where username = 'sira_oyn');
SQL
)
echo "$uyari" | grep -q 'WARNING:  guven_hesapla kurulu değil' || { echo "$uyari"; dus "guven_hesapla yokken yoklama uyarı vermedi"; }
[[ "$(q $YARIM "select events_joined from public.users where username = 'sira_oyn'")" == 1 ]] || dus "uyarı dalında sayaçlar güncellenmedi"
gec "guven_hesapla yokken yoklama 'guven_hesapla kurulu değil' uyarısı verir, sayaçlar güncellenir"

# 6) Eski kurulum (setup.sql göçlerden ÖNCE çalışmış, kurulum-sapma-onar.sql hiç çalışmamış): sonradan gelen sütunların
#    izinleri eksik → envanter kurulum-sapma-onar.sql'i EKSİK göstermeli; onarım göçünden sonra 'var' (Codex bulgusu, PR #38)
ESKI=eksikvar_eski
yeni $ESKI
for x in test/auth_stub.sql test/admin_stub.sql setup.sql seed_iller.sql lig-vitrini.sql odeme-kolay.sql odeme-bolustur.sql \
         eksik-alarmi.sql gorev-arayan.sql herkese-acik.sql bos-saat.sql saat-dilimi.sql guven-vitrini.sql davet.sql \
         koruma-duzelt.sql guven-duzelt.sql; do
  f $ESKI $x > /dev/null 2>&1 || dus "eski kurulum hazırlanamadı ($x)"
done
durum() { su postgres -c "psql -X -tA -F'|' -d $ESKI -f '$PWD/envanter.sql'" | awk -F'|' '$2 == "kurulum-sapma-onar.sql" { print $3 }'; }
[[ "$(durum)" == "EKSİK" ]] || dus "sütun izinleri eksikken envanter kurulum-sapma-onar.sql'i '$(durum)' gösteriyor"
f $ESKI kurulum-sapma-onar.sql > /dev/null 2>&1
[[ "$(durum)" == "var" ]] || dus "kurulum-sapma-onar.sql sonrası envanter hâlâ '$(durum)'"
gec "envanter: sütun izinleri onarılmamış eski kurulumda kurulum-sapma-onar.sql EKSİK, onarımdan sonra var"

su postgres -c "dropdb --if-exists $KOPYA; dropdb --if-exists $YARIM; dropdb --if-exists $ESKI" > /dev/null 2>&1
echo "━━━ $n kurulum sırası testi geçti ━━━"
