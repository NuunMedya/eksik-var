#!/usr/bin/env bash
# Hızlı katılım · iki oturumlu son yer yarışı: A ve B aynı anda son yere hızlı başvurur.
# Beklenen: maç satırı kilidi sayesinde yalnız biri kadroya girer, diğeri normal başvuru olur (5/4 kadro yok).
set -euo pipefail
DB=${DB:-eksikvar_test}
q() { su postgres -c "psql -q -X -At -v ON_ERROR_STOP=1 -d $DB -c \"$1\""; }
q "insert into auth.users (phone, raw_user_meta_data) values
   ('+905329990001','{\\\"full_name\\\":\\\"Kilit Org\\\",\\\"username\\\":\\\"hkk_org\\\",\\\"city_id\\\":\\\"6\\\"}'),
   ('+905329990002','{\\\"full_name\\\":\\\"Kilit A\\\",\\\"username\\\":\\\"hkk_a\\\",\\\"city_id\\\":\\\"6\\\"}'),
   ('+905329990003','{\\\"full_name\\\":\\\"Kilit B\\\",\\\"username\\\":\\\"hkk_b\\\",\\\"city_id\\\":\\\"6\\\"}');
   update public.users set events_joined = 9, no_show_count = 0 where username in ('hkk_a','hkk_b');"
ORG=$(q "select id from public.users where username='hkk_org'")
A=$(q "select id from public.users where username='hkk_a'")
B=$(q "select id from public.users where username='hkk_b'")
EV=$(q "insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, hizli_katilim)
        values ('$ORG', 1, 6, 'Kilit Maçı', 'Saha', now() + interval '1 day', 14, 1, 0, true) returning id" | head -1)
basvur() { # $1 kullanıcı, $2 commit öncesi bekleme
  su postgres -c "psql -q -X -At -d $DB" <<SQL
begin; set local role authenticated; select set_config('app.uid', '$1', true);
insert into public.applications (event_id, applicant_id) values ('$EV', '$1');
select pg_sleep($2); commit;
SQL
}
basvur "$A" 2 > /dev/null 2>&1 & PA=$!
sleep 0.7
basvur "$B" 0 > /dev/null 2>&1 & PB=$!
wait $PA || true; wait $PB || true
DOLU=$(q "select filled_count from public.events where id='$EV'")
KADRO=$(q "select count(*) from public.participants where event_id='$EV'")
BEKLEYEN=$(q "select count(*) from public.applications where event_id='$EV' and status='beklemede'")
# İkinci başvuru ya normal başvuru olur (bekleyen 1) ya da kadro_dolu ile reddedilir (bekleyen 0; kadro-kilit.sql
# başvuru kontrolünü de kilitlediğinde). Asıl ölçüt: kadro taşmaz.
if [ "$DOLU" = "1" ] && [ "$KADRO" = "1" ] && { [ "$BEKLEYEN" = "1" ] || [ "$BEKLEYEN" = "0" ]; }; then
  echo "✓ h11 iki oturum aynı son yere hızlı başvurdu: yalnız biri kadroda (kadro 1/1, ikinci başvuru bekleyen=$BEKLEYEN)"
else
  echo "✗ h11 son yer yarışı: filled=$DOLU kadro=$KADRO bekleyen=$BEKLEYEN"; exit 1
fi
