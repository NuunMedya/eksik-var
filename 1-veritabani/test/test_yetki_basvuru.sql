-- 27. göç: başvuru koruması — taraflar yalnız kendi kararını yazar
DO $$
DECLARE ali UUID; zey UUID; cem UUID; den UUID; ev UUID; ev2 UUID; app UUID; app2 UUID; inv UUID; n INT; st TEXT;
BEGIN
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905410000001', now(), '{"username":"ali","full_name":"Ali Yılmaz"}') RETURNING id INTO ali;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905410000002', now(), '{"username":"zeynep","full_name":"Zeynep Arslan"}') RETURNING id INTO zey;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905410000003', now(), '{"username":"cem","full_name":"Cem Yavuz"}') RETURNING id INTO cem;
  INSERT INTO auth.users(phone, phone_confirmed_at, raw_user_meta_data) VALUES ('905410000004', now(), '{"username":"deniz","full_name":"Deniz Kaya"}') RETURNING id INTO den;
  PERFORM set_config('role','authenticated', true); PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count)
    VALUES ('Koruma', 1, 6, ali, 'Yıldız', now() + interval '2 days', 14, 3) RETURNING id INTO ev;
  INSERT INTO events(title, category_id, city_id, organizer_id, venue_name, event_date, total_capacity, needed_count)
    VALUES ('Koruma 2', 1, 6, ali, 'Yıldız', now() + interval '3 days', 14, 3) RETURNING id INTO ev2;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (ev, zey) RETURNING id INTO app;

  -- 1) Başvuran organizatör onayını yazamaz; kadroya ve gruba girmez
  BEGIN UPDATE applications SET organizer_approved = true, applicant_approved = true WHERE id = app; RAISE EXCEPTION 'başvuran organizatör onayı yazmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  BEGIN UPDATE applications SET status = 'onaylandi' WHERE id = app; RAISE EXCEPTION 'başvuran onaylandi yazmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  PERFORM set_config('role','postgres', true);
  SELECT count(*) INTO n FROM participants WHERE event_id = ev AND user_id = zey;  ASSERT n = 0, 'kadroya girmemeli';
  PERFORM set_config('role','authenticated', true);
  RAISE NOTICE '✓ 1  Başvuran organizer_approved / status=onaylandi yazamaz';

  -- 2) Başvuran yedek bayrağı, teklif süresi, davet alanı, etkinlik değiştiremez
  BEGIN UPDATE applications SET from_waitlist = true WHERE id = app; RAISE EXCEPTION 'from_waitlist yazılmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  BEGIN UPDATE applications SET offer_expires_at = now() + interval '9 days' WHERE id = app; RAISE EXCEPTION 'offer_expires_at yazılmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  BEGIN UPDATE applications SET invited_by = ali WHERE id = app; RAISE EXCEPTION 'invited_by yazılmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  BEGIN UPDATE applications SET event_id = ev2 WHERE id = app; RAISE EXCEPTION 'event_id değişmemeli';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  RAISE NOTICE '✓ 2  from_waitlist / offer_expires_at / invited_by / event_id istemciden değişmez';

  -- 3) INSERT'te hazır onay ya da yedek bayrağıyla başvuru açılamaz
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  BEGIN INSERT INTO applications(event_id, applicant_id, organizer_approved) VALUES (ev2, cem, true); RAISE EXCEPTION 'hazır onaylı başvuru açılmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  BEGIN INSERT INTO applications(event_id, applicant_id, from_waitlist, offer_expires_at) VALUES (ev2, cem, true, now() + interval '1 day'); RAISE EXCEPTION 'yedek bayraklı başvuru açılmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  BEGIN INSERT INTO applications(event_id, applicant_id, invited_by) VALUES (ev2, cem, ali); RAISE EXCEPTION 'sahte davet açılmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  RAISE NOTICE '✓ 3  INSERT: hazır onay, yedek bayrağı, sahte davet reddedilir';

  -- 4) Olağan akış: organizatör onaylar, başvuran son onayı verir → kadro
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  UPDATE applications SET organizer_approved = true WHERE id = app;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  UPDATE applications SET applicant_approved = true WHERE id = app;
  SELECT status::text INTO st FROM applications WHERE id = app;  ASSERT st = 'onaylandi', 'çift onay kadroya almalı';
  RAISE NOTICE '✓ 4  Çift onay akışı bozulmadı';

  -- 5) Organizatör, davetlinin yerine kabul edemez ve kadroya zorla yazamaz; davetli kabul eder
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  SELECT invite_user(ev, den) INTO inv;
  BEGIN UPDATE applications SET applicant_approved = true WHERE id = inv; RAISE EXCEPTION 'organizatör davetli adına kabul etmemeli';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  BEGIN UPDATE applications SET status = 'onaylandi' WHERE id = inv; RAISE EXCEPTION 'organizatör onaylandi yazmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub', den::text, true);
  UPDATE applications SET applicant_approved = true WHERE id = inv;
  SELECT status::text INTO st FROM applications WHERE id = inv;  ASSERT st = 'onaylandi', 'davet kabulü kadroya almalı';
  RAISE NOTICE '✓ 5  Organizatör davetlinin onayını veremez; davetli kendisi kabul eder';

  -- 6) Ret kalıcı, geri çekme yalnız başvurandan; kesin başvuru istemciden geri çevrilmez
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  INSERT INTO applications(event_id, applicant_id) VALUES (ev2, cem) RETURNING id INTO app2;
  PERFORM set_config('request.jwt.claim.sub', ali::text, true);
  BEGIN UPDATE applications SET status = 'iptal' WHERE id = app2; RAISE EXCEPTION 'organizatör geri çekmemeli';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  UPDATE applications SET status = 'reddedildi' WHERE id = app2;
  PERFORM set_config('request.jwt.claim.sub', cem::text, true);
  BEGIN UPDATE applications SET status = 'beklemede' WHERE id = app2; RAISE EXCEPTION 'ret geri alınmamalı';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub', zey::text, true);
  BEGIN UPDATE applications SET status = 'beklemede', applicant_approved = false WHERE id = app; RAISE EXCEPTION 'kesin başvuru geri çevrilmemeli';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%YETKI_YOK%' THEN NULL; ELSE RAISE; END IF; END;
  RAISE NOTICE '✓ 6  Ret kalıcı; geri çekme yalnız başvurandan';

  RAISE NOTICE 'TUM BASVURU KORUMA TESTLERI BASARILI';
  RAISE EXCEPTION 'rollback' USING ERRCODE = 'P0001';
END $$;
