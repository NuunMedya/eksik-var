-- EKSİK VAR — Maç günü durumu + 2 saat önce hatırlatma (bir kez, Supabase SQL Editor → Run; setup.sql'den ve
-- eksik-alarmi.sql'den SONRA; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · Maç günü oyuncunun tek sinyali "Sahadayım"; organizatör gelmeyeceği kişiyi maç saatinde öğreniyor.
--   · 2 saat önce hatırlatma (send_event_reminders) yalnız numaralı zincirde (1-veritabani/9-bildirimler.sql) vardı;
--     uygulamanın kurulumunda (setup.sql + KURULUM_SIRASI.txt) yoktu ve pg_cron yoksa sessizce atlanıyordu.
--     Ayarlar ekranı ise "Etkinlikten 2 saat önce" vaat ediyor.
-- Çözüm:
--   · participants.gun_durumu ('geliyor' | 'gec' | 'gelemiyor') + gun_gecikme_dk + gun_durumu_at + gun_yerine_acildi.
--     İstemci yazamaz; yalnız set_match_day_status() RPC'si (kadrodaki kişi, maçtan 6 saat önce → maç saati).
--   · 'gelemiyor' → organizatöre anında 'gun_durumu' bildirimi ("Ali gelemiyor · 1 kişi eksik").
--   · yerine_birini_bul(): organizatör tek dokunuşla eksik sayısını +1 yapar (gerekirse ilanı yeniden açar,
--     oyuncunun mevkisini aranan mevkilere ekler) ve eşleşen oyunculara eksik alarmı gönderir (eksik_alarm_yay).
--   · send_event_reminders(): maça 90 dk–3 sa kala organizatöre ve kadroya (gelemiyor diyenler hariç) bir kez
--     'hatirlatma' bildirimi (data.kategori = 'mac_gunu' → telefonda "Geliyorum / Gelemiyorum" düğmeleri);
--     maç bitince organizatöre bir kez "Yoklama bekliyor". Çift gönderim: reminded_at + FOR UPDATE SKIP LOCKED.
--   · pg_cron varsa saat başı :15'te çalışır; yoksa açık UYARI verir (sessiz atlama yok).
--     Kontrol: select * from cron.job where jobname = 'eksikvar-hatirlatma';
--   · 'Gelemiyorum' güven puanına / yaptırıma BAĞLANMAZ (dürüst bildirimi cezalandırmamak için).
-- İhlal anahtarları: 'yetki_yok', 'gecersiz', 'kapali_ilan', 'gun_erken', 'gun_gecti', 'yerine_acilamaz'.

-- 1) Sütunlar ------------------------------------------------------------------------------------------
alter table public.participants add column if not exists gun_durumu text;
alter table public.participants add column if not exists gun_gecikme_dk smallint;
alter table public.participants add column if not exists gun_durumu_at timestamptz;
alter table public.participants add column if not exists gun_yerine_acildi boolean not null default false;
alter table public.participants drop constraint if exists participants_gun_durumu_chk;
alter table public.participants add constraint participants_gun_durumu_chk
  check (gun_durumu is null or gun_durumu in ('geliyor','gec','gelemiyor'));
alter table public.participants drop constraint if exists participants_gun_gecikme_chk;
alter table public.participants add constraint participants_gun_gecikme_chk
  check (gun_gecikme_dk is null or gun_gecikme_dk between 5 and 120);
-- okuma: kadro ve organizatör (p_part_read kuralı aynen geçerli); yazma yalnız RPC'den
grant select (gun_durumu, gun_gecikme_dk, gun_durumu_at, gun_yerine_acildi) on public.participants to authenticated;

alter table public.events add column if not exists reminded_at timestamptz;
alter table public.events add column if not exists attendance_reminded_at timestamptz;

