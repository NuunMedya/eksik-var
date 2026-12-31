-- EKSİK VAR — Sohbet rol kilidi (Supabase SQL Editor → Run; yeniden çalıştırılabilir, alan silmez)
--
-- Sorun: setup.sql'in 9. bölümü conversation_members'a tablo düzeyinde "insert, update" veriyordu. Sütun düzeyindeki
--   "grant update (is_muted, archived, hidden_at)" bunu daraltmaz; p_cm_update kuralı da yalnız user_id = auth.uid()
--   baktığı için sıradan üye kendi satırında role = 'yonetici' yazabiliyordu. Ardından pin_message (yalnız role'e
--   bakar, mesajın o sohbete ait olduğunu denetlemez) ile grubun en üstüne "ödemeyi bu IBAN'a yapın" gibi sahte bir
--   mesaj sabitleyebiliyor, uygulamada ORGANİZATÖR rozetiyle görünüyordu.
-- Bu dosya:
--   1) conversation_members'ta tablo düzeyinde INSERT/UPDATE'i kaldırır; istemcinin gerçekten yazdığı sütunlara
--      izin verir (src/live/api.js: markChatRead → last_read_message_id, setChatFlags → archived/hidden_at,
--      setMuted → is_muted; birebir sohbet açarken insert → conversation_id, user_id).
--   2) pin_message: mesaj bu sohbete ait değilse 'gecersiz' (null = sabitlemeyi kaldır, eskisi gibi).
--   3) Tek seferlik temizlik: kendine rol vermiş üyeler 'uye' olur; sabitlenmiş mesajı başka sohbetin mesajı olan
--      ya da sahte yöneticinin sabitlediği sohbetlerde sabitleme kaldırılır (bkz. 3. bölüm).
-- setup.sql de aynı hâle getirildi; setup.sql yeniden çalışsa bile kilit geri açılmaz. kurulum-sapma-onar.sql de
-- aynı izinleri yeniden koyar.
--
-- Önce canlıda durum (sonucu kaydedin):
--   select privilege_type from information_schema.table_privileges
--    where table_schema = 'public' and table_name = 'conversation_members' and grantee = 'authenticated' order by 1;
--   select column_name, privilege_type from information_schema.column_privileges
--    where table_schema = 'public' and table_name = 'conversation_members' and grantee = 'authenticated'
--      and privilege_type in ('INSERT','UPDATE') order by 1, 2;
--   -- kendine rol vermiş görünen üyeler (3. bölüm bunları 'uye' yapar):
--   select cm.conversation_id, cm.user_id, cm.joined_at from public.conversation_members cm
--     join public.conversations c on c.id = cm.conversation_id
--    where cm.role = 'yonetici' and cm.user_id is distinct from c.created_by
--      and not exists (select 1 from public.events e where e.id = c.event_id and e.organizer_id = cm.user_id)
--      and not exists (select 1 from public.teams t where t.id = c.team_id and t.owner_id = cm.user_id);
set search_path = public;

do $$ begin
  if to_regclass('public.conversation_members') is null or to_regprocedure('public.hata(text)') is null then
    raise exception 'Önce setup.sql çalıştırın (conversation_members / hata() yok)';
  end if;
end $$;

-- ---------- 1) Sütun düzeyinde izin: role, conversation_id, user_id, joined_at istemciden güncellenemez ----------
revoke insert, update on public.conversation_members from authenticated;
grant insert (conversation_id, user_id) on public.conversation_members to authenticated;
grant update (is_muted, archived, hidden_at, last_read_message_id) on public.conversation_members to authenticated;
revoke insert, update, delete on public.conversation_members from anon;

-- ---------- 2) pin_message: yalnız yönetici, yalnız bu sohbetin mesajı ----------
create or replace function public.pin_message(p_conversation bigint, p_message bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.conversation_members
                  where conversation_id = p_conversation and user_id = auth.uid() and role = 'yonetici') then
    perform public.hata('yetki_yok');
  end if;
  -- sohbet-rol-kilit.sql: yalnız bu sohbetin mesajı sabitlenir (null = sabitlemeyi kaldır)
  if p_message is not null and not exists (select 1 from public.messages
                  where id = p_message and conversation_id = p_conversation) then
    perform public.hata('gecersiz');
  end if;
  update public.conversations set pinned_message_id = p_message where id = p_conversation;
end $$;
revoke execute on function public.pin_message(bigint, bigint) from public, anon;
grant execute on function public.pin_message(bigint, bigint) to authenticated;

-- ---------- 3) Tek seferlik temizlik ----------
-- Gerçek yönetici: sohbeti kuran (conversations.created_by — maç grubunda organizatör, takım grubunda takım sahibi,
-- elle kurulan grupta kuran), maçın organizatörü ya da takımın sahibi. Bunların dışındaki 'yonetici' satırları
-- ancak istemciden kendine rol vermekle oluşabilir.
do $$
declare n_rol int; n_pin int;
begin
  create temp table if not exists _sahte_yonetici (conversation_id bigint, user_id uuid) on commit drop;
  truncate _sahte_yonetici;
  with sahte as (
    update public.conversation_members cm set role = 'uye'
      from public.conversations c
     where c.id = cm.conversation_id and cm.role = 'yonetici'
       and cm.user_id is distinct from c.created_by
       and not exists (select 1 from public.events e where e.id = c.event_id and e.organizer_id = cm.user_id)
       and not exists (select 1 from public.teams t
                        where (to_jsonb(c) ->> 'team_id') is not null and t.id = (to_jsonb(c) ->> 'team_id')::uuid
                          and t.owner_id = cm.user_id)
    returning cm.conversation_id, cm.user_id)
  insert into _sahte_yonetici select * from sahte;
  get diagnostics n_rol = row_count;

  -- Sabitlenmiş mesaj başka sohbetin mesajıysa ya da rolü az önce geri alınan kişinin mesajıysa sabitleme kaldırılır.
  -- (Kimin sabitlediği tutulmuyor; gerçek yöneticinin başkasının mesajını sabitlemesine dokunulmaz.)
  update public.conversations c set pinned_message_id = null
   where c.pinned_message_id is not null
     and (not exists (select 1 from public.messages m where m.id = c.pinned_message_id and m.conversation_id = c.id)
          or exists (select 1 from public.messages m join _sahte_yonetici s
                       on s.conversation_id = c.id and s.user_id = m.sender_id
                      where m.id = c.pinned_message_id));
  get diagnostics n_pin = row_count;
  raise notice 'sohbet-rol-kilit: % sahte yönetici uye yapıldı, % sabitleme kaldırıldı', n_rol, n_pin;
end $$;
