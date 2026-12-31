-- ============================================================================
-- EKSİK VAR · Teklif koruması (offers) — Supabase SQL Editor → Run
-- Yeniden çalıştırılabilir, geriye uyumlu, alan silmez. Sıra: KURULUM_SIRASI.txt'nin sonu (iptal-bildirim.sql'den sonra).
--
-- Sorun (ofis: uygulama-20261231-0644-1):
--   · p_of_ins yalnız from_user = auth.uid() bakıyordu; team_id'nin gönderenin (ya da alanın) takımı olduğu
--     denetlenmiyordu → iki hesapla kaptan onayı olmadan istenen takıma (ve takımın grup sohbetine) girilebiliyordu.
--   · p_of_upd'de with check yoktu ve offers tüm sütunlarıyla güncellenebiliyordu → gelen bir teklifte
--     PATCH {status:'kabul', kind:'takim', team_id:X} ile tek hesapla X takımına girilebiliyordu.
--
-- Çözüm:
--   1) p_of_ins: takim → takım gönderenin; kulup → takım alanın (kaptan); oyuncu → takım yok;
--      engelli kişiler arasında teklif yok; yeni teklif hep 'bekliyor'.
--   2) UPDATE yetkisi yalnız status sütununa; p_of_upd'ye with check.
--   3) offer_karari(): kind/team_id/from_user/to_user/created_at değişirse 'yetki_yok';
--      kabul anında takım sahipliği yeniden denetlenir (bu göçten önce yazılmış bekleyen teklifler de durur).
-- İstemci yalnız {status} yolladığı için eski sürümler kırılmaz. setup.sql aynı tanımlarla güncellendi;
-- setup.sql yeniden çalıştırılsa da bu yama ezilmez.
--
-- ELLE DENETİM (salt okuma; uygulamadan sonra bir kez çalıştırın, sonucu silmeden inceleyin):
--   Son 60 günde teklif kabulüyle takıma girmiş, ama teklifi takım sahibi dışından gelen (takim) ya da
--   takım sahibi dışındakine yapılmış (kulup) kayıtlar:
--   select o.id as teklif, o.kind, o.decided_at, t.name as takim, t.owner_id as sahip,
--          o.from_user, o.to_user, tm.user_id as eklenen, tm.joined_at
--     from public.offers o
--     join public.teams t on t.id = o.team_id
--     left join public.team_members tm on tm.team_id = o.team_id
--          and tm.user_id = case when o.kind = 'takim' then o.to_user else o.from_user end
--    where o.status = 'kabul' and o.kind in ('takim','kulup')
--      and o.decided_at > now() - interval '60 days'
--      and t.owner_id <> case when o.kind = 'takim' then o.from_user else o.to_user end
--    order by o.decided_at desc;
-- ============================================================================
set search_path = public;

do $$ begin
  if to_regclass('public.offers') is null or to_regprocedure('public.engel_var(uuid,uuid)') is null then
    raise exception 'Önce setup.sql çalıştırın (offers tablosu / engel_var() yok)';
  end if;
end $$;

-- 1) Ekleme kuralı
drop policy if exists p_of_ins on public.offers;
create policy p_of_ins on public.offers for insert to authenticated with check (
  from_user = auth.uid()
  and status = 'bekliyor' and decided_at is null
  and not public.engel_var(from_user, to_user)
  and case kind
        when 'takim'  then team_id is not null and exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
        when 'kulup'  then team_id is not null and exists (select 1 from public.teams t where t.id = team_id and t.owner_id = to_user)
        when 'oyuncu' then team_id is null
        else false
      end);

-- 2) Güncelleme: yalnız taraflar, yalnız status
drop policy if exists p_of_upd on public.offers;
create policy p_of_upd on public.offers for update to authenticated
  using (to_user = auth.uid() or from_user = auth.uid())
  with check (to_user = auth.uid() or from_user = auth.uid());
revoke update on public.offers from authenticated;
grant select, insert on public.offers to authenticated;
grant update (status) on public.offers to authenticated;

-- 3) Karar tetikleyicisi
create or replace function public.offer_karari() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status <> 'bekliyor' then raise exception 'teklif_kapali'; end if;
  -- teklifin kimliği değişmez (sütun yetkisi yalnız status'a açık; bu satır yönetici/eski kurulum için de korur)
  if (new.kind, new.team_id, new.from_user, new.to_user, new.created_at)
     is distinct from (old.kind, old.team_id, old.from_user, old.to_user, old.created_at) then
    raise exception 'yetki_yok';
  end if;
  if new.status in ('kabul','ret') and auth.uid() <> old.to_user then raise exception 'yetki_yok'; end if;
  if new.status = 'iptal' and auth.uid() <> old.from_user then raise exception 'yetki_yok'; end if;
  -- kabul anında takım sahipliği yeniden denetlenir (kural öncesi yazılmış ya da sahibi değişmiş teklifler)
  if new.status = 'kabul' and new.kind in ('takim','kulup') and not exists (
       select 1 from public.teams t where t.id = new.team_id
          and t.owner_id = case when new.kind = 'takim' then new.from_user else new.to_user end) then
    raise exception 'yetki_yok';
  end if;
  new.decided_at := now();
  if new.status = 'kabul' and new.team_id is not null and new.kind in ('takim','kulup') then
    insert into public.team_members (team_id, user_id)
    values (new.team_id, case when new.kind = 'takim' then new.to_user else new.from_user end)
    on conflict do nothing;
  end if;
  if new.status = 'kabul' or new.status = 'ret' then
    insert into public.notifications (user_id, type, title, body, data)
    values (new.from_user, 'teklif', case when new.status='kabul' then 'Teklifin kabul edildi 🎉' else 'Teklifin reddedildi' end,
            coalesce(new.message,''), jsonb_build_object('offer_id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists trg_offer_karar on public.offers;
create trigger trg_offer_karar before update on public.offers
  for each row execute function public.offer_karari();
