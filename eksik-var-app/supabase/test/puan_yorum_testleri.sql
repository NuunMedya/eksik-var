-- ============================================================================
-- EKSİK VAR · Puan yorumu koruması testleri (yerel) — setup → admin_stub → icerik-sikayet → puan-yorum-koruma
-- Son bölüm 2. aşamayı (puan-yorum-anonim.sql) bu veritabanında uygular ve sütun kapatmayı sınar.
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ s% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

begin;
do $testler$
declare
  org uuid; kotu uuid; magdur uuid; iyi uuid; seyirci uuid; adm uuid; ev uuid;
  pst uuid; r_kotu bigint; r_iyi bigint; r_yildiz bigint; rid bigint; n int; ok boolean; v_text text;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329994001', '{"full_name":"Puan Org","username":"py_org","city_id":"6"}'),
    ('+905329994002', '{"full_name":"Kaba Kerem","username":"py_kotu","city_id":"6"}'),
    ('+905329994003', '{"full_name":"Mağdur Mert","username":"py_magdur","city_id":"6"}'),
    ('+905329994004', '{"full_name":"İyi İlke","username":"py_iyi","city_id":"6"}'),
    ('+905329994005', '{"full_name":"Seyirci Sena","username":"py_seyirci","city_id":"6"}'),
    ('+905329994006', '{"full_name":"Yönetici Yaşar","username":"py_adm","city_id":"6"}');
  select id into org from public.users where username = 'py_org';
  select id into kotu from public.users where username = 'py_kotu';
  select id into magdur from public.users where username = 'py_magdur';
  select id into iyi from public.users where username = 'py_iyi';
  select id into seyirci from public.users where username = 'py_seyirci';
  select id into adm from public.users where username = 'py_adm';
  insert into public.admins (user_id) values (adm);
  insert into public.posts (user_id, city_id, caption) values (iyi, 6, 'İlke gönderisi') returning id into pst;
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (org, 'Puan Maçı', 1, now() + interval '1 day', 6, 10, 3, 0) returning id into ev;
  insert into public.participants (event_id, user_id) values (ev, kotu), (ev, magdur), (ev, iyi);
  update public.events set event_date = now() - interval '3 hours', status = 'tamamlandi' where id = ev;

  perform pg_temp.ol(kotu);
  insert into public.ratings (event_id, rater_id, rated_id, score, comment) values (ev, kotu, magdur, 1, 'Hakaret içeren yorum');
  perform pg_temp.ol(iyi);
  insert into public.ratings (event_id, rater_id, rated_id, score, comment) values (ev, iyi, magdur, 5, 'Çok centilmen');
  perform pg_temp.ol(org);
  insert into public.ratings (event_id, rater_id, rated_id, score) values (ev, org, magdur, 2);
  perform pg_temp.yonetici();
  select id into r_kotu from public.ratings where rater_id = kotu;
  select id into r_iyi from public.ratings where rater_id = iyi;
  select id into r_yildiz from public.ratings where rater_id = org;

  -- 1) public_reviews: yalnız yorumlu satırlar; yalnız yıldız verenin kimliği dönmez
  perform pg_temp.ol(seyirci);
  select count(*) into n from public.public_reviews(magdur);
  if n <> 2 then raise exception 'profilde 2 yorum beklenirdi: %', n; end if;
  if exists (select 1 from public.public_reviews(magdur) where rater_id = org) then
    raise exception 'yalnız yıldız verenin kimliği public_reviews''ta döndü';
  end if;
  select rater_name into v_text from public.public_reviews(magdur) where id = r_kotu;
  if v_text is distinct from 'Kaba Kerem' then raise exception 'yorum adla görünmeli: %', v_text; end if;
  perform pg_temp.gec('public_reviews: yorum adla, yalnız yıldız anonim');

  -- 2) Puan yorumu şikayeti: şikayet edilen = puanı veren (istemci başkasını yazsa da); şikayet edene gizlenir
  perform pg_temp.ol(seyirci);
  insert into public.reports (reporter_id, reported_user_id, rating_id, reason) values (seyirci, iyi, r_kotu, 'hakaret');
  perform pg_temp.yonetici();
  select reported_user_id = kotu into ok from public.reports where reporter_id = seyirci and rating_id = r_kotu;
  if not coalesce(ok, false) then raise exception 'şikayet edilen kişi puanı veren olmalı'; end if;
  perform pg_temp.ol(seyirci);
  if exists (select 1 from public.public_reviews(magdur) where id = r_kotu) then raise exception 'şikayet eden yorumu hâlâ görüyor (RPC)'; end if;
  select count(*) into n from public.ratings where id = r_kotu;
  if n <> 0 then raise exception 'şikayet eden yorumu hâlâ görüyor (tablo)'; end if;
  perform pg_temp.ol(iyi);
  if not exists (select 1 from public.public_reviews(magdur) where id = r_kotu) then raise exception 'başkası yorumu görmeli'; end if;
  perform pg_temp.gec('reports.rating_id: şikayet edilen puanı veren, yorum yalnız şikayet edene gizlenir');

  -- 3) Aynı yorum ikinci kez şikayet edilemez; yorumsuz puan şikayet edilemez; iki hedef birden geçersiz
  perform pg_temp.ol(seyirci);
  begin
    insert into public.reports (reporter_id, reported_user_id, rating_id, reason) values (seyirci, kotu, r_kotu, 'hakaret');
    raise exception 'ikinci şikayet kabul edildi';
  exception when others then if sqlerrm <> 'zaten_sikayet_icerik' then raise; end if;
  end;
  begin
    insert into public.reports (reporter_id, reported_user_id, rating_id, reason) values (seyirci, org, r_yildiz, 'diger');
    raise exception 'yorumsuz puan şikayet edildi';
  exception when others then if sqlerrm <> 'bulunamadi' then raise; end if;
  end;
  begin
    insert into public.reports (reporter_id, reported_user_id, rating_id, post_id, reason)
    values (seyirci, iyi, r_iyi, pst, 'diger');
    raise exception 'iki hedefli şikayet kabul edildi';
  exception when others then if sqlerrm <> 'gecersiz' then raise; end if;
  end;
  perform pg_temp.ol(kotu);
  begin
    insert into public.reports (reporter_id, reported_user_id, rating_id, reason) values (kotu, magdur, r_kotu, 'diger');
    raise exception 'kendi yorumu şikayet edildi';
  exception when others then if sqlerrm <> 'gecersiz' and sqlerrm not like '%check%' then raise; end if;
  end;
  perform pg_temp.gec('aynı yorum bir kez; yorumsuz puan ve kendi yorumu şikayet edilemez');

  -- 4) Mağdur yazanı engeller → yorum herkesin gördüğü profilde de kaybolur; yazan kendi verdiğini görür
  perform pg_temp.ol(magdur);
  insert into public.blocks (blocker_id, blocked_id) values (magdur, kotu);
  perform pg_temp.ol(iyi);
  if exists (select 1 from public.public_reviews(magdur) where id = r_kotu) then
    raise exception 'profil sahibinin engellediği kişinin yorumu başkasına görünüyor';
  end if;
  perform pg_temp.ol(magdur);
  select count(*) into n from public.ratings where id = r_kotu;
  if n <> 0 then raise exception 'engelleyen, engellediğinin puanını tablodan görüyor'; end if;
  perform pg_temp.ol(kotu);
  select count(*) into n from public.ratings where rater_id = kotu;
  if n <> 1 then raise exception 'kendi verdiği puan her zaman görünmeli'; end if;
  perform pg_temp.gec('engel: yorum profilde kimseye dönmez, yazan kendi puanını görür');

  -- 5) Puan ortalaması engel/şikayetten etkilenmez (security definer tetikleyici)
  perform pg_temp.yonetici();
  if (select rating_count from public.users where id = magdur) <> 3 then raise exception 'puan sayısı değişti'; end if;
  perform pg_temp.gec('ortalama ve puan sayısı süzgeçten etkilenmez');

  -- 6) my_rated_event_ids yalnız kendi puanladığı maçları verir
  perform pg_temp.ol(iyi);
  select count(*) into n from public.my_rated_event_ids() x where x = ev;
  if n <> 1 then raise exception 'my_rated_event_ids kendi maçını vermedi'; end if;
  perform pg_temp.ol(seyirci);
  select count(*) into n from public.my_rated_event_ids();
  if n <> 0 then raise exception 'my_rated_event_ids başkasının maçını verdi'; end if;
  perform pg_temp.gec('my_rated_event_ids yalnız kendi puanladığı maçlar');

  -- 7) Yönetici önizleme görür, yorumu kaldırır (comment null, yıldız kalır); sıradan kullanıcı çağıramaz
  perform pg_temp.ol(seyirci);
  begin
    perform * from public.admin_puan_sikayetleri();
    raise exception 'sıradan kullanıcı puan şikayetlerini okudu';
  exception when others then if sqlerrm <> 'yetki_yok' then raise; end if;
  end;
  perform pg_temp.ol(adm);
  select report_id, comment into rid, v_text from public.admin_puan_sikayetleri() where rating_id = r_kotu;
  if v_text is distinct from 'Hakaret içeren yorum' then raise exception 'yönetici önizlemeyi görmeli: %', v_text; end if;
  perform public.admin_icerik_kaldir(rid);
  perform pg_temp.yonetici();
  select comment is null and score = 1 into ok from public.ratings where id = r_kotu;
  if not coalesce(ok, false) then raise exception 'kaldırma yorumu boşaltmalı, yıldızı korumalı'; end if;
  if (select status from public.reports where id = rid) <> 'incelendi' then raise exception 'şikayet incelendi olmalı'; end if;
  perform pg_temp.gec('admin_icerik_kaldir puan yorumunu boşaltır, yıldız kalır; önizleme yalnız yönetici');

  -- 8) anon RPC'leri çağıramaz
  execute 'set local role anon';
  begin
    perform * from public.public_reviews(magdur);
    raise exception 'anon public_reviews çağırdı';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('anon public_reviews çağıramaz');
