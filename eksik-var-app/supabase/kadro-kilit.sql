-- EKSİK VAR — Kadro kilidi (Supabase SQL Editor → Run; yeniden çalıştırılabilir, geriye uyumlu, alan silmez)
--
-- Sorun: başvuru onay tetikleyicisi (trg_application_update) maçı kilitlemeden okuyordu. Aynı maça aynı anda gelen
-- iki onay (organizatör iki başvuruyu art arda onaylar ya da iki oyuncu çift onayın son adımını aynı anda yapar)
-- aynı filled_count'u görüp ikisi de 'kadro_dolu' kontrolünü geçiyordu → 5/4 kadro, fazla oyuncuya "Kadrodasın 🎉",
-- sayaç kalıcı sapma. trg_participant_after_insert de sayacı üst sınırsız artırıyordu.
--
-- Çözüm:
--   1) trg_application_check ve trg_application_update maç satırını FOR UPDATE ile kilitler (kilit sırası: önce events).
--   2) trg_participant_after_insert sayacı yalnız filled_count < needed_count iken artırır; değilse 'kadro_dolu'.
--      Kadroya giren tek yol başvuru onayıdır (davet ve yedekten yükseltme de applications üzerinden geçer ve zaten
--      aynı 'kadro_dolu' kuralına tabidir), bu yüzden muafiyet bayrağı gerekmedi.
-- Yalnız üç fonksiyonun gövdesi yenilenir; tetikleyiciler, tablolar, politikalar ve izinler değişmez.
-- setup.sql aynı tanımlarla güncellendi (yeniden çalışınca bu yama ezilmez). saat-dilimi.sql de kilitli gövdeyi taşır.
--
-- Uygulamadan sonra kontrol (0 olmalı; değilse sapan maçların sayacı elle düzeltilmeli):
--   select count(*) from public.events where filled_count > needed_count;
--   select e.id, e.filled_count, (select count(*) from public.participants p where p.event_id = e.id) as gercek
--     from public.events e where e.filled_count <> (select count(*) from public.participants p where p.event_id = e.id);
set search_path = public;

create or replace function public.trg_application_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  -- Kilit sırası her yerde 'önce events': aynı maça eşzamanlı başvuru/onay sırayla işlenir
  select * into e from public.events where id = new.event_id for update;
  if e is null then perform public.hata('bulunamadi'); end if;
  if not public.aktif_mi(new.applicant_id) then perform public.hata('kapali_hesap'); end if;
  if e.organizer_id = new.applicant_id then perform public.hata('kendi_ilanin'); end if;
  if public.engel_var(e.organizer_id, new.applicant_id) then perform public.hata('engellendi'); end if;
  if e.status not in ('acik','doldu') or e.event_date < now() then perform public.hata('kapali_ilan'); end if;
  if e.status = 'doldu' and not new.from_waitlist and new.invited_by is null then perform public.hata('kadro_dolu'); end if;
  if public.katilimci_mi(new.event_id, new.applicant_id) then perform public.hata('zaten_kadroda'); end if;
  if new.invited_by is null and (select count(*) from public.applications
        where applicant_id = new.applicant_id and created_at > now() - interval '1 day') >= 20 then
    perform public.hata('cok_hizli_basvuru');
  end if;
  return new;
end $$;

create or replace function public.trg_application_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  -- FOR UPDATE: eşzamanlı iki onay aynı filled_count'u görüp ikisi de 'kadro_dolu' kontrolünü geçemesin
  select * into e from public.events where id = new.event_id for update;
  -- çift onay tamam → kadroya al
  if new.organizer_approved and new.applicant_approved and old.status = 'beklemede' and new.status = 'beklemede' then
    new.status := 'onaylandi';
  end if;
  if new.status = 'onaylandi' and old.status <> 'onaylandi' then
    if e.filled_count >= e.needed_count then perform public.hata('kadro_dolu'); end if;
    insert into public.participants (event_id, user_id, position)
    values (new.event_id, new.applicant_id, new.position) on conflict do nothing;
    insert into public.notifications (user_id, type, title, body, data)
    values (new.applicant_id, 'onay', 'Kadrodasın 🎉', e.title || ' · ' || to_char(e.event_date at time zone 'Europe/Istanbul', 'DD.MM HH24:MI'),
            jsonb_build_object('eventId', e.id));
  elsif new.status = 'reddedildi' and old.status <> 'reddedildi' then
    insert into public.notifications (user_id, type, title, body, data)
    values (new.applicant_id, 'red', 'Başvurun sonuçlandı', e.title || ' için bu kez olmadı', jsonb_build_object('eventId', e.id));
  end if;
  return new;
end $$;

create or replace function public.trg_participant_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record; v_conv bigint; v_name text;
begin
  select * into e from public.events where id = new.event_id;
  select full_name into v_name from public.users where id = new.user_id;
  -- Koşullu artış: sayaç kontenjanı asla aşmaz (kilit atlansa bile son savunma)
  update public.events set filled_count = filled_count + 1,
    status = case when filled_count + 1 >= needed_count and status = 'acik' then 'doldu' else status end
  where id = new.event_id and filled_count < needed_count;
  if not found then perform public.hata('kadro_dolu'); end if;
  select id into v_conv from public.conversations
   where type = 'grup' and (event_id = new.event_id or (series_id is not null and series_id = e.series_id)) limit 1;
  if v_conv is not null then
    insert into public.conversation_members (conversation_id, user_id) values (v_conv, new.user_id) on conflict do nothing;
    insert into public.messages (conversation_id, sender_id, type, content)
    values (v_conv, null, 'sistem', v_name || ' kadroya eklendi 🎉');
  end if;
  return new;
end $$;
