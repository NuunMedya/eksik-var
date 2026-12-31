-- ============================================================================
-- EKSİK VAR · Eksik sayısı düzenleme testleri (yerel) — setup → eksik-alarmi.sql → mac-gunu.sql → eksik-duzenle.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ e% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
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
  org uuid; a uuid; b uuid; c uuid; x uuid; ev uuid; ev2 uuid; v_s text; v_n int;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Orhan Organizatör","username":"ed_org","city_id":"6"}'),
    ('+905329970002', '{"full_name":"Ali Bir","username":"ed_a","city_id":"6"}'),
    ('+905329970003', '{"full_name":"Bora İki","username":"ed_b","city_id":"6"}'),
    ('+905329970004', '{"full_name":"Cem Üç","username":"ed_c","city_id":"6"}'),
    ('+905329970005', '{"full_name":"Xavi Alarmcı","username":"ed_x","city_id":"6"}');
  select id into org from public.users where username = 'ed_org';
  select id into a   from public.users where username = 'ed_a';
  select id into b   from public.users where username = 'ed_b';
  select id into c   from public.users where username = 'ed_c';
  select id into x   from public.users where username = 'ed_x';
  update public.users set push_token = 'ExponentPushToken[ed_x]', notif_yakin = true, alarm_saat_bas = 0, alarm_saat_bit = 24 where id = x;
  -- hafta sonu penceresi (alarm-hafta-sonu.sql kuruluysa): test günü Cmt/Paz sabahına denk gelse de her saat
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'alarm_hs_bas') then
    execute format('update public.users set alarm_hs_bas = 0, alarm_hs_bit = 24 where id = %L', x);
  end if;

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Düzenlenen Maç', 'Test Saha', now() + interval '1 day', 14, 2, 0) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Azalan Maç', 'Test Saha', now() + interval '1 day', 14, 3, 0) returning id into ev2;
  perform pg_temp.yonetici();
  insert into public.participants (event_id, user_id) values (ev, a), (ev, b), (ev2, a), (ev2, b);
  if (select status from public.events where id = ev) <> 'doldu' then raise exception 'kurulum: 2/2 maç doldu değil'; end if;
  delete from public.notifications where user_id in (org, a, b, c, x);

  -- 1) 2/2 doldu → eksik 4 → acik; başvuru kabul edilir (kadro_dolu yok)
  perform pg_temp.ol(org);
  update public.events set needed_count = 4 where id = ev;
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev) <> 'acik' then
    raise exception 'eksik artınca durum: %', (select status from public.events where id = ev);
  end if;
  perform pg_temp.ol(c);
  v_s := pg_temp.hata_ne(format('insert into public.applications (event_id, applicant_id) values (%L, %L)', ev, c));
  if v_s is not null then raise exception 'açılan maça başvuru reddedildi: %', v_s; end if;
  perform pg_temp.gec('2/2 doldu → eksik 4 → acik; başvuru kabul');

  -- 2) artışta kadro dışındaki eşleşen oyuncuya bir alarm; kadroya ve organizatöre yok
  perform pg_temp.yonetici();
  select count(*) into v_n from public.notifications where user_id = x and type = 'alarm' and data->>'eventId' = ev::text;
  if v_n <> 1 then raise exception 'artışta alarm % adet', v_n; end if;
  if exists (select 1 from public.notifications where user_id in (org, a, b) and type = 'alarm') then raise exception 'alarm kadroya/organizatöre gitti'; end if;
  perform pg_temp.gec('eksik artınca eşleşen oyuncuya tek alarm');

  -- 3) bir saat içinde ikinci artış yeni alarm üretmez (tekrar sınırı); istemci son_alarm_at'i sıfırlayamaz
  perform pg_temp.ol(org);
  update public.events set needed_count = 3 where id = ev;
  update public.events set needed_count = 5 where id = ev;
  v_s := pg_temp.hata_ne(format('update public.events set son_alarm_at = null where id = %L', ev));
  if v_s is distinct from 'izin_yok' then raise exception 'istemci son_alarm_at yazdı: %', v_s; end if;
  perform pg_temp.yonetici();
  select count(*) into v_n from public.notifications where user_id = x and type = 'alarm' and data->>'eventId' = ev::text;
  if v_n <> 1 then raise exception 'tekrar sınırı çalışmadı: % alarm', v_n; end if;
  perform pg_temp.gec('1 saat içinde ikinci artış alarm üretmez; son_alarm_at istemciye kapalı');

  -- 4) eksik kadrodakilerden aza indirilemez
  perform pg_temp.ol(org);
  v_s := pg_temp.hata_ne(format('update public.events set needed_count = 1 where id = %L', ev));
  if v_s is distinct from 'eksik_kadrodan_az' then raise exception 'kadrodan aza indirme: %', v_s; end if;
  perform pg_temp.gec('eksik kadrodaki kişi sayısından aza indirilemez');

  -- 5) 2/3 acik → eksik 2 → doldu; yedek listesi açılır; azalış alarm üretmez
  perform pg_temp.ol(org);
  update public.events set needed_count = 2 where id = ev2;
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev2) <> 'doldu' then raise exception 'eksik azalınca durum doldu değil'; end if;
  perform pg_temp.ol(c);
  v_s := pg_temp.hata_ne(format('insert into public.waitlist (event_id, user_id) values (%L, %L)', ev2, c));
  if v_s is not null then raise exception 'dolan maçta yedek kapalı: %', v_s; end if;
  perform pg_temp.yonetici();
  if exists (select 1 from public.notifications where user_id in (org, a, b, c, x) and type = 'alarm' and data->>'eventId' = ev2::text) then raise exception 'azalışta alarm gitti'; end if;
  perform pg_temp.gec('2/3 acik → eksik 2 → doldu; yedek açık; azalışta alarm yok');

  -- 6) yerine_birini_bul (security definer RPC) çift alarm üretmez
  delete from public.waitlist where event_id = ev2;
  update public.events set event_date = now() + interval '2 hours' where id = ev2;
  perform pg_temp.ol(a);
  perform public.set_match_day_status(ev2, 'gelemiyor');
  perform pg_temp.ol(org);
  perform public.yerine_birini_bul(ev2, a);
  perform pg_temp.yonetici();
  select count(*) into v_n from public.notifications where user_id = x and type = 'alarm' and data->>'eventId' = ev2::text;
  if v_n <> 1 then raise exception 'yerine_birini_bul % alarm üretti', v_n; end if;
  if (select status from public.events where id = ev2) <> 'acik' then raise exception 'yerine_birini_bul sonrası durum açık değil'; end if;
  if (select son_alarm_at from public.events where id = ev2) is not null then raise exception 'yerine_birini_bul içinde düzenleme alarmı da çalıştı (çift alarm)'; end if;
  perform pg_temp.gec('yerine_birini_bul tek alarm, ilan açık');

  -- 7) iptal/geçmiş maçta durum değişmez (RLS zaten düzenletmez; sistem yolu da durumu ezmez)
  update public.events set status = 'iptal' where id = ev2;
  update public.events set needed_count = needed_count + 1 where id = ev2;
  if (select status from public.events where id = ev2) <> 'iptal' then raise exception 'iptal maçın durumu değişti'; end if;
  perform pg_temp.gec('iptal maçta durum korunur');
end $testler$;

do $$ begin raise notice '━━━ % eksik düzenleme testi geçti ━━━', currval('pg_temp.testno'); end $$;
