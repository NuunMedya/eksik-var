-- ============================================================================
-- EKSİK VAR · Uygulamasız "Varım" testleri (yerel) — setup → web-varim.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ w% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.anonim() returns void language plpgsql as $$
begin execute 'set local role anon'; perform set_config('app.uid', '', true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
create function pg_temp.hata_bekle(q text, parca text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'BEKLENEN_HATA_YOK: %', q;
exception when others then
  if sqlerrm like 'BEKLENEN_HATA_YOK%' then raise; end if;
  if position(parca in sqlerrm) = 0 and sqlstate <> '42501' then raise exception 'yanlış hata (%): % — beklenen: %', sqlstate, sqlerrm, parca; end if;
end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.anonim(), pg_temp.yonetici(), pg_temp.hata_bekle(text, text) to public;

do $testler$
declare org uuid; diger uuid; ev uuid; ev_rakip uuid; r jsonb; n int; wid uuid; g uuid; yeni uuid;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329985001', '{"full_name":"Orhan Organizatör","username":"wv_org","city_id":"6"}'),
    ('905329985002',  '{"full_name":"Deniz Diğer","username":"wv_dig","city_id":"6"}');
  select id into org from public.users where username = 'wv_org';
  select id into diger from public.users where username = 'wv_dig';
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, skill_level, kind)
  values (org, 1, 6, 'Web Varım Testi', 'Saha', now() + interval '2 days', 14, 2, 150, 'farketmez', 'oyuncu') returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, skill_level, kind)
  values (org, 1, 6, 'Rakip', 'Saha', now() + interval '2 days', 7, 1, 0, 'farketmez', 'rakip') returning id into ev_rakip;

  -- 1) giriş yapmamış kişi başvurur; numara biçimleri normalleşir
  perform pg_temp.anonim();
  r := public.web_varim_gonder(ev, '  Ali   Veli ', '0532 111 22 33', 'kaleci');
  if r->>'durum' <> 'gonderildi' or (r->>'uygulamada')::boolean then raise exception 'ilk başvuru: %', r; end if;
  r := public.web_varim_gonder(ev, 'Ali Veli', '+90 532 111 22 33');
  if r->>'durum' <> 'zaten' then raise exception 'aynı numara ikinci kez: %', r; end if;
  perform pg_temp.gec('anonim başvuru gider, aynı numara ikinci kez yazılmaz');

  perform pg_temp.hata_bekle(format('select public.web_varim_gonder(%L, %L, %L)', ev, 'A', '05321112233'), 'Adını yaz');
  perform pg_temp.hata_bekle(format('select public.web_varim_gonder(%L, %L, %L)', ev, 'Ayşe', '0212 555 66 77'), 'Telefon');
  perform pg_temp.hata_bekle(format('select public.web_varim_gonder(%L, %L, %L)', ev_rakip, 'Ayşe', '05321112299'), 'katılıma açık değil');
  perform pg_temp.hata_bekle(format('select public.web_varim_gonder(%L, %L, %L)', gen_random_uuid(), 'Ayşe', '05321112299'), 'bulunamadı');
  perform pg_temp.gec('geçersiz ad / sabit hat / rakip ilanı / olmayan ilan reddedilir');

  -- 2) tabloya doğrudan erişim yok; liste yalnız organizatöre
  perform pg_temp.hata_bekle('select * from public.web_varim', 'permission');
  perform pg_temp.hata_bekle(format('select * from public.web_varim_listesi(%L)', ev), 'permission');
  perform pg_temp.ol(diger);
  perform pg_temp.hata_bekle('select * from public.web_varim', 'permission');
  select count(*) into n from public.web_varim_listesi(ev);
  if n <> 0 then raise exception 'başkası listeyi gördü: %', n; end if;
  perform pg_temp.ol(org);
  select count(*) into n from public.web_varim_listesi(ev) where tel = '+905321112233' and ad = 'Ali Veli' and mevki = 'kaleci';
  if n <> 1 then raise exception 'organizatör listeyi göremedi'; end if;
  perform pg_temp.gec('telefon yalnız organizatöre görünür; tabloya doğrudan erişim yok');

  perform pg_temp.yonetici();
  select count(*) into n from public.notifications where user_id = org and type = 'web_varim';
  if n <> 1 then raise exception 'organizatöre bildirim: %', n; end if;
  perform pg_temp.gec('organizatöre bildirim gider (tekrar başvuruda ikinci kez gitmez)');

  -- 3) uygulamada kayıtlı numara (auth telefonu "+" olmadan saklı) bağlanır; organizatör kendi ilanına başvuramaz
  perform pg_temp.anonim();
  r := public.web_varim_gonder(ev, 'Deniz', '0532 998 50 02');
  if not (r->>'uygulamada')::boolean then raise exception 'kayıtlı numara bağlanmadı: %', r; end if;
  perform pg_temp.hata_bekle(format('select public.web_varim_gonder(%L, %L, %L)', ev, 'Orhan', '05329985001'), 'Kendi ilanına');
  perform pg_temp.gec('kayıtlı numara hesaba bağlanır; organizatör kendine başvuramaz');

  -- 4) karar: başkası karar veremez; organizatör alınca misafir oluşur, ikinci "al" yeni misafir açmaz
  perform pg_temp.yonetici();
  select id into wid from public.web_varim where event_id = ev and tel = '+905321112233';
  perform pg_temp.ol(diger);
  perform pg_temp.hata_bekle(format('select public.web_varim_karar(%L, %L)', wid, 'al'), 'yetki_yok');
  perform pg_temp.ol(org);
  r := public.web_varim_karar(wid, 'al');
  g := (r->>'guestId')::uuid;
  r := public.web_varim_karar(wid, 'al');
  if (r->>'guestId')::uuid <> g then raise exception 'ikinci al yeni misafir açtı'; end if;
  perform pg_temp.yonetici();
  select count(*) into n from public.guests where event_id = ev and name = 'Ali Veli' and position = 'kaleci';
  if n <> 1 then raise exception 'misafir: %', n; end if;
  select count(*) into n from public.guest_records where event_id = ev and guest_id = g;
  if n <> 1 then raise exception 'misafir kaydı oluşmadı'; end if;
  perform pg_temp.gec('kadroya al: misafir + misafir kaydı, tekrar basınca çift kayıt yok');

  perform pg_temp.ol(org);
  select id into wid from public.web_varim_listesi(ev) where tel = '+905329985002';
  r := public.web_varim_karar(wid, 'reddet');
  perform pg_temp.yonetici();
  select count(*) into n from public.notifications where user_id = diger and type = 'web_varim_alindi';
  if n <> 0 then raise exception 'reddedilene "alındın" gitti'; end if;
  perform pg_temp.gec('reddet: misafir oluşmaz, bildirim gitmez');

  -- 5) aynı numarayla kayıt olunca bağlanır ve iki tarafa haber gider
  perform pg_temp.anonim();
  r := public.web_varim_gonder(ev, 'Yeni Gelen', '0533 777 66 55');
  perform pg_temp.yonetici();
  insert into auth.users (phone, raw_user_meta_data) values ('905337776655', '{"full_name":"Yeni Gelen","username":"wv_yeni","city_id":"6"}');
  select id into yeni from public.users where username = 'wv_yeni';
  select count(*) into n from public.web_varim where tel = '+905337776655' and user_id = yeni;
  if n <> 1 then raise exception 'kayıtta bağlanmadı'; end if;
  select count(*) into n from public.notifications where user_id = yeni and type = 'web_varim_bagli';
  if n <> 1 then raise exception 'yeni kullanıcıya haber: %', n; end if;
  select count(*) into n from public.notifications where user_id = org and type = 'web_varim' and title like '%uygulamaya katıldı';
  if n <> 1 then raise exception 'organizatöre katıldı haberi: %', n; end if;
  perform pg_temp.gec('aynı numarayla kayıt: hesap bağlanır, iki tarafa haber');

  -- 6) herkese açık sayı kişi bilgisi vermez; sınırlar
  perform pg_temp.anonim();
  if public.web_varim_sayisi(ev) <> 2 then raise exception 'sayı: %', public.web_varim_sayisi(ev); end if;   -- reddedilen sayılmaz
  perform pg_temp.gec('herkese açık sayı kişi bilgisi vermez, reddedilen sayılmaz');
