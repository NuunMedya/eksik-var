-- 24. migrasyon: hesap silme → yaklaşan maç iptali + bildirim, geçmiş kadro/puan anonim
DO $$
DECLARE ali UUID; zey UUID; cem UUID; yak UUID; gec UUID; cemev UUID; app UUID; n INT; avg0 NUMERIC; avg1 NUMERIC; o INT; j INT;
BEGIN
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905000000201', now(), '{"username":"ali_s","full_name":"Ali"}') RETURNING id INTO ali;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905000000202', now(), '{"username":"zey_s","full_name":"Zeynep"}') RETURNING id INTO zey;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905000000203', now(), '{"username":"cem_s","full_name":"Cem"}') RETURNING id INTO cem;
  PERFORM set_config('role','authenticated', true);

  -- Ali'nin yaklaşan maçı: Zeynep kadroda
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count) VALUES ('Akşam Maçı', 1, 6, ali, 'X', now() + interval '2 hours', 10, 2) RETURNING id INTO yak;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (yak, zey) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);  UPDATE applications SET applicant_approved = true WHERE id = app;

  -- Cem'in geçmiş maçı: Ali ve Zeynep kadroda, tamamlandı, Ali Zeynep'e puan verdi
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count) VALUES ('Geçmiş Maç', 1, 6, cem, 'X', now() + interval '3 days', 10, 3) RETURNING id INTO gec;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (gec, ali) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);  UPDATE applications SET applicant_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (gec, zey) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);  UPDATE applications SET applicant_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('role', 'postgres', true);
  UPDATE events SET event_date = now() - interval '3 hours' WHERE id = gec;
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  PERFORM complete_event(gec);
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO ratings(event_id, rater_id, rated_id, score) VALUES (gec, ali, zey, 5);

  -- Cem'in yaklaşan maçı: Ali kadroda (silinince yeri boşalmalı)
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count) VALUES ('Cuma Maçı', 1, 6, cem, 'X', now() + interval '4 days', 10, 2) RETURNING id INTO cemev;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (cemev, ali) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);  UPDATE applications SET applicant_approved = true WHERE id = app;

  -- 1) Onay penceresi özeti
  SELECT organized_upcoming, joined_upcoming INTO o, j FROM account_deletion_summary();
  ASSERT o = 1 AND j = 1, format('özet 1/1 olmalı: %s/%s', o, j);
  RAISE NOTICE '✓ 1  Silme özeti: 1 yaklaşan maç iptal, 1 kadrodan çıkış';

  PERFORM set_config('role', 'postgres', true);
  SELECT rating_avg INTO avg0 FROM users WHERE id = zey;
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  PERFORM delete_own_account();
  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('role', 'postgres', true);

  -- 2) Yaklaşan maçın oyuncusuna iptal bildirimi gitti
  SELECT count(*) INTO n FROM notifications WHERE user_id = zey AND type = 'etkinlik_iptal' AND body = 'Organizatör hesabını sildi';
  ASSERT n = 1, 'Zeynep iptal bildirimi almalı';
  RAISE NOTICE '✓ 2  Organizatör silinince oyuncuya "Maç iptal" bildirimi';

  -- 3) Başkasının yaklaşan maçında yer boşaldı, organizatöre haber gitti
  SELECT filled_count INTO n FROM events WHERE id = cemev;  ASSERT n = 0, 'Cem maçında yer açılmalı';
  SELECT count(*) INTO n FROM participants WHERE event_id = cemev;  ASSERT n = 0, 'yaklaşan maçta anonim satır kalmamalı';
  SELECT count(*) INTO n FROM notifications WHERE user_id = cem AND type = 'kadro' AND title = 'Kadrodan ayrılan var';  ASSERT n = 1, 'Cem haber almalı';
  RAISE NOTICE '✓ 3  Yaklaşan maçlardaki yer boşaldı, organizatöre bildirildi';

  -- 4) Geçmiş maç kadrosu anonim kaldı, puan ortalaması değişmedi
  SELECT count(*) INTO n FROM participants WHERE event_id = gec AND user_id IS NULL;  ASSERT n = 1, 'geçmiş kadro satırı NULL ile kalmalı';
  SELECT count(*) INTO n FROM participants WHERE event_id = gec;  ASSERT n = 2, 'geçmiş kadro 2 kişi kalmalı';
  SELECT count(*) INTO n FROM ratings WHERE event_id = gec AND rater_id IS NULL AND rated_id = zey;  ASSERT n = 1, 'puan anonim kalmalı';
  SELECT rating_avg INTO avg1 FROM users WHERE id = zey;  ASSERT avg0 = avg1 AND avg1 = 5, format('ortalama değişmemeli: %s → %s', avg0, avg1);
  RAISE NOTICE '✓ 4  Geçmiş kadro ve verilen puan anonim; ortalama aynı';

  -- 5) Kişisel veri silindi
  SELECT count(*) INTO n FROM users WHERE id = ali;  ASSERT n = 0, 'profil silinmeli';
  SELECT count(*) INTO n FROM auth.users WHERE id = ali;  ASSERT n = 0, 'auth silinmeli';
  RAISE NOTICE '✓ 5  Profil ve kimlik kaydı silindi';

  -- 6) Anonim satıra bildirim üretilmez (kadrodan toplu bildirim hata vermez)
  INSERT INTO notifications (user_id, type, title, body) SELECT user_id, 'kadro', 't', 'b' FROM participants WHERE event_id = gec;
  SELECT count(*) INTO n FROM notifications WHERE title = 't' AND body = 'b';  ASSERT n = 1, 'yalnız gerçek kullanıcıya bildirim';
  RAISE NOTICE '✓ 6  Anonim kadro satırı bildirim akışını bozmuyor';

  RAISE EXCEPTION 'rollback' USING ERRCODE = 'P0001';
END $$;
