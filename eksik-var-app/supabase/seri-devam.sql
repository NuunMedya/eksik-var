-- EKSİK VAR — Haftalık seri devamı (Supabase SQL Editor → Run; yeniden çalıştırılabilir, geriye uyumlu, alan silmez)
--
-- Sorun: complete_event gelecek haftanın ilanını `needed_count = e.needed_count + e.filled_count` ile açıyordu.
-- needed_count katılımla azalmayan sabit kontenjan olduğu için her dolu haftadan sonra "eksik" büyüyordu
-- (4 eksik, 4'ü doldu → gelecek hafta 8 eksik). Eksiğin yarısından fazlası dolunca (ör. 7/7, kapasite 14)
-- `check (needed_count < total_capacity)` ihlali tüm tamamlamayı geri alıyordu: maç 'tamamlandı' olmuyor,
-- puanlama daveti gitmiyor, güven puanı/MVP işlenmiyordu. Aynı insert trg_event_insert_check sınırlarına
-- (cok_hizli_ilan, cok_fazla_acik_ilan) takılınca da aynı geri alma oluyordu.
--
-- Çözüm (complete_event'in imzası, dönüş tipi ve izinleri değişmez; alan eklenmez/silinmez):
--   1) Sonraki ilan aynı eksik sayısıyla açılır (needed_count = e.needed_count; yeni ilanda filled_count 0).
--   2) Sonraki haftanın insert'i kendi alt işleminde (begin … exception) çalışır. Açılamazsa tamamlama yine biter,
--      organizatöre 'seri_acilamadi' bildirimi gider; hata metni (sqlerrm) bildirim verisinde `hata` alanında durur.
--      Saat to_char(… at time zone 'Europe/Istanbul') ile yazılır: canlıda tr_saat olmasa da çalışır.
--   3) Yeni RPC seri_devam_ac(p_event): bildirimdeki "İlanı aç" tek dokunuşla aynı seriyi (series_id, grup sohbeti,
--      seri misafirleri) sürdürür. Yalnız organizatör, yalnız tamamlanmış haftalık maç için; seri bitiş tarihini aşmaz,
--      ileri tarihte açık bir hafta zaten varsa onu döndürür (çift dokunuş yeni ilan açmaz). series_id istemciye
--      yazdırılmaz (sütun izni yok), bu yüzden devam sunucuda açılır.
--   İç yardımcı _seri_ilan_ac istemciye kapalıdır (EXECUTE yalnız tanımlayan).
-- setup.sql aynı tanımla güncellendi (yeniden çalışınca bu yama ezilmez).
-- Not: complete_event'in buradaki gövdesi tamamla-koruma.sql ile birebir aynıdır (iptal koruması, idempotent tekrar,
-- fırsatçı MVP); bu dosya yeniden çalışınca koruma geri alınmaz. test_local.sh üç dosyanın aynı olduğunu denetler.
--
-- TEK SEFERLİK DÜZELTME (elle, isteğe bağlı): canlıda zaten şişmiş, gelecekte açık ve henüz kimsenin başvurmadığı
-- seri ilanları. Önce önizle, sonra güncelle. Referans: serinin bir önceki haftası (o da şişmişse zincir boyunca
-- en küçük değer = serinin ilk ilanından bu yana en düşük eksik sayısı).
--
--   with ref as (
--     select n.id, n.needed_count as simdiki,
--            (select min(p.needed_count) from public.events p
--              where p.series_id = n.series_id and p.event_date < n.event_date) as dogru
--       from public.events n
--      where n.recurrence = 'haftalik' and n.series_id is not null and n.id <> n.series_id
--        and n.status = 'acik' and n.event_date > now() and n.filled_count = 0
--        and not exists (select 1 from public.applications a where a.event_id = n.id)
--   )
--   select * from ref where dogru is not null and simdiki > dogru;          -- ÖNİZLEME
--
--   -- emin olunca (aynı süzgeç, tek ifade):
--   update public.events n set needed_count = r.dogru
--     from (select x.id, (select min(p.needed_count) from public.events p
--                          where p.series_id = x.series_id and p.event_date < x.event_date) as dogru
--             from public.events x
--            where x.recurrence = 'haftalik' and x.series_id is not null and x.id <> x.series_id
--              and x.status = 'acik' and x.event_date > now() and x.filled_count = 0
--              and not exists (select 1 from public.applications a where a.event_id = x.id)) r
--    where n.id = r.id and r.dogru is not null and n.needed_count > r.dogru;
--
-- Uygulamadan sonra kontrol (0 olmalı — yeni tamamlanan seriler için):
--   select count(*) from public.events n join public.events p
--     on p.series_id = n.series_id and n.event_date = p.event_date + interval '7 days'
--    where n.created_at > now() - interval '1 day' and n.needed_count > p.needed_count;
set search_path = public;

