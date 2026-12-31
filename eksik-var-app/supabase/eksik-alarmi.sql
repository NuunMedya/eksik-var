-- EKSİK VAR — Push gönderimi + Eksik Alarmı (bir kez, Supabase SQL Editor)
-- 1. bölüm: push_izinli(): bildirim türü → kullanıcı tercihi + sessiz saatler (send-push fonksiyonu çağırır)
-- 2. bölüm: yeni ilan açılınca eşleşen oyunculara "Yakınında eksik var" bildirimi
set search_path = public;

-- ---------- 1) PUSH İZNİ ----------
-- Bildirim türü → kullanıcının ilgili tercihi (bilinmeyen türler her zaman gider)
create or replace function public.push_izinli(p_user uuid, p_type text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when u.push_token is null or u.push_token = '' then false
    when u.quiet_enabled and (
      (u.quiet_start <= u.quiet_end and (now() at time zone 'Europe/Istanbul')::time between u.quiet_start and u.quiet_end) or
      (u.quiet_start >  u.quiet_end and ((now() at time zone 'Europe/Istanbul')::time >= u.quiet_start or (now() at time zone 'Europe/Istanbul')::time <= u.quiet_end))
    ) and p_type not in ('arama','etkinlik_iptal') then false
    when p_type in ('basvuru','onay','kabul','davet','teklif') then u.notif_basvuru
    when p_type in ('mesaj') then u.notif_mesaj
    when p_type in ('hatirlatma','odeme','yoklama','puanlama','rate') then u.notif_hatirlatma
    when p_type in ('yakin','alarm') then u.notif_yakin
    else true end
  from public.users u where u.id = p_user
$$;

-- Push'u gönderen: notifications tablosuna bağlı Database Webhook → send-push edge fonksiyonu (supabase/functions/send-push).
-- Burada ikinci bir gönderici OLMAZ (çift bildirim). Eskiden eklenmişse kaldır:
drop trigger if exists notification_push on public.notifications;
drop function if exists public.trg_notification_push();

-- ---------- 2) EKSİK ALARMI ----------
-- Oyuncu tercihleri (ana anahtar: mevcut notif_yakin = "Yakınımda maç açılınca"; günde en çok 2 alarm)
alter table public.users add column if not exists alarm_gunler smallint[] not null default '{0,1,2,3,4,5,6}';  -- 0=Pazar … 6=Cumartesi
alter table public.users add column if not exists alarm_saat_bas smallint not null default 17;                   -- 17:00'den
alter table public.users add column if not exists alarm_saat_bit smallint not null default 24;                   -- 24:00'e
alter table public.users add column if not exists alarm_tum_il boolean not null default false;                    -- false = yalnız kendi ilçem
grant update (alarm_gunler, alarm_saat_bas, alarm_saat_bit, alarm_tum_il) on public.users to authenticated;

-- Yeni ilan → eşleşen oyunculara bildirim (en çok 300 kişi, organizatör hariç)
-- Eşleşme kuralı tek yerde: alarm_alicilari() (alarm-erisim.sql). O göç kurulmadan bu tetikleyici bildirim üretmez;
-- temiz kurulumda KURULUM_SIRASI.txt alarm-erisim.sql'i de kurar. Gövde alarm-erisim.sql'dekiyle aynıdır.
create or replace function public.trg_event_alarm() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  yerel timestamptz; ilce text; il text; mevki_metin text;
begin
  if new.kind is distinct from 'oyuncu' or coalesce(new.needed_count, 0) <= 0 or new.status <> 'acik' then return new; end if;
  if to_regprocedure('public.alarm_alicilari(uuid, integer, bigint, integer, timestamp with time zone, jsonb, boolean)') is null then return new; end if;
  yerel := new.event_date at time zone 'Europe/Istanbul';
  select d.name into ilce from public.districts d where d.id = new.district_id;
  select c.name into il from public.cities c where c.id = new.city_id;
  select string_agg(k || ' ' || v, ', ') into mevki_metin
    from jsonb_each_text(coalesce(new.needed_positions, '{}'::jsonb)) as t(k, v);

  insert into public.notifications (user_id, type, title, body, data)
  select a.user_id, 'alarm',
         '⚡ Yakınında eksik var · ' || case when coalesce(new.alarm_tum_il, false) then coalesce(il, '') else coalesce(ilce, il, '') end,
         to_char(yerel, 'DD Mon HH24:MI') || ' · ' || new.needed_count || ' eksik' ||
           case when mevki_metin is not null then ' (' || mevki_metin || ')' else '' end ||
           case when coalesce(new.price_per_person, 0) > 0 then ' · ' || new.price_per_person::int || '₺' else ' · ücretsiz' end ||
           ' · ' || left(new.title, 40),
         jsonb_build_object('eventId', new.id, 'alarm', true)
    from public.alarm_alicilari(new.organizer_id, new.city_id, new.district_id, new.category_id, new.event_date,
                                new.needed_positions, coalesce(new.alarm_tum_il, false)) a
   order by a.ayni_ilce desc, a.guven desc nulls last
   limit 300;
  return new;
end $$;
drop trigger if exists event_alarm on public.events;
create trigger event_alarm after insert on public.events
  for each row execute function public.trg_event_alarm();
