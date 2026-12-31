-- EKSİK VAR — Kurulum envanteri (SALT OKUMA: hiçbir şey yazmaz, Supabase SQL Editor → Run)
-- Canlı veritabanında KURULUM_SIRASI.txt'teki her göçün izi var mı? "eksik" görünen dosyaları listedeki sırayla
-- SQL Editor'de çalıştırın (her göç yeniden çalıştırılabilir ve ön koşulu yoksa hiçbir şey yazmadan durur).
-- İz: göçün oluşturduğu ayırt edici bir nesne (fonksiyon/tablo/sütun) ya da fonksiyon gövdesindeki düzeltme.
-- Not: bazı eski düzeltmeler (yetki-anon, koruma-duzelt, guven-duzelt) sonradan setup.sql / guven-vitrini.sql'e
-- katıldı; izleri o dosyalarla birlikte "var" görünür — bu doğrudur, ayrıca çalıştırmak gerekmez. Aynı nedenle
-- setup.sql'in güncel hâli yeniden çalıştırılmış bir projede yetki-anon, yoklama-kodu, basvuru-koruma, katilim-gizlilik,
-- kadro-kilit, seri-devam, iptal-bildirim, teklif-koruma, gizlilik-sunucu, mac-gunu, duzenleme-bildirim, kullanici-gizli-alanlar, sohbet-rol-kilit ve tamamla-koruma da "var" görünür (setup.sql bu düzeltmeleri içerir).

-- 1) Üç kritik nesne (güven puanı ve kısaltılmış organizatör adı bunlara bağlı)
select
  to_regprocedure('public.guven_hesapla(uuid)') is not null                         as guven_hesapla_var,
  to_regprocedure('public.kisa_ad(text)') is not null                               as kisa_ad_var,
  to_regprocedure('public.public_event(uuid)') is not null                          as public_event_var,
  to_regprocedure('public.tr_saat(timestamptz,text)') is not null                   as tr_saat_var,
  coalesce(pg_get_functiondef(to_regprocedure('public.public_event(uuid)')) like '%kisa_ad(u.full_name)%', false)
                                                                                    as public_event_ad_kisaltiyor,
  to_regprocedure('public.guven_hesapla(uuid)') is not null
  and coalesce(pg_get_functiondef(to_regprocedure('public.trg_participant_attendance()')) like '%guven_hesapla%', false)
                                                                                    as yoklama_guven_hesapliyor;

