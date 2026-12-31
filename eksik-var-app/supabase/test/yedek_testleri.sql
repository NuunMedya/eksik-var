-- ============================================================================
-- EKSİK VAR · Yedek listesi terfisi + withdraw_application + account_deletion_summary testleri (yerel)
-- yedek-terfi.sql sonrası. Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ y% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', coalesce(kim::text, ''), true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
create function pg_temp.hata_ne(q text) returns text language plpgsql as $$
begin execute q; return null;
exception when others then return case when sqlstate = '42501' then 'izin_yok' else sqlerrm end; end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.hata_ne(text) to public;

do $testler$
declare
  org uuid; a uuid; b uuid; c uuid; d uuid; f uuid; g uuid;
  ev uuid; ev_yakin uuid; v_app record; v_s text; v_n int; v_r record;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Orhan Organizatör","username":"yd_org","city_id":"6"}'),
    ('+905329970002', '{"full_name":"Ali Kadro","username":"yd_a","city_id":"6"}'),
    ('+905329970003', '{"full_name":"Bora Kadro","username":"yd_b","city_id":"6"}'),
    ('+905329970004', '{"full_name":"Cem Yedek","username":"yd_c","city_id":"6"}'),
    ('+905329970005', '{"full_name":"Deniz Başvuran","username":"yd_d","city_id":"6"}'),
    ('+905329970006', '{"full_name":"Ferhat Yedek","username":"yd_f","city_id":"6"}'),
    ('+905329970007', '{"full_name":"Gökhan Yedek","username":"yd_g","city_id":"6"}');
  select id into org from public.users where username = 'yd_org';
  select id into a from public.users where username = 'yd_a';
  select id into b from public.users where username = 'yd_b';
  select id into c from public.users where username = 'yd_c';
  select id into d from public.users where username = 'yd_d';
  select id into f from public.users where username = 'yd_f';
  select id into g from public.users where username = 'yd_g';

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Yedek Maçı', 'Test Saha', now() + interval '2 days', 14, 2, 0) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Yakın Maç', 'Test Saha', now() + interval '2 days', 14, 1, 0) returning id into ev_yakin;
  -- Deniz kadro dolmadan başvurur, organizatör henüz onaylamaz
  perform pg_temp.ol(d);
  insert into public.applications (event_id, applicant_id, message) values (ev, d, 'gelirim');
  perform pg_temp.yonetici();
  insert into public.participants (event_id, user_id) values (ev, a), (ev, b), (ev_yakin, a);
  if (select status from public.events where id = ev) <> 'doldu' then raise exception 'hazırlık: maç doldu olmadı'; end if;
  perform pg_temp.ol(c); insert into public.waitlist (event_id, user_id) values (ev, c);
  perform pg_temp.ol(f); insert into public.waitlist (event_id, user_id) values (ev, f);
  perform pg_temp.ol(g); insert into public.waitlist (event_id, user_id) values (ev_yakin, g);
  perform pg_temp.yonetici();
  update public.waitlist set created_at = now() - interval '10 minutes' where user_id = c;   -- Cem ilk sırada
  delete from public.notifications where user_id in (org, a, b, c, d, f, g);

  -- 1) kadrodan biri ayrılınca yedek 1'e tek teklif
  perform pg_temp.ol(b);
  perform public.leave_event(ev);
  perform pg_temp.yonetici();
  select * into v_app from public.applications where event_id = ev and applicant_id = c;
  if v_app is null or not v_app.from_waitlist or v_app.status <> 'beklemede' or not v_app.organizer_approved
     or v_app.applicant_approved or v_app.invited_by is distinct from org then
    raise exception 'yedek 1 teklifi açılmadı / yanlış: %', row_to_json(v_app);
  end if;
  if v_app.offer_expires_at > now() + interval '2 hours' + interval '1 second' or v_app.offer_expires_at < now() + interval '1 hour 59 minutes' then
    raise exception 'teklif süresi 2 saat değil: %', v_app.offer_expires_at;
  end if;
  if exists (select 1 from public.waitlist where event_id = ev and user_id = c) then raise exception 'Cem yedek listesinde kaldı'; end if;
  if not exists (select 1 from public.waitlist where event_id = ev and user_id = f) then raise exception 'Ferhat listeden düştü'; end if;
  if exists (select 1 from public.applications where event_id = ev and applicant_id = f) then raise exception 'ikinci yedeğe de teklif gitti'; end if;
  if (select count(*) from public.notifications where user_id = c and type = 'yedek' and data->>'eventId' = ev::text) <> 1 then
    raise exception 'yedeğe tek yedek bildirimi gitmedi';
  end if;
  if exists (select 1 from public.notifications where user_id = c and type = 'davet') then raise exception 'yedeğe davet metni gitti'; end if;
  if exists (select 1 from public.notifications where user_id = org and type = 'basvuru') then raise exception 'organizatöre yeni başvuru bildirimi gitti'; end if;
  if not exists (select 1 from public.messages where conversation_id = v_app.conversation_id and content like 'Yedek listesinden yer açıldı%') then
    raise exception 'teklif sohbetine sistem mesajı düşmedi';
  end if;
  if (select status || ' ' || filled_count from public.events where id = ev) <> 'doldu 1' then
    raise exception 'yer ayrıldı ama maç durumu yanlış: %', (select status || ' ' || filled_count from public.events where id = ev);
  end if;
  perform pg_temp.gec('kadrodan ayrılma → yedek 1''e tek teklif (2 sa), bildirim + sohbet; yer ayrıldığı için maç ''doldu'' kalır');

  -- 2) ayrılmış yeri normal başvuru alamaz
  perform pg_temp.ol(org);
  v_s := pg_temp.hata_ne(format('update public.applications set organizer_approved = true where event_id = %L and applicant_id = %L', ev, d));
  if v_s is distinct from 'kadro_dolu' then raise exception 'ayrılmış yer başkasına verildi: %', v_s; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('teklif süresince ayrılmış yer başka başvuruya verilemez (kadro_dolu)');

  -- 3) yedek teklifi kabul eder → kadroda
  perform pg_temp.ol(c);
  update public.applications set applicant_approved = true where id = v_app.id;
  perform pg_temp.yonetici();
  if (select status from public.applications where id = v_app.id) <> 'onaylandi' or not public.katilimci_mi(ev, c) then
    raise exception 'teklif kabulü kadroya almadı';
  end if;
  if (select status || ' ' || filled_count from public.events where id = ev) <> 'doldu 2' then raise exception 'kabul sonrası maç 2/2 doldu değil'; end if;
  perform pg_temp.gec('yedek teklifi kabul eder → kadroya girer, maç 2/2 doldu');

  -- 4) süre dolunca sıradakine geçer
  perform pg_temp.ol(a);
  perform public.leave_event(ev);
  perform pg_temp.yonetici();
  select * into v_app from public.applications where event_id = ev and applicant_id = f;
  if v_app is null or not v_app.from_waitlist then raise exception 'Ferhat''a teklif gitmedi'; end if;
  -- Ali'yi yeniden sıraya koy: Ferhat'ın süresi dolunca teklif Ali'ye geçmeli
  update public.events set status = 'doldu' where id = ev;
  insert into public.waitlist (event_id, user_id) values (ev, a);
  update public.applications set offer_expires_at = now() - interval '1 minute' where id = v_app.id;
  -- süresi geçen teklif kabul edilemez
  perform pg_temp.ol(f);
  v_s := pg_temp.hata_ne(format('update public.applications set applicant_approved = true where id = %L', v_app.id));
  if v_s is distinct from 'TEKLIF_SURESI_DOLDU' then raise exception 'süresi geçen teklif kabul edildi: %', v_s; end if;
  perform pg_temp.yonetici();
  v_n := public.yedek_teklif_suresi_doldu();
  if v_n <> 1 then raise exception 'süre dolumu % teklif işledi (1 beklenirdi)', v_n; end if;
  if (select status from public.applications where id = v_app.id) <> 'iptal' then raise exception 'süresi dolan teklif iptal olmadı'; end if;
  if not exists (select 1 from public.notifications where user_id = f and type = 'yedek' and title like '%süresi doldu%') then
    raise exception 'süresi dolana haber gitmedi';
  end if;
  if not exists (select 1 from public.applications where event_id = ev and applicant_id = a and from_waitlist and status = 'beklemede') then
    raise exception 'süre dolunca sıradakine (Ali) geçmedi';
  end if;
  if public.yedek_teklif_suresi_doldu() <> 0 then raise exception 'ikinci çalıştırma yeniden işledi'; end if;
  perform pg_temp.gec('süresi dolan teklif kabul edilemez; cron iptal eder, haber verir, sıradakine geçer (bir kez)');

  -- 5) teklif reddedilince liste boşsa maç yeniden açılır
  perform pg_temp.ol(a);
  update public.applications set status = 'reddedildi' where event_id = ev and applicant_id = a;
  perform pg_temp.yonetici();
  if (select status || ' ' || filled_count from public.events where id = ev) <> 'acik 1' then
    raise exception 'ret sonrası maç açılmadı: %', (select status || ' ' || filled_count from public.events where id = ev);
  end if;
  perform pg_temp.gec('teklif reddedilip yedek kalmayınca maç ''acik'' olur');

  -- 6) ayrılan oyuncu yeniden başvurabilir (eski 'iptal' satırı engel olmaz)
  perform pg_temp.ol(b);
  v_s := pg_temp.hata_ne(format('insert into public.applications (event_id, applicant_id) values (%L, %L)', ev, b));
  if v_s is not null then raise exception 'ayrılan yeniden başvuramadı: %', v_s; end if;
  perform pg_temp.yonetici();
  if (select count(*) from public.applications where event_id = ev and applicant_id = b) <> 1 then raise exception 'eski satır silinmedi'; end if;
  perform pg_temp.gec('ayrılan oyuncu aynı maça yeniden başvurabilir');

  -- 7) withdraw_application
  perform pg_temp.ol(g);
  v_s := pg_temp.hata_ne(format('select public.withdraw_application(%L)', ev));
  if v_s is distinct from 'BASVURU_YOK' then raise exception 'başvurusu olmayan geri çekti: %', v_s; end if;
  perform pg_temp.ol(null);
  v_s := pg_temp.hata_ne(format('select public.withdraw_application(%L)', ev));
  if v_s is distinct from 'YETKI_YOK' then raise exception 'oturumsuz geri çekme: %', v_s; end if;
  perform pg_temp.ol(c);
  v_s := pg_temp.hata_ne(format('select public.withdraw_application(%L)', ev));
  if v_s is distinct from 'DURUM_UYGUN_DEGIL' then raise exception 'kadrodaki geri çekti: %', v_s; end if;
  perform pg_temp.ol(b);
  perform public.withdraw_application(ev);
  perform pg_temp.yonetici();
  if (select status from public.applications where event_id = ev and applicant_id = b) <> 'iptal' then raise exception 'geri çekme iptal yazmadı'; end if;
  if not exists (select 1 from public.messages m join public.applications ap on ap.conversation_id = m.conversation_id
                  where ap.event_id = ev and ap.applicant_id = b and m.content like '%başvurusunu geri çekti') then
    raise exception 'geri çekme sohbete yazılmadı';
  end if;
  perform pg_temp.ol(b);
  insert into public.applications (event_id, applicant_id) values (ev, b);
  perform pg_temp.yonetici();
  if has_function_privilege('anon', 'public.withdraw_application(uuid)', 'EXECUTE') then raise exception 'anon withdraw çağırabiliyor'; end if;
  perform pg_temp.gec('withdraw_application: yalnız kendi bekleyen başvurusu; BASVURU_YOK / YETKI_YOK / DURUM_UYGUN_DEGIL; sonra yeniden başvurulur');

  -- 8) account_deletion_summary
  perform pg_temp.ol(org);
  select * into v_r from public.account_deletion_summary();
  if v_r.organized_upcoming <> 2 or v_r.joined_upcoming <> 0 then raise exception 'organizatör özeti yanlış: %', row_to_json(v_r); end if;
  perform pg_temp.ol(c);
  select * into v_r from public.account_deletion_summary();
  if v_r.organized_upcoming <> 0 or v_r.joined_upcoming <> 1 then raise exception 'oyuncu özeti yanlış: %', row_to_json(v_r); end if;
  perform pg_temp.ol(null);
  v_s := pg_temp.hata_ne('select * from public.account_deletion_summary()');
  if v_s is distinct from 'YETKI_YOK' then raise exception 'oturumsuz özet: %', v_s; end if;
  perform pg_temp.yonetici();
  if has_function_privilege('anon', 'public.account_deletion_summary()', 'EXECUTE') then raise exception 'anon özet çağırabiliyor'; end if;
  perform pg_temp.gec('account_deletion_summary: düzenlediği ve katıldığı yaklaşan maçlar; oturumsuz YETKI_YOK');

  -- 9) maça 40 dk'dan az kaldıysa teklif açılmaz; istemci terfi/süre fonksiyonlarını çağıramaz
  update public.events set event_date = now() + interval '30 minutes' where id = ev_yakin;
  perform pg_temp.ol(a);
  perform public.leave_event(ev_yakin);
  perform pg_temp.yonetici();
  if exists (select 1 from public.applications where event_id = ev_yakin and applicant_id = g) then raise exception 'maça 30 dk kala teklif açıldı'; end if;
  if not exists (select 1 from public.waitlist where event_id = ev_yakin and user_id = g) then raise exception 'yakın maçta yedek listeden düştü'; end if;
  if has_function_privilege('authenticated', 'public.yedek_terfi(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.yedek_teklif_suresi_doldu()', 'EXECUTE') then
    raise exception 'istemci terfi / süre fonksiyonunu çağırabiliyor';
  end if;
  perform pg_temp.gec('maça 40 dk''dan az kaldıysa teklif açılmaz; terfi fonksiyonları istemciye kapalı');

  -- 10) kısmi ayrılmış yer: kalan gerçek boş yer dolunca maç 'doldu' olur (hızlı katılım / davet yolu)
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Kısmi Maç', 'Test Saha', now() + interval '2 days', 14, 3, 0) returning id into ev;
  perform pg_temp.yonetici();
  insert into public.participants (event_id, user_id) values (ev, a), (ev, b), (ev, d);
  insert into public.waitlist (event_id, user_id) values (ev, g);
  perform pg_temp.ol(a); perform public.leave_event(ev);
  perform pg_temp.ol(b); perform public.leave_event(ev);
  perform pg_temp.yonetici();
  if (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev) <> 'acik 1 1' then
    raise exception 'kısmi: beklenen acik 1 1, gelen %', (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev);
  end if;
  insert into public.participants (event_id, user_id) values (ev, c);
  if (select status from public.events where id = ev) <> 'doldu' then raise exception 'son gerçek yer dolunca maç doldu olmadı'; end if;
  perform pg_temp.gec('kısmi ayrılmış yerde son gerçek boş yer dolunca maç ''doldu'' olur, teklif yeri korunur');

  -- 11) kabul edilen teklif çift sayılmaz: 3 yer, 1 kadro + 1 teklif → kabul → 2/3 'acik' (Codex bulgusu, PR #47)
  perform pg_temp.yonetici();
  delete from public.participants where event_id = ev and user_id = c;   -- yine 1 kadro (Deniz) + 1 teklif (Gökhan)
  if (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev) <> 'acik 1 1' then
    raise exception 'kabul hazırlığı: %', (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev);
  end if;
  perform pg_temp.ol(g);
  update public.applications set applicant_approved = true where event_id = ev and applicant_id = g;
  perform pg_temp.yonetici();
  if (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev) <> 'acik 2 0' then
    raise exception 'kabul sonrası beklenen acik 2 0, gelen %', (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev);
  end if;
  perform pg_temp.ol(f);
  v_s := pg_temp.hata_ne(format('insert into public.applications (event_id, applicant_id) values (%L, %L)', ev, f));
  if v_s is not null then raise exception 'kabul sonrası boş yere başvuru reddedildi: %', v_s; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('kabul edilen teklif çift sayılmaz: 1 kadro + 1 teklif → kabul → 2/3 açık, yeni başvuru kabul edilir');

  -- 12) organizatör eksiği artırınca yedekteki kişiye teklif gider; ayrılmış yer varken durum 'doldu' kalır
  perform pg_temp.yonetici();
  update public.applications set organizer_approved = true where event_id = ev and applicant_id = f;   -- 3/3 doldu
  if (select status || ' ' || filled_count from public.events where id = ev) <> 'doldu 3' then raise exception 'artış hazırlığı'; end if;
  insert into public.waitlist (event_id, user_id) values (ev, c);
  perform pg_temp.ol(org);
  update public.events set needed_count = 4 where id = ev;
  perform pg_temp.yonetici();
  if not exists (select 1 from public.applications where event_id = ev and applicant_id = c and from_waitlist and status = 'beklemede') then
    raise exception 'eksik artınca yedeğe teklif gitmedi';
  end if;
  if (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev) <> 'doldu 3 1' then
    raise exception 'artış sonrası beklenen doldu 3 1, gelen %', (select status || ' ' || filled_count || ' ' || public.yedek_teklif_sayisi(id) from public.events where id = ev);
  end if;
  perform pg_temp.gec('eksik artınca yedeğe teklif açılır; ayrılmış yerle maç ''doldu'' kalır');
end $testler$;

\echo '━━━ yedek listesi testleri geçti ━━━'
