-- ============================================================
--  EKSİK VAR — 27. migrasyon: Başvuru koruması (sütun düzeyinde taraf denetimi)
--  Sorun: applications_update politikası başvurana ve organizatöre satırın TÜM sütunlarını
--  açıyordu; on_application_approved yalnız bayraklara bakıyor, kimin yazdığına bakmıyordu.
--  Başvuran kendi JWT'siyle organizer_approved = true (ya da INSERT'te organizer_approved/
--  from_waitlist) yazıp organizatörsüz kadroya ve grup sohbetine girebiliyordu; organizatör
--  de applicant_approved = true yazıp rızası olmayan kişiyi kadroya alabiliyordu.
--  Çözüm: BEFORE INSERT/UPDATE koruyucu tetikleyiciler. Kural yalnız istemci yazmalarına
--  uygulanır (current_user = authenticated/anon); SECURITY DEFINER fonksiyonlar (davet, yedek
--  teklifi, süre dolumu cron'u, yaptırım, hesap silme) sahibin rolüyle çalıştığı için ayrıca
--  bayrak açmaları gerekmez. Fonksiyonlar bu yüzden SECURITY INVOKER'dır.
--  Geriye uyumlu: alan silinmez, politika değişmez; yeniden çalıştırılabilir.
--  İhlal: RAISE EXCEPTION 'YETKI_YOK'.
-- ============================================================

-- a) Güncelleme: her taraf yalnız kendi kararını yazar
CREATE OR REPLACE FUNCTION basvuru_koruma_guncelle() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid(); v_app BOOLEAN; v_org BOOLEAN;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;   -- sistem yolu
    IF v_uid IS NULL THEN RAISE EXCEPTION 'YETKI_YOK'; END IF;
    v_app := v_uid = OLD.applicant_id;
    v_org := COALESCE(is_event_organizer(OLD.event_id), FALSE);
    IF NOT (v_app OR v_org) THEN RAISE EXCEPTION 'YETKI_YOK'; END IF;

    -- değişmez / yalnız sunucunun yazdığı alanlar
    IF NEW.event_id IS DISTINCT FROM OLD.event_id OR NEW.applicant_id IS DISTINCT FROM OLD.applicant_id
       OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
       OR NEW.invited_by IS DISTINCT FROM OLD.invited_by OR NEW.invited_at IS DISTINCT FROM OLD.invited_at
       OR NEW.from_waitlist IS DISTINCT FROM OLD.from_waitlist
       OR NEW.offer_expires_at IS DISTINCT FROM OLD.offer_expires_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'YETKI_YOK';
    END IF;

    -- organizatör kararı
    IF (NEW.organizer_approved IS DISTINCT FROM OLD.organizer_approved
        OR NEW.organizer_approved_at IS DISTINCT FROM OLD.organizer_approved_at)
       AND (NOT v_org OR OLD.status <> 'beklemede') THEN
        RAISE EXCEPTION 'YETKI_YOK';
    END IF;
    -- başvuranın kararı
    IF (NEW.applicant_approved IS DISTINCT FROM OLD.applicant_approved
        OR NEW.applicant_approved_at IS DISTINCT FROM OLD.applicant_approved_at)
       AND (NOT v_app OR OLD.status <> 'beklemede') THEN
        RAISE EXCEPTION 'YETKI_YOK';
    END IF;

    -- mevki: bekleyen başvuruda organizatör, ya da organizatör onaylamadan önce başvuran
    IF NEW.position IS DISTINCT FROM OLD.position
       AND NOT (OLD.status = 'beklemede' AND (v_org OR (v_app AND NOT OLD.organizer_approved))) THEN
        RAISE EXCEPTION 'YETKI_YOK';
    END IF;

    -- durum: istemci yalnız bekleyen başvuruyu reddeder (organizatör; davetli daveti reddeder)
    -- ya da geri çeker (başvuran). 'onaylandi' yalnız çift onaydan tetikleyiciyle gelir.
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF OLD.status <> 'beklemede'
           OR NOT ((NEW.status = 'reddedildi' AND (v_org OR v_app)) OR (NEW.status = 'iptal' AND v_app)) THEN
            RAISE EXCEPTION 'YETKI_YOK';
        END IF;
    END IF;
    RETURN NEW;
END $$;

-- a0_ < a_approval_position_check < trg_application_approved (alfabetik): koruma önce çalışır
DROP TRIGGER IF EXISTS a0_basvuru_koruma ON applications;
CREATE TRIGGER a0_basvuru_koruma BEFORE UPDATE ON applications
    FOR EACH ROW EXECUTE FUNCTION basvuru_koruma_guncelle();

-- b) Ekleme: istemci yalnız kendi adına, onaysız ve sunucu alanları boş başvuru açar
--    (davet ve yedek teklifi yalnız invite_user / promote_from_waitlist ile)
CREATE OR REPLACE FUNCTION basvuru_koruma_ekle() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
    IF auth.uid() IS NULL OR NEW.applicant_id IS DISTINCT FROM auth.uid()
       OR NEW.organizer_approved OR NEW.organizer_approved_at IS NOT NULL
       OR NEW.invited_by IS NOT NULL OR NEW.invited_at IS NOT NULL
       OR NEW.from_waitlist OR NEW.offer_expires_at IS NOT NULL
       OR NEW.status <> 'beklemede' THEN
        RAISE EXCEPTION 'YETKI_YOK';
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS a0_basvuru_koruma_ekle ON applications;
CREATE TRIGGER a0_basvuru_koruma_ekle BEFORE INSERT ON applications
    FOR EACH ROW EXECUTE FUNCTION basvuru_koruma_ekle();

REVOKE EXECUTE ON FUNCTION basvuru_koruma_guncelle(), basvuru_koruma_ekle() FROM PUBLIC, anon;

-- Denetim (elle, bir kez): bu açıktan önce organizatör onayı olmadan kadroya girmiş olabilecekler.
-- Organizatör onay zamanı boş ya da kadroya giriş zamanından sonra olan satırlar şüphelidir.
--   SELECT p.event_id, p.user_id, p.joined_at, a.organizer_approved_at, a.invited_by, a.from_waitlist
--     FROM participants p JOIN applications a ON a.id = p.application_id
--    WHERE a.organizer_approved_at IS NULL OR a.organizer_approved_at > p.joined_at;
