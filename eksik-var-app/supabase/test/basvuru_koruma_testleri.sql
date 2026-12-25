-- ============================================================================
-- EKSİK VAR · Başvuru koruması testleri (yerel) — setup → basvuru-koruma.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ b% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- beklenen hata: SQL'i çalıştırır, 'yetki_yok' ya da sütun izni (42501) bekler
create function pg_temp.yasak(q text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'BEKLENEN_HATA_YOK: %', q;
exception when others then
  if sqlerrm <> 'yetki_yok' and sqlstate <> '42501' then raise exception 'yanlış hata (%): % — %', sqlstate, sqlerrm, q; end if;
end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.yasak(text) to public;

do $testler$
declare
  org uuid; oy uuid; dav uuid; yab uuid;
  ev uuid; ev2 uuid; app uuid; app_dav uuid; app2 uuid; v_int int;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329980001', '{"full_name":"Bora Organizatör","username":"bk_org","city_id":"6"}'),
    ('+905329980002', '{"full_name":"Oya Oyuncu","username":"bk_oy","city_id":"6"}'),
    ('+905329980003', '{"full_name":"Davut Davetli","username":"bk_dav","city_id":"6"}'),
    ('+905329980004', '{"full_name":"Yavuz Yabancı","username":"bk_yab","city_id":"6"}');
  select id into org from public.users where username = 'bk_org';
  select id into oy  from public.users where username = 'bk_oy';
  select id into dav from public.users where username = 'bk_dav';
  select id into yab from public.users where username = 'bk_yab';

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Koruma Maçı', 'Test Saha', now() + interval '2 days', 14, 3, 0) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Koruma Maçı İki', 'Test Saha', now() + interval '3 days', 14, 3, 0) returning id into ev2;

  perform pg_temp.ol(oy);
  insert into public.applications (event_id, applicant_id, message, position) values (ev, oy, 'varım', 'defans') returning id into app;

  -- 1) başvuran durumu doğrudan 'onaylandi' yazamaz (asıl açık)
  perform pg_temp.ol(oy);
  perform pg_temp.yasak(format('update public.applications set status = %L where id = %L', 'onaylandi', app));
  perform pg_temp.yonetici();
  if public.katilimci_mi(ev, oy) then raise exception 'başvuran organizatörsüz kadroya girdi'; end if;
  if (select status from public.applications where id = app) <> 'beklemede' then raise exception 'durum değişti'; end if;
  perform pg_temp.gec('başvuran status=onaylandi yazamaz, kadroya girmez');

  -- 2) başvuran organizatör onayını ve sunucu alanlarını yazamaz
  perform pg_temp.ol(oy);
  perform pg_temp.yasak(format('update public.applications set organizer_approved = true where id = %L', app));
  perform pg_temp.yasak(format('update public.applications set offer_expires_at = now() + interval ''9 days'' where id = %L', app));
  perform pg_temp.yasak(format('update public.applications set from_waitlist = true where id = %L', app));
  perform pg_temp.yasak(format('update public.applications set event_id = %L where id = %L', ev2, app));
  perform pg_temp.gec('başvuran organizer_approved / offer_expires_at / from_waitlist / event_id yazamaz');

  -- 3) başvuran organizatör onayından önce mevkisini değiştirebilir
  update public.applications set position = 'orta' where id = app;
  if (select position from public.applications where id = app) <> 'orta' then raise exception 'mevki değişmedi'; end if;
  perform pg_temp.gec('başvuran onay öncesi mevkisini değiştirebilir');

  -- 4) yabancı başvuruya dokunamaz (RLS: 0 satır)
  perform pg_temp.ol(yab);
  update public.applications set status = 'reddedildi' where id = app;
  get diagnostics v_int = row_count;
  if v_int <> 0 then raise exception 'yabancı başvuruyu değiştirdi'; end if;
  perform pg_temp.gec('yabancı başkasının başvurusunu değiştiremez');

  -- 5) olağan akış: organizatör onayı → kadro
  perform pg_temp.ol(org);
  update public.applications set organizer_approved = true where id = app;
  perform pg_temp.yonetici();
  if not public.katilimci_mi(ev, oy) then raise exception 'çift onay kadroya almadı'; end if;
  perform pg_temp.gec('organizatör onayıyla çift onay kadroya alır (akış bozulmadı)');

  -- 6) kesinleşmiş başvuruda durum/onay istemciden geri alınamaz; ayrılma RPC'si çalışır
  perform pg_temp.ol(oy);
  perform pg_temp.yasak(format('update public.applications set status = %L where id = %L', 'beklemede', app));
  perform pg_temp.yasak(format('update public.applications set applicant_approved = false where id = %L', app));
  perform pg_temp.ol(org);
  perform pg_temp.yasak(format('update public.applications set status = %L where id = %L', 'reddedildi', app));
  perform pg_temp.ol(oy);
  perform public.leave_event(ev);
  perform pg_temp.yonetici();
  if public.katilimci_mi(ev, oy) or (select status from public.applications where id = app) <> 'iptal' then
    raise exception 'leave_event (definer) koruma yüzünden bozuldu';
  end if;
  perform pg_temp.gec('kesin başvuru istemciden geri çevrilemez; leave_event çalışır');

  -- 7) davet: organizatör davetlinin yerine kabul edemez, kadroya zorla yazamaz
  perform pg_temp.ol(org);
  app_dav := public.invite_user(ev, dav, null);
  perform pg_temp.yasak(format('update public.applications set applicant_approved = true where id = %L', app_dav));
  perform pg_temp.yasak(format('update public.applications set status = %L where id = %L', 'onaylandi', app_dav));
  perform pg_temp.yasak(format('update public.applications set invited_by = null where id = %L', app_dav));
  perform pg_temp.yonetici();
  if public.katilimci_mi(ev, dav) then raise exception 'davetli rızası olmadan kadroya girdi'; end if;
  perform pg_temp.gec('organizatör davetlinin onayını veremez, status=onaylandi yazamaz');

  -- 8) davetli kabul eder → kadro
  perform pg_temp.ol(dav);
  update public.applications set applicant_approved = true where id = app_dav;
  perform pg_temp.yonetici();
  if not public.katilimci_mi(ev, dav) then raise exception 'davet kabulü kadroya almadı'; end if;
  perform pg_temp.gec('davetli kendi onayıyla kadroya girer');

  -- 9) ret ve geri çekme: organizatör reddeder, başvuran reddedileni diriltemez; başvuran kendi başvurusunu iptal eder
  perform pg_temp.ol(oy);
  insert into public.applications (event_id, applicant_id) values (ev2, oy) returning id into app2;
  perform pg_temp.ol(org);
  update public.applications set status = 'reddedildi' where id = app2;
  perform pg_temp.ol(oy);
  perform pg_temp.yasak(format('update public.applications set status = %L where id = %L', 'beklemede', app2));
  perform pg_temp.yonetici();
  if (select status from public.applications where id = app2) <> 'reddedildi' then raise exception 'ret geri alındı'; end if;
  delete from public.applications where id = app2;
  perform pg_temp.ol(oy);
  insert into public.applications (event_id, applicant_id) values (ev2, oy) returning id into app2;
  perform pg_temp.ol(org);
  perform pg_temp.yasak(format('update public.applications set status = %L where id = %L', 'iptal', app2));
  perform pg_temp.ol(oy);
  update public.applications set status = 'iptal' where id = app2;
  perform pg_temp.yonetici();
  if (select status from public.applications where id = app2) <> 'iptal' then raise exception 'başvuran geri çekemedi'; end if;
  perform pg_temp.gec('ret kalıcı; geri çekme yalnız başvurandan');

  raise notice '━━━ % başvuru koruması testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