-- 2) Göç göç envanter (sıra = KURULUM_SIRASI.txt)
with fn as (
  select p.proname, pg_get_functiondef(p.oid) as def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
),
kol as (
  select table_name || '.' || column_name as ad from information_schema.columns where table_schema = 'public'
),
iz(sira, dosya, var_mi, aciklama) as (values
  ( 1, 'setup.sql',              to_regclass('public.events') is not null,                       'events tablosu'),
  ( 2, 'seed_iller.sql',         (select count(*) >= 81 from public.cities where id between 1 and 81), '81 il'),
  ( 3, 'seed_sahalar.sql',       exists (select 1 from public.venues where source = 'osm'),      'OSM sahaları'),
  ( 4, 'lig-vitrini.sql',        to_regclass('public.lig_ilanlari') is not null,                 'lig_ilanlari'),
  ( 5, 'odeme-kolay.sql',        exists (select 1 from fn where proname = 'organizer_iban'),     'organizer_iban()'),
  ( 6, 'odeme-bolustur.sql',     exists (select 1 from fn where proname = 'rebalance_price'),    'rebalance_price()'),
  ( 7, 'eksik-alarmi.sql',       exists (select 1 from fn where proname = 'trg_event_alarm'),    'trg_event_alarm()'),
  ( 8, 'gorev-arayan.sql',       exists (select 1 from kol where ad = 'events.gorev_hakem'),     'events.gorev_hakem'),
  ( 9, 'herkese-acik.sql',       exists (select 1 from fn where proname = 'public_feed'),        'public_feed() + kisa_ad()'),
  (10, 'bos-saat.sql',           to_regclass('public.bos_saatler') is not null,                  'bos_saatler'),
  (11, 'saat-dilimi.sql',        exists (select 1 from fn where proname = 'ask_availability' and def like '%Europe/Istanbul%'),
                                                                                                 'ask_availability Türkiye saati'),
  (12, 'guven-vitrini.sql',      exists (select 1 from fn where proname = 'guven_hesapla'),      'guven_hesapla()'),
  (13, 'davet.sql',              exists (select 1 from kol where ad = 'users.davet_sayisi'),     'users.davet_sayisi'),
  (14, 'koruma-duzelt.sql',      exists (select 1 from fn where proname = 'koru_guven' and def like '%auth.uid() = new.id%'),
                                                                                                 'koru_guven auth.uid() kontrolü'),
  (15, 'guven-duzelt.sql',       exists (select 1 from fn where proname = 'guven_hesapla'),      'guven_hesapla() (vitrinle aynı)'),
  (16, 'chat-gizli.sql',         exists (select 1 from fn where proname = 'chat_dosyasi_okunur'),'chat_dosyasi_okunur()'),
  (17, 'yetki-anon.sql',         exists (select 1 from fn where proname = 'misafiri_gorebilir_mi'), 'misafiri_gorebilir_mi()'),
  (18, 'odeme-guvenli.sql',      exists (select 1 from fn where proname = 'dekont_gecerli_mi'),  'dekont_gecerli_mi()'),
  (19, 'push-belirteci.sql',     exists (select 1 from fn where proname = 'claim_push_token'),   'claim_push_token()'),
  (20, 'lig-sayac-tekil.sql',    to_regclass('public.lig_etkilesim') is not null,                'lig_etkilesim'),
  (21, 'yoklama-kodu.sql',       to_regclass('public.yoklama_kodlari') is not null,              'yoklama_kodlari'),
  (22, 'gorev-kosul.sql',        exists (select 1 from fn where proname = 'trg_event_gorev_kapat'), 'trg_event_gorev_kapat()'),
  (23, 'e2e-izole.sql',          exists (select 1 from fn where proname = 'e2e_hesap_sil'),      'e2e_hesap_sil() + test şehri 999'),
  (24, 'kurulum-sapma-onar.sql', exists (select 1 from fn where proname = 'kisa_ad' and def like '%[[:space:]]%')
                                 and exists (select 1 from fn where proname = 'trg_participant_attendance' and def like '%guven_hesapla%')
                                 -- 3. bölümün sütun izinleri: var olan her sonradan gelen sütun istemciye açık mı
                                 -- (göçler bu izinleri vermiyor; setup.sql sütun yoksa atlıyor → yalnız bu dosya onarır)
                                 and not exists (select 1 from information_schema.columns k
                                   where k.table_schema = 'public' and (
                                     (k.table_name = 'users' and k.column_name in ('guven_puani','kurucu','katilim_seri','odeme_pct','odeme_sayisi',
                                        'hesap_turu','hesap_onay','alarm_gunler','alarm_saat_bas','alarm_saat_bit','alarm_tum_il','davet_sayisi','alarm_hs_bas','alarm_hs_bit')
                                      and not has_column_privilege('authenticated', 'public.users', k.column_name, 'SELECT'))
                                  or (k.table_name = 'users' and k.column_name in ('alarm_gunler','alarm_saat_bas','alarm_saat_bit','alarm_tum_il','alarm_hs_bas','alarm_hs_bit')
                                      and not has_column_privilege('authenticated', 'public.users', k.column_name, 'UPDATE'))
                                  -- case: has_column_privilege yok olan sütunda hata verir (users.alarm_tum_il satırında events'e bakmasın)
                                  or case when k.table_name = 'events' and k.column_name in ('gorev_hakem','gorev_medya','total_cost','alarm_tum_il')
                                      then not (has_column_privilege('authenticated', 'public.events', k.column_name, 'INSERT')
                                            and has_column_privilege('authenticated', 'public.events', k.column_name, 'UPDATE'))
                                      else false end)),
                                                                                                 'kisa_ad ters bölüsüz + yoklama→guven_hesapla + sütun izinleri'),
  (25, 'basvuru-koruma.sql',     exists (select 1 from fn where proname = 'trg_application_party_guard' and def like '%new.status is distinct from old.status%'),
                                                                                                 'party_guard status denetimi'),
  (26, 'icerik-sikayet.sql',     exists (select 1 from fn where proname = 'icerik_gizli_mi'),    'icerik_gizli_mi()'),
  (27, 'katilim-gizlilik.sql',   exists (select 1 from fn where proname = 'katilim_gorur'),      'katilim_gorur()'),
  (28, 'kadro-kilit.sql',        exists (select 1 from fn where proname = 'trg_application_update' and def ilike '%for update%'),
                                                                                                 'trg_application_update FOR UPDATE'),
  (29, 'hizli-katilim.sql',      exists (select 1 from fn where proname = 'hizli_uygun'),        'hizli_uygun()'),
  (30, 'seri-devam.sql',         exists (select 1 from fn where proname = 'seri_devam_ac'),      'seri_devam_ac()'),
  (31, 'iptal-bildirim.sql',     exists (select 1 from fn where proname = '_iptal_bildir'),      '_iptal_bildir()'),
  (32, 'teklif-koruma.sql',      exists (select 1 from fn where proname = 'offer_karari' and def like '%is distinct from (old.kind%')
                                 and not has_column_privilege('authenticated', 'public.offers', 'team_id', 'UPDATE'),
                                                                                                 'offer_karari kimlik denetimi + yalnız status güncellenir'),
  (33, 'gizlilik-sunucu.sql',    exists (select 1 from fn where proname = 'iletisim_izinli')
                                 and exists (select 1 from fn where proname = 'my_waitlist_rank')
                                 and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'waitlist'
                                                  and policyname = 'p_wait_read' and qual = 'true'),
                                                                                                 'iletisim_izinli() + my_waitlist_rank() + waitlist okuma kuralı'),
  (34, 'mac-gunu.sql',           exists (select 1 from fn where proname = 'set_match_day_status')
                                 and exists (select 1 from fn where proname = 'send_event_reminders' and def like '%mac_gunu%'),
                                                                                                 'set_match_day_status() + send_event_reminders()'),
  (35, 'eksik-duzenle.sql',      exists (select 1 from fn where proname = 'trg_event_eksik_durum')
                                 and exists (select 1 from pg_trigger where tgname = 'event_eksik_alarm' and tgrelid = 'public.events'::regclass),
                                                                                                 'event_eksik_durum + event_eksik_alarm tetikleyicileri'),
  (36, 'puan-yorum-koruma.sql',  exists (select 1 from fn where proname = 'public_reviews')
                                 and exists (select 1 from information_schema.columns where table_schema = 'public'
                                              and table_name = 'reports' and column_name = 'rating_id')
                                 and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ratings'
                                                  and policyname = 'p_ratings_read' and qual = 'true'),
                                                                                                 'public_reviews() + reports.rating_id + ratings okuma kuralı'),
  (37, 'hesap-silme-gercek.sql', exists (select 1 from fn where proname = '_hesap_icerik_sil')
                                 and exists (select 1 from pg_trigger where tgname = 'on_auth_user_deleted')
                                 and not exists (select 1 from pg_constraint where conrelid = 'public.users'::regclass
                                                  and confrelid = 'auth.users'::regclass),
                                                                                                 '_hesap_icerik_sil() + auth silme tetikleyicisi (FK yok)'),
  (38, 'web-varim.sql',          exists (select 1 from fn where proname = 'web_varim_gonder')
                                 and to_regclass('public.web_varim') is not null,
                                                                                                 'web_varim tablosu + web_varim_gonder() (uygulamasız Varım)'),
  (39, 'posts-guncelle-mvp.sql', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'posts' and policyname = 'p_posts_update')
                                 and exists (select 1 from fn where proname = 'trg_posts_guncelle')
                                 and exists (select 1 from fn where proname = 'trg_mvp_check' and def like '%new.voted_id) or e.organizer_id = new.voted_id%'),
                                                                                                 'p_posts_update + trg_posts_guncelle() + MVP oy alan kadro içi'),
  (40, 'duzenleme-bildirim.sql', exists (select 1 from fn where proname = 'event_update_audience')
                                 and exists (select 1 from fn where proname = 'event_updated_notice' and def like '%degisiklik_bekleyen%'),
                                                                                                 'event_updated_notice() farkı yazar + event_update_audience()'),
  (41, 'yedek-terfi.sql',        exists (select 1 from fn where proname = 'yedek_terfi')
                                 and exists (select 1 from fn where proname = 'withdraw_application')
                                 and exists (select 1 from fn where proname = 'account_deletion_summary')
                                 and exists (select 1 from fn where proname = 'trg_application_reapply')
                                 and exists (select 1 from fn where proname = 'trg_application_after_insert' and def like '%from_waitlist%'),
                                                                                                 'yedek_terfi() + withdraw_application() + account_deletion_summary() + yeniden başvuru'),
  (42, 'alarm-erisim.sql',       exists (select 1 from fn where proname = 'alarm_erisim_tahmini')
                                 and exists (select 1 from fn where proname = 'trg_event_alarm' and def like '%alarm_alicilari%')
                                 and exists (select 1 from fn where proname = 'eksik_alarm_yay' and def like '%alarm_alicilari%'),
                                                                                                 'alarm_erisim_tahmini() + alarm_alicilari() tek kural'),
  (43, 'kullanici-gizli-alanlar.sql', exists (select 1 from fn where proname = 'me_hesap'),  'me_hesap()'),
  (44, 'alarm-hafta-sonu.sql',   exists (select 1 from kol where ad = 'users.alarm_hs_bas')
                                 and exists (select 1 from fn where proname = 'alarm_son_cagri')
                                 and exists (select 1 from fn where proname = 'alarm_alicilari' and def like '%alarm_pencerede%'),
                                                                                                 'users.alarm_hs_bas + alarm_son_cagri() + hafta sonu penceresi'),
  (45, 'sohbet-rol-kilit.sql',   not has_column_privilege('authenticated', 'public.conversation_members', 'role', 'UPDATE')
                                 and not has_column_privilege('authenticated', 'public.conversation_members', 'conversation_id', 'UPDATE')
                                 and not has_column_privilege('authenticated', 'public.conversation_members', 'role', 'INSERT')
                                 and has_column_privilege('authenticated', 'public.conversation_members', 'last_read_message_id', 'UPDATE')
                                 and exists (select 1 from fn where proname = 'pin_message' and def like '%gecersiz%'),
                                                                                                 'conversation_members role/conversation_id kilitli + pin_message aynı sohbet denetimi'),
  (46, 'lansman-paneli.sql',     exists (select 1 from fn where proname = 'admin_lansman'),
                                                                                                 'admin_lansman() (yönetim → Özet: lansman paneli)'),
  (47, 'tamamla-koruma.sql',     exists (select 1 from fn where proname = 'complete_event' and def like '%kapali_ilan%' and def like '%finalize_due_mvps%')
                                 and exists (select 1 from fn where proname = 'finalize_due_mvps' and def like '%skip locked%'),
                                                                                                 'complete_event idempotent + iptal koruması + fırsatçı MVP')
)
select sira, dosya, case when var_mi then 'var' else 'EKSİK' end as durum, aciklama
from iz order by sira;

-- 3) MVP zamanlayıcısı (pg_cron): 'eksikvar-mvp' satırı finalize_due_mvps() çağırmalı. Satır yoksa ya da pg_cron kurulu
--    değilse MVP yalnız organizatör bir maçı tamamladığında kesinleşir (tamamla-koruma.sql'i pg_cron açıkken yeniden çalıştırın).
do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'MVP cron: pg_cron kurulu değil';
  elsif exists (select 1 from cron.job where jobname = 'eksikvar-mvp' and command ilike '%finalize_due_mvps%') then
    raise notice 'MVP cron: var (eksikvar-mvp)';
  else
    raise notice 'MVP cron: EKSİK — tamamla-koruma.sql çalıştırın (select * from cron.job where command ilike ''%%mvp%%'')';
  end if;
end $$;
