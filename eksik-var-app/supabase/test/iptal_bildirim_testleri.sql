-- ============================================================================
-- EKSİK VAR · İptal haberi testleri (yerel) — setup → eksik-alarmi.sql → iptal-bildirim.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ i% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  org uuid; kadro uuid; bekleyen uuid; yedek uuid; org2 uuid; aday uuid;
  ev uuid; ev2 uuid; ev_eski uuid; v_int int; v_text text; v_ok boolean;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329992001', '{"full_name":"Orhan Organizatör","username":"ipt_org","city_id":"6"}'),
    ('+905329992002', '{"full_name":"Kerem Kadro","username":"ipt_kadro","city_id":"6"}'),
    ('+905329992003', '{"full_name":"Berk Bekleyen","username":"ipt_bekleyen","city_id":"6"}'),
    ('+905329992004', '{"full_name":"Yiğit Yedek","username":"ipt_yedek","city_id":"6"}'),
    ('+905329992005', '{"full_name":"Selin Silen","username":"ipt_org2","city_id":"6"}'),
    ('+905329992006', '{"full_name":"Ada Aday","username":"ipt_aday","city_id":"6"}');
  select id into org from public.users where username = 'ipt_org';
  select id into kadro from public.users where username = 'ipt_kadro';
  select id into bekleyen from public.users where username = 'ipt_bekleyen';
  select id into yedek from public.users where username = 'ipt_yedek';
  select id into org2 from public.users where username = 'ipt_org2';
  select id into aday from public.users where username = 'ipt_aday';

  -- Maç: 1 kişi kadroda, 1 bekleyen başvuru, 1 yedek
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (org, 'İptal Provası', 1, now() + interval '3 day', 6, 10, 2, 0) returning id into ev;
  perform pg_temp.yonetici();
  insert into public.applications (event_id, applicant_id) values (ev, kadro), (ev, bekleyen);
  update public.applications set organizer_approved = true where event_id = ev and applicant_id = kadro;
  if not exists (select 1 from public.participants where event_id = ev and user_id = kadro) then
    raise exception 'hazırlık: kadro kurulamadı';
  end if;
  update public.events set status = 'doldu' where id = ev;
  insert into public.waitlist (event_id, user_id) values (ev, yedek);
  delete from public.notifications where user_id in (org, kadro, bekleyen, yedek);

  -- 1) cancel_event → kadro + bekleyen + yedek haberdar, organizatör değil
  perform pg_temp.ol(org);
  perform public.cancel_event(ev, 'Saha kapandı');
  perform pg_temp.yonetici();
  select count(distinct user_id) into v_int from public.notifications
   where type = 'etkinlik_iptal' and data->>'eventId' = ev::text and user_id in (kadro, bekleyen, yedek);
  if v_int <> 3 then raise exception 'iptal bildirimi 3 kişiye gitmeliydi, giden: %', v_int; end if;
  if exists (select 1 from public.notifications where user_id = org and type = 'etkinlik_iptal') then
    raise exception 'organizatöre kendi iptal bildirimi gitti';
  end if;
  if (select count(*) from public.notifications where type = 'etkinlik_iptal' and data->>'eventId' = ev::text) <> 3 then
    raise exception 'iptal bildirimi çoğaldı';
  end if;
  if (select body from public.notifications where user_id = bekleyen and type = 'etkinlik_iptal') <> 'Saha kapandı' then
    raise exception 'iptal nedeni bildirime yazılmadı';
  end if;
  perform pg_temp.gec('cancel_event: kadro, bekleyen başvuran ve yedek iptal bildirimini alır (tekil, organizatör hariç)');

  -- 2) bekleyen başvuru 'iptal', kadro başvurusu 'onaylandi' kalır, yedek listesi boş
  if (select status from public.applications where event_id = ev and applicant_id = bekleyen) <> 'iptal' then
    raise exception 'bekleyen başvuru iptal edilmedi';
  end if;
  if (select status from public.applications where event_id = ev and applicant_id = kadro) <> 'onaylandi' then
    raise exception 'kadro başvurusu değişmemeliydi';
  end if;
  if exists (select 1 from public.waitlist where event_id = ev) then raise exception 'yedek listesi temizlenmedi'; end if;
  perform pg_temp.gec('cancel_event: bekleyen başvuru iptal, yedek listesi temizlendi, kadro kaydı korunur');

  -- 3) bekleyen başvuran kendi başvurusunu 'iptal' görür (RLS)
  perform pg_temp.ol(bekleyen);
  select status into v_text from public.applications where event_id = ev and applicant_id = bekleyen;
  perform pg_temp.yonetici();
  if v_text is distinct from 'iptal' then raise exception 'başvuran güncel durumu göremiyor: %', v_text; end if;
  perform pg_temp.gec('başvuran ekranda başvurusunu iptal olarak görür');

  -- 4) hesap silme → iptal edilen maçtaki bekleyen başvuran haberdar, başvuru iptal
  perform pg_temp.ol(org2);
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (org2, 'Silinen Organizatör Maçı', 1, now() + interval '1 day', 6, 10, 2, 0) returning id into ev2;
  perform pg_temp.yonetici();
  insert into public.applications (event_id, applicant_id) values (ev2, aday), (ev2, kadro);
  update public.applications set organizer_approved = true where event_id = ev2 and applicant_id = kadro;
  delete from public.notifications where user_id in (aday, kadro, org2);
  perform pg_temp.ol(org2);
  perform public.delete_own_account();
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev2) <> 'iptal' then raise exception 'hesap silme maçı iptal etmedi'; end if;
  select count(*) into v_int from public.notifications
   where type = 'etkinlik_iptal' and data->>'eventId' = ev2::text and user_id in (aday, kadro)
     and title = 'Organizatör hesabını kapattı — Silinen Organizatör Maçı iptal' and body = 'Organizatör hesabını kapattı';
  if v_int <> 2 then raise exception 'hesap silmede iptal bildirimi kadro + bekleyene gitmedi: %', v_int; end if;
  if (select status from public.applications where event_id = ev2 and applicant_id = aday) <> 'iptal' then
    raise exception 'hesap silmede bekleyen başvuru iptal edilmedi';
  end if;
  if exists (select 1 from public.notifications n where n.data->>'eventId' = ev2::text and n.body like '%Selin%') then
    raise exception 'silinen hesabın adı bildirimde geçti';
  end if;
  perform pg_temp.gec('hesap silme: iptal maçlardaki kadro ve bekleyenlere "Organizatör hesabını kapattı" bildirimi, ad yok');

  -- 5) iç yardımcı istemciden çağrılamaz
  begin
    perform pg_temp.ol(kadro);
    perform public._iptal_bildir(ev, 'sahte');
    raise exception 'GECTI';
  exception when insufficient_privilege then null;
           when raise_exception then
    if sqlerrm = 'GECTI' then raise exception '_iptal_bildir istemciden çağrılabildi'; end if; raise;
  end;
  perform pg_temp.yonetici();
  if has_function_privilege('anon', 'public._iptal_bildir(uuid, text, text)', 'execute') then
    raise exception '_iptal_bildir anon''a açık';
  end if;
  perform pg_temp.gec('_iptal_bildir: authenticated ve anon EXECUTE yok');

  -- 6) başkasının maçını iptal edemez (değişmeyen kural)
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (org, 'Başkası İptal Edemez', 1, now() + interval '4 day', 6, 10, 2, 0) returning id into ev_eski;
  v_ok := false;
  begin
    perform pg_temp.ol(kadro);
    perform public.cancel_event(ev_eski, 'kötü niyet');
  exception when others then v_ok := true;
  end;
  perform pg_temp.yonetici();
  if not v_ok or (select status from public.events where id = ev_eski) <> 'acik' then
    raise exception 'başkası maçı iptal edebildi';
  end if;
  perform pg_temp.gec('cancel_event: yalnız organizatör (yetki kuralı korunur)');

  -- 7) sessiz saatler: iptal haberi gider, mesaj gitmez
  update public.users set push_token = 'ExponentPushToken[iptal]', quiet_enabled = true,
         quiet_start = '00:00', quiet_end = '23:59:59' where id = kadro;
  if not public.push_izinli(kadro, 'etkinlik_iptal') then raise exception 'iptal haberi sessiz saatte engellendi'; end if;
  if public.push_izinli(kadro, 'mesaj') then raise exception 'sessiz saat kuralı bozuldu (mesaj geçti)'; end if;
  perform pg_temp.gec('push_izinli: etkinlik_iptal sessiz saatlerden muaf, diğerleri değil');

  raise notice '';
  raise notice '━━━ % iptal bildirimi testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
