-- EKSİK VAR — Başvuru koruması (bir kez, Supabase SQL Editor → Run; setup.sql'den SONRA; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · p_app_update politikası başvurana ve organizatöre satırın tamamını açıyordu; sütun izinleri
--     status ve offer_expires_at'i de istemciye veriyordu. application_party_guard yalnız onay
--     bayraklarına bakıyordu, status'a bakmıyordu.
--   · Sonuç: başvuran kendi JWT'siyle `update applications set status = 'onaylandi'` yazınca
--     trg_application_update onu organizatör onayı olmadan kadroya (ve grup sohbetine — telefon/IBAN
--     paylaşılan yer) alıyordu. Organizatör de davet ettiği kişiyi rızası olmadan aynı yoldan
--     kadroya yazabiliyordu. Başvuran yedek teklifinin süresini (offer_expires_at) uzatabiliyordu.
-- Çözüm (koruyucu tetikleyici, istemci akışı değişmez):
--   · Kural yalnız istemci yazmalarına uygulanır (current_user = authenticated/anon). SECURITY DEFINER
--     RPC'ler ve tetikleyiciler sahibin rolüyle çalıştığı için (leave_event, invite_user, yedek teklifi,
--     yaptırım) etkilenmez; bu yüzden fonksiyon SECURITY INVOKER'dır.
--   · organizer_approved → yalnız organizatör; applicant_approved → yalnız başvuran; ikisi de yalnız 'beklemede'.
--   · status istemciden yalnız 'beklemede' → 'reddedildi' (organizatör ret / başvuran davet reddi)
--     ya da 'beklemede' → 'iptal' (başvuran) olabilir. 'onaylandi' yalnız çift onayla tetikleyiciden gelir.
--   · event_id, applicant_id, invited_by, from_waitlist, offer_expires_at, conversation_id, created_at istemciden değişmez.
--   · position yalnız 'beklemede' iken: organizatör ya da organizatör onayından önce başvuran.
--   · İhlal: 'yetki_yok' (uygulama "Bu işlem için yetkin yok" gösterir).

create or replace function public.trg_application_party_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); v_app boolean; v_org boolean;
begin
  -- definer RPC'ler/tetikleyiciler sahibin rolüyle çalışır: sistem yolu serbest
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if v_uid is null then perform public.hata('yetki_yok'); end if;
  v_app := v_uid = old.applicant_id;
  v_org := coalesce(public.organizatoru_mu(old.event_id, v_uid), false);
  if not (v_app or v_org) then perform public.hata('yetki_yok'); end if;

  -- değişmez alanlar
  if new.event_id is distinct from old.event_id or new.applicant_id is distinct from old.applicant_id
     or new.invited_by is distinct from old.invited_by or new.from_waitlist is distinct from old.from_waitlist
     or new.offer_expires_at is distinct from old.offer_expires_at
     or new.conversation_id is distinct from old.conversation_id or new.created_at is distinct from old.created_at then
    perform public.hata('yetki_yok');
  end if;

  -- onaylar: her taraf yalnız kendi onayını, yalnız bekleyen başvuruda
  if new.organizer_approved is distinct from old.organizer_approved
     and (not v_org or old.status <> 'beklemede') then
    perform public.hata('yetki_yok');
  end if;
  if new.applicant_approved is distinct from old.applicant_approved
     and (not v_app or old.status <> 'beklemede') then
    perform public.hata('yetki_yok');
  end if;

  -- mevki: bekleyen başvuruda organizatör, ya da organizatör onaylamadan önce başvuran
  if new.position is distinct from old.position
     and not (old.status = 'beklemede' and (v_org or (v_app and not old.organizer_approved))) then
    perform public.hata('yetki_yok');
  end if;

  -- durum: istemci yalnız bekleyen başvuruyu reddeder ya da geri çeker
  if new.status is distinct from old.status then
    if old.status <> 'beklemede'
       or not ((new.status = 'reddedildi' and (v_org or v_app)) or (new.status = 'iptal' and v_app)) then
      perform public.hata('yetki_yok');
    end if;
  end if;
  return new;
end $$;

-- application_party_guard < application_update (alfabetik): koruma, çift onay dönüşümünden ÖNCE çalışır
drop trigger if exists application_party_guard on public.applications;
create trigger application_party_guard before update on public.applications
  for each row execute function public.trg_application_party_guard();

-- Yedek teklifinin süresi yalnız sunucuda yazılır (alan durur, istemci yazma izni kalkar)
revoke update (offer_expires_at) on public.applications from authenticated;

grant execute on function public.trg_application_party_guard() to authenticated;
revoke execute on function public.trg_application_party_guard() from public, anon;

-- Denetim (elle, bir kez): organizatör onayı olmadan kadroya girmiş başvurular.
-- Davetler (invited_by dolu) ve yedek teklifleri organizatör onaylı açılır; burada çıkan satır şüphelidir.
--   select a.id, a.event_id, a.applicant_id, a.created_at
--     from public.applications a
--    where a.status = 'onaylandi' and not a.organizer_approved;
--   select a.id, a.event_id, a.applicant_id
--     from public.applications a
--    where a.status = 'onaylandi' and a.invited_by is not null and not a.applicant_approved;
