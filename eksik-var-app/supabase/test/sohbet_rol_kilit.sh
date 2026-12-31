#!/usr/bin/env bash
# EKSİK VAR · Sohbet rol kilidi göç testi (yerel) — test_local.sh çağırır.
# Senaryo: eski canlı kurulum (tablo düzeyinde UPDATE açık). Üye B kendini 'yonetici' yapıp sahte IBAN mesajını
# sabitler. sohbet-rol-kilit.sql iki kez çalışır → B 'uye', sahte sabitleme kalkar, gerçek organizatör yönetici kalır,
# gerçek organizatörün sabitlemesine dokunulmaz; izinler kilitli.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${DB:-eksikvar_test}
q() { su postgres -c "psql -X -qAt -v ON_ERROR_STOP=1 -d $DB" ; }
dus() { echo "✗ $1" >&2; exit 1; }

q > /dev/null <<'SQL'
-- eski kurulumun izni (açık)
grant insert, update on public.conversation_members to authenticated;
do $$
declare org uuid; b uuid; ev uuid; ev2 uuid; v_conv bigint; v_conv2 bigint; m bigint; m2 bigint;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Rol Org","username":"rk_org","city_id":"6"}'),
    ('+905329970002', '{"full_name":"Rol Uye","username":"rk_uye","city_id":"6"}');
  select id into org from public.users where username = 'rk_org';
  select id into b   from public.users where username = 'rk_uye';
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count)
  values (org, 1, 6, 'Rol Maçı', 'Saha', now() + interval '2 days', 14, 2) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count)
  values (org, 1, 6, 'Rol Maçı 2', 'Saha', now() + interval '3 days', 14, 2) returning id into ev2;
  select id into v_conv  from public.conversations where event_id = ev;
  select id into v_conv2 from public.conversations where event_id = ev2;
  insert into public.conversation_members (conversation_id, user_id) values (v_conv, b), (v_conv2, b);
  -- B açık izinle kendini yönetici yapar ve sahte mesajı sabitler (ilk sohbet)
  execute 'set local role authenticated'; perform set_config('app.uid', b::text, true);
  update public.conversation_members set role = 'yonetici' where conversation_id = v_conv and user_id = b;
  execute 'reset role';
  insert into public.messages (conversation_id, sender_id, content) values (v_conv, b, 'SAHTE: IBAN''a yatırın') returning id into m;
  update public.conversations set pinned_message_id = m where id = v_conv;
  -- ikinci sohbette gerçek organizatör B'nin mesajını sabitlemiş (meşru) — dokunulmamalı
  insert into public.messages (conversation_id, sender_id, content) values (v_conv2, b, 'Topu ben getiriyorum') returning id into m2;
  update public.conversations set pinned_message_id = m2 where id = v_conv2;
end $$;
SQL

for i in 1 2; do
  out=$(su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $DB -f '$PWD/sohbet-rol-kilit.sql'" 2>&1) || { echo "$out"; dus "sohbet-rol-kilit.sql $i. çalıştırmada durdu"; }
  [[ $i == 1 ]] && { echo "$out" | grep -q '1 sahte yönetici uye yapıldı, 1 sabitleme kaldırıldı' || { echo "$out"; dus "ilk çalıştırma temizlik sayıları yanlış"; }; }
  [[ $i == 2 ]] && { echo "$out" | grep -q '0 sahte yönetici uye yapıldı, 0 sabitleme kaldırıldı' || { echo "$out"; dus "ikinci çalıştırma yeniden temizlik yaptı"; }; }
done
echo "✓ sohbet-rol-kilit.sql iki kez sorunsuz (ikinci çalıştırma hiçbir şey değiştirmez)"

durum=$(q <<'SQL'
select string_agg(e.title || ':' || u.username || '=' || cm.role, ',' order by e.title, u.username)
  || '|' || (select string_agg(coalesce(c2.pinned_message_id::text, 'yok'), ',' order by e2.title)
               from public.events e2 join public.conversations c2 on c2.event_id = e2.id where e2.title like 'Rol Maçı%')
  from public.events e join public.conversations c on c.event_id = e.id
  join public.conversation_members cm on cm.conversation_id = c.id join public.users u on u.id = cm.user_id
 where e.title like 'Rol Maçı%';
SQL
)
[[ "$durum" =~ ^"Rol Maçı:rk_org=yonetici,Rol Maçı:rk_uye=uye,Rol Maçı 2:rk_org=yonetici,Rol Maçı 2:rk_uye=uye|yok,"[0-9]+$ ]] \
  || dus "temizlik sonrası durum yanlış: $durum"
echo "✓ temizlik: kendine rol veren üye 'uye', sahte sabitleme kalktı; organizatör yönetici, meşru sabitleme duruyor"

[[ "$(q <<< "select has_column_privilege('authenticated','public.conversation_members','role','UPDATE')::text || has_column_privilege('authenticated','public.conversation_members','role','INSERT')::text || has_column_privilege('authenticated','public.conversation_members','last_read_message_id','UPDATE')::text")" == falsefalsetrue ]] \
  || dus "göçten sonra conversation_members izinleri kilitli değil"
echo "✓ göç: role yazılamaz, last_read_message_id yazılabilir"
