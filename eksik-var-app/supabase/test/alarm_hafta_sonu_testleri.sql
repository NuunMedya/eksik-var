-- ============================================================================
-- EKSİK VAR · Hafta sonu alarm penceresi + "Son çağrı" testleri (yerel) — setup → eksik-alarmi → mac-gunu →
-- alarm-hafta-sonu.sql sonrası. Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ h% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
create function pg_temp.hata_ne(q text) returns text language plpgsql as $$
begin execute q; return null;
exception when others then return case when sqlstate = '42501' then 'izin_yok' else sqlerrm end; end $$;
-- Türkiye saatiyle bir sonraki <gün> (0=Paz … 6=Cmt) <saat>:00, en az 2 gün sonra
create function pg_temp.sonraki(p_gun int, p_saat int) returns timestamptz language sql as $$
  select ((d::date + make_interval(hours => p_saat)) at time zone 'Europe/Istanbul')
    from generate_series((now() at time zone 'Europe/Istanbul')::date + 2, (now() at time zone 'Europe/Istanbul')::date + 9, interval '1 day') d
   where extract(dow from d)::int = p_gun limit 1
$$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.hata_ne(text), pg_temp.sonraki(int, int) to public;

do $testler$
declare
  org uuid; v uuid; g uuid; uz uuid; ka uuid; ses uuid; dol uuid; bas uuid; kad uuid;
  d1 int; d2 int; ev uuid; ev2 uuid; ev3 uuid; v_s text; v_j jsonb; v_n int;
