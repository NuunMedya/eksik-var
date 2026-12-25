-- ============================================================
--  EKSİK VAR — 28. migrasyon: Başvuruyu geri çekme
--  Oyuncu kadroya girmemiş başvurusunu (beklemede ya da organizatör onaylamış, son söz
--  oyuncuda) maç ekranından geri çekebilir: durum 'iptal' olur, organizatörün birebir
--  sohbetine sessiz sistem mesajı düşer (sender_id NULL → push gitmez).
--  Geri çekilen başvuru yeniden başvurmayı engellemez: aynı maça yeni başvuru (ya da
--  yedek teklifi) gelince eski 'iptal' satırı silinir (UNIQUE(event_id, applicant_id)).
--  Geriye uyumlu: alan silinmez, tablo değişmez; tekrar çalıştırmak güvenlidir.
-- ============================================================

-- a) Geri çekme: yalnız başvuranın kendisi, yalnız kadroya girmemiş başvuru
CREATE OR REPLACE FUNCTION withdraw_application(p_event UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; uname TEXT;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'YETKI_YOK'; END IF;
    SELECT * INTO a FROM applications WHERE event_id = p_event AND applicant_id = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'BASVURU_YOK'; END IF;
    IF a.status <> 'beklemede' THEN RAISE EXCEPTION 'DURUM_UYGUN_DEGIL'; END IF;
    UPDATE applications SET status = 'iptal' WHERE id = a.id;
    IF a.conversation_id IS NOT NULL THEN
        SELECT full_name INTO uname FROM users WHERE id = auth.uid();
        INSERT INTO messages (conversation_id, sender_id, type, content)
        VALUES (a.conversation_id, NULL, 'sistem', COALESCE(split_part(uname, ' ', 1), 'Oyuncu') || ' başvurusunu geri çekti');
    END IF;
    RETURN a.id;
END $$;
REVOKE EXECUTE ON FUNCTION withdraw_application(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION withdraw_application(UUID) TO authenticated;

-- b) Yeniden başvuru: eski 'iptal' satırı yeni başvurunun yerini tutmasın.
--    Adı "a0_" ile başlar: BEFORE tetikleyicileri ada göre sıralanır, diğerlerinden önce çalışır.
--    Eski başvurunun birebir sohbetinde yalnız sistem mesajı varsa o sohbet de silinir
--    (yeni başvuru kendi sohbetini açar; boş sohbet listede iki kez görünmesin).
CREATE OR REPLACE FUNCTION trg_application_reapply() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old_conv UUID;
BEGIN
    DELETE FROM applications
     WHERE event_id = NEW.event_id AND applicant_id = NEW.applicant_id AND status = 'iptal'
    RETURNING conversation_id INTO old_conv;
    IF old_conv IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = old_conv AND sender_id IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM applications WHERE conversation_id = old_conv) THEN
        DELETE FROM conversations WHERE id = old_conv;
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION trg_application_reapply() FROM PUBLIC, anon;
DROP TRIGGER IF EXISTS a0_application_reapply ON applications;
CREATE TRIGGER a0_application_reapply BEFORE INSERT ON applications
    FOR EACH ROW EXECUTE FUNCTION trg_application_reapply();
