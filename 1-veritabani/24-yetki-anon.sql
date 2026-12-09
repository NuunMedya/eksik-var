-- ============================================================
--  EKSİK VAR — Oturumsuz (anon) çağrı ve misafir yetkisi düzeltmesi
--  23-sezon.sql'den SONRA çalıştırın. Yeniden çalıştırmak güvenlidir.
--
--  1) "IF auth.uid() IS NOT NULL AND auth.uid() <> e.organizer_id" kalıbı JWT
--     yokken (auth.uid() = NULL) kontrolü atlıyordu: anon anahtarı + maç
--     kimliğini bilen biri complete_event / ask_availability / remind_payments
--     çağırabiliyordu. Artık NULL kimlik de reddedilir.
--  2) Cron yolu için istemciye kapalı iç fonksiyonlar (_*_sys) açılır;
--     auto_complete_events, send_availability_asks, send_payment_reminders
--     bunları çağırır (otomatik tamamlama ve hatırlatmalar durmaz).
--  3) Yönetici yaptırımları (ban/suspend/reinstate) JWT'siz yalnız SQL
--     editöründen (postgres/service_role) çalışır; anon/authenticated rolünde
--     kimliksiz çağrı reddedilir.
--  4) Fonksiyonların anon/PUBLIC EXECUTE yetkisi kaldırılır; bugünkü
--     authenticated/service_role yetkisi aynen korunur.
--  5) Misafiri yalnız maçın/serinin organizatörü ekler; organizatör kendi
--     maçındaki misafiri silebilir.
--  Alan/tablo silinmez, istemci imzaları değişmez (geriye uyumlu).
--  Canlı tanım hangi dosyadan gelmiş olursa olsun (3-yoklama / 4-tekrar …)
--  gövde korunur; yalnız yetki satırı ve çağrılan ad değiştirilir.
-- ============================================================

-- 1–3) Fonksiyon gövdelerini yerinde düzelt
DO $$
DECLARE f TEXT; v_def TEXT; r RECORD;
BEGIN
    -- a) İç (cron) kopyalar: bugünkü gövde, yalnız adı değişir; istemciye kapalı
    FOREACH f IN ARRAY ARRAY['complete_event', 'ask_availability', 'remind_payments'] LOOP
        IF to_regprocedure(format('public._%s_sys(uuid)', f)) IS NULL THEN
            v_def := pg_get_functiondef(format('public.%s(uuid)', f)::regprocedure);
            v_def := regexp_replace(v_def, format('FUNCTION public\.%s\(', f), format('FUNCTION public._%s_sys(', f));
            EXECUTE v_def;
        END IF;
        EXECUTE format('REVOKE EXECUTE ON FUNCTION public._%s_sys(uuid) FROM PUBLIC, anon, authenticated', f);
    END LOOP;

    -- b) İstemci fonksiyonları: NULL kimlik reddedilir
    FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname IN ('complete_event', 'ask_availability', 'remind_payments')
                AND p.prosrc ~* 'auth\.uid\(\)\s+IS\s+NOT\s+NULL\s+AND\s+auth\.uid\(\)\s*<>\s*e\.organizer_id' LOOP
        v_def := regexp_replace(pg_get_functiondef(r.oid),
                    'auth\.uid\(\)\s+IS\s+NOT\s+NULL\s+AND\s+auth\.uid\(\)\s*<>\s*e\.organizer_id',
                    'auth.uid() IS NULL OR auth.uid() <> e.organizer_id', 'gi');
        EXECUTE v_def;                                   -- CREATE OR REPLACE: ACL korunur
    END LOOP;

    -- c) Cron fonksiyonları iç kopyaları çağırır
    FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname IN ('auto_complete_events', 'send_availability_asks', 'send_payment_reminders') LOOP
        v_def := pg_get_functiondef(r.oid);
        v_def := regexp_replace(v_def, '([^_a-z])(complete_event|ask_availability|remind_payments)\(', '\1_\2_sys(', 'g');
        EXECUTE v_def;
    END LOOP;

    -- d) Yönetici yaptırımları: kimliksiz çağrı yalnız istemci dışı rolden
    FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname IN ('ban_user', 'suspend_user', 'reinstate_user')
                AND p.prosrc ~* 'IF\s+auth\.uid\(\)\s+IS\s+NOT\s+NULL\s+AND\s+NOT\s+is_admin\(\)' LOOP
        v_def := regexp_replace(pg_get_functiondef(r.oid),
                    'IF\s+auth\.uid\(\)\s+IS\s+NOT\s+NULL\s+AND\s+NOT\s+is_admin\(\)',
                    $r$IF (auth.uid() IS NOT NULL OR current_setting('role', true) IN ('anon', 'authenticated')) AND NOT is_admin()$r$, 'gi');
        EXECUTE v_def;
    END LOOP;

    -- Kontrol: kimliksiz geçen organizatör kontrolü kalmamalı
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'public' AND p.proname NOT LIKE '\_%\_sys'
                  AND p.prosrc ~* 'auth\.uid\(\)\s+IS\s+NOT\s+NULL\s+AND\s+auth\.uid\(\)\s*<>\s*e\.organizer_id') THEN
        RAISE EXCEPTION 'kimliksiz geçen organizatör kontrolü hâlâ var';
    END IF;
