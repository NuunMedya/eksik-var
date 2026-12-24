-- ============================================================================
-- EKSİK VAR · Hızlı katılım testleri (yerel) — setup → hizli-katilim.sql sonrası
-- Çalıştırma: supabase/test_local.sh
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
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  org uuid; guv uuid; guv2 uuid; guv3 uuid; zayif uuid; yeni uuid; davetli uuid;
  ev_normal uuid; ev_hizli uuid; ev_mevki uuid; ev_son uuid; ev_rakip uuid;
  app uuid; v_status text; v_app_ok boolean; v_err text;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329980001', '{"full_name":"Hızlı Organizatör","username":"hk_org","city_id":"6"}'),
    ('+905329980002', '{"full_name":"Güvenilir Gani","username":"hk_guv","city_id":"6"}'),
    ('+905329980003', '{"full_name":"Güvenilir İkinci","username":"hk_guv2","city_id":"6"}'),
    ('+905329980004', '{"full_name":"Güvenilir Üçüncü","username":"hk_guv3","city_id":"6"}'),
    ('+905329980005', '{"full_name":"Zayıf Zeki","username":"hk_zayif","city_id":"6"}'),
    ('+905329980006', '{"full_name":"Yeni Yener","username":"hk_yeni","city_id":"6"}'),
    ('+905329980007', '{"full_name":"Davetli Deniz","username":"hk_davetli","city_id":"6"}');
  select id into org     from public.users where username = 'hk_org';
  select id into guv     from public.users where username = 'hk_guv';
  select id into guv2    from public.users where username = 'hk_guv2';
  select id into guv3    from public.users where username = 'hk_guv3';
  select id into zayif   from public.users where username = 'hk_zayif';
  select id into yeni    from public.users where username = 'hk_yeni';
  select id into davetli from public.users where username = 'hk_davetli';
  -- güvenilirlik: (j+4)/(t+4) → guv* 9/1 = %93, zayif 5/3 = %75, yeni 2 maç (Yeni), davetli 10/0
  update public.users set events_joined = 9, no_show_count = 1 where id in (guv, guv2, guv3);
  update public.users set events_joined = 5, no_show_count = 3 where id = zayif;
  update public.users set events_joined = 2, no_show_count = 0 where id = yeni;
  update public.users set events_joined = 10, no_show_count = 0 where id = davetli;

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Normal Maç', 'Test Saha', now() + interval '1 day', 14, 3, 0) returning id into ev_normal;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, hizli_katilim)
  values (org, 1, 6, 'Hızlı Maç', 'Test Saha', now() + interval '1 day', 14, 4, 0, true) returning id into ev_hizli;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, needed_positions, hizli_katilim)
  values (org, 1, 6, 'Mevkili Hızlı Maç', 'Test Saha', now() + interval '1 day', 14, 2, 0, '{"kaleci":1}', true) returning id into ev_mevki;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, hizli_katilim)
  values (org, 1, 6, 'Son Yer Maçı', 'Test Saha', now() + interval '1 day', 14, 1, 0, true) returning id into ev_son;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, kind, team_name, hizli_katilim)
  values (org, 1, 6, 'Rakip Aranıyor', 'Test Saha', now() + interval '1 day', 14, 7, 0, 'rakip', 'Hızlılar', true) returning id into ev_rakip;
  perform pg_temp.yonetici();
  if (select hizli_katilim from public.events where id = ev_normal) then raise exception 'hizli_katilim varsayılanı kapalı olmalı'; end if;
  perform pg_temp.gec('hizli_katilim varsayılan kapalı; organizatör ilanda açabilir');

  -- 1) Hızlı katılım kapalı: başvuru beklemede ve başvuranın onayı hazır; organizatör onayı → kadro tek adımda
  perform pg_temp.ol(guv);
  insert into public.applications (event_id, applicant_id, message) values (ev_normal, guv, 'varım') returning id into app;
  perform pg_temp.yonetici();
  select status, applicant_approved into v_status, v_app_ok from public.applications where id = app;
  if v_status <> 'beklemede' or not v_app_ok then raise exception 'normal başvuru: % / %', v_status, v_app_ok; end if;
  perform pg_temp.ol(org);
  update public.applications set organizer_approved = true where id = app;
  perform pg_temp.yonetici();
  if (select status from public.applications where id = app) <> 'onaylandi' then raise exception 'organizatör onayı kadroya almadı'; end if;
  if not exists (select 1 from public.participants where event_id = ev_normal and user_id = guv) then raise exception 'katılımcı yok'; end if;
  if (select filled_count from public.events where id = ev_normal) <> 1 then raise exception 'sayaç artmadı'; end if;
  perform pg_temp.gec('açık ilan: organizatör onayı tek adımda kadroya alır (oyuncudan ikinci onay yok)');

  -- 2) Hızlı katılım açık + güvenilir oyuncu → başvurduğu anda kadroda, iki tarafa bildirim
  perform pg_temp.ol(guv);
  insert into public.applications (event_id, applicant_id) values (ev_hizli, guv) returning id into app;
  perform pg_temp.yonetici();
  if (select status from public.applications where id = app) <> 'onaylandi' then raise exception 'güvenilir oyuncu hızlı katılamadı'; end if;
  if not exists (select 1 from public.participants where event_id = ev_hizli and user_id = guv) then raise exception 'hızlı katılımcı kadroda yok'; end if;
  if (select filled_count from public.events where id = ev_hizli) <> 1 then raise exception 'hızlı katılım sayacı'; end if;
  if not exists (select 1 from public.notifications where user_id = guv and type = 'onay' and data->>'eventId' = ev_hizli::text) then raise exception 'oyuncuya Kadrodasın gitmedi'; end if;
  if not exists (select 1 from public.notifications where user_id = org and title = 'Hızlı katılım ⚡' and data->>'eventId' = ev_hizli::text) then raise exception 'organizatöre bilgi gitmedi'; end if;
  if exists (select 1 from public.notifications where user_id = org and title = 'Yeni başvuru' and data->>'eventId' = ev_hizli::text) then raise exception 'hızlı katılımda "Yeni başvuru" da gitti'; end if;
  if (select conversation_id from public.applications where id = app) is null then raise exception 'başvuru sohbeti açılmadı'; end if;
  perform pg_temp.gec('hızlı katılım: güvenilir (%85+) oyuncu başvurunca kadroda, Kadrodasın + organizatöre bilgi');

  -- 3) Güvenilirliği düşük (%75) ve yeni oyuncu → normal başvuru
  perform pg_temp.ol(zayif);
  insert into public.applications (event_id, applicant_id) values (ev_hizli, zayif) returning id into app;
  perform pg_temp.ol(yeni);
  insert into public.applications (event_id, applicant_id) values (ev_hizli, yeni);
  perform pg_temp.yonetici();
  if (select count(*) from public.applications where event_id = ev_hizli and applicant_id in (zayif, yeni) and status = 'beklemede' and not organizer_approved) <> 2 then
    raise exception 'eşik altı/yeni oyuncu hızlı katıldı';
  end if;
  if (select filled_count from public.events where id = ev_hizli) <> 1 then raise exception 'eşik altı sayaç artırdı'; end if;
  if not exists (select 1 from public.notifications where user_id = org and title = 'Yeni başvuru' and data->>'eventId' = ev_hizli::text) then raise exception 'organizatöre başvuru bildirimi yok'; end if;
  perform pg_temp.gec('eşik altı (%75) ve yeni (<5 maç) oyuncu normal başvuruya düşer');

  -- 4) Mevki kotası: kaleci 1 + serbest 1
  perform pg_temp.ol(guv);  insert into public.applications (event_id, applicant_id, position) values (ev_mevki, guv,  'kaleci');
  perform pg_temp.ol(guv2); insert into public.applications (event_id, applicant_id, position) values (ev_mevki, guv2, 'kaleci');
  perform pg_temp.ol(guv3); insert into public.applications (event_id, applicant_id, position) values (ev_mevki, guv3, 'forvet');
  perform pg_temp.yonetici();
  if (select status from public.applications where event_id = ev_mevki and applicant_id = guv)  <> 'onaylandi' then raise exception 'ilk kaleci hızlı girmedi'; end if;
  if (select status from public.applications where event_id = ev_mevki and applicant_id = guv2) <> 'beklemede' then raise exception 'kaleci kotası doluyken hızlı girdi'; end if;
  if (select status from public.applications where event_id = ev_mevki and applicant_id = guv3) <> 'onaylandi' then raise exception 'serbest yere hızlı girilemedi'; end if;
  perform pg_temp.gec('mevki kotası doluysa hızlı katılım normal başvuruya düşer, serbest yer dolar');

  -- 5) Son yer: ilk hızlı başvuru alır, maç dolar; ikincisi kadro_dolu (uygulama "yedek ol" önerir)
  perform pg_temp.ol(guv);
  insert into public.applications (event_id, applicant_id) values (ev_son, guv);
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev_son) <> 'doldu' then raise exception 'son yer dolunca maç doldu olmadı'; end if;
  perform pg_temp.ol(guv2);
  begin insert into public.applications (event_id, applicant_id) values (ev_son, guv2); v_err := null;
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.yonetici();
  if v_err is null then raise exception 'dolu maça ikinci başvuru girdi'; end if;
  if (select filled_count from public.events where id = ev_son) <> 1 then raise exception 'son yer sayacı taştı'; end if;
  perform pg_temp.gec('son yeri ilk hızlı başvuru alır; ikincisine kadro_dolu döner, sayaç taşmaz');

  -- 6) Rakip ilanı hızlı açık olsa da normal başvuru
  perform pg_temp.ol(guv3);
  insert into public.applications (event_id, applicant_id) values (ev_rakip, guv3) returning id into app;
  perform pg_temp.yonetici();
  if (select status from public.applications where id = app) <> 'beklemede' then raise exception 'rakip ilanına hızlı katılım'; end if;
  perform pg_temp.gec('rakip ilanında hızlı katılım uygulanmaz');

  -- 7) Davet: son onay oyuncuda kalır (hızlı katılım açık olsa bile)
  perform pg_temp.ol(org);
  app := public.invite_user(ev_hizli, davetli, null);
  perform pg_temp.yonetici();
  select status, applicant_approved into v_status, v_app_ok from public.applications where id = app;
  if v_status <> 'beklemede' or v_app_ok then raise exception 'davet son onaysız kadroya girdi: % / %', v_status, v_app_ok; end if;
  perform pg_temp.ol(davetli);
  update public.applications set applicant_approved = true where id = app;
  perform pg_temp.yonetici();
  if (select status from public.applications where id = app) <> 'onaylandi' then raise exception 'davet kabulü kadroya almadı'; end if;
  perform pg_temp.gec('davet: hızlı katılımda da son onay oyuncuda; kabul edince kadroda');

  -- 8) Oyuncu ilanın hızlı katılım ayarını değiştiremez; yardımcı fonksiyonlar istemciye kapalı
  perform pg_temp.ol(zayif);
  update public.events set hizli_katilim = false where id = ev_hizli;   -- RLS: organizatör olmayan satırı göremez/güncelleyemez
  begin perform public.hizli_uygun(zayif); v_err := null; exception when others then v_err := sqlerrm; end;
  perform pg_temp.yonetici();
  if not (select hizli_katilim from public.events where id = ev_hizli) then raise exception 'başkası hızlı katılımı kapattı'; end if;
  if v_err is null then raise exception 'hizli_uygun istemciye açık'; end if;
  perform pg_temp.gec('yalnız organizatör hızlı katılımı değiştirir; yardımcılar istemciye kapalı');

  -- 9) Haftalık seri: maç tamamlanınca açılan gelecek hafta ilanı hızlı katılım ayarını devralır
  declare ev_seri uuid; v_sonraki boolean; org2 uuid;
  begin
    insert into auth.users (phone, raw_user_meta_data) values
      ('+905329980008', '{"full_name":"Seri Organizatör","username":"hk_seri","city_id":"6"}');
    select id into org2 from public.users where username = 'hk_seri';
    perform pg_temp.ol(org2);
    insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, recurrence, hizli_katilim)
    values (org2, 1, 6, 'Haftalık Hızlı', 'Test Saha', now() + interval '1 day', 14, 2, 0, 'haftalik', true) returning id into ev_seri;
    perform pg_temp.yonetici();
    update public.events set event_date = now() - interval '2 hours' where id = ev_seri;
    perform pg_temp.ol(org2);
    perform public.complete_event(ev_seri);
    perform pg_temp.yonetici();
    select hizli_katilim into v_sonraki from public.events where series_id = ev_seri and id <> ev_seri;
    if v_sonraki is distinct from true then raise exception 'seri devri hızlı katılımı kaybetti: %', v_sonraki; end if;
  end;
  perform pg_temp.gec('haftalık seride gelecek hafta ilanı hızlı katılım ayarını devralır');
end $testler$;