end $testler$;

do $sinir$
declare org uuid; evs uuid[] := '{}'; e uuid; r jsonb; n int;
begin
  perform pg_temp.yonetici();
  for i in 1..6 loop
    insert into auth.users (phone, raw_user_meta_data) values ('+90532997100' || i, jsonb_build_object('full_name', 'Sınır Org ' || i, 'username', 'wv_s' || i, 'city_id', '6'));
    select id into org from public.users where username = 'wv_s' || i;
    insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, skill_level, kind)
    values (org, 1, 6, 'Sınır ' || i, 'Saha', now() + interval '3 days', 14, 2, 0, 'farketmez', 'oyuncu') returning id into e;
    evs := evs || e;
  end loop;
  perform pg_temp.anonim();
  for i in 1..5 loop r := public.web_varim_gonder(evs[i], 'Seri Başvuran', '0544 123 45 67'); end loop;
  perform pg_temp.hata_bekle(format('select public.web_varim_gonder(%L, %L, %L)', evs[6], 'Seri Başvuran', '05441234567'), 'çok fazla');
  perform pg_temp.gec('aynı numara günde en çok 5 ilana');
  -- eski maçın kayıtları temizlenir
  perform pg_temp.yonetici();
  update public.events set event_date = now() - interval '8 days' where id = evs[1];
  perform pg_temp.anonim();
  r := public.web_varim_gonder(evs[2], 'Başka Biri', '0545 000 11 22');
  perform pg_temp.yonetici();
  select count(*) into n from public.web_varim where event_id = evs[1];
  if n <> 0 then raise exception 'eski kayıt silinmedi'; end if;
  perform pg_temp.gec('maçtan 7 gün sonra kayıtlar silinir');
end $sinir$;
