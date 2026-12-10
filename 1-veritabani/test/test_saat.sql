-- Bildirim/sohbet metinlerinde maç saati Türkiye saatiyle yazılır (24-saat-dilimi.sql)
SET timezone = 'UTC';   -- Supabase varsayılanı
DO $$
DECLARE ali UUID; zey UUID; ev UUID; ev2 UUID; app UUID; b TEXT; t21 timestamptz; t01 timestamptz; gun TEXT;
BEGIN
  -- 0) Yardımcı: UTC 18:00 → TSİ 21:00, UTC 22:00 → ertesi gün 01:00
  ASSERT public.tr_saat('2026-12-12 18:00+00', 'DD.MM HH24:MI') = '12.12 21:00', 'tr_saat 21:00';
  ASSERT public.tr_saat('2026-12-12 22:00+00', 'DD.MM HH24:MI') = '13.12 01:00', 'tr_saat gece yarısı';
  RAISE NOTICE '✓ 1  tr_saat UTC → Europe/Istanbul';

  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905300000001', now(), '{"username":"saatali","full_name":"Ali Saat"}') RETURNING id INTO ali;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905300000002', now(), '{"username":"saatzey","full_name":"Zeynep Saat"}') RETURNING id INTO zey;
  PERFORM set_config('role','authenticated', true);

  -- 2) TSİ 21:00 maçı → kadro bildirimi "21:00" içerir (UTC "18:00" değil)
  t21 := (date_trunc('day', now() AT TIME ZONE 'Europe/Istanbul') + interval '3 days 21 hours') AT TIME ZONE 'Europe/Istanbul';
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count) VALUES ('Saat Maçı', 1, 6, ali, 'Yıldız', t21, 10, 1) RETURNING id INTO ev;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (ev, zey) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  UPDATE applications SET applicant_approved = true WHERE id = app;
  SELECT body INTO b FROM notifications WHERE user_id = zey AND type = 'kadro' AND body LIKE 'Saat Maçı%';
  ASSERT b LIKE '%21:00%' AND b NOT LIKE '%18:00%', 'kadro bildirimi TSİ 21:00 olmalı: ' || coalesce(b, '<yok>');
  RAISE NOTICE '✓ 2  21:00 TSİ maçı bildirimde 21:00';

  -- 3) TSİ 01:00 maçı → bildirimde doğru gün (UTC'de bir önceki gün 22:00)
  t01 := (date_trunc('day', now() AT TIME ZONE 'Europe/Istanbul') + interval '4 days 1 hour') AT TIME ZONE 'Europe/Istanbul';
  gun := to_char(t01 AT TIME ZONE 'Europe/Istanbul', 'DD.MM') || ' 01:00';
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count) VALUES ('Gece Maçı', 1, 6, ali, 'Yıldız', t01, 10, 1) RETURNING id INTO ev2;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (ev2, zey) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  UPDATE applications SET applicant_approved = true WHERE id = app;
  SELECT body INTO b FROM notifications WHERE user_id = zey AND type = 'kadro' AND body LIKE 'Gece Maçı%';
  ASSERT b LIKE '%' || gun || '%', 'gece maçı bildirimi ' || gun || ' olmalı: ' || coalesce(b, '<yok>');
  RAISE NOTICE '✓ 3  01:00 TSİ maçı bildirimde doğru gün';

  -- 4) Şemada çevrilmemiş event_date / offer_expires_at biçimlemesi kalmadı
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                      WHERE n.nspname = 'public' AND p.proname <> 'tr_saat'
                        AND p.prosrc ~* 'to_char\((e|new)\.(event_date|offer_expires_at),'), 'çevrilmemiş to_char kaldı';
  RAISE NOTICE '✓ 4  Çevrilmemiş to_char(event_date) yok';
END $$;
