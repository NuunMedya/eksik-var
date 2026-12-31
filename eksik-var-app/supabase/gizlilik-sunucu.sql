-- ============================================================================
-- EKSİK VAR · Gizlilik sunucuda (yedek listesi, engel, 'Sadece kadromdakiler') — Supabase SQL Editor → Run
-- Yeniden çalıştırılabilir, geriye uyumlu, alan silmez. Sıra: KURULUM_SIRASI.txt'nin sonu (teklif-koruma.sql'den sonra).
--
-- Sorun (ofis: uygulama-20261231-0644-2):
--   A) p_wait_read "using (true)": girişli herkes kimin hangi maçı yedekte beklediğini adıyla okuyabiliyordu
--      (waitlist?user_id=eq.<kişi>&select=events(venue_name,event_date) → kişinin yer/saat örüntüsü).
--   B) Engel ve 'Sadece kadromdakiler' (users.contact_scope='kadro') yalnız istemcideydi:
--      rpc_create_group herkesi ekliyor, grup mesajında engel denetimi yoktu, birebir üye eklemede kapsam yoktu.
--
-- Çözüm:
--   1) waitlist okuma: kendi kaydın ya da organizatörü olduğun maç. v_event_waitlist_count sahibinin yetkisiyle
--      sayar (kartlardaki 'N yedek' değişmez). my_waitlist_rank(p_event) oyuncuya kendi sırasını verir.
--   2) ortak_kadro_mu(a,b) (aynı maç kadrosu / organizatör–kadro / aynı takım) ve iletisim_izinli(a,b)
--      (engel yok ve b herkese açık ya da ortak kadro).
--   3) rpc_create_group izinli olmayanı eklemez (imza ve dönüş aynı; eklenemeyenler üyelikten görülür).
--   4) trg_message_check: kişilerin kurduğu grupta, gruptaki bir üyenin engellediği kişi yazamaz
--      (maç/seri/takım grupları organizatör düzeni olduğu için hariç).
--   5) p_cm_insert (birebir sohbet): engel + 'Sadece kadromdakiler' denetimi. Başvuru sohbetleri tetikleyiciyle
--      kurulur, etkilenmez.
-- setup.sql aynı tanımlarla güncellendi; setup.sql yeniden çalıştırılsa da bu yama ezilmez.
-- Eski uygulama sürümleri kırılmaz: yedek listesini zaten yalnız organizatöre gösteriyorlar, sayaç aynı kalıyor.
-- ============================================================================
set search_path = public;

do $$ begin
  if to_regclass('public.waitlist') is null or to_regclass('public.team_members') is null
     or to_regprocedure('public.engel_var(uuid,uuid)') is null or to_regprocedure('public.organizatoru_mu(uuid,uuid)') is null then
    raise exception 'Önce setup.sql çalıştırın (waitlist / team_members / engel_var / organizatoru_mu yok)';
  end if;
end $$;

-- 1) Yardımcılar
-- Ortak kadro: aynı maçın kadrosu (ya da biri organizatör, öteki kadroda) veya aynı takım (üye/sahip).
-- 'Sadece kadromdakiler' (contact_scope='kadro') ayarı sunucuda bununla denetlenir (gizlilik-sunucu.sql).
create or replace function public.ortak_kadro_mu(a uuid, b uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if a is null or b is null then return false; end if;
  return exists (select 1 from public.participants p1 join public.participants p2 on p2.event_id = p1.event_id
                  where p1.user_id = a and p2.user_id = b)
      or exists (select 1 from public.events e join public.participants p on p.event_id = e.id
                  where (e.organizer_id = a and p.user_id = b) or (e.organizer_id = b and p.user_id = a))
      or exists (select 1 from public.teams t
                  where (t.owner_id = a and exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = b))
                     or (t.owner_id = b and exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = a))
                     or (exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = a)
                         and exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = b)));
end $$;
-- a, b'yi sohbete ekleyebilir / b'ye yazabilir mi: engel yok ve b herkese açık ya da ortak kadro var
create or replace function public.iletisim_izinli(a uuid, b uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if a is null or b is null then return false; end if;
  if a = b then return true; end if;
  if public.engel_var(a, b) then return false; end if;
  return coalesce((select contact_scope from public.users where id = b), 'herkes') <> 'kadro'
      or public.ortak_kadro_mu(a, b);
end $$;
revoke all on function public.ortak_kadro_mu(uuid, uuid), public.iletisim_izinli(uuid, uuid) from public, anon;
grant execute on function public.ortak_kadro_mu(uuid, uuid), public.iletisim_izinli(uuid, uuid) to authenticated;

-- 2) Yedek listesi
drop policy if exists p_wait_read on public.waitlist;
create policy p_wait_read on public.waitlist for select to authenticated
  using (user_id = auth.uid() or public.organizatoru_mu(event_id, auth.uid()));