begin
  select id into d1 from public.districts where city_id = 6 order by id limit 1;
  select id into d2 from public.districts where city_id = 6 order by id offset 1 limit 1;
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Orhan Org","username":"hs_org","city_id":"6"}'),
    ('+905329970002', '{"full_name":"Veli Varsayılan","username":"hs_v","city_id":"6"}'),
    ('+905329970003', '{"full_name":"Gül Gece","username":"hs_g","city_id":"6"}'),
    ('+905329970004', '{"full_name":"Uzak İlçe","username":"hs_uz","city_id":"6"}'),
    ('+905329970005', '{"full_name":"Kapalı Alarm","username":"hs_ka","city_id":"6"}'),
    ('+905329970006', '{"full_name":"Sessiz Saat","username":"hs_ses","city_id":"6"}'),
    ('+905329970007', '{"full_name":"Dolu Gün","username":"hs_dol","city_id":"6"}'),
    ('+905329970008', '{"full_name":"Başvuran Kişi","username":"hs_bas","city_id":"6"}'),
    ('+905329970009', '{"full_name":"Kadrodaki Kişi","username":"hs_kad","city_id":"6"}');
  select id into org from public.users where username = 'hs_org';
  select id into v   from public.users where username = 'hs_v';
  select id into g   from public.users where username = 'hs_g';
  select id into uz  from public.users where username = 'hs_uz';
  select id into ka  from public.users where username = 'hs_ka';
  select id into ses from public.users where username = 'hs_ses';
  select id into dol from public.users where username = 'hs_dol';
  select id into bas from public.users where username = 'hs_bas';
  select id into kad from public.users where username = 'hs_kad';
  -- hepsi aynı şehirde, belirteçli, alarm açık; v/g/ka/ses/dol/bas/kad d1 ilçesinde, uz d2'de
  update public.users set push_token = 'ExponentPushToken[' || username || ']', notif_yakin = true, district_id = d1, quiet_enabled = false
   where username like 'hs\_%';
  update public.users set district_id = d2 where id = uz;
  update public.users set notif_yakin = false where id = ka;
  -- g: hafta sonu da yalnız akşam (20–24)
  update public.users set alarm_saat_bas = 20, alarm_saat_bit = 24, alarm_hs_bas = 20, alarm_hs_bit = 24 where id = g;
  delete from public.notifications where user_id in (select id from public.users where username like 'hs\_%');

  -- 1) varsayılan kullanıcı (hafta içi 17–24, hafta sonu 08–24): Cumartesi 10:00 alarmı gelir, Salı 10:00 gelmez
  if (select alarm_hs_bas from public.users where id = v) <> 8 or (select alarm_hs_bit from public.users where id = v) <> 24 then
    raise exception 'hafta sonu varsayılanı 8–24 değil';
  end if;
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, district_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, d1, 'Cumartesi Sabah', 'Moda Arena', pg_temp.sonraki(6, 10), 14, 2, 0) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, district_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, d1, 'Salı Sabah', 'Moda Arena', pg_temp.sonraki(2, 10), 14, 2, 0) returning id into ev2;
  perform pg_temp.yonetici();
  if not exists (select 1 from public.notifications where user_id = v and type = 'alarm' and data->>'eventId' = ev::text) then
    raise exception 'varsayılan kullanıcıya Cumartesi 10:00 alarmı gitmedi';
  end if;
  if exists (select 1 from public.notifications where user_id = v and type = 'alarm' and data->>'eventId' = ev2::text) then
    raise exception 'varsayılan kullanıcıya Salı 10:00 alarmı gitti (hafta içi 17–24)';
  end if;
  if exists (select 1 from public.notifications where user_id = g and type = 'alarm' and data->>'eventId' = ev::text) then
    raise exception 'hafta sonu 20–24 seçen kişiye sabah alarmı gitti';
  end if;
  if exists (select 1 from public.notifications where user_id = uz and type = 'alarm') then
    raise exception 'başka ilçedekine ilk alarm gitti (ilçe şartı korunmalı)';
  end if;
  perform pg_temp.gec('varsayılan: Cmt 10:00 alarmı gelir, Salı 10:00 gelmez; hafta sonu 20–24 seçene gitmez; ilçe şartı korunur');

  -- 2) alarm_pencerede: Pazar hafta sonu sayılır; gün listesi dışı gün; pencere sınırı (bitiş hariç)
  if not public.alarm_pencerede((select u from public.users u where id = v), pg_temp.sonraki(0, 8)) then raise exception 'Pazar 08:00 pencere dışı'; end if;
  if public.alarm_pencerede((select u from public.users u where id = v), pg_temp.sonraki(0, 7)) then raise exception 'Pazar 07:00 pencere içi'; end if;
  if not public.alarm_pencerede((select u from public.users u where id = v), pg_temp.sonraki(5, 17)) then raise exception 'Cuma 17:00 pencere dışı'; end if;
  update public.users set alarm_gunler = '{1,2,3,4,5}' where id = v;
  if public.alarm_pencerede((select u from public.users u where id = v), pg_temp.sonraki(6, 10)) then raise exception 'gün listesi dışındaki Cumartesi pencere içi'; end if;
  update public.users set alarm_gunler = '{0,1,2,3,4,5,6}' where id = v;
  perform pg_temp.gec('pencere: Pazar 08 içinde, 07 dışında; Cuma 17 içinde; seçilmeyen gün dışarıda');

  -- 3) kullanıcı kendi hafta sonu penceresini yazabilir; geçersiz pencere reddedilir
  perform pg_temp.ol(v);
  update public.users set alarm_hs_bas = 9, alarm_hs_bit = 17 where id = v;
  v_s := pg_temp.hata_ne(format('update public.users set alarm_hs_bas = 18, alarm_hs_bit = 10 where id = %L', v));
  if v_s is null then raise exception 'ters pencere kabul edildi'; end if;
  if (select alarm_hs_bas from public.users where id = v) <> 9 then raise exception 'kendi hafta sonu penceresini okuyamadı/yazamadı'; end if;
  perform pg_temp.yonetici();
  update public.users set alarm_hs_bas = 8, alarm_hs_bit = 24 where id = v;
  perform pg_temp.gec('kişi alarm_hs_bas/bit yazar ve okur; bitişten sonra başlayan pencere reddedilir');

  -- 4) Son çağrı (elle): yetki, 12 saat sınırı
  delete from public.notifications where user_id in (select id from public.users where username like 'hs\_%');
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, district_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, needed_positions)
  values (org, 1, 6, d1, 'Son Çağrı Maçı', 'Moda Arena', now() + interval '3 hours', 14, 3, 120, '{"kaleci":1}') returning id into ev3;
  perform pg_temp.yonetici();
  delete from public.notifications where data->>'eventId' = ev3::text;       -- ilk alarmı sıfırla, aşağıda tek tek kurulur
  insert into public.participants (event_id, user_id, position) values (ev3, kad, 'defans');   -- kaleci hâlâ aranıyor
  update public.events set filled_count = 1 where id = ev3;
  insert into public.applications (event_id, applicant_id, status) values (ev3, bas, 'beklemede');
  -- v ilk alarmı almış olsun (bu maç için ikinci kez çağrılmaz)
  insert into public.notifications (user_id, type, title, body, data) values (v, 'alarm', 'x', 'x', jsonb_build_object('eventId', ev3, 'alarm', true));
  -- dol: son 24 saatte 2 alarm (günlük sınır dolu)
  insert into public.notifications (user_id, type, title, body, data) values
    (dol, 'alarm', 'x', 'x', '{"eventId":"00000000-0000-0000-0000-000000000001"}'), (dol, 'alarm', 'x', 'x', '{"eventId":"00000000-0000-0000-0000-000000000002"}');
  -- ses: sessiz saat şu an (her saati kapsar)
  update public.users set quiet_enabled = true, quiet_start = '00:00', quiet_end = '23:59:59' where id = ses;

  perform pg_temp.ol(uz);
  v_s := pg_temp.hata_ne(format('select public.alarm_son_cagri(%L)', ev3));
  if v_s is distinct from 'yetki_yok' then raise exception 'organizatör dışı son çağrı: %', v_s; end if;
  perform pg_temp.ol(org);
  v_s := pg_temp.hata_ne(format('select public.alarm_son_cagri(%L)', ev));
  if v_s is distinct from 'son_cagri_erken' then raise exception '12 saatten uzak maç: %', v_s; end if;
  perform pg_temp.gec('son çağrı yalnız organizatör; maça 12 saatten fazla varsa son_cagri_erken');

  -- 5) Son çağrı alıcıları: tüm şehir (ilçe ve saat penceresi şartı yok); kadro, başvuran, aynı maçın alarmını
  --    almış, alarmı kapalı, sessiz saatteki ve günlük sınırı dolu kişi hariç
  v_j := public.alarm_son_cagri(ev3);
  perform pg_temp.yonetici();
  if (v_j->>'kalan')::int <> 1 then raise exception 'kalan hak 1 değil: %', v_j; end if;
  if not exists (select 1 from public.notifications where user_id = uz and type = 'alarm' and data->>'eventId' = ev3::text and data->>'sonCagri' = 'true'
                   and title = '📣 Son çağrı · Ankara' and body like '% · 2 eksik (1 kaleci)%' and body like '%Moda Arena%' and body like '%120₺') then
    raise exception 'başka ilçedekine son çağrı gitmedi ya da metin yanlış: %',
      (select title || ' | ' || body from public.notifications where user_id = uz and data->>'eventId' = ev3::text limit 1);
  end if;
  if (select body from public.notifications where user_id = uz and data->>'eventId' = ev3::text)
     not like (array['Paz','Pzt','Sal','Çar','Per','Cum','Cmt'])[extract(dow from (select event_date from public.events where id = ev3) at time zone 'Europe/Istanbul')::int + 1]
              || ' ' || public.tr_saat((select event_date from public.events where id = ev3), 'HH24:MI') || '%' then
    raise exception 'son çağrı metni Türkiye saatiyle gün+saat ile başlamıyor';
  end if;
  if not exists (select 1 from public.notifications where user_id = g and data->>'eventId' = ev3::text) then
    raise exception 'saat penceresi dışındakine son çağrı gitmedi (pencere şartı olmamalı)';
  end if;
  select count(*) into v_n from public.notifications where data->>'eventId' = ev3::text and type = 'alarm'
     and user_id in (kad, bas, ka, ses, dol, org);
  if v_n <> 0 then raise exception 'hariç tutulması gereken % kişiye son çağrı gitti', v_n; end if;
  if (select count(*) from public.notifications where user_id = v and data->>'eventId' = ev3::text) <> 1 then
    raise exception 'ilk alarmı alana ikinci kez gitti';
  end if;
  if (select son_cagri_sayisi from public.events where id = ev3) <> 1 or (select son_cagri_at from public.events where id = ev3) is null then
    raise exception 'son çağrı sayacı yazılmadı';
  end if;
  perform pg_temp.gec('son çağrı: tüm şehir, pencere yok; kadro/başvuran/alarm almış/kapalı/sessiz/günlük sınırı dolu hariç; metin ve sayaç');

  -- 6) 30 dk ara; hak 2; istemci sayacı ya da iç fonksiyonları kullanamaz
  perform pg_temp.ol(org);
  v_s := pg_temp.hata_ne(format('select public.alarm_son_cagri(%L)', ev3));
  if v_s is distinct from 'son_cagri_bekle' then raise exception '30 dk içinde ikinci çağrı: %', v_s; end if;
  v_s := pg_temp.hata_ne(format('update public.events set son_cagri_sayisi = 0 where id = %L', ev3));
  if v_s is distinct from 'izin_yok' then raise exception 'istemci sayacı sıfırladı: %', v_s; end if;
  v_s := pg_temp.hata_ne(format('select public.son_cagri_gonder(%L)', ev3));
  if v_s is distinct from 'izin_yok' then raise exception 'istemci son_cagri_gonder çağırdı: %', v_s; end if;
  v_s := pg_temp.hata_ne('select public.son_cagri_tara()');
  if v_s is distinct from 'izin_yok' then raise exception 'istemci son_cagri_tara çağırdı: %', v_s; end if;
  if (select son_cagri_sayisi from public.events where id = ev3) <> 1 then raise exception 'organizatör sayacı okuyamadı'; end if;
  perform pg_temp.yonetici();
  update public.events set son_cagri_at = now() - interval '31 minutes' where id = ev3;
  perform pg_temp.ol(org);
  v_j := public.alarm_son_cagri(ev3);
  if (v_j->>'kalan')::int <> 0 then raise exception 'ikinci çağrıdan sonra kalan: %', v_j; end if;
  perform pg_temp.yonetici();
  update public.events set son_cagri_at = now() - interval '31 minutes' where id = ev3;
  perform pg_temp.ol(org);
  v_s := pg_temp.hata_ne(format('select public.alarm_son_cagri(%L)', ev3));
  if v_s is distinct from 'son_cagri_hakki_yok' then raise exception 'üçüncü çağrı: %', v_s; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('30 dk içinde ikinci çağrı yok; maç başına en çok 2; sayaç ve iç fonksiyonlar istemciye kapalı');

  -- 7) Cron taraması: ≤6 sa kala 1., ≤2 sa kala 2. çağrı; yeni ilan (1 saatten genç), dolu ve uzak maç atlanır
  delete from public.notifications where user_id in (select id from public.users where username like 'hs\_%');
  update public.users set quiet_enabled = false where id = ses;
  perform public.son_cagri_tara();                                                   -- önceki maçları temizle
  update public.events set status = 'iptal' where organizer_id = org and id <> ev;
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, district_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, d2, 'Cron Maçı', 'Test Saha', now() + interval '5 hours', 14, 2, 0) returning id into ev2;
  perform pg_temp.yonetici();
  delete from public.notifications where data->>'eventId' = ev2::text;
  v_n := public.son_cagri_tara();
  if v_n <> 0 then raise exception 'yeni açılmış (1 saatten genç) ilana son çağrı gitti'; end if;
  update public.events set created_at = now() - interval '2 hours' where id = ev2;
  v_n := public.son_cagri_tara();
  if v_n <> 1 or (select son_cagri_sayisi from public.events where id = ev2) <> 1 then raise exception '6 sa kala 1. çağrı gitmedi (%)', v_n; end if;
  if (select count(*) from public.notifications where data->>'eventId' = ev2::text and data->>'sonCagri' = 'true') = 0 then
    raise exception 'cron son çağrısı kimseye gitmedi';
  end if;
  v_n := public.son_cagri_tara();
  if v_n <> 0 then raise exception '5 sa kala ikinci çağrı gitti'; end if;
  update public.events set event_date = now() + interval '90 minutes', son_cagri_at = now() - interval '2 hours' where id = ev2;
  v_n := public.son_cagri_tara();
  if v_n <> 1 or (select son_cagri_sayisi from public.events where id = ev2) <> 2 then raise exception '2 sa kala 2. çağrı gitmedi (%)', v_n; end if;
  update public.events set son_cagri_at = now() - interval '2 hours' where id = ev2;
  v_n := public.son_cagri_tara();
  if v_n <> 0 then raise exception 'üçüncü otomatik çağrı'; end if;
  -- eksik kalmayan maç atlanır
  update public.events set son_cagri_sayisi = 0, needed_count = filled_count where id = ev2;
  v_n := public.son_cagri_tara();
  if v_n <> 0 then raise exception 'dolu maça son çağrı'; end if;
  perform pg_temp.gec('cron: 6 sa ve 2 sa kala birer kez; genç ilan, üçüncü çağrı ve dolu maç atlanır');

  -- 8) günlük sınır son çağrıyla birlikte: kişi başına 24 saatte en çok 2 alarm
  if exists (select 1 from public.notifications where type = 'alarm' and created_at >= now() - interval '24 hours'
              group by user_id having count(*) > 2) then
    raise exception 'bir kişiye 24 saatte 2''den fazla alarm gitti';
  end if;
  perform pg_temp.gec('son çağrı da günlük 2 alarm sınırına sayılır');

  -- 9) alıcı eşleşmesi yalnız hâlâ boş mevkilere: kaleci dolunca yalnız-kaleci oyuncu çağrılmaz, defans çağrılır
  delete from public.notifications where user_id in (select id from public.users where username like 'hs\_%');
  update public.users set positions = '["kaleci"]' where id = v;
  update public.users set positions = '["defans"]' where id = uz;
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, district_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, needed_positions)
  values (org, 1, 6, d2, 'Mevki Maçı', 'Test Saha', now() + interval '3 hours', 14, 3, 0, '{"kaleci":1,"defans":1}') returning id into ev;
  perform pg_temp.yonetici();
  delete from public.notifications where data->>'eventId' = ev::text;
  insert into public.participants (event_id, user_id, position) values (ev, kad, 'kaleci');
  perform pg_temp.ol(org);
  v_j := public.alarm_son_cagri(ev);
  perform pg_temp.yonetici();
  if exists (select 1 from public.notifications where user_id = v and data->>'eventId' = ev::text) then
    raise exception 'dolan mevkiye (kaleci) uyan oyuncuya son çağrı gitti';
  end if;
  if not exists (select 1 from public.notifications where user_id = uz and data->>'eventId' = ev::text and body like '%(1 defans)%') then
    raise exception 'boş mevkiye (defans) uyan oyuncuya son çağrı gitmedi';
  end if;
  perform pg_temp.gec('son çağrı alıcısı yalnız hâlâ boş mevkiye uyan (ya da mevkisiz) oyuncu');
end $testler$;

do $$ begin raise notice '━━━ % hafta sonu / son çağrı testi geçti ━━━', currval('pg_temp.testno'); end $$;
