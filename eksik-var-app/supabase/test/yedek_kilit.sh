#!/usr/bin/env bash
# EKSİK VAR · Yedek terfisi eşzamanlılık testi (yerel, iki oturum) — test_local.sh çağırır; yedek-terfi.sql uygulanmış olmalı.
# Senaryo: eksik 3, kadro 3/3 dolu, yedekte 3 kişi. İki oyuncu AYNI ANDA kadrodan ayrılır.
# Beklenen: tam 2 teklif (yedek 1 ve 2), yedek 3 listede kalır; teklifler kabul edilince kadro 3/3 (4/3 olmaz).
set -euo pipefail
DB=${DB:-eksikvar_test}
q() { su postgres -c "psql -qAt -v ON_ERROR_STOP=1 -d $DB" ; }

ev=$(q <<'SQL'
do $$
declare org uuid; ev uuid; u uuid; i int;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329974000', '{"full_name":"Yedek Kilit Org","username":"ykl_org","city_id":"6"}');
  select id into org from public.users where username = 'ykl_org';
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count)
  values (org, 1, 6, 'Yedek Kilit Maçı', 'Saha', now() + interval '2 days', 14, 3) returning id into ev;
  for i in 1..6 loop
    insert into auth.users (phone, raw_user_meta_data) values
      ('+90532997400' || i, jsonb_build_object('full_name', 'Yedek Kilit ' || i, 'username', 'ykl_o' || i, 'city_id', '6'));
    select id into u from public.users where username = 'ykl_o' || i;
    if i <= 3 then insert into public.participants (event_id, user_id) values (ev, u);
    else insert into public.waitlist (event_id, user_id, created_at) values (ev, u, now() - make_interval(mins => 10 - i));
    end if;
  end loop;
end $$;
select id from public.events where title = 'Yedek Kilit Maçı' order by created_at desc limit 1;
SQL
)

ayril() {  # $1 = oyuncu no, $2 = işlem içinde bekleme (sn)
  su postgres -c "psql -qAt -d $DB" <<SQL 2>&1
begin;
set local role authenticated;
select set_config('app.uid', (select id::text from public.users where username = 'ykl_o$1'), true);
select public.leave_event('$ev');
select pg_sleep($2);
commit;
SQL
}
gecici=$(mktemp -d)
ayril 1 2 > "$gecici/a" &
sleep 0.5
ayril 2 0 > "$gecici/b" &
wait
cikti="$(cat "$gecici/a" "$gecici/b")"; rm -rf "$gecici"

durum=$(echo "select e.filled_count || ' ' || public.yedek_teklif_sayisi(e.id) || ' ' || e.status || ' ' ||
  (select string_agg(u.username, ',' order by u.username) from public.applications a join public.users u on u.id = a.applicant_id
    where a.event_id = e.id and a.from_waitlist and a.status = 'beklemede') || ' ' ||
  (select string_agg(u.username, ',') from public.waitlist w join public.users u on u.id = w.user_id where w.event_id = e.id)
  from public.events e where id = '$ev';" | q)
if [ "$durum" != "1 2 doldu ykl_o4,ykl_o5 ykl_o6" ]; then
  echo "✗ yk01 eşzamanlı iki ayrılma: durum '$durum' ('1 2 doldu ykl_o4,ykl_o5 ykl_o6' bekleniyordu)"; echo "$cikti"; exit 1
fi
echo "✓ yk01 eşzamanlı iki ayrılma: tam 2 teklif (yedek 1 ve 2), yedek 3 listede, maç 'doldu' (yer ayrıldı)"

q > /dev/null <<SQL
do \$\$ declare r record; begin
  for r in select a.id, a.applicant_id from public.applications a where a.event_id = '$ev' and a.from_waitlist and a.status = 'beklemede' loop
    perform set_config('app.uid', r.applicant_id::text, true);
    update public.applications set applicant_approved = true where id = r.id;
  end loop;
end \$\$;
SQL
son=$(echo "select filled_count || '/' || needed_count || ' ' || (select count(*) from public.participants p where p.event_id = e.id) || ' ' || status from public.events e where id = '$ev';" | q)
[ "$son" = "3/3 3 doldu" ] || { echo "✗ yk02 kabul sonrası '$son' (3/3 3 doldu bekleniyordu)"; exit 1; }
echo "✓ yk02 iki teklif kabul edilince kadro 3/3 (fazla kadro yok)"
