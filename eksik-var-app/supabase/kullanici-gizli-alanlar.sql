-- EKSİK VAR — Kullanıcının gizli alanları yalnız kendisine (Supabase SQL Editor → Run; yeniden çalıştırılabilir,
-- alan silmez; KURULUM_SIRASI.txt'in SONUNDA)
--
-- Sorun (KVKK): p_users_read herkese açık (using true) ve sütun izni status_reason, suspended_until, sessiz saatler
-- (quiet_*) ve bildirim tercihlerini (notif_*) her girişli kullanıcıya veriyordu. Anon anahtarı istemcide olduğu için
-- herhangi bir kullanıcı
--   /rest/v1/users?select=username,status_reason,suspended_until&status=neq.aktif
-- ile askıya alınanların listesini ve yöneticinin yazdığı serbest metinli gerekçeyi ('Taciz şikayetleri (3)' gibi)
-- toplu indirebiliyordu; aynı sorgu herkesin sessiz saatlerini de veriyordu.
--
-- Çözüm:
--   · Bu sütunların SELECT izni authenticated/anon'dan alınır. Kişi kendi değerlerini me_hesap() RPC'siyle okur.
--   · status kalır (başkaları yalnız 'askıda mı' bilgisini görür). contact_mode ve contact_scope kalır: istemci
--     başkasına mesaj düğmesini gösterip göstermeyeceğine bunlarla karar veriyor (contactRules, src/data.js);
--     kapsam sunucuda da iletisim_izinli() ile denetleniyor.
--   · UPDATE izinleri değişmez: kişi kendi tercihlerini yazmaya devam eder (UPDATE ... WHERE id = auth.uid()
--     yalnız id'yi okur).
--   · Sunucu tarafı okumalar (push_izinli, eksik_alarm_yay, trg_event_alarm, aktif_mi) security definer olduğu
--     için etkilenmez.
--
-- YAYIN SIRASI ŞART: önce istemci (USER_COLS bu sütunları artık istemiyor; EAS Update), kullanıcıların çoğu yeni
-- sürüme geçtikten SONRA bu dosya. Tersi yapılırsa eski istemcinin her profil/ilan sorgusu 42501 alır.
--
-- Kontrol (salt okuma):
--   select column_name, has_column_privilege('authenticated', 'public.users', column_name, 'SELECT') okunur
--     from information_schema.columns where table_schema = 'public' and table_name = 'users' order by 1;
set search_path = public;

do $$
begin
  if to_regclass('public.users') is null then
    raise exception 'Önce setup.sql çalıştırın (public.users yok)';
  end if;
end $$;

-- 1) Kendi gizli alanlarım: yalnız auth.uid() satırı ------------------------------------------------------------
create or replace function public.me_hesap() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'status_reason', u.status_reason, 'suspended_until', u.suspended_until,
           'quiet_enabled', u.quiet_enabled, 'quiet_start', u.quiet_start, 'quiet_end', u.quiet_end,
           'notif_basvuru', u.notif_basvuru, 'notif_mesaj', u.notif_mesaj,
           'notif_hatirlatma', u.notif_hatirlatma, 'notif_yakin', u.notif_yakin)
    from public.users u
   where u.id = auth.uid()
$$;
revoke all on function public.me_hesap() from public, anon;
grant execute on function public.me_hesap() to authenticated;

-- 2) Başkalarına kapat -------------------------------------------------------------------------------------------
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