END $$;

-- 5) Misafir: yalnız maçın/serinin organizatörü ekler; organizatör siler
CREATE OR REPLACE FUNCTION is_series_organizer(p_series UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT auth.uid() IS NOT NULL AND EXISTS (
        SELECT 1 FROM events WHERE (series_id = p_series OR id = p_series) AND organizer_id = auth.uid());
$$;
DROP POLICY IF EXISTS guests_write ON guests;
CREATE POLICY guests_write ON guests FOR ALL TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid() AND is_active_user()
                AND (event_id IS NULL OR is_event_organizer(event_id))
                AND (series_id IS NULL OR is_series_organizer(series_id)));
DROP POLICY IF EXISTS guests_organizer_delete ON guests;
CREATE POLICY guests_organizer_delete ON guests FOR DELETE TO authenticated
    USING ((event_id IS NOT NULL AND is_event_organizer(event_id))
        OR (series_id IS NOT NULL AND is_series_organizer(series_id)));

-- 4) Fonksiyon yetkileri: anon/PUBLIC kapalı, authenticated/service_role bugünkü hâliyle
DO $$
DECLARE r RECORD; v_service BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role');
BEGIN
    FOR r IN
        SELECT p.oid::regprocedure AS f,
               has_function_privilege('authenticated', p.oid, 'execute') AS auth_ok,
               v_service AND has_function_privilege('service_role', p.oid, 'execute') AS svc_ok
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p')
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
                            AND d.objid = p.oid AND d.deptype = 'e')      -- eklenti fonksiyonlarına dokunma
    LOOP
        IF r.auth_ok AND r.f::text NOT LIKE '\_%\_sys(%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.f); END IF;
        IF r.svc_ok THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.f); END IF;
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.f);
    END LOOP;
    -- PUBLIC'in varsayılan EXECUTE'u şemaya özgü değil, küresel: şema düzeyinde REVOKE onu kaldıramaz
    EXECUTE 'ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated';
    IF v_service THEN
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role';
    END IF;
END $$;

-- Kontrol (elle): hepsi false dönmeli
--   SELECT has_function_privilege('anon', 'complete_event(uuid)', 'execute'),
--          has_function_privilege('anon', 'ask_availability(uuid)', 'execute'),
--          has_function_privilege('anon', 'remind_payments(uuid)', 'execute');
-- Göçten sonra cron yolunu bir kez elle deneyin:  SELECT auto_complete_events();

-- Temizlik (elle, önce inceleyin): sahibi maçın/serinin organizatörü olmayan misafirler.
-- Silme kararı ürün sahibinindir; satırları gözden geçirip gerekirse SELECT yerine DELETE yazın.
--   SELECT g.* FROM guests g
--    WHERE (g.event_id  IS NOT NULL AND NOT EXISTS (SELECT 1 FROM events e WHERE e.id = g.event_id AND e.organizer_id = g.owner_id))
--       OR (g.series_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM events e WHERE (e.series_id = g.series_id OR e.id = g.series_id)
--                                                                         AND e.organizer_id = g.owner_id));
