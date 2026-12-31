-- 28. migrasyon: başvuruyu geri çekme + yeniden başvuru
DO $$
DECLARE ali UUID; zey UUID; cem UUID; ev UUID; app UUID; app2 UUID; conv UUID; n INT; st TEXT;
BEGIN
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905310000001', now(), '{"username":"ali_g","full_name":"Ali Gök"}') RETURNING id INTO ali;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905310000002', now(), '{"username":"zey_g","full_name":"Zeynep Gür"}') RETURNING id INTO zey;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905310000003', now(), '{"username":"cem_g","full_name":"Cem Gül"}') RETURNING id INTO cem;
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count)
    VALUES ('Geri Çekme Maçı', 1, 6, ali, 'Yıldız', now() + interval '2 days', 14, 2) RETURNING id INTO ev;

  -- 1) Bekleyen başvuru geri çekilir: iptal + organizatörün sohbetine sessiz sistem mesajı, bildirim yok
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  INSERT INTO applications(event_id, applicant_id, message) VALUES (ev, zey, 'Varım') RETURNING id, conversation_id INTO app, conv;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  SELECT count(*) INTO n FROM notifications WHERE user_id = ali;  -- başvuru bildirimi
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  PERFORM withdraw_application(ev);
  SELECT status::text INTO st FROM applications WHERE id = app;  ASSERT st = 'iptal', 'geri çekme → iptal';
  SELECT count(*) INTO n FROM messages WHERE conversation_id = conv AND type = 'sistem' AND sender_id IS NULL AND content = 'Zeynep başvurusunu geri çekti';
  ASSERT n = 1, 'organizatöre sistem mesajı';
  RAISE NOTICE '✓ 1  Bekleyen başvuru geri çekilir';

  -- 2) Yeniden başvuru: eski iptal satırı yerini bırakır, boş eski sohbet silinir
  INSERT INTO applications(event_id, applicant_id) VALUES (ev, zey) RETURNING id INTO app2;
  SELECT count(*) INTO n FROM applications WHERE event_id = ev AND applicant_id = zey;  ASSERT n = 1, 'tek başvuru kalmalı';
  SELECT status::text INTO st FROM applications WHERE id = app2;  ASSERT st = 'beklemede', 'yeni başvuru beklemede';
  PERFORM set_config('role', 'postgres', true);
  SELECT count(*) INTO n FROM conversations WHERE id = conv;  ASSERT n = 0, 'boş eski sohbet silinmeli';
  PERFORM set_config('role', 'authenticated', true);
  RAISE NOTICE '✓ 2  Geri çektikten sonra yeniden başvuru';

  -- 3) Organizatör onayladıktan sonra (son söz oyuncuda) da geri çekilebilir
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  UPDATE applications SET organizer_approved = true WHERE id = app2;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  PERFORM withdraw_application(ev);
  SELECT status::text INTO st FROM applications WHERE id = app2;  ASSERT st = 'iptal', 'orgBekliyor → iptal';
  SELECT count(*) INTO n FROM participants WHERE event_id = ev AND user_id = zey;  ASSERT n = 0, 'kadroya girmemeli';
  RAISE NOTICE '✓ 3  Organizatör onaylamışken geri çekme';

  -- 4) Kadroya girmiş, reddedilmiş ya da başkasının başvurusu geri çekilemez
  INSERT INTO applications(event_id, applicant_id) VALUES (ev, zey) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  UPDATE applications SET applicant_approved = true WHERE id = app;
  BEGIN PERFORM withdraw_application(ev); RAISE EXCEPTION 'kadrodayken geri çekilmemeli';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%DURUM_UYGUN_DEGIL%' THEN NULL; ELSE RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (ev, cem) RETURNING id INTO app;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  UPDATE applications SET status = 'reddedildi' WHERE id = app;
  BEGIN PERFORM withdraw_application(ev); RAISE EXCEPTION 'organizatörün başvurusu yok';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%BASVURU_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  BEGIN PERFORM withdraw_application(ev); RAISE EXCEPTION 'reddedilen geri çekilmemeli';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%DURUM_UYGUN_DEGIL%' THEN NULL; ELSE RAISE; END IF; END;
  -- Reddedilen yeniden başvuramaz (yalnız 'iptal' satırı yer bırakır)
  BEGIN INSERT INTO applications(event_id, applicant_id) VALUES (ev, cem); RAISE EXCEPTION 'reddedilen yeniden başvuramamalı';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN PERFORM withdraw_application(ev); RAISE EXCEPTION 'kimliksiz geri çekme olmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  RAISE NOTICE '✓ 4  Kadro, ret, başkası ve kimliksiz geri çekemez';

  -- 5) anon çağıramaz
  ASSERT NOT has_function_privilege('anon', 'withdraw_application(uuid)', 'execute'), 'anon çağıramamalı';
  RAISE NOTICE '✓ 5  anon yetkisi kapalı';
END $$;
