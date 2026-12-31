-- EKSİK VAR — Görev alma koşulu (bir kez, Supabase SQL Editor → Run; gorev-arayan.sql'den SONRA; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · gorev_al() organizatörün o maç için hakem/kameraman isteyip istemediğine (events.gorev_hakem / gorev_medya)
--     ve şehre bakmıyordu. Onaylı her hakem/medya hesabı istenmeyen bir maça kendini atayıp grup sohbetine
--     üye oluyor; kadroyu, mesajları, sesli mesajları ve dekontları görüyordu (KVKK).
--   · Hesap türü/onay karşılaştırması `<>` ile yapılıyordu; hesap_turu ya da hesap_onay NULL olan bir hesapta
--     koşul NULL döner ve kontrol atlanırdı (yetki-anon.sql'deki `<>` dersiyle aynı tuzak).
--   · Organizatör "hakem/kameraman arıyorum" işaretini kapatınca mevcut atama ve sohbet üyeliği kalıyordu.
-- Çözüm:
--   · gorev_al: rol bu maçta aranmıyorsa 'Bu maç için kameraman/hakem aranmıyor'; şehir farklıysa
--     'Bu görev senin şehrinde değil'. Karşılaştırmalar `is distinct from` (NULL kontrolü atlatamaz).
--   · event_gorev_kapat tetikleyicisi: işaret kapanınca görevli düşer, maçta oyuncu değilse sohbetten çıkar, bildirim alır.
--   · Bir kerelik temizlik: işareti kapalı olduğu hâlde görevli atanmış maçlarda atama ve sohbet üyeliği kaldırılır.
set search_path = public;

-- Ön koşul (KURULUM_SIRASI.txt): eksikse hiçbir şey yazmadan durur.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = 'gorev_hakem') then
    raise exception 'Önce gorev-arayan.sql çalıştırın (events.gorev_hakem yok)';
  end if;
end $$;

-- Temiz kurulumda da çalışsın: hesap türü/onay sütunları canlı şemada var; yoksa eklenir (varsa dokunulmaz).
-- İstemci bu sütunları yazamaz: setup.sql users için yalnız sayılı sütunlara update izni verir.
alter table public.users add column if not exists hesap_turu text;
alter table public.users add column if not exists hesap_onay text;

-- Görevliyi maçın grup sohbetinden çıkar (maçta oyuncu olarak da varsa kalır)
create or replace function public.gorev_uyelik_kaldir(p_event uuid, p_kim uuid) returns void
language plpgsql security definer set search_path = public as $$
declare conv bigint;
begin
  if p_kim is null then return; end if;
  select id into conv from public.conversations where event_id = p_event limit 1;
  if conv is not null and not exists (select 1 from public.participants p where p.event_id = p_event and p.user_id = p_kim) then
    delete from public.conversation_members where conversation_id = conv and user_id = p_kim and role = 'uye';
  end if;
end $$;
revoke all on function public.gorev_uyelik_kaldir(uuid, uuid) from public, anon, authenticated;

-- Onaylı hakem/medya görevi alır — yalnız organizatörün aradığı rol ve kendi şehrindeki maç için
create or replace function public.gorev_al(p_event uuid, p_rol text) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); u record; e record; conv bigint;
begin
  if p_rol is null or p_rol not in ('hakem','medya') then raise exception 'Geçersiz rol'; end if;
  select hesap_turu, hesap_onay, full_name, status, city_id into u from public.users where id = me;
  if me is null or u is null or u.status is distinct from 'aktif' then raise exception 'Hesap uygun değil'; end if;
  if u.hesap_turu is distinct from p_rol or u.hesap_onay is distinct from 'onayli' then
    raise exception 'Bu görev için onaylı % hesabı gerekir', public.gorev_ad(p_rol, 'ki');
  end if;
  select * into e from public.events where id = p_event for update;
  if e is null or e.status not in ('acik','doldu') or e.event_date < now() then raise exception 'İlan artık uygun değil'; end if;
  if e.organizer_id = me then raise exception 'Kendi maçına görev alamazsın'; end if;
  if not ((p_rol = 'hakem' and e.gorev_hakem) or (p_rol = 'medya' and e.gorev_medya)) then
    raise exception 'Bu maç için % aranmıyor', public.gorev_ad(p_rol, 'ki');
  end if;
  if u.city_id is distinct from e.city_id then raise exception 'Bu görev senin şehrinde değil'; end if;
  if exists (select 1 from public.blocks b where (b.blocker_id = me and b.blocked_id = e.organizer_id) or (b.blocker_id = e.organizer_id and b.blocked_id = me)) then
    raise exception 'ENGEL';
  end if;
  if (p_rol = 'hakem' and e.hakem_id is not null) or (p_rol = 'medya' and e.medya_id is not null) then raise exception 'Bu görev az önce alındı'; end if;
  if p_rol = 'hakem' then update public.events set hakem_id = me where id = p_event;
  else update public.events set medya_id = me where id = p_event; end if;
  -- grup sohbetine ekle (koordinasyon)
  select id into conv from public.conversations where event_id = p_event limit 1;
  if conv is not null then
    insert into public.conversation_members (conversation_id, user_id, role) values (conv, me, 'uye') on conflict do nothing;
    insert into public.messages (conversation_id, sender_id, type, content)
    values (conv, null, 'sistem', u.full_name || ' ' || public.gorev_ad(p_rol, 'ki') || ' olarak katıldı');
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (e.organizer_id, 'gorev', (case p_rol when 'hakem' then '🟣 ' else '🎥 ' end) || public.gorev_ad(p_rol, 'kim') || ' bulundu',
          u.full_name || ' ' || public.gorev_ad(p_rol, 'ne') || ' · ' || left(e.title, 40), jsonb_build_object('eventId', p_event, 'rol', p_rol));
  return true;