-- 2) Oyuncu: maç günü durumu -----------------------------------------------------------------------------
create or replace function public.set_match_day_status(p_event uuid, p_durum text, p_gecikme int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); e record; v_onceki text; v_ad text; v_eksik int; v_dk int;
begin
  if v_uid is null then perform public.hata('yetki_yok'); end if;
  if p_durum is null or p_durum not in ('geliyor','gec','gelemiyor') then perform public.hata('gecersiz'); end if;
  select id, organizer_id, title, event_date, status into e from public.events where id = p_event;
  if not found then perform public.hata('bulunamadi'); end if;
  select gun_durumu into v_onceki from public.participants where event_id = p_event and user_id = v_uid for update;
  if not found then perform public.hata('yetki_yok'); end if;           -- yalnız kadrodaki kişi
  if e.status not in ('acik','doldu') then perform public.hata('kapali_ilan'); end if;
  if now() < e.event_date - interval '6 hours' then perform public.hata('gun_erken'); end if;
  if now() > e.event_date then perform public.hata('gun_gecti'); end if;
  v_dk := case when p_durum = 'gec' then greatest(5, least(coalesce(p_gecikme, 10), 120)) end;

  update public.participants set gun_durumu = p_durum, gun_gecikme_dk = v_dk, gun_durumu_at = now()
   where event_id = p_event and user_id = v_uid;

  -- organizatöre yalnız 'gelemiyor'a GEÇİŞTE bir kez haber (aynı cevabı tekrarlamak yeni bildirim üretmez)
  if p_durum = 'gelemiyor' and v_onceki is distinct from 'gelemiyor' and e.organizer_id is distinct from v_uid then
    select split_part(coalesce(nullif(trim(full_name), ''), 'Bir oyuncu'), ' ', 1) into v_ad from public.users where id = v_uid;
    select count(*) into v_eksik from public.participants where event_id = p_event and gun_durumu = 'gelemiyor';
    insert into public.notifications (user_id, type, title, body, data)
    values (e.organizer_id, 'gun_durumu',
            '✕ ' || coalesce(v_ad, 'Bir oyuncu') || ' gelemiyor · ' || v_eksik || ' kişi eksik',
            left(e.title, 40) || ' · ' || public.tr_saat(e.event_date, 'HH24:MI') || ' — yerine birini bulmak için dokun',
            jsonb_build_object('eventId', p_event, 'event_id', p_event, 'user_id', v_uid, 'durum', 'gelemiyor'));
  end if;
  return jsonb_build_object('durum', p_durum, 'gecikme', v_dk);
end $$;

-- alarm_pencerede(kullanıcı, maç zamanı): Eksik Alarmı'nın gün + saat penceresi kuralı (maçın Türkiye saatiyle).
-- Cumartesi/Pazar maçları alarm_hs_bas/bit (varsayılan 08–24, alarm-hafta-sonu.sql), diğer günler alarm_saat_bas/bit
-- (varsayılan 17–24). Sütunlar to_jsonb ile okunur: göç sırası ne olursa olsun tanım ve çağıranlar derlenir; sütunu
-- henüz olmayan kurulumda hafta sonu da hafta içi penceresini kullanır (eski davranış). AYNI tanım: setup.sql, eksik-alarmi.sql, mac-gunu.sql,
-- alarm-hafta-sonu.sql (test_local.sh dördünün aynı olduğunu denetler).
create or replace function public.alarm_pencerede(p_u public.users, p_tarih timestamptz)
returns boolean language sql stable set search_path = pg_catalog as $$
  with j as (select to_jsonb(p_u) as u),
       y as (select extract(dow from p_tarih at time zone 'Europe/Istanbul')::int as gun,
                    extract(hour from p_tarih at time zone 'Europe/Istanbul')::int as saat)
  select (not (j.u ? 'alarm_gunler') or jsonb_typeof(j.u->'alarm_gunler') <> 'array'
          or (j.u->'alarm_gunler') @> to_jsonb(y.gun))
     and case when y.gun in (0, 6)
              then y.saat >= coalesce((j.u->>'alarm_hs_bas')::int, (j.u->>'alarm_saat_bas')::int, 8)
                   and y.saat <  coalesce((j.u->>'alarm_hs_bit')::int, (j.u->>'alarm_saat_bit')::int, 24)
              else y.saat >= coalesce((j.u->>'alarm_saat_bas')::int, 17) and y.saat < coalesce((j.u->>'alarm_saat_bit')::int, 24) end
    from j, y
$$;