-- İç yardımcı: e maçının serisinde p_date tarihine aynı değerlerle (aynı eksik sayısı) yeni hafta açar
create or replace function public._seri_ilan_ac(p_event uuid, p_date timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare e record; v_next uuid;
begin
  select * into e from public.events where id = p_event;
  insert into public.events (organizer_id, category_id, city_id, district_id, title, description, venue_name,
    event_date, total_capacity, needed_count, price_per_person, skill_level, recurrence, recurrence_until,
    series_id, needed_positions, kind, team_name, format, offline_regulars)
  values (e.organizer_id, e.category_id, e.city_id, e.district_id, e.title, e.description, e.venue_name,
    p_date, e.total_capacity, e.needed_count, e.price_per_person, e.skill_level, 'haftalik',
    e.recurrence_until, e.series_id, e.needed_positions, e.kind, e.team_name, e.format, e.offline_regulars)
  returning id into v_next;
  return v_next;
end $$;
revoke execute on function public._seri_ilan_ac(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.complete_event(p_event uuid)
returns table (attended int, noshow int) language plpgsql security definer set search_path = public as $$
declare e record; v_next uuid; v_next_date timestamptz; v_hata text;
begin
  select * into e from public.events where id = p_event for update;            -- çift dokunuş / ağ tekrarı sırayla işlenir
  if e is null or e.organizer_id is distinct from auth.uid() then perform public.hata('yetki_yok'); end if;
  if e.status = 'tamamlandi' then                                               -- tekrar çağrı: bildirim/ilan üretmez (idempotent)
    return query
      select count(*) filter (where p.attendance = 'katildi')::int,
             count(*) filter (where p.attendance = 'gelmedi')::int
        from public.participants p where p.event_id = p_event;
    return;
  end if;
  if e.status not in ('acik','doldu') then perform public.hata('kapali_ilan'); end if;   -- iptal maç tamamlanamaz
  if e.event_date > now() then perform public.hata('mac_oynanmadi'); end if;
  update public.participants set attendance = 'katildi'
   where event_id = p_event and attendance = 'bekleniyor';                      -- işaretlenmeyen katıldı sayılır
  update public.events set status = 'tamamlandi', completed_at = now() where id = p_event;
  -- puanlama daveti
  insert into public.notifications (user_id, type, title, body, data)
  select p.user_id, 'puanlama', e.title || ' tamamlandı', 'Takım arkadaşlarını puanla', jsonb_build_object('rate', true, 'eventId', p_event)
    from public.participants p where p.event_id = p_event;
  -- haftalık seri: gelecek hafta aynı eksik sayısıyla açılır; açılamazsa tamamlama yine biter
  if e.recurrence = 'haftalik' then
    v_next_date := e.event_date + interval '7 days';
    if e.recurrence_until is null or (v_next_date at time zone 'Europe/Istanbul')::date <= e.recurrence_until then
      begin
        v_next := public._seri_ilan_ac(p_event, v_next_date);
      exception when others then
        v_hata := sqlerrm;
        insert into public.notifications (user_id, type, title, body, data)
        values (e.organizer_id, 'seri_acilamadi', 'Gelecek haftanın ilanı açılamadı',
                e.title || ' · ' || to_char(v_next_date at time zone 'Europe/Istanbul', 'DD.MM HH24:MI') || ' — tek dokunuşla aç',
                jsonb_build_object('eventId', p_event, 'seriesId', e.series_id, 'nextDate', v_next_date,
                                   'hata', left(v_hata, 200)));
      end;
    end if;
  end if;
  -- fırsatçı MVP kesinleştirme (asıl iş pg_cron 'eksikvar-mvp'); hata tamamlamayı geri almaz
  begin
    perform public.finalize_due_mvps();
  exception when others then
    raise warning 'finalize_due_mvps çalışmadı: %', sqlerrm;
  end;
  return query
    select count(*) filter (where p.attendance = 'katildi')::int,
           count(*) filter (where p.attendance = 'gelmedi')::int
      from public.participants p where p.event_id = p_event;
end $$;

-- "İlanı aç" (seri_acilamadi bildirimi): aynı seriyi tek dokunuşla sürdürür
create or replace function public.seri_devam_ac(p_event uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare e record; v_date timestamptz; v_var uuid;
begin
  select * into e from public.events where id = p_event for update;           -- aynı anda iki dokunuş sırayla işlenir
  if e is null or e.organizer_id is distinct from auth.uid() then perform public.hata('yetki_yok'); end if;
  if e.recurrence <> 'haftalik' or e.series_id is null or e.status <> 'tamamlandi' then perform public.hata('gecersiz'); end if;
  select id into v_var from public.events
   where series_id = e.series_id and event_date > e.event_date and status in ('acik','doldu')
   order by event_date limit 1;
  if v_var is not null then return v_var; end if;                                -- zaten açılmış (çift dokunuş)
  v_date := e.event_date + interval '7 days';
  while v_date < now() loop v_date := v_date + interval '7 days'; end loop;      -- geç dokunulduysa sonraki aynı gün
  if e.recurrence_until is not null and (v_date at time zone 'Europe/Istanbul')::date > e.recurrence_until then
    perform public.hata('seri_bitti');
  end if;
  return public._seri_ilan_ac(p_event, v_date);
end $$;
revoke execute on function public.seri_devam_ac(uuid) from public, anon;
grant execute on function public.seri_devam_ac(uuid) to authenticated;
