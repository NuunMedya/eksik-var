-- ============================================================================
-- EKSİK VAR · Gerçek hesap silme testleri (yerel) — setup → … → hesap-silme-gercek.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- Edge Function delete-account'ın veritabanı tarafı: delete_own_account() (kullanıcı JWT'siyle) → auth.users silme
-- (auth.admin.deleteUser yerine burada doğrudan delete). Kova dosyaları test/delete_account.mjs'de.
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
  ali uuid; berk uuid; cem uuid; yeni uuid;
  ev_gecmis uuid; ev_gelecek uuid; konu bigint; post_ali uuid; post_berk uuid; v_int int; v_ok boolean;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329993001', '{"full_name":"Ali Ayrılan","username":"hs_ali","city_id":"6"}'),
    ('+905329993002', '{"full_name":"Berk Rakip","username":"hs_berk","city_id":"6"}'),
    ('+905329993003', '{"full_name":"Cem Boş","username":"hs_cem","city_id":"6"}');
  select id into ali  from public.users where username = 'hs_ali';
  select id into berk from public.users where username = 'hs_berk';
  select id into cem  from public.users where username = 'hs_cem';

  -- Kurgu (tetikleyiciler kapalı: geçmiş maç, puan, gönderi, mesaj doğrudan yazılır)
  set local session_replication_role = replica;
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person, status)
  values (berk, 'Geçen Salı', 1, now() - interval '10 day', 6, 10, 2, 0, 'tamamlandi') returning id into ev_gecmis;
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (ali, 'Ali''nin Maçı', 1, now() + interval '3 day', 6, 10, 2, 0) returning id into ev_gelecek;
  insert into public.participants (event_id, user_id, attendance) values (ev_gecmis, ali, 'katildi'), (ev_gecmis, berk, 'katildi'),
                                                                        (ev_gelecek, berk, 'bekleniyor');
  insert into public.ratings (event_id, rater_id, rated_id, score, comment) values
    (ev_gecmis, ali, berk, 4, 'Ali''nin yorumu'), (ev_gecmis, berk, ali, 5, 'Berk''in yorumu');
  insert into public.posts (user_id, city_id, caption, image_url) values (ali, 6, 'Ali gönderisi', 'https://x/posts/' || ali || '/1.jpg') returning id into post_ali;
  insert into public.posts (user_id, city_id, caption) values (berk, 6, 'Berk gönderisi') returning id into post_berk;
  insert into public.post_comments (post_id, user_id, body) values (post_berk, ali, 'Ali''den yorum'), (post_ali, berk, 'Berk''ten yorum');
  insert into public.post_likes (post_id, user_id) values (post_berk, ali);
  insert into public.conversations (type, created_by) values ('birebir', berk) returning id into konu;
  insert into public.messages (conversation_id, sender_id, type, content) values
    (konu, ali, 'metin', 'Ali''nin mesajı'), (konu, berk, 'metin', 'Berk''in mesajı'), (konu, null, 'sistem', 'Sohbet açıldı');
  insert into public.notifications (user_id, type, title) values (ali, 'mesaj', 'Ali''ye bildirim');
  set local session_replication_role = origin;

  -- 1) İçerik yardımcısı istemciden çağrılamaz
  if has_function_privilege('authenticated', 'public._hesap_icerik_sil(uuid)', 'execute')
     or has_function_privilege('anon', 'public._hesap_icerik_sil(uuid)', 'execute') then
    raise exception '_hesap_icerik_sil istemciye açık';
  end if;
  v_ok := false;
  begin
    perform pg_temp.ol(berk);
    perform public._hesap_icerik_sil(ali);
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.yonetici();
  if not v_ok then raise exception 'başkası Ali''nin içeriğini silebildi'; end if;
  perform pg_temp.gec('_hesap_icerik_sil: authenticated ve anon EXECUTE yok');

  -- 2) Oturumsuz çağrı hiçbir şey yapmaz
  v_ok := false;
  begin
    execute 'set local role authenticated'; perform set_config('app.uid', '', true);
    perform public.delete_own_account();
  exception when others then v_ok := true;
  end;
  perform pg_temp.yonetici();
  if not v_ok then raise exception 'oturumsuz delete_own_account hata vermedi'; end if;
  perform pg_temp.gec('delete_own_account: oturum yoksa yetki_yok');

  -- 3) Ali hesabını siler (Edge Function'ın ilk adımı: kullanıcının JWT'siyle RPC)
  perform pg_temp.ol(ali);
  perform public.delete_own_account();
  perform pg_temp.yonetici();
  if exists (select 1 from public.posts where user_id = ali) then raise exception 'gönderi kaldı'; end if;
  if exists (select 1 from public.post_comments where user_id = ali) then raise exception 'Ali''nin yorumu kaldı'; end if;
  if exists (select 1 from public.post_comments where post_id = post_ali) then raise exception 'Ali''nin gönderisindeki yorumlar kaldı'; end if;
  if exists (select 1 from public.post_likes where user_id = ali) then raise exception 'beğeni kaldı'; end if;
  if not exists (select 1 from public.posts where id = post_berk) then raise exception 'Berk''in gönderisi silindi'; end if;
  perform pg_temp.gec('gönderi, yorum ve beğeniler silinir; başkasının gönderisi kalır');

  if exists (select 1 from public.messages where sender_id = ali) then raise exception 'Ali''nin mesajı kaldı'; end if;
  select count(*) into v_int from public.messages where conversation_id = konu;
  if v_int <> 2 then raise exception 'karşı tarafın mesajı ya da sistem mesajı silindi (% kaldı)', v_int; end if;
  if exists (select 1 from public.notifications where user_id = ali) then raise exception 'bildirim kaldı'; end if;
  perform pg_temp.gec('mesajlar ve bildirimler silinir; karşı tarafın mesajı kalır');

  if (select comment from public.ratings where rater_id = ali) is not null then raise exception 'puan yorumu kaldı'; end if;
  if (select score from public.ratings where rater_id = ali) <> 4 then raise exception 'verilen puan değişti'; end if;
  if (select comment from public.ratings where rater_id = berk and rated_id = ali) is distinct from 'Berk''in yorumu' then
    raise exception 'Berk''in yorumu değişti';
  end if;
  perform pg_temp.gec('verilen puanın yorumu boşalır, puanın kendisi ve başkasının yorumu kalır');

  if (select status from public.users where id = ali) <> 'kapali' or (select full_name from public.users where id = ali) <> 'Ayrılan üye' then
    raise exception 'profil anonimleşmedi';
  end if;
  if (select status from public.events where id = ev_gelecek) <> 'iptal' then raise exception 'yaklaşan maç iptal olmadı'; end if;
  perform pg_temp.gec('profil anonim, yaklaşan maç iptal (iptal-bildirim davranışı korunur)');

  -- 4) auth kullanıcısı silinir (Edge Function'ın son adımı: auth.admin.deleteUser)
  if exists (select 1 from pg_constraint where conrelid = 'public.users'::regclass and confrelid = 'auth.users'::regclass) then
    raise exception 'public.users → auth.users FK''si duruyor';
  end if;
  delete from auth.users where id = ali;
  if exists (select 1 from auth.users where id = ali) then raise exception 'auth kaydı silinmedi'; end if;
  if (select status from public.users where id = ali) is distinct from 'kapali' then raise exception 'anonim profil gitti'; end if;
  if not exists (select 1 from public.participants where event_id = ev_gecmis and user_id = berk)
     or not exists (select 1 from public.participants where event_id = ev_gecmis and user_id = ali)
     or not exists (select 1 from public.ratings where rater_id = berk and rated_id = ali) then
    raise exception 'geçmiş maç kadrosu ya da puan kaydı kayboldu';
  end if;
  perform pg_temp.gec('auth.users silinir (count = 0); geçmiş kadro ve puanlar anonim profille kalır');

  -- 5) Aynı numarayla geri dönüş → yeni, aktif profil
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329993001', '{"full_name":"Ali Döndü","username":"hs_ali2","city_id":"6"}') returning id into yeni;
  if yeni = ali then raise exception 'eski kimlik geri geldi'; end if;
  if (select status from public.users where id = yeni) is distinct from 'aktif' then raise exception 'yeni profil aktif değil'; end if;
  if not public.aktif_mi(yeni) then raise exception 'yeni profil yazamıyor'; end if;
  perform pg_temp.gec('aynı numarayla OTP → yeni, aktif profil');

  -- 6) Eski davranış: kapalı olmayan bir hesabın auth kaydı silinirse profil de gider
  delete from auth.users where id = cem;
  if exists (select 1 from public.users where id = cem) then raise exception 'aktif hesabın profili kaldı'; end if;
  perform pg_temp.gec('aktif hesabın auth kaydı silinince profil de silinir (eski cascade davranışı)');

  -- 7) Yeniden çağrı (Edge Function tekrar denemesi) hatasız
  perform pg_temp.ol(berk);
  perform public.delete_own_account();
  perform public.delete_own_account();
  perform pg_temp.yonetici();
  perform pg_temp.gec('delete_own_account iki kez üst üste hatasız (tekrar dene güvenli)');

  raise notice '';
  raise notice '━━━ % hesap silme testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