end $$;
revoke all on function public.gorev_al(uuid, text) from public, anon;
grant execute on function public.gorev_al(uuid, text) to authenticated;

-- Organizatör işareti kapatınca görevli düşer (gorev_birak'ın kapat-aç hilesinde görevli zaten boştur)
create or replace function public.trg_event_gorev_kapat() returns trigger
language plpgsql security definer set search_path = public as $$
declare rol text; kim uuid;
begin
  foreach rol in array array['hakem','medya'] loop
    if rol = 'hakem' and not new.gorev_hakem and new.hakem_id is not null then kim := new.hakem_id; new.hakem_id := null;
    elsif rol = 'medya' and not new.gorev_medya and new.medya_id is not null then kim := new.medya_id; new.medya_id := null;
    else continue; end if;
    perform public.gorev_uyelik_kaldir(new.id, kim);
    insert into public.notifications (user_id, type, title, body, data)
    values (kim, 'gorev', 'Görevden çıkarıldın',
            left(new.title, 40) || ' maçında artık ' || public.gorev_ad(rol, 'ki') || ' aranmıyor',
            jsonb_build_object('eventId', new.id, 'rol', rol));
  end loop;
  return new;
end $$;
drop trigger if exists event_gorev_kapat on public.events;
create trigger event_gorev_kapat before update of gorev_hakem, gorev_medya on public.events
  for each row execute function public.trg_event_gorev_kapat();

-- Bir kerelik temizlik: aranmayan rolde atanmış görevliler (eski açıkla girilmiş olabilir)
do $$
declare r record;
begin
  for r in select id, hakem_id from public.events where hakem_id is not null and not gorev_hakem loop
    perform public.gorev_uyelik_kaldir(r.id, r.hakem_id);
    update public.events set hakem_id = null where id = r.id;
  end loop;
  for r in select id, medya_id from public.events where medya_id is not null and not gorev_medya loop
    perform public.gorev_uyelik_kaldir(r.id, r.medya_id);
    update public.events set medya_id = null where id = r.id;
  end loop;
end $$;