-- 3) Eksik alarmı (yeniden yayın) — eksik-alarmi.sql'deki eşleşme kuralıyla aynı; kadrodakiler ve hariç tutulan atlanır
create or replace function public.eksik_alarm_yay(p_event uuid, p_haric uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare e record; yerel timestamptz; ilce text; il text; n int := 0;
begin
  -- eksik-alarmi.sql kurulmamışsa (alarm tercih sütunları yok) sessizce 0 döner; eksik sayısı yine artmıştır
  if to_regprocedure('public.trg_event_alarm()') is null then return 0; end if;
  -- iç yardımcı: istemci yetkisi kaldırıldı; yetki yeniden verilse bile yalnız sistem (cron) ya da maçın organizatörü
  if auth.uid() is not null and not coalesce(public.organizatoru_mu(p_event, auth.uid()), false) then perform public.hata('yetki_yok'); end if;
  select * into e from public.events where id = p_event;
  if not found or e.kind is distinct from 'oyuncu' or e.status <> 'acik' or coalesce(e.needed_count, 0) <= coalesce(e.filled_count, 0) then
    return 0;
  end if;
  yerel := e.event_date at time zone 'Europe/Istanbul';
  select d.name into ilce from public.districts d where d.id = e.district_id;
  select c.name into il from public.cities c where c.id = e.city_id;
  insert into public.notifications (user_id, type, title, body, data)
  select u.id, 'alarm',
         '⚡ Son dakika eksik · ' || coalesce(ilce, il, ''),
         to_char(yerel, 'DD Mon HH24:MI') || ' · ' || (e.needed_count - e.filled_count) || ' eksik' ||
           case when coalesce(e.price_per_person, 0) > 0 then ' · ' || e.price_per_person::int || '₺' else ' · ücretsiz' end ||
           ' · ' || left(e.title, 40),
         jsonb_build_object('eventId', e.id, 'alarm', true)
    from public.users u
   where u.id <> e.organizer_id
     and u.id is distinct from p_haric
     and not exists (select 1 from public.participants p where p.event_id = e.id and p.user_id = u.id)
     and u.status = 'aktif'
     and u.notif_yakin
     and u.push_token is not null
     and u.city_id = e.city_id
     and (u.alarm_tum_il or u.district_id is null or e.district_id is null or u.district_id = e.district_id)
     and (u.fav_cats = '[]'::jsonb or u.fav_cats @> to_jsonb(e.category_id))
     and public.alarm_pencerede(u, e.event_date)                  -- gün + saat (hafta içi / hafta sonu penceresi)
     and (   -- eksik-alarmi.sql ile aynı mevki eşleşmesi: yalnız aranan mevkiye uyan (ya da mevki seçmemiş) oyuncu
       coalesce(e.needed_positions, '{}'::jsonb) = '{}'::jsonb
       or u.positions = '[]'::jsonb
       or exists (select 1 from jsonb_object_keys(e.needed_positions) k where u.positions ? k)
     )
     and (select count(*) from public.notifications nn where nn.user_id = u.id and nn.type = 'alarm' and nn.created_at >= now() - interval '24 hours') < 2
     and not exists (select 1 from public.blocks b where (b.blocker_id = u.id and b.blocked_id = e.organizer_id) or (b.blocker_id = e.organizer_id and b.blocked_id = u.id))
   order by (u.district_id = e.district_id) desc, u.reliability_pct desc nulls last
   limit 300;
  get diagnostics n = row_count;
  return n;
end $$;

-- 4) Organizatör: 'gelemiyor' diyenin yerine ilanı aç -------------------------------------------------------
create or replace function public.yerine_birini_bul(p_event uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); e record; p record; v_mevki jsonb; v_alarm int := 0;
begin
  if v_uid is null or not coalesce(public.organizatoru_mu(p_event, v_uid), false) then perform public.hata('yetki_yok'); end if;
  select * into e from public.events where id = p_event for update;
  if not found then perform public.hata('bulunamadi'); end if;
  if e.status not in ('acik','doldu') or e.event_date < now() then perform public.hata('kapali_ilan'); end if;
  select * into p from public.participants where event_id = p_event and user_id = p_user for update;
  if not found or p.gun_durumu is distinct from 'gelemiyor' then perform public.hata('gecersiz'); end if;
  if p.gun_yerine_acildi then
    return jsonb_build_object('needed', e.needed_count, 'alarm', 0, 'zaten', true);
  end if;
  if e.needed_count + 1 >= e.total_capacity or e.needed_count + 1 > 29 then perform public.hata('yerine_acilamaz'); end if;

  v_mevki := coalesce(e.needed_positions, '{}'::jsonb);
  if p.position is not null and v_mevki <> '{}'::jsonb then
    v_mevki := v_mevki || jsonb_build_object(p.position, coalesce((v_mevki ->> p.position)::int, 0) + 1);
  end if;
  update public.events
     set needed_count = needed_count + 1,
         needed_positions = v_mevki,
         status = case when filled_count >= needed_count + 1 then 'doldu' else 'acik' end
   where id = p_event;
  update public.participants set gun_yerine_acildi = true where event_id = p_event and user_id = p_user;
  v_alarm := public.eksik_alarm_yay(p_event, p_user);
  return jsonb_build_object('needed', e.needed_count + 1, 'alarm', v_alarm, 'zaten', false);
