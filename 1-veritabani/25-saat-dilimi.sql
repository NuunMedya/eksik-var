-- ============================================================
--  EKSİK VAR — 24. migrasyon: Bildirim ve sohbet metinlerinde Türkiye saati
--  Sorun: events.event_date / offer_expires_at timestamptz; veritabanı UTC.
--  to_char(e.event_date, 'DD.MM HH24:MI') TSİ 21:00 maçı "18:00" yazıyordu,
--  gece yarısından sonraki maçlarda gün de kayıyordu.
--  Çözüm: public.tr_saat(ts, fmt) = to_char(ts AT TIME ZONE 'Europe/Istanbul', fmt)
--  ve bu biçimlemeyi yapan bütün sunucu fonksiyonları buna geçer.
--
--  Kullanım: Supabase → SQL Editor → bu dosyayı yapıştır → Run. Bir kez yeter;
--  yeniden çalıştırmak güvenlidir (değişecek fonksiyon kalmadıysa hiçbir şey yapmaz).
--  Hangi şema kuruluysa (1-veritabani/supabase_kurulum.sql ya da
--  eksik-var-app/supabase/setup.sql) onda çalışır: canlıdaki fonksiyon
--  tanımlarını pg_get_functiondef ile okur, yalnız ilgili çağrıları değiştirip
--  CREATE OR REPLACE eder. Tablo/alan değişmez, RLS ve yetkiler korunur.
--  Geçmiş bildirimlerin metni düzelmez (ileriye dönük).
-- ============================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.tr_saat(ts timestamptz, fmt text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT to_char(ts AT TIME ZONE 'Europe/Istanbul', fmt)
$$;
GRANT EXECUTE ON FUNCTION public.tr_saat(timestamptz, text) TO PUBLIC;

DO $mig$
DECLARE
    f      record;
    eski   text;
    yeni   text;
    sayi   int := 0;
BEGIN
    FOR f IN
        SELECT p.oid, p.oid::regprocedure AS ad
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.prokind = 'f'
           AND p.proname <> 'tr_saat'
           AND (p.prosrc ~* 'to_char\((e|new)\.(event_date|offer_expires_at),'
                OR p.prosrc ~* 'v_next_date::date <= e\.recurrence_until')
    LOOP
        eski := pg_get_functiondef(f.oid);
        -- to_char(e.event_date, …) / to_char(NEW.offer_expires_at, …) → public.tr_saat(…)
        yeni := regexp_replace(eski, 'to_char\(((e|new)\.(event_date|offer_expires_at)),',
                               'public.tr_saat(\1,', 'gi');
        -- haftalık seri bitişi Türkiye tarihine göre (00:00–03:00 maçlarında son hafta kaymasın)
        yeni := replace(yeni, 'v_next_date::date <= e.recurrence_until',
                        '(v_next_date at time zone ''Europe/Istanbul'')::date <= e.recurrence_until');
        IF yeni <> eski THEN
            EXECUTE yeni;
            sayi := sayi + 1;
            RAISE NOTICE 'saat dilimi düzeltildi: %', f.ad;
        END IF;
    END LOOP;
    RAISE NOTICE 'toplam % fonksiyon güncellendi', sayi;
END
$mig$;

COMMIT;
