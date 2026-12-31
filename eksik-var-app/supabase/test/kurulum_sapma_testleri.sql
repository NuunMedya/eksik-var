-- ============================================================================
-- EKSİK VAR · Kurulum sapması testleri (yerel) — tüm göçler → setup.sql YENİDEN → bu dosya
-- setup.sql yeniden çalıştığında güven puanı tetikleyicisi, sütun izinleri ve kisa_ad geri dönmemeli.
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ k% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  org uuid; oyn uuid; ev uuid; evs uuid[] := '{}'; i int; u record; v_ok boolean; v_text text;
  att text[] := array['gelmedi','katildi','katildi'];
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329992001', '{"full_name":"Sapma Org","username":"sapma_org","city_id":"6"}'),
    ('+905329992002', '{"full_name":"Sapma Oyuncu","username":"sapma_oyn","city_id":"6"}');
  select id into org from public.users where username = 'sapma_org';
  select id into oyn from public.users where username = 'sapma_oyn';

  -- 1) Sütun izinleri: uygulamanın USER_COLS'u ve guven.py'nin seçtiği sütunlar okunabilir
  perform pg_temp.ol(oyn);
  execute 'select guven_puani::text from public.users where id = $1' into v_text using oyn;
  execute 'select id::text from public.users where id = $1 and kurucu is not null and katilim_seri is not null
             and odeme_sayisi is not null and (odeme_pct is null or true) and (hesap_turu is null or true)
             and (hesap_onay is null or true) and alarm_gunler is not null and alarm_saat_bas is not null
             and alarm_saat_bit is not null and alarm_tum_il is not null and davet_sayisi is not null'
    into v_text using oyn;
  if v_text is null then raise exception 'güven/alarm/davet sütunları okunamadı'; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('setup.sql yeniden çalışınca da guven_puani, kurucu, katilim_seri, odeme_*, hesap_*, alarm_*, davet_sayisi okunur');

  -- 2) push_token ve davet_eden hâlâ kapalı
  perform pg_temp.ol(oyn);
  begin
    execute 'select push_token from public.users where id = $1' into v_text using oyn;
    raise exception 'push_token okunabildi';
  exception when insufficient_privilege then null;
  end;
  begin
    execute 'select davet_eden from public.users where id = $1' into v_text using oyn;
    raise exception 'davet_eden okunabildi';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('push_token ve davet_eden istemciden okunamaz');

  -- 3) İstemci puanını elle yazamaz (yalnız okuma izni açıldı)
  if has_column_privilege('authenticated', 'public.users', 'guven_puani', 'UPDATE')
     or has_column_privilege('authenticated', 'public.users', 'kurucu', 'UPDATE') then
    raise exception 'guven_puani/kurucu istemciden yazılabilir';
  end if;
  if not has_column_privilege('authenticated', 'public.users', 'alarm_gunler', 'UPDATE') then
    raise exception 'alarm_gunler güncelleme izni geri gelmedi (Eksik Alarmı ayarı kaydedilemez)';
  end if;
  perform pg_temp.gec('güven sütunları yazılamaz; alarm ayarları yazılabilir');

  -- 4) Hakem/kameraman ve toplam ücret sütunlarıyla ilan açılabilir
  if not (has_column_privilege('authenticated', 'public.events', 'gorev_hakem', 'INSERT')
      and has_column_privilege('authenticated', 'public.events', 'gorev_medya', 'UPDATE')) then
    raise exception 'gorev_hakem/gorev_medya izni geri gelmedi';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = 'total_cost')
     and not has_column_privilege('authenticated', 'public.events', 'total_cost', 'INSERT') then
    raise exception 'total_cost izni geri gelmedi';
  end if;
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, gorev_hakem)
  values (org, 1, 6, 'Hakemli Sapma', 'Test Saha', now() + interval '1 day', 10, 2, 0, true) returning id into ev;
  perform pg_temp.yonetici();
  delete from public.events where id = ev;
  perform pg_temp.gec('gorev_hakem ile ilan açılır (events sütun izinleri korunur)');

  -- 5) Üç ÜCRETSİZ maçta yoklama → güven puanı hesaplanır (eski tetikleyicide NULL kalıyordu)
  for i in 1..3 loop
    insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
    values (org, 1, 6, 'Ücretsiz ' || i, 'Test Saha', now() + interval '1 day' + i * interval '1 hour', 10, 2, 0) returning id into ev;
    evs := evs || ev;
    insert into public.participants (event_id, user_id) values (ev, oyn) on conflict do nothing;
  end loop;
  update public.events set event_date = now() - interval '1 day' + (array_position(evs, id)) * interval '1 hour' where id = any(evs);
  for i in 1..3 loop
    update public.participants set attendance = att[i] where event_id = evs[i] and user_id = oyn;
  end loop;
  select guven_puani, reliability_pct, katilim_seri, events_joined, no_show_count into u from public.users where id = oyn;
  if u.reliability_pct is distinct from 66.67 or u.events_joined <> 2 or u.no_show_count <> 1 then
    raise exception 'sayaçlar yanlış: %', row_to_json(u);
  end if;
  -- 0.60*66.67 + 0.25*66.67 (ücretli maç yok → katılım oranı) + 0.15*85 = 69.4 → 69
  if u.guven_puani is distinct from 69 then raise exception 'ücretsiz 3 maçta güven puanı 69 değil: %', row_to_json(u); end if;
  if u.katilim_seri <> 2 then raise exception 'seri 2 değil: %', row_to_json(u); end if;
  perform pg_temp.gec('ücretsiz 3 maç (1 gelmedi, 2 katıldı) → puan 69, seri 2');

  -- 6) <3 yoklama → puan NULL ("Yeni"): tasarım gereği
  update public.participants set attendance = 'bekleniyor' where event_id = evs[3] and user_id = oyn;
  select guven_puani into u from public.users where id = oyn;
  if u.guven_puani is not null then raise exception '<3 yoklamada puan NULL olmalı'; end if;
  perform pg_temp.gec('<3 yoklamada puan NULL (Yeni) kalır');

  -- 7) kisa_ad: ters bölüsüz desen, kenar durumları
  if public.kisa_ad('Açık Sayfa Org') is distinct from 'Açık O.' then raise exception 'kisa_ad: %', public.kisa_ad('Açık Sayfa Org'); end if;
  if public.kisa_ad('  Ahmet   Yılmaz  ') is distinct from 'Ahmet Y.' then raise exception 'kisa_ad çoklu boşluk: %', public.kisa_ad('  Ahmet   Yılmaz  '); end if;
  if public.kisa_ad(E'Ali\tVeli') is distinct from 'Ali V.' then raise exception 'kisa_ad sekme'; end if;
  if public.kisa_ad('Ali' || chr(160) || 'Veli') is distinct from 'Ali V.' then raise exception 'kisa_ad NBSP: %', public.kisa_ad('Ali' || chr(160) || 'Veli'); end if;
  if public.kisa_ad(' Tek ') is distinct from 'Tek' then raise exception 'kisa_ad tek kelime: %', public.kisa_ad(' Tek '); end if;
  if public.kisa_ad('') is distinct from 'Organizatör' or public.kisa_ad(null) is distinct from 'Organizatör'
     or public.kisa_ad('   ') is distinct from 'Organizatör' then raise exception 'kisa_ad boş ad'; end if;
  select position(chr(92) in pg_get_functiondef('public.kisa_ad'::regproc)) = 0 into v_ok;
  if not v_ok then raise exception 'kisa_ad gövdesinde hâlâ ters bölü var'; end if;
  perform pg_temp.gec('kisa_ad: "Açık Sayfa Org" → "Açık O.", çoklu boşluk/sekme/NBSP/boş ad; gövdede ters bölü yok');

  -- 8) Herkese açık maç sayfası kısaltılmış ad döner
  perform set_config('app.uid', '', true);
  execute 'set local role anon';
  select public.public_event(evs[1])->>'org' into v_text;
  perform pg_temp.yonetici();
  if v_text is distinct from 'Sapma O.' then raise exception 'public_event org: %', v_text; end if;
  perform pg_temp.gec('public_event (anon) organizatörü "Sapma O." gösterir');

  delete from public.events where id = any(evs);
end $testler$;
