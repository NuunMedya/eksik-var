-- EKSİK VAR — Kullanıcının gizli alanları yalnız kendisine, 2. AŞAMA: sütunları başkalarına kapat
-- (bir kez, Supabase SQL Editor → Run; kullanici-gizli-alanlar.sql'den SONRA; yeniden çalıştırılabilir, alan silmez).
--
-- ⚠ YAYIN SIRASI: Bu dosyayı ancak USER_COLS'ta status_reason/suspended_until/quiet_*/notif_* İSTEMEYEN istemci
--   (EAS Update) kullanıcılara ulaştıktan SONRA çalıştırın. Eski istemci bu sütunları her profil, sohbet ve ilan
--   sorgusunda istediği için bu dosyadan sonra eski istemcide bu sorgular 42501 (permission denied) alır.
--   Bu yüzden KURULUM_SIRASI.txt'te henüz YOK; çalıştırdıktan sonra listenin sonuna ekleyin
--   (setup.sql yeniden çalışırsa bu sütunlara yine SELECT verir; o durumda bu dosya da yeniden çalıştırılmalı).
--
-- Yaptığı: status_reason, suspended_until, quiet_enabled, quiet_start, quiet_end, notif_basvuru, notif_mesaj,
--   notif_hatirlatma, notif_yakin sütunlarının SELECT izni public/anon/authenticated'dan alınır.
--   · status kalır (başkaları yalnız 'askıda mı' bilgisini görür).
--   · contact_mode ve contact_scope kalır: istemci başkasına mesaj düğmesini bunlarla gösterir (contactRules);
--     kapsam sunucuda iletisim_izinli() ile de denetlenir.
--   · UPDATE izinleri değişmez (UPDATE ... WHERE id = auth.uid() yalnız id'yi okur).
--   · push_izinli, aktif_mi, eksik_alarm_yay, trg_event_alarm security definer: etkilenmez.
--
-- Kontrol (salt okuma):
--   select column_name, has_column_privilege('authenticated', 'public.users', column_name, 'SELECT') okunur
--     from information_schema.columns where table_schema = 'public' and table_name = 'users' order by 1;
set search_path = public;

do $on$
begin
  if to_regprocedure('public.me_hesap()') is null then
    raise exception 'Önce kullanici-gizli-alanlar.sql çalıştırın (me_hesap gerekir)';
  end if;
end $on$;

revoke select (status_reason, suspended_until, quiet_enabled, quiet_start, quiet_end,
               notif_basvuru, notif_mesaj, notif_hatirlatma, notif_yakin) on public.users from public, anon, authenticated;

-- Tablo düzeyinde SELECT kalmışsa (ör. Supabase varsayılan izinleri geri geldiyse) sütun kısıtı işe yaramaz:
-- sessiz geçme, dur.
do $$
declare c text;
begin
  foreach c in array array['status_reason','suspended_until','quiet_enabled','quiet_start','quiet_end',
                           'notif_basvuru','notif_mesaj','notif_hatirlatma','notif_yakin'] loop
    if has_column_privilege('authenticated', 'public.users', c, 'SELECT') or has_column_privilege('anon', 'public.users', c, 'SELECT') then
      raise exception 'users.% hâlâ okunabiliyor: tablo düzeyinde SELECT izni var. Önce: revoke all on public.users from anon, authenticated; ardından setup.sql''deki sütun izinleri + kurulum-sapma-onar.sql', c;
    end if;
  end loop;
end $$;
