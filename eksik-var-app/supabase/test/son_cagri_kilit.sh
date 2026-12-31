#!/usr/bin/env bash
# EKSİK VAR · Son çağrı kilidi testi (yerel, iki oturum) — test_local.sh çağırır; alarm-hafta-sonu.sql uygulanmış olmalı.
# Senaryo: organizatör "Tüm şehre duyur"a iki cihazdan AYNI ANDA basar.
# Beklenen: biri gönderir, diğeri 'son_cagri_bekle' alır; son_cagri_sayisi = 1 (iki hak birden gitmez).
set -euo pipefail
DB=${DB:-eksikvar_test}
q() { su postgres -c "psql -qAt -v ON_ERROR_STOP=1 -d $DB" ; }

satir=$(q <<'SQL'
do $$
declare org uuid;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329994000', '{"full_name":"Çağrı Org","username":"sck_org","city_id":"6"}');
  select id into org from public.users where username = 'sck_org';
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count)
  values (org, 1, 6, 'Çağrı Kilit Maçı', 'Saha', now() + interval '3 hours', 14, 2);
end $$;
select e.id || ' ' || e.organizer_id from public.events e where title = 'Çağrı Kilit Maçı' order by created_at desc limit 1;
SQL
)
ev=${satir% *}; org=${satir#* }

duyur() {  # $1 = işlem içinde bekleme (sn)
  su postgres -c "psql -qAt -d $DB" <<SQL 2>&1
begin;
set local role authenticated;
select set_config('app.uid', '$org', true);
select public.alarm_son_cagri('$ev');
select pg_sleep($1);
commit;
SQL
}
gecici=$(mktemp -d)
duyur 2 > "$gecici/a" &   # A: duyurur, kilidi 2 sn tutar
sleep 0.5
duyur 0 > "$gecici/b" &   # B: A sürerken ikinci dokunuş
wait
cikti="$(cat "$gecici/a" "$gecici/b")"; rm -rf "$gecici"

sayi=$(echo "select son_cagri_sayisi from public.events where id = '$ev';" | q)
[ "$sayi" = 1 ] || { echo "✗ sck01 eşzamanlı iki duyuru: son_cagri_sayisi $sayi (1 bekleniyordu)"; echo "$cikti"; exit 1; }
echo "$cikti" | grep -q "son_cagri_bekle" || { echo "✗ sck01 ikinci duyuru 'son_cagri_bekle' almadı"; echo "$cikti"; exit 1; }
echo "✓ sck01 eşzamanlı iki duyuru: biri gider, diğeri 'son_cagri_bekle' alır; hak 1 kez düşer"
