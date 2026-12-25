-- EKSİK VAR — İptal haberi herkese (Supabase SQL Editor → Run; yeniden çalıştırılabilir, geriye uyumlu, alan silmez)
--
-- Sorun:
--   A) delete_own_account() organizatörün yaklaşan maçlarını 'iptal' yapıyor ama kimseye bildirim yazmıyordu
--      → push da gitmiyordu; oyuncular iptal maça gidiyordu.
--   B) cancel_event() bildirimi yalnız kadroya (participants) yazıyordu. 'beklemede' başvurular (davet ve yedek
--      teklifleri dahil) ve yedek listesi habersiz kalıyor, başvuru ekranda 'bekliyor' görünmeye devam ediyordu.
--
-- Çözüm:
--   1) public._iptal_bildir(maç, neden, başlık): kadro ∪ bekleyen başvuranlar ∪ yedekler (organizatör hariç, tekil)
--      için 'etkinlik_iptal' bildirimi; bekleyen başvurular 'iptal' (durum kısıtında zaten var); yedek listesi temizlenir.
--      Yalnız iç kullanım: anon/authenticated EXECUTE yetkisi yok.
--   2) cancel_event ve delete_own_account bu yardımcıyı çağırır (imzalar ve dönüş değerleri aynı).
--   3) push_izinli: 'etkinlik_iptal' sessiz saatlerden muaf (iptal haberi sabaha kalırsa işe yaramaz).
-- setup.sql (cancel_event, delete_own_account, _iptal_bildir) ve eksik-alarmi.sql (push_izinli) aynı tanımlarla
-- güncellendi; ikisi yeniden çalıştırılsa da bu yama ezilmez.
--
-- Uygulamadan sonra kontrol (0 olmalı; değilse eski iptallerin takılı başvuruları bir kez kapatılır — aşağıda):
--   select count(*) from public.applications a join public.events e on e.id = a.event_id
--    where e.status = 'iptal' and a.status = 'beklemede';
set search_path = public;

create or replace function public._iptal_bildir(p_event uuid, p_neden text default null, p_baslik text default null)
returns int language plpgsql security definer set search_path = public as $$
declare e record; n int;
begin
  select * into e from public.events where id = p_event;
  if e is null then return 0; end if;
  insert into public.notifications (user_id, type, title, body, data)
  select k.uid, 'etkinlik_iptal',
         coalesce(nullif(p_baslik, ''), e.title || ' iptal edildi'),
         coalesce(nullif(left(p_neden, 200), ''), 'Organizatör iptal etti'),
         jsonb_build_object('eventId', p_event)
    from (select p.user_id as uid from public.participants p where p.event_id = p_event
          union
          select a.applicant_id from public.applications a where a.event_id = p_event and a.status = 'beklemede'
          union
          select w.user_id from public.waitlist w where w.event_id = p_event) k
   where k.uid is not null and k.uid is distinct from e.organizer_id;
  get diagnostics n = row_count;
  update public.applications set status = 'iptal' where event_id = p_event and status = 'beklemede';
  delete from public.waitlist where event_id = p_event;
  return n;
end $$;
revoke execute on function public._iptal_bildir(uuid, text, text) from public, anon, authenticated;

create or replace function public.cancel_event(p_event uuid, p_reason text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare e record; v_late boolean;
begin
  select * into e from public.events where id = p_event;
  if e is null or e.organizer_id is distinct from auth.uid() then perform public.hata('yetki_yok'); end if;
  if e.status in ('tamamlandi','iptal') then perform public.hata('kapali_ilan'); end if;
  v_late := e.event_date - now() < interval '24 hours' and e.filled_count > 0;
  update public.events set status = 'iptal', cancelled_reason = left(p_reason, 200) where id = p_event;
  -- kadro + bekleyen başvurular + yedekler; başvurular 'iptal', yedek listesi temizlenir
  perform public._iptal_bildir(p_event, p_reason);
  if v_late then                                                                 -- geç iptal güvenilirliğe işler
    update public.users set no_show_count = no_show_count + 1,
      reliability_pct = case when events_joined + no_show_count + 1 > 0
        then round(events_joined * 100.0 / (events_joined + no_show_count + 1), 2) end
    where id = e.organizer_id;
  end if;
  return v_late;
end $$;

create or replace function public.delete_own_account()
returns void language plpgsql security definer set search_path = public as $$
declare v uuid := auth.uid(); r record;
begin
  -- İptal edilen her ilan için kadro, bekleyen başvuranlar ve yedekler haberdar edilir (ad tutulmaz: 'Organizatör')
  for r in update public.events set status = 'iptal', cancelled_reason = 'Organizatör hesabını kapattı'
            where organizer_id = v and status in ('acik','doldu') and event_date > now()
           returning id, title
  loop
    perform public._iptal_bildir(r.id, 'Organizatör hesabını kapattı',
                                 'Organizatör hesabını kapattı — ' || r.title || ' iptal');
  end loop;
  delete from public.participants where user_id = v
    and event_id in (select id from public.events where event_date > now());
  delete from public.payment_details where user_id = v;
  delete from public.waitlist where user_id = v;
  update public.users set status = 'kapali', full_name = 'Ayrılan üye', bio = null, avatar_url = null,
    push_token = null, team_name = null, positions = '[]'::jsonb,
    username = 'ayrilan_' || left(replace(v::text, '-', ''), 8)
  where id = v;
end $$;

-- Sessiz saat muafiyeti: 'arama' gibi 'etkinlik_iptal' de gece gider (eksik-alarmi.sql ile aynı gövde)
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

-- Eski iptallerde takılı kalan başvurular bir kez kapatılır (bildirim yazılmaz; maç zaten geçmiş ya da iptal)
update public.applications a set status = 'iptal'
  from public.events e
 where e.id = a.event_id and e.status = 'iptal' and a.status = 'beklemede';
delete from public.waitlist w using public.events e where e.id = w.event_id and e.status = 'iptal';
