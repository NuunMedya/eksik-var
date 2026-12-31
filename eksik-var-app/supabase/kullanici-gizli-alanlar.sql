-- EKSİK VAR — Kullanıcının gizli alanları yalnız kendisine, 1. AŞAMA: me_hesap() (Supabase SQL Editor → Run;
-- yeniden çalıştırılabilir, alan silmez, yalnız EKLER; eski istemciyi etkilemez)
--
-- Sorun (KVKK): p_users_read herkese açık (using true) ve sütun izni status_reason, suspended_until, sessiz saatler
-- (quiet_*) ve bildirim tercihlerini (notif_*) her girişli kullanıcıya veriyordu. Anon anahtarı istemcide olduğu için
-- herhangi bir kullanıcı
--   /rest/v1/users?select=username,status_reason,suspended_until&status=neq.aktif
-- ile askıya alınanların listesini ve yöneticinin yazdığı serbest metinli gerekçeyi ('Taciz şikayetleri (3)' gibi)
-- toplu indirebiliyordu; aynı sorgu herkesin sessiz saatlerini de veriyordu.
--
-- Çözüm (iki aşama, puan-yorum-koruma → puan-yorum-anonim ile aynı desen):
--   1) BU DOSYA: me_hesap() — kişi kendi gizli alanlarını RPC'yle okur. Yeni istemci (USER_COLS bu sütunları
--      istemez) bunu kullanır; RPC yoksa kendi satırına düşer.
--   2) kullanici-gizli-alanlar-kapat.sql: bu sütunların SELECT izni başkalarından alınır. Ancak yeni istemci
--      (EAS Update) kullanıcılara ulaştıktan SONRA, elle; KURULUM_SIRASI.txt'te henüz yok.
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
