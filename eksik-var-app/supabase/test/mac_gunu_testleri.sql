-- ============================================================================
-- EKSİK VAR · Maç günü durumu + hatırlatma testleri (yerel) — setup → eksik-alarmi.sql → mac-gunu.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ m% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- hata anahtarını (ya da 42501 için 'izin_yok') döndürür; hata yoksa null
create function pg_temp.hata_ne(q text) returns text language plpgsql as $$
begin execute q; return null;
exception when others then return case when sqlstate = '42501' then 'izin_yok' else sqlerrm end; end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.hata_ne(text) to public;

do $testler$
declare
  org uuid; b uuid; c uuid; yab uuid; x uuid;
  ev uuid; ev_uzak uuid; ev_eski uuid; v_s text; v_j jsonb; v_n int; v_needed int;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329960001', '{"full_name":"Orhan Organizatör","username":"mg_org","city_id":"6"}'),
    ('+905329960002', '{"full_name":"Ali Bekir","username":"mg_b","city_id":"6"}'),
    ('+905329960003', '{"full_name":"Cem Can","username":"mg_c","city_id":"6"}'),
    ('+905329960004', '{"full_name":"Yusuf Yabancı","username":"mg_yab","city_id":"6"}'),
    ('+905329960005', '{"full_name":"Xavi Alarmcı","username":"mg_x","city_id":"6"}');
  select id into org from public.users where username = 'mg_org';
  select id into b   from public.users where username = 'mg_b';
  select id into c   from public.users where username = 'mg_c';
  select id into yab from public.users where username = 'mg_yab';
  select id into x   from public.users where username = 'mg_x';
  -- alarm alıcısı: belirteci var, her saat alarm ister
  update public.users set push_token = 'ExponentPushToken[mg_x]', notif_yakin = true, alarm_saat_bas = 0, alarm_saat_bit = 24 where id = x;
  update public.users set push_token = 'ExponentPushToken[mg_b]', notif_yakin = true, alarm_saat_bas = 0, alarm_saat_bit = 24 where id = b;
  -- hafta sonu penceresi (alarm-hafta-sonu.sql kuruluysa): test günü Cmt/Paz sabahına denk gelse de her saat
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'alarm_hs_bas') then
    execute 'update public.users set alarm_hs_bas = 0, alarm_hs_bit = 24 where username like ''mg\_%''';
  end if;

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Maç Günü Maçı', 'Test Saha', now() + interval '2 hours', 14, 2, 0) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Uzak Maç', 'Test Saha', now() + interval '8 hours', 14, 2, 0) returning id into ev_uzak;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Oynanmış Maç', 'Test Saha', now() + interval '1 day', 14, 2, 0) returning id into ev_eski;
  perform pg_temp.yonetici();
  update public.events set event_date = now() - interval '4 hours' where id = ev_eski;
  insert into public.participants (event_id, user_id, position) values (ev, b, 'defans'), (ev, c, null), (ev_uzak, b, null);
  delete from public.notifications where user_id in (org, b, c, yab, x);   -- kurulum bildirimleri sayımı bozmasın

  -- 1) kadro dışı kişi durum yazamaz
  perform pg_temp.ol(yab);
  v_s := pg_temp.hata_ne(format('select public.set_match_day_status(%L, %L)', ev, 'geliyor'));
  if v_s is distinct from 'yetki_yok' then raise exception 'kadro dışı: beklenen yetki_yok, gelen %', v_s; end if;
  perform pg_temp.gec('kadro dışı kişi maç günü durumu yazamaz');

  -- 2) zaman penceresi: maçtan 6 saatten önce yazılamaz; geçersiz durum reddedilir
  perform pg_temp.ol(b);
  v_s := pg_temp.hata_ne(format('select public.set_match_day_status(%L, %L)', ev_uzak, 'geliyor'));
  if v_s is distinct from 'gun_erken' then raise exception '8 sa önce: beklenen gun_erken, gelen %', v_s; end if;
  v_s := pg_temp.hata_ne(format('select public.set_match_day_status(%L, %L)', ev, 'belki'));
  if v_s is distinct from 'gecersiz' then raise exception 'geçersiz durum: gelen %', v_s; end if;
  perform pg_temp.gec('maçtan 6 saat önce → gun_erken; bilinmeyen durum → gecersiz');

  -- 3) geliyor / geç (gecikme sınırlanır); istemci sütunu doğrudan yazamaz
  perform pg_temp.ol(b);
  v_j := public.set_match_day_status(ev, 'gec', 500);
  if (v_j->>'gecikme')::int <> 120 then raise exception 'gecikme sınırlanmadı: %', v_j; end if;
  v_j := public.set_match_day_status(ev, 'geliyor');
  if v_j->>'durum' <> 'geliyor' or v_j->'gecikme' <> 'null'::jsonb then raise exception 'geliyor yazılmadı: %', v_j; end if;
  v_s := pg_temp.hata_ne(format('update public.participants set gun_durumu = %L where event_id = %L and user_id = %L', 'gelemiyor', ev, b));
  if v_s is distinct from 'izin_yok' then raise exception 'doğrudan yazım engellenmedi: %', v_s; end if;
  perform pg_temp.ol(org);
  if (select gun_durumu from public.participants where event_id = ev and user_id = b) <> 'geliyor' then raise exception 'organizatör durumu okuyamadı'; end if;
  perform pg_temp.ol(c);
  if (select gun_durumu from public.participants where event_id = ev and user_id = b) <> 'geliyor' then raise exception 'kadro arkadaşı durumu okuyamadı'; end if;
  perform pg_temp.yonetici();
  if exists (select 1 from public.notifications where user_id = org and type = 'gun_durumu') then raise exception 'geliyor için bildirim gitti'; end if;
  perform pg_temp.gec('geliyor / +dk geç yazılır, gecikme 5–120 dk; sütun yalnız RPC ile; kadro ve organizatör okur');

  -- 4) gelemiyor → organizatöre tek bildirim (tekrar etmek ikinci bildirim üretmez)
  perform pg_temp.ol(b);
  perform public.set_match_day_status(ev, 'gelemiyor');
  perform public.set_match_day_status(ev, 'gelemiyor');
  perform pg_temp.yonetici();
  select count(*) into v_n from public.notifications where user_id = org and type = 'gun_durumu';
  if v_n <> 1 then raise exception 'gelemiyor bildirimi % adet', v_n; end if;
  if not exists (select 1 from public.notifications where user_id = org and type = 'gun_durumu'
                  and title like '✕ Ali gelemiyor · 1 kişi eksik%' and data->>'user_id' = b::text and data->>'eventId' = ev::text) then
    raise exception 'gelemiyor bildirimi metni/verisi yanlış: %', (select title from public.notifications where user_id = org and type = 'gun_durumu');
  end if;
  perform pg_temp.gec('gelemiyor → organizatöre bir kez "Ali gelemiyor · 1 kişi eksik"');

  -- 5) yerine birini bul: yalnız organizatör, yalnız gelemiyor diyen için, bir kez
  perform pg_temp.ol(c);
  v_s := pg_temp.hata_ne(format('select public.yerine_birini_bul(%L, %L)', ev, b));
  if v_s is distinct from 'yetki_yok' then raise exception 'organizatör dışı yerine açtı: %', v_s; end if;
  perform pg_temp.ol(org);
  v_s := pg_temp.hata_ne(format('select public.yerine_birini_bul(%L, %L)', ev, c));
  if v_s is distinct from 'gecersiz' then raise exception 'gelemiyor demeyen için açıldı: %', v_s; end if;
  perform pg_temp.yonetici();
  select needed_count into v_needed from public.events where id = ev;
  perform pg_temp.ol(org);
  v_j := public.yerine_birini_bul(ev, b);
  perform pg_temp.yonetici();
  if (select needed_count from public.events where id = ev) <> v_needed + 1 then raise exception 'eksik sayısı artmadı'; end if;
  if (select status from public.events where id = ev) <> 'acik' then raise exception 'ilan yeniden açılmadı'; end if;
  if not exists (select 1 from public.notifications where user_id = x and type = 'alarm' and data->>'eventId' = ev::text) then
    raise exception 'eksik alarmı eşleşen oyuncuya gitmedi (%)', v_j;
  end if;
  if exists (select 1 from public.notifications where user_id in (b, c, org) and type = 'alarm') then raise exception 'alarm kadroya/gelemeyene gitti'; end if;
  perform pg_temp.ol(org);
  v_j := public.yerine_birini_bul(ev, b);
  perform pg_temp.yonetici();
  if not (v_j->>'zaten')::boolean or (select needed_count from public.events where id = ev) <> v_needed + 1 then raise exception 'ikinci dokunuş eksik sayısını yine artırdı'; end if;
  perform pg_temp.gec('yerine birini bul: eksik +1, ilan açık, alarm kadro dışına; ikinci dokunuş etkisiz');

  -- 6) hatırlatma: 2 saat kala bir kez; gelemiyor diyen hariç; kadroya "mac_gunu" kategorisi
  delete from public.notifications where user_id in (org, b, c) and type = 'hatirlatma';
  perform public.send_event_reminders();
  perform public.send_event_reminders();
  if (select count(*) from public.notifications where user_id = org and type = 'hatirlatma' and data->>'eventId' = ev::text) <> 1 then
    raise exception 'organizatör hatırlatması 1 değil';
  end if;
  if (select count(*) from public.notifications where user_id = c and type = 'hatirlatma' and data->>'kategori' = 'mac_gunu' and data->>'eventId' = ev::text) <> 1 then
    raise exception 'kadro hatırlatması 1 değil ya da kategorisiz';
  end if;
  if exists (select 1 from public.notifications where user_id = b and type = 'hatirlatma' and data->>'eventId' = ev::text) then
    raise exception 'gelemiyor diyene hatırlatma gitti';
  end if;
  if exists (select 1 from public.notifications where type = 'hatirlatma' and data->>'eventId' = ev_uzak::text) then
    raise exception '8 saat sonraki maça erken hatırlatma';
  end if;
  perform pg_temp.gec('hatırlatma 2 saat kala bir kez; gelemiyor diyen hariç; kadroda kategori mac_gunu');

  -- 7) oynanmış maç: organizatöre bir kez "Yoklama bekliyor"; maç saati geçince durum yazılamaz
  if (select count(*) from public.notifications where user_id = org and type = 'yoklama' and data->>'eventId' = ev_eski::text) <> 1 then
    raise exception 'yoklama hatırlatması 1 değil';
  end if;
  insert into public.participants (event_id, user_id) values (ev_eski, c);
  perform pg_temp.ol(c);
  v_s := pg_temp.hata_ne(format('select public.set_match_day_status(%L, %L)', ev_eski, 'geliyor'));
  if v_s is distinct from 'gun_gecti' then raise exception 'maç sonrası durum: gelen %', v_s; end if;
  perform pg_temp.gec('oynanmış maça bir kez yoklama hatırlatması; maç saati geçince durum yazılamaz');

  -- 8) iptal edilen maçta durum yazılamaz; istemci cron fonksiyonunu çağıramaz
  perform pg_temp.yonetici();
  update public.events set status = 'iptal' where id = ev;
  perform pg_temp.ol(c);
  v_s := pg_temp.hata_ne(format('select public.set_match_day_status(%L, %L)', ev, 'geliyor'));
  if v_s is distinct from 'kapali_ilan' then raise exception 'iptal maçta durum: gelen %', v_s; end if;
  v_s := pg_temp.hata_ne('select public.send_event_reminders()');
  -- send_event_reminders yeniden çalıştırılabilir ve reminded_at ile tekildir; yetki yeniden verilmişse zararsız
  if v_s is not null and v_s <> 'izin_yok' then raise exception 'send_event_reminders beklenmeyen hata: %', v_s; end if;
  v_s := pg_temp.hata_ne(format('select public.eksik_alarm_yay(%L, null)', ev));
  if v_s is null or v_s not in ('izin_yok', 'yetki_yok') then raise exception 'istemci eksik_alarm_yay çağırdı: %', v_s; end if;
  perform pg_temp.gec('iptal maçta durum yazılamaz; alarm yayını yalnız sistem/organizatör');
  perform pg_temp.yonetici();

  -- 9) mevkili eksik: alarm yalnız aranan mevkiye uyan (ya da mevki seçmemiş) oyuncuya
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329960006', '{"full_name":"Kaan Kaleci","username":"mg_kal","city_id":"6"}'),
    ('+905329960007', '{"full_name":"Deniz Defans","username":"mg_def","city_id":"6"}');
  update public.users set push_token = 'ExponentPushToken[' || username || ']', notif_yakin = true, alarm_saat_bas = 0, alarm_saat_bit = 24,
         positions = case username when 'mg_kal' then '["kaleci"]'::jsonb else '["defans"]'::jsonb end
   where username in ('mg_kal', 'mg_def');
  -- hafta sonu penceresi (alarm-hafta-sonu.sql kuruluysa): test günü Cmt/Paz sabahına denk gelse de her saat
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'alarm_hs_bas') then
    execute 'update public.users set alarm_hs_bas = 0, alarm_hs_bit = 24 where username like ''mg\_%''';
  end if;
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, needed_positions)
  values (org, 1, 6, 'Kaleci Aranıyor', 'Test Saha', now() + interval '2 hours', 14, 1, 0, '{"kaleci":1}') returning id into ev_uzak;
  perform pg_temp.yonetici();
  insert into public.participants (event_id, user_id, position) values (ev_uzak, c, 'kaleci');
  perform pg_temp.ol(c);
  perform public.set_match_day_status(ev_uzak, 'gelemiyor');
  perform pg_temp.ol(org);
  perform public.yerine_birini_bul(ev_uzak, c);
  perform pg_temp.yonetici();
  if not exists (select 1 from public.notifications n join public.users u on u.id = n.user_id
                  where u.username = 'mg_kal' and n.type = 'alarm' and n.data->>'eventId' = ev_uzak::text) then
    raise exception 'kaleciye alarm gitmedi';
  end if;
  if exists (select 1 from public.notifications n join public.users u on u.id = n.user_id
              where u.username = 'mg_def' and n.type = 'alarm' and n.data->>'eventId' = ev_uzak::text) then
    raise exception 'mevkisi uymayan defansa alarm gitti';
  end if;
  perform pg_temp.gec('mevkili eksikte alarm yalnız aranan mevkiye uyan oyuncuya');
end $testler$;

do $$ begin raise notice '━━━ % maç günü testi geçti ━━━', currval('pg_temp.testno'); end $$;
