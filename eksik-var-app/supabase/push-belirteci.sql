-- EKSİK VAR — Push belirteci tek sahipli (bir kez, Supabase SQL Editor → Run; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · Çıkışta users.push_token temizlenmiyordu; aynı telefonda başka hesap açılınca aynı Expo belirteci iki
--     satırda kalıyor, önceki hesabın bildirimleri (başvuru, ödeme, mesaj) yeni kullanıcının ekranına düşüyordu.
-- Çözüm:
--   · claim_push_token(p_token): belirteci oturum kullanıcısına yazar ve AYNI belirteci taşıyan diğer satırları
--     boşaltır (push_token_tek_sahip tetikleyicisi; doğrudan update yapan eski sürümler için de). Uygulama (api.savePushToken) bunu çağırır; çıkışta ayrıca kendi satırını boşaltır.
--     Çevrimdışı çıkışta istemci temizleyemezse, yeni hesap girişte belirteci sahiplenince eski satır temizlenir.
--   · Kurulu projelerde var olan çift kayıtlar: bir belirteç birden fazla satırdaysa hepsi boşaltılır; her cihaz
--     uygulama açılışında belirtecini yeniden kaydeder (doğru sahibine).
set search_path = public;

create or replace function public.claim_push_token(p_token text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tok text := nullif(btrim(coalesce(p_token, '')), '');
begin
  if me is null then perform public.hata('yetki_yok'); end if;
  if tok is not null and (length(tok) > 200 or tok !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$') then
    perform public.hata('gecersiz_belirtec');
  end if;
  -- Aynı belirteci taşıyan diğer satırlar push_token_tek_sahip tetikleyicisiyle boşaltılır
  update public.users set push_token = tok where id = me;
end $$;

revoke all on function public.claim_push_token(text) from public, anon;
grant execute on function public.claim_push_token(text) to authenticated;

-- Eski uygulama sürümleri belirteci doğrudan `update users set push_token=…` ile yazar; tetikleyici aynı
-- belirteci taşıyan diğer satırları o anda boşaltır (sürüm fark etmeksizin tek sahip).
create or replace function public.push_token_tek_sahip()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.push_token is not null and new.push_token is distinct from old.push_token then
    update public.users set push_token = null where push_token = new.push_token and id <> new.id;
  end if;
  return new;
end $$;
revoke all on function public.push_token_tek_sahip() from public, anon, authenticated;
drop trigger if exists push_token_tek_sahip on public.users;
create trigger push_token_tek_sahip before update of push_token on public.users
  for each row execute function public.push_token_tek_sahip();

-- Var olan çift belirteçleri temizle (kime ait olduğu bilinemez; cihaz açılışta yeniden sahiplenir)
update public.users u set push_token = null
 where u.push_token is not null
   and exists (select 1 from public.users o where o.push_token = u.push_token and o.id <> u.id);

-- Bir belirteç en fazla bir hesapta (claim_push_token bunu korur; bu indeks son güvencedir)
create unique index if not exists users_push_token_tek on public.users (push_token) where push_token is not null;
