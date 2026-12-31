-- ============================================================================
-- EKSİK VAR · Eksik Alarmı erişim tahmini testleri (yerel) — setup → eksik-alarmi.sql → mac-gunu.sql → alarm-erisim.sql
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ ae% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
create function pg_temp.hata_ne(q text) returns text language plpgsql as $$
begin execute q; return null;
exception when others then return case when sqlstate = '42501' then 'izin_yok' else sqlerrm end; end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.hata_ne(text) to public;

do $testler$
declare
  org uuid; a1 uuid; a2 uuid; a3 uuid; a4 uuid;
  d1 bigint; d1_ad text; d2 bigint;
  sabah timestamptz; v_j jsonb; v_s text; v_n int; v_beklenen int; ev uuid; ev2 uuid; i int;
begin
  -- Kilis (79): başka testler kullanmıyor; sayımlar yalnız bu testin kişilerini görür
  select id, name into d1, d1_ad from public.districts where city_id = 79 order by id limit 1;
  select id into d2 from public.districts where city_id = 79 and id <> d1 order by id limit 1;
  if d1 is null or d2 is null then raise exception 'Kilis ilçeleri yok (seed_iller.sql)'; end if;

  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Ozan Organizatör","username":"ae_org","city_id":"79"}'),
    ('+905329970002', '{"full_name":"Ayşe Aynıilçe","username":"ae_a1","city_id":"79"}'),
    ('+905329970003', '{"full_name":"Bora Başkailçe","username":"ae_a2","city_id":"79"}'),
    ('+905329970004', '{"full_name":"Can Akşamcı","username":"ae_a3","city_id":"79"}'),
    ('+905329970005', '{"full_name":"Deniz Engelli","username":"ae_a4","city_id":"79"}');
  select id into org from public.users where username = 'ae_org';
  select id into a1  from public.users where username = 'ae_a1';
  select id into a2  from public.users where username = 'ae_a2';
  select id into a3  from public.users where username = 'ae_a3';
  select id into a4  from public.users where username = 'ae_a4';
  -- a1: aynı ilçe, her saat · a2: başka ilçe, her saat · a3: aynı ilçe, varsayılan 17–24 · a4: aynı ilçe ama organizatörü engelledi
  -- organizatör de alarm alabilecek ayarda (kendi ilanında sayılmamalı)
  update public.users set push_token = 'ExponentPushToken[' || username || ']', notif_yakin = true, city_id = 79,
         district_id = d1, alarm_saat_bas = 0, alarm_saat_bit = 24, alarm_tum_il = false, alarm_gunler = '{0,1,2,3,4,5,6}'
   where id in (org, a1, a3, a4);
  update public.users set push_token = 'ExponentPushToken[ae_a2]', notif_yakin = true, city_id = 79, district_id = d2,
         alarm_saat_bas = 0, alarm_saat_bit = 24, alarm_tum_il = false where id = a2;
  update public.users set alarm_saat_bas = 17, alarm_saat_bit = 24 where id = a3;
  -- hafta sonu penceresi (alarm-hafta-sonu.sql kuruluysa) hafta içiyle aynı: "yarın" Cmt/Paz'a denk gelse de sonuç değişmesin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'alarm_hs_bas') then
    execute 'update public.users set alarm_hs_bas = alarm_saat_bas, alarm_hs_bit = alarm_saat_bit where username like ''ae\_%''';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (a4, org);
  delete from public.notifications where user_id in (org, a1, a2, a3, a4);
  -- yarın 10:00 (Türkiye saati): a3'ün alarm penceresinin dışında
  sabah := (date_trunc('day', now() at time zone 'Europe/Istanbul') + interval '1 day 10 hours') at time zone 'Europe/Istanbul';

  -- 1) kova yuvarlama
  if public.alarm_kova(0) <> '0' or public.alarm_kova(1) <> '1-4' or public.alarm_kova(4) <> '1-4' or public.alarm_kova(5) <> '5-9'
     or public.alarm_kova(9) <> '5-9' or public.alarm_kova(10) <> '10+' or public.alarm_kova(49) <> '10+'
     or public.alarm_kova(50) <> '50+' or public.alarm_kova(100) <> '100+' then
    raise exception 'alarm_kova yanlış yuvarlıyor';
  end if;
  perform pg_temp.gec('sayı kaba kovaya yuvarlanır (0 · 1-4 · 5-9 · 10+ · 50+ · 100+)');

  -- 2) girişsiz çağrı ve doğrudan eşleşme fonksiyonu reddedilir
  perform pg_temp.yonetici();
  v_s := pg_temp.hata_ne(format('select public.alarm_erisim_tahmini(79, %L, 1, %L::timestamptz, %L::jsonb)', d1_ad, sabah, '{}'));
  if v_s is distinct from 'yetki_yok' then raise exception 'girişsiz tahmin: beklenen yetki_yok, gelen %', v_s; end if;
  perform pg_temp.ol(a1);
  v_s := pg_temp.hata_ne(format('select count(*) from public.alarm_alicilari(%L, 79, %s, 1, %L::timestamptz, %L::jsonb, false)', a1, d1, sabah, '{}'));
  if v_s is distinct from 'izin_yok' then raise exception 'istemci alarm_alicilari çağırdı: %', v_s; end if;
  perform pg_temp.gec('girişsiz tahmin yetki_yok; alarm_alicilari istemciye kapalı');

  -- 3) tahmin: ilçe = yalnız a1 (a3 saat dışı, a4 engelli, organizatör hariç); tüm şehir = a1 + a2
  perform pg_temp.ol(org);
  v_j := public.alarm_erisim_tahmini(79, d1_ad, 1, sabah, '{}'::jsonb);
  if v_j ->> 'ilce' <> '1-4' or v_j ->> 'il' <> '1-4' then raise exception 'tahmin beklenmedik: %', v_j; end if;
  perform pg_temp.yonetici();
  select count(*) into v_n from public.alarm_alicilari(org, 79, d1, 1, sabah, '{}'::jsonb, false);
  if v_n <> 1 then raise exception 'ilçe alıcı sayısı 1 olmalı, % geldi', v_n; end if;
  select count(*) into v_n from public.alarm_alicilari(org, 79, d1, 1, sabah, '{}'::jsonb, true);
  if v_n <> 2 then raise exception 'tüm şehir alıcı sayısı 2 olmalı, % geldi', v_n; end if;
  perform pg_temp.gec('tahmin: saat penceresi, engel ve organizatör hariç; tüm şehre açınca başka ilçe de sayılır');

  -- 4) mevki süzgeci: kaleci aranıyor, a1 forvet → ilçede 0
  update public.users set positions = '["forvet"]'::jsonb where id = a1;
  perform pg_temp.ol(org);
  v_j := public.alarm_erisim_tahmini(79, d1_ad, 1, sabah, '{"kaleci":1}'::jsonb);
  if v_j ->> 'ilce' <> '0' then raise exception 'mevki süzgeci çalışmadı: %', v_j; end if;
  perform pg_temp.yonetici();
  update public.users set positions = '[]'::jsonb where id = a1;
  perform pg_temp.gec('mevki eşleşmeyen oyuncu sayılmaz (0 → "Tüm şehre aç" önerilir)');

  -- 5) tahmin = gerçek: ilan açılınca bildirim alanlar tam olarak alarm_alicilari kümesi
  select count(*) into v_beklenen from public.alarm_alicilari(org, 79, d1, 1, sabah, '{}'::jsonb, false);
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, district_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 79, d1, 'Sabah Maçı', 'Test Saha', sabah, 14, 2, 0) returning id into ev;
  perform pg_temp.yonetici();
  select count(*) into v_n from public.notifications where type = 'alarm' and data ->> 'eventId' = ev::text;
  if v_n <> v_beklenen or not exists (select 1 from public.notifications where type = 'alarm' and user_id = a1 and data ->> 'eventId' = ev::text) then
    raise exception 'tahmin (%) ile gönderilen alarm (%) ayrıştı', v_beklenen, v_n;
  end if;
  perform pg_temp.gec('yayınlanan ilanın alarmı tahminle aynı kişilere gider');

  -- 6) ilan başına "tüm şehre aç": başka ilçedeki a2 de alır; organizatör bayrağı yazabilir
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, district_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, alarm_tum_il)
  values (org, 1, 79, d1, 'Sabah Maçı 2', 'Test Saha', sabah + interval '1 hour', 14, 2, 0, true) returning id into ev2;
  perform pg_temp.yonetici();
  if not exists (select 1 from public.notifications where type = 'alarm' and user_id = a2 and data ->> 'eventId' = ev2::text) then
    raise exception 'alarm_tum_il ilanında başka ilçedeki oyuncu alarm almadı';
  end if;
  if exists (select 1 from public.notifications where type = 'alarm' and user_id in (org, a3, a4) and data ->> 'eventId' in (ev::text, ev2::text)) then
    raise exception 'organizatör / saat dışı / engelli kişi alarm aldı';
  end if;
  perform pg_temp.gec('alarm_tum_il=true ilanı ilçe şartı olmadan tüm şehre gider; hariç tutulanlar yine almaz');

  -- 7) günde-2 sınırı tahmine de yansır: a1 iki alarm aldı → artık sayılmaz
  perform pg_temp.ol(org);
  v_j := public.alarm_erisim_tahmini(79, d1_ad, 1, sabah, '{}'::jsonb);
  if v_j ->> 'ilce' <> '0' then raise exception 'günde-2 sınırı tahmine yansımadı: %', v_j; end if;
  perform pg_temp.gec('günde 2 alarm almış oyuncu tahminde sayılmaz');

  -- 8) eksik_alarm_yay da aynı kuralı kullanır (yeniden yayın: a1 sınırda, a2 başka ilçede → 0)
  perform pg_temp.yonetici();
  if public.eksik_alarm_yay(ev, null) <> 0 then raise exception 'eksik_alarm_yay ilçe/günde-2 kuralına uymadı'; end if;
  perform pg_temp.gec('eksik_alarm_yay aynı eşleşme kuralını kullanır');

  -- 9) hız sınırı: dakikada en çok 12 çağrı
  perform pg_temp.ol(a2);
  v_s := null;
  for i in 1..13 loop
    v_s := pg_temp.hata_ne(format('select public.alarm_erisim_tahmini(79, %L, 1, %L::timestamptz, %L::jsonb)', d1_ad, sabah, '{}'));
    exit when v_s is not null;
  end loop;
  if v_s is distinct from 'cok_hizli' or i <> 13 then raise exception 'hız sınırı: % (deneme %)', v_s, i; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('dakikada 12 çağrıdan sonra cok_hizli');

  -- 10) sütun izni: göç tek başına insert + update verir (envanter kurulum-sapma-onar satırı ikisini arar; Codex bulgusu PR #55)
  if not (has_column_privilege('authenticated', 'public.events', 'alarm_tum_il', 'INSERT')
          and has_column_privilege('authenticated', 'public.events', 'alarm_tum_il', 'UPDATE')) then
    raise exception 'events.alarm_tum_il insert/update izni eksik';
  end if;
  perform pg_temp.gec('events.alarm_tum_il insert + update izni (envanterle uyumlu)');
  raise notice '━━━ 10 alarm erişim testi geçti ━━━';
end $testler$;
