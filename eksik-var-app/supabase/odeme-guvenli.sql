-- EKSİK VAR — Güvenli "Ödedim" (bir kez, Supabase SQL Editor → Run; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · claim_payment durum güncellenmese de (ödemesi onaylanmış / muaf kişi bile) her çağrıda organizatöre
--     bildirim (→ push tetikleyicisi) yazıyordu; hız sınırı yoktu.
--   · claim_payment_proof herhangi bir dış bağlantıyı (kimlik avı sayfası dahil) "dekont" olarak kabul ediyordu.
-- Çözüm:
--   · Bildirim yalnız durum gerçekten değiştiyse; aynı maç + kullanıcı için 10 dakikada en çok 1 bildirim.
--   · Dekont yalnız kendi Storage'ımızdaki 'chat' kovasında, kullanıcının kendi klasöründe ve 'dekont-' ile
--     başlayan bir dosyaysa kabul edilir. Hem eski istemcinin gönderdiği herkese açık adres
--     (https://<proje>.supabase.co/storage/v1/object/public/chat/<uid>/dekont-…) hem de gizli kova
--     PR'ının (#4) gönderdiği çıplak yol (<uid>/dekont-…) geçerlidir. Aksi: hata('gecersiz_dekont').
set search_path = public;

alter table public.participants add column if not exists payment_proof_url text;   -- odeme-kolay.sql uygulanmamışsa

-- Dekont adresi/yolu bu kullanıcıya ait, bizim kovamızdaki bir dekont mu?
create or replace function public.dekont_gecerli_mi(p text, p_uid uuid) returns boolean
language sql immutable set search_path = public as $$
  with y as (
    select case
      when p ~ '^https://rxmngndtwndqbmlljhth\.supabase\.co/storage/v1/object/(public|sign|authenticated)/chat/'
        then split_part(split_part(regexp_replace(p, '^https://[^/]+/storage/v1/object/(public|sign|authenticated)/chat/', ''), '?', 1), '#', 1)
      when p ~* '^[a-z][a-z0-9+.-]*:' or p like '/%' then null           -- başka adres (http, file, data…)
      else split_part(p, '?', 1)
    end as yol
  )
  select p_uid is not null
     and yol is not null
     and yol not like '%..%'
     and yol not like '%//%'
     and yol like p_uid::text || '/dekont-%'
    from y
$$;

create or replace function public.claim_payment(p_event uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e record; p record;
begin
  select * into e from public.events where id = p_event;
  if e is null or not public.katilimci_mi(p_event, auth.uid()) then perform public.hata('yetki_yok'); end if;

  select payment_status, payment_claimed_at into p
    from public.participants where event_id = p_event and user_id = auth.uid()
     for update;
  -- Onaylanmış (odendi) ya da muaf: hiçbir şey değişmez, bildirim yok
  if p is null or p.payment_status not in ('bekliyor','odedim') then return; end if;
  -- Az önce zaten "ödedim" dedi: tekrar bildirim yok (10 dakikada en çok 1)
  if p.payment_status = 'odedim' and p.payment_claimed_at > now() - interval '10 minutes' then return; end if;

  update public.participants set payment_status = 'odedim', payment_claimed_at = now()
   where event_id = p_event and user_id = auth.uid() and payment_status in ('bekliyor','odedim');
  if not found then return; end if;

  insert into public.notifications (user_id, type, title, body, data)
  values (e.organizer_id, 'odeme', 'Ödeme bildirimi',
          (select full_name from public.users where id = auth.uid()) || ' "' || e.title || '" için ödedim dedi · onayla',
          jsonb_build_object('eventId', p_event));
end $$;
grant execute on function public.claim_payment(uuid) to authenticated;

create or replace function public.claim_payment_proof(p_event uuid, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := nullif(trim(p_url), '');
begin
  if v is not null and not public.dekont_gecerli_mi(v, auth.uid()) then perform public.hata('gecersiz_dekont'); end if;
  perform public.claim_payment(p_event);
  -- Dekont yalnız onay bekleyen iddiaya yazılır (onaylandıktan sonra dekont değiştirilemez)
  if v is not null then
    update public.participants set payment_proof_url = v
     where event_id = p_event and user_id = auth.uid() and payment_status = 'odedim';
  end if;
end $$;
grant execute on function public.claim_payment_proof(uuid, text) to authenticated;
