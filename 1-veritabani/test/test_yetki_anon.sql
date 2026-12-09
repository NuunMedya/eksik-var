-- 24-yetki-anon.sql: oturumsuz çağrı ve misafir yetkisi
DO $$
DECLARE ali UUID; zey UUID; cem UUID; ev UUID; ev2 UUID; ser UUID; app UUID; g UUID; n INT; f TEXT;
BEGIN
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905900900001', now(), '{"username":"ali","full_name":"Ali"}') RETURNING id INTO ali;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905900900002', now(), '{"username":"zeynep","full_name":"Zeynep"}') RETURNING id INTO zey;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905900900003', now(), '{"username":"cem","full_name":"Cem"}') RETURNING id INTO cem;
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count, price_per_person)
    VALUES ('Anon Deneme', 1, 6, ali, 'Yıldız', now() - interval '2 hours', 10, 2, 150) RETURNING id INTO ev;
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count, recurrence)
    VALUES ('Seri', 1, 6, ali, 'X', now() + interval '2 days', 14, 4, 'haftalik') RETURNING id INTO ser;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (ser, zey) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true); UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true); UPDATE applications SET applicant_approved = true WHERE id = app;

  -- 1) anon rolü organizatör RPC'lerini çağıramaz
  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('role', 'anon', true);
  FOREACH f IN ARRAY ARRAY['complete_event', 'ask_availability', 'remind_payments', 'ban_user', '_complete_event_sys'] LOOP
    BEGIN
      IF f = 'ban_user' THEN PERFORM ban_user(zey); ELSE EXECUTE format('SELECT %I($1)', f) USING ev; END IF;
      RAISE EXCEPTION 'BEKLENEN_HATA_YOK';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE '✓ 1  anon: tamamlama/anket/ödeme/yaptırım RPC''leri kapalı';

  -- 2) Fonksiyonun kendisi de kimliksiz istemci çağrısını reddeder (anon yetkisi geri açılsa bile)
  PERFORM set_config('role', 'authenticated', true);
  FOREACH f IN ARRAY ARRAY['complete_event', 'ask_availability', 'remind_payments'] LOOP
    BEGIN
      EXECUTE format('SELECT %I($1)', f) USING ser;
      RAISE EXCEPTION 'BEKLENEN_HATA_YOK';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'YETKI_YOK' THEN RAISE EXCEPTION '% kimliksizde yanlış hata: %', f, SQLERRM; END IF;
    END;
  END LOOP;
  BEGIN PERFORM ban_user(zey); RAISE EXCEPTION 'BEKLENEN_HATA_YOK';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
            WHEN raise_exception THEN IF SQLERRM <> 'YETKI_YOK' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  BEGIN PERFORM complete_event(ev); RAISE EXCEPTION 'BEKLENEN_HATA_YOK';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'YETKI_YOK' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('role', 'postgres', true);
  SELECT count(*) INTO n FROM events WHERE id = ev AND status = 'tamamlandi';  ASSERT n = 0, 'kimliksiz çağrı maçı tamamlamamalı';
  SELECT count(*) INTO n FROM polls WHERE event_id = ser;  ASSERT n = 0, 'kimliksiz çağrı anket açmamalı';
  RAISE NOTICE '✓ 2  Kimliksiz ve yabancı çağrı YETKI_YOK alır';

  -- 3) Organizatör çalıştırır; cron yolu (iç fonksiyonlar) çalışmaya devam eder
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  PERFORM complete_event(ev);
  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('role', 'postgres', true);
  SELECT count(*) INTO n FROM events WHERE id = ev AND status = 'tamamlandi';  ASSERT n = 1, 'organizatör tamamlayabilmeli';
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count)
    VALUES ('Unutulan', 1, 6, ali, 'Yıldız', now() - interval '3 days', 12, 2) RETURNING id INTO ev2;
  SELECT auto_complete_events() INTO n;  ASSERT n >= 1, 'cron otomatik tamamlamalı: ' || n;
  SELECT count(*) INTO n FROM events WHERE id = ev2 AND status = 'tamamlandi';  ASSERT n = 1, 'unutulan maç tamamlandı';
  SELECT send_availability_asks() INTO n;  ASSERT n >= 1, 'cron var mısın anketini açmalı: ' || n;
  SELECT count(*) INTO n FROM polls WHERE event_id = ser AND kind = 'varmisin';  ASSERT n = 1, 'seri maçına anket açıldı';
  RAISE NOTICE '✓ 3  Organizatör ve cron yolu çalışıyor';

  -- 4) Misafir: yabancı başkasının maçına/serisine ekleyemez; organizatör ekler ve yabancıyı silebilir
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  BEGIN INSERT INTO guests(owner_id, series_id, name) VALUES (cem, ser, 'Sahte'); RAISE EXCEPTION 'BEKLENEN_HATA_YOK';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO guests(owner_id, event_id, name) VALUES (cem, ser, 'Sahte'); RAISE EXCEPTION 'BEKLENEN_HATA_YOK';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);           -- kadrodaki oyuncu da organizatör değil
  BEGIN INSERT INTO guests(owner_id, event_id, name) VALUES (zey, ser, 'Arkadaşım'); RAISE EXCEPTION 'BEKLENEN_HATA_YOK';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO guests(owner_id, series_id, name) VALUES (ali, ser, 'Hasan Kara');
  SELECT count(*) INTO n FROM guest_records gr JOIN guests g2 ON g2.id = gr.guest_id WHERE gr.event_id = ser AND g2.name = 'Hasan Kara';
  ASSERT n = 1, 'organizatörün misafiri kadroya işlendi';
  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('role', 'postgres', true);
  INSERT INTO guests(owner_id, event_id, name) VALUES (cem, ser, 'Eski Sahte') RETURNING id INTO g;   -- göç öncesinden kalan
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  DELETE FROM guests WHERE id = g;  GET DIAGNOSTICS n = ROW_COUNT;  ASSERT n = 0, 'kadrodaki oyuncu misafir silemez';
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  DELETE FROM guests WHERE id = g;  GET DIAGNOSTICS n = ROW_COUNT;  ASSERT n = 1, 'organizatör yabancı misafiri silebilmeli';
  RAISE NOTICE '✓ 4  Misafir: yalnız organizatör ekler, organizatör temizler';

  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('role', 'postgres', true);
END $$;
