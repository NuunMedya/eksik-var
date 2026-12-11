-- ============================================================
--  EKSİK VAR — 24. migrasyon: Hesap silme — yaklaşan maçları iptal et, geçmişi anonimleştir
--  Sorun: delete_own_account() doğrudan auth.users satırını siliyordu; organizatörün yaklaşan
--  maçları kimseye haber verilmeden, kadro ve puan kayıtları da CASCADE ile siliniyordu.
--  Geriye uyumlu: alan silinmez; yalnız iki NOT NULL gevşer ve iki FK SET NULL olur
--  (FK adları korunur: istemci `ratings_rater_id_fkey` ile birleştirme yapıyor).
-- ============================================================

-- a) Geçmiş kadro ve verilen puanlar kişiyle birlikte silinmesin, anonim kalsın
ALTER TABLE participants ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE participants DROP CONSTRAINT IF EXISTS participants_user_id_fkey;
ALTER TABLE participants ADD CONSTRAINT participants_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ratings ALTER COLUMN rater_id DROP NOT NULL;
ALTER TABLE ratings DROP CONSTRAINT IF EXISTS ratings_rater_id_fkey;
ALTER TABLE ratings ADD CONSTRAINT ratings_rater_id_fkey
    FOREIGN KEY (rater_id) REFERENCES users(id) ON DELETE SET NULL;

-- b) Anonim kadro satırına bildirim üretilmesin: kadrodan toplu bildirim üreten
--    fonksiyonlar (iptal, puanlama, hatırlatma…) user_id NULL satırı sessizce atlar.
CREATE OR REPLACE FUNCTION trg_notification_skip_anonymous() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.user_id IS NULL THEN RETURN NULL; END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a_notifications_skip_anonymous ON notifications;
CREATE TRIGGER a_notifications_skip_anonymous BEFORE INSERT ON notifications
    FOR EACH ROW EXECUTE FUNCTION trg_notification_skip_anonymous();

-- c) Onay penceresi için özet: kaç yaklaşan maç iptal edilecek, kaç maçın kadrosundan çıkılacak
CREATE OR REPLACE FUNCTION account_deletion_summary()
RETURNS TABLE (organized_upcoming INT, joined_upcoming INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT
      (SELECT count(*)::INT FROM events
        WHERE organizer_id = auth.uid() AND event_date > now() AND status NOT IN ('iptal', 'tamamlandi')),
      (SELECT count(*)::INT FROM participants p JOIN events e ON e.id = p.event_id
        WHERE p.user_id = auth.uid() AND e.organizer_id <> auth.uid()
          AND e.event_date > now() AND e.status NOT IN ('iptal', 'tamamlandi'))
    WHERE auth.uid() IS NOT NULL;
$$;
GRANT EXECUTE ON FUNCTION account_deletion_summary() TO authenticated;

-- d) Hesap silme
--    1) Organizatörü olduğu yaklaşan maçlar cancel_event ile iptal → oyunculara 'etkinlik_iptal' bildirimi (push).
--       (Maç kaydı organizatörle birlikte silinir; bildirim oyuncunun kendi kaydı olduğu için kalır.)
--    2) Yaklaşan maçlardaki kendi kadro yeri leave_event ile boşaltılır → organizatöre haber, yedek listesi çalışır.
--    3) Tamamlanmamış geçmiş maçlardaki kadro satırı silinir (yoklama/ödeme akışı bozulmasın).
--    4) auth.users silinir → profil (ad, telefon, avatar adresi) CASCADE ile gider;
--       tamamlanmış maçlardaki kadro satırları ve verdiği puanlar user_id/rater_id NULL ile kalır.
CREATE OR REPLACE FUNCTION delete_own_account() RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE me UUID := auth.uid(); r RECORD;
BEGIN
    IF me IS NULL THEN RAISE EXCEPTION 'YETKI_YOK'; END IF;

    FOR r IN SELECT id FROM events
              WHERE organizer_id = me AND event_date > now() AND status NOT IN ('iptal', 'tamamlandi')
              ORDER BY event_date LOOP
        PERFORM cancel_event(r.id, 'Organizatör hesabını sildi');
    END LOOP;

    FOR r IN SELECT p.event_id FROM participants p JOIN events e ON e.id = p.event_id
              WHERE p.user_id = me AND e.event_date > now() AND e.status NOT IN ('iptal', 'tamamlandi') LOOP
        PERFORM leave_event(r.event_id);
    END LOOP;

    DELETE FROM participants p USING events e
     WHERE e.id = p.event_id AND p.user_id = me AND e.status <> 'tamamlandi';

    DELETE FROM auth.users WHERE id = me;
END $$;
GRANT EXECUTE ON FUNCTION delete_own_account() TO authenticated;