end $$;

-- 5) 2 saat önce hatırlatma + yoklama hatırlatması (cron) -------------------------------------------------
create or replace function public.send_event_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare e record; n int := 0; v_govde text;
begin
  for e in select id, organizer_id, title, venue_name, event_date from public.events
            where status in ('acik','doldu') and reminded_at is null
              and event_date between now() + interval '90 minutes' and now() + interval '3 hours'
            for update skip locked loop
    v_govde := left(e.title, 40) || case when coalesce(e.venue_name, '') <> '' then ' · ' || e.venue_name else '' end
               || ' · ' || public.tr_saat(e.event_date, 'HH24:MI');
    insert into public.notifications (user_id, type, title, body, data)
    values (e.organizer_id, 'hatirlatma', 'Maç 2 saat sonra', v_govde, jsonb_build_object('eventId', e.id, 'event_id', e.id));
    insert into public.notifications (user_id, type, title, body, data)
    select p.user_id, 'hatirlatma', 'Maç 2 saat sonra · geliyor musun?', v_govde,
           jsonb_build_object('eventId', e.id, 'event_id', e.id, 'kategori', 'mac_gunu')
      from public.participants p
     where p.event_id = e.id and p.user_id <> e.organizer_id and p.gun_durumu is distinct from 'gelemiyor';
    update public.events set reminded_at = now() where id = e.id;
    n := n + 1;
  end loop;
  for e in select id, organizer_id, title from public.events
            where status in ('acik','doldu') and attendance_reminded_at is null
              and event_date < now() - interval '3 hours' and event_date > now() - interval '48 hours'
            for update skip locked loop
    insert into public.notifications (user_id, type, title, body, data)
    values (e.organizer_id, 'yoklama', 'Yoklama bekliyor', left(e.title, 40) || ' oynandı — gelmeyenleri işaretle, maçı tamamla',
            jsonb_build_object('eventId', e.id, 'event_id', e.id));
    update public.events set attendance_reminded_at = now() where id = e.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Göç anı: geçmişteki maçlara toplu "Yoklama bekliyor" yağmasın (yalnız bundan sonra oynananlar)
update public.events set attendance_reminded_at = now()
 where attendance_reminded_at is null and event_date < now() - interval '3 hours';

grant execute on function public.set_match_day_status(uuid, text, int), public.yerine_birini_bul(uuid, uuid) to authenticated;
revoke execute on function public.set_match_day_status(uuid, text, int), public.yerine_birini_bul(uuid, uuid) from public, anon;
revoke execute on function public.eksik_alarm_yay(uuid, uuid), public.send_event_reminders() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('eksikvar-hatirlatma', '15 * * * *', 'select public.send_event_reminders()');
  else
    raise warning 'pg_cron kurulu değil: maç hatırlatmaları GİTMEZ. Supabase → Database → Extensions → pg_cron''u açıp bu dosyayı yeniden çalıştırın (kontrol: select * from cron.job where jobname = ''eksikvar-hatirlatma'').';
  end if;
end $$;