-- Kartlardaki yedek sayısı herkese: görünüm sahibinin yetkisiyle sayar (kişi bilgisi yok)
alter view public.v_event_waitlist_count set (security_invoker = false);
-- Oyuncunun kendi yedek sırası (p_event boşsa bütün yedek kayıtları): sira = kayıt sırası, toplam = listedeki kişi
create or replace function public.my_waitlist_rank(p_event uuid default null)
returns table (event_id uuid, sira int, toplam int)
language sql stable security definer set search_path = public as $$
  select w.event_id,
         (select count(*)::int from public.waitlist x where x.event_id = w.event_id
           and (x.created_at, x.user_id) <= (w.created_at, w.user_id)),
         (select count(*)::int from public.waitlist x where x.event_id = w.event_id)
    from public.waitlist w
   where w.user_id = auth.uid() and (p_event is null or w.event_id = p_event)
$$;
revoke all on function public.my_waitlist_rank(uuid) from public, anon;
grant execute on function public.my_waitlist_rank(uuid) to authenticated;

-- 3) Grup kurma
create or replace function public.rpc_create_group(p_name text, p_members uuid[])
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_u uuid;
begin
  if auth.uid() is null then perform public.hata('giris_gerek'); end if;
  if p_name is null or char_length(trim(p_name)) < 2 or char_length(p_name) > 40 then perform public.hata('grup_adi'); end if;
  if coalesce(array_length(p_members, 1), 0) > 30 then perform public.hata('grup_cok_kalabalik'); end if;
  insert into public.conversations (type, name, created_by) values ('grup', trim(p_name), auth.uid()) returning id into v_id;
  insert into public.conversation_members (conversation_id, user_id, role) values (v_id, auth.uid(), 'yonetici');
  foreach v_u in array coalesce(p_members, '{}') loop
    -- engel ya da 'Sadece kadromdakiler' ayarı: eklenmez (istemci üyelikten eklenemeyenleri hesaplar)
    if v_u is not null and v_u <> auth.uid() and public.iletisim_izinli(auth.uid(), v_u) then
      insert into public.conversation_members (conversation_id, user_id) values (v_id, v_u) on conflict do nothing;
    end if;
  end loop;
  insert into public.messages (conversation_id, type, content) values (v_id, 'sistem', 'Grup kuruldu 👥');
  return v_id;
end $$;
revoke all on function public.rpc_create_group(text, uuid[]) from public;
grant execute on function public.rpc_create_group(text, uuid[]) to authenticated;

-- 4) Mesaj denetimi (tetikleyici aynı adla kalır)
create or replace function public.trg_message_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record; v_other uuid;
begin
  if new.sender_id is null then return new; end if;               -- sistem mesajı yalnız definer fonksiyonlardan
  select * into c from public.conversations where id = new.conversation_id;
  if not public.uyesi_mi(new.conversation_id, new.sender_id) then perform public.hata('yetki_yok'); end if;
  if not public.aktif_mi(new.sender_id) then perform public.hata('kapali_hesap'); end if;
  if c.type = 'birebir' then
    select user_id into v_other from public.conversation_members
     where conversation_id = c.id and user_id <> new.sender_id limit 1;
    if v_other is not null and public.engel_var(new.sender_id, v_other) then perform public.hata('engellendi'); end if;
  elsif c.event_id is null and c.series_id is null and (to_jsonb(c) ->> 'team_id') is null then
    -- kişilerin kurduğu grup: gönderen, gruptaki herhangi bir üyece engellendiyse yazamaz
    -- (maç/seri/takım grupları organizatör düzenidir; orada engel mesajı durdurmaz)
    if exists (select 1 from public.conversation_members m join public.blocks b
                 on b.blocker_id = m.user_id and b.blocked_id = new.sender_id
                where m.conversation_id = c.id) then
      perform public.hata('engellendi');
    end if;
  end if;
  if (select count(*) from public.messages
       where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 20 then
    perform public.hata('cok_hizli');
  end if;
  return new;
end $$;

-- 5) Birebir sohbet üyeliği
drop policy if exists p_cm_insert on public.conversation_members;
create policy p_cm_insert on public.conversation_members for insert to authenticated
  with check (exists (select 1 from public.conversations c
                       where c.id = conversation_id and c.type = 'birebir'
                         and c.created_by = auth.uid()
                         and public.iletisim_izinli(auth.uid(), user_id)));   -- engel + 'Sadece kadromdakiler'
