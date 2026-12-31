#!/usr/bin/env bash
# EKSİK VAR · Kadro kilidi testi (yerel, iki oturum) — test_local.sh çağırır; kadro-kilit.sql uygulanmış olmalı.
# Senaryo: eksik 4, 3'ü dolu, 2 bekleyen başvuru. Organizatör ikisini AYNI ANDA onaylar (iki cihaz / hızlı çift dokunuş).
# Beklenen: biri kadroya girer, diğeri 'kadro_dolu' alır; filled_count = gerçek katılımcı = 4 (5/4 olmaz).
set -euo pipefail
DB=${DB:-eksikvar_test}
q() { su postgres -c "psql -qAt -v ON_ERROR_STOP=1 -d $DB" ; }

ev=$(q <<'SQL'
do $$
declare org uuid; ev uuid; u uuid; a uuid; i int;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329993000', '{"full_name":"Kilit Org","username":"kilit_org","city_id":"6"}');
  select id into org from public.users where username = 'kilit_org';
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count)
  values (org, 1, 6, 'Kilit Maçı', 'Saha', now() + interval '2 days', 14, 4) returning id into ev;
  for i in 1..5 loop
    insert into auth.users (phone, raw_user_meta_data) values
      ('+90532999300' || i, jsonb_build_object('full_name', 'Kilit Oyuncu ' || i, 'username', 'kilit_o' || i, 'city_id', '6'));
    select id into u from public.users where username = 'kilit_o' || i;
    insert into public.applications (event_id, applicant_id) values (ev, u) returning id into a;
  end loop;
  -- organizatör ilk 3 başvuruyu onaylar → 3/4 dolu (açık ilan başvurusunda applicant_approved varsayılan true)
  update public.applications set organizer_approved = true
   where event_id = ev and applicant_id in (select id from public.users where username in ('kilit_o1','kilit_o2','kilit_o3'));
  perform set_config('kilit.ev', ev::text, false);
end $$;
select id from public.events where title = 'Kilit Maçı' order by created_at desc limit 1;
SQL
)
dolu=$(echo "select filled_count from public.events where id = '$ev';" | q)
[ "$dolu" = 3 ] || { echo "✗ hazırlık: filled_count $dolu (3 bekleniyordu)"; exit 1; }

onay() {  # $1 = oyuncu no, $2 = işlem içinde bekleme (sn)
  su postgres -c "psql -qAt -d $DB" <<SQL 2>&1
begin;
update public.applications set organizer_approved = true
 where event_id = '$ev' and applicant_id = (select id from public.users where username = 'kilit_o$1');
select pg_sleep($2);
commit;
SQL
}
gecici=$(mktemp -d)
onay 4 2 > "$gecici/a" &   # A: onaylar, kilidi 2 sn tutar
sleep 0.5
onay 5 0 > "$gecici/b" &   # B: A sürerken aynı maça onay
wait
cikti="$(cat "$gecici/a" "$gecici/b")"; rm -rf "$gecici"

durum=$(echo "select filled_count || '/' || needed_count || ' ' || (select count(*) from public.participants p where p.event_id = e.id) || ' ' || status from public.events e where id = '$ev';" | q)
if [ "$durum" != "4/4 4 doldu" ]; then echo "✗ kk01 eşzamanlı iki onay: durum '$durum' (4/4 4 doldu bekleniyordu)"; echo "$cikti"; exit 1; fi
echo "$cikti" | grep -q "kadro_dolu" || { echo "✗ kk01 ikinci onay 'kadro_dolu' almadı"; echo "$cikti"; exit 1; }
echo "✓ kk01 eşzamanlı iki onay: biri girer, diğeri 'kadro_dolu' alır; kadro 4/4 kalır (5/4 olmaz)"

# Son savunma: tetikleyici atlanıp katılımcı doğrudan yazılsa bile sayaç kontenjanı aşmaz
out=$(q <<SQL 2>&1 || true
insert into public.participants (event_id, user_id) select '$ev', id from public.users where username = 'kilit_o5';
SQL
)
echo "$out" | grep -q "kadro_dolu" || { echo "✗ kk02 dolu maça doğrudan katılımcı eklendi: $out"; exit 1; }
[ "$(echo "select filled_count from public.events where id = '$ev';" | q)" = 4 ] || { echo "✗ kk02 sayaç değişti"; exit 1; }
echo "✓ kk02 dolu maça doğrudan katılımcı eklenemez; sayaç sabit"

# Ayrılan yer yeniden açılınca onay yine çalışır (kilit/koşul meşru akışı engellemez)
q <<SQL
delete from public.participants where event_id = '$ev' and user_id = (select id from public.users where username = 'kilit_o1');
update public.applications set status = 'iptal' where event_id = '$ev' and applicant_id = (select id from public.users where username = 'kilit_o1');
SQL
out=$(q <<SQL 2>&1
update public.applications set organizer_approved = true
 where event_id = '$ev' and applicant_id = (select id from public.users where username = 'kilit_o5') and status = 'beklemede';
select filled_count || '/' || needed_count || ' ' || status from public.events where id = '$ev';
SQL
)
[ "$out" = "4/4 doldu" ] || { echo "✗ kk03 boşalan yere onay: '$out'"; exit 1; }
echo "✓ kk03 yer boşalınca bekleyen onay kadroya girer (4/4, doldu)"