end $testler$;
commit;

-- ==== 2. aşama: sütun okuması kapanır ====
\ir ../puan-yorum-anonim.sql
\ir ../puan-yorum-anonim.sql
begin;
do $asama2$
declare iyi uuid; magdur uuid; seyirci uuid; ev2 uuid; n int;
begin
  select id into iyi from public.users where username = 'py_iyi';
  select id into magdur from public.users where username = 'py_magdur';
  select id into seyirci from public.users where username = 'py_seyirci';
  perform pg_temp.ol(seyirci);
  begin
    perform rater_id from public.ratings where rated_id = magdur;
    raise exception 'rater_id 2. aşamada hâlâ okunuyor';
  exception when insufficient_privilege then null;
  end;
  begin
    perform comment from public.ratings where rated_id = magdur;
    raise exception 'comment 2. aşamada hâlâ okunuyor';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.ratings where rated_id = magdur;   -- skor sütunları okunur
  if n < 1 then raise exception 'skor satırları okunamıyor'; end if;
  select count(*) into n from public.public_reviews(magdur);
  if n <> 1 then raise exception '2. aşamada profil yorumu (İyi İlke) dönmeli: %', n; end if;
  perform pg_temp.ol(iyi);
  select count(*) into n from public.my_rated_event_ids();
  if n <> 1 then raise exception '2. aşamada my_rated_event_ids çalışmalı'; end if;
  -- yeni puan eklemek (istemcinin insert'i, RETURNING yok) 2. aşamada da çalışır
  perform pg_temp.yonetici();
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (seyirci, 'Puan Maçı 2', 1, now() + interval '1 day', 6, 10, 2, 0) returning id into ev2;
  insert into public.participants (event_id, user_id) values (ev2, iyi), (ev2, magdur);
  update public.events set event_date = now() - interval '3 hours', status = 'tamamlandi' where id = ev2;
  perform pg_temp.ol(iyi);
  insert into public.ratings (event_id, rater_id, rated_id, score, comment) values (ev2, iyi, magdur, 4, 'Yine iyiydi');
  select count(*) into n from public.my_rated_event_ids();
  if n <> 2 then raise exception '2. aşamada yeni puan eklenemedi'; end if;
  perform pg_temp.yonetici();
  raise notice '✓ s% 2. aşama: rater_id/comment kapalı; skor, public_reviews ve my_rated_event_ids çalışır',
    lpad(nextval('pg_temp.testno')::text, 2, '0');
  raise notice '━━━ % puan yorumu testi geçti ━━━', currval('pg_temp.testno');
end $asama2$;
commit;
