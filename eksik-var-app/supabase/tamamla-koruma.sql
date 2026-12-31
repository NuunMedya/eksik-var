-- EKSİK VAR — Tamamlama koruması + MVP zamanlayıcısı (Supabase SQL Editor → Run; yeniden çalıştırılabilir, geriye uyumlu, alan silmez)
--
-- Sorun:
--   1) complete_event maçın durumuna bakmıyordu: iptal edilmiş maç tamamlanabiliyor (bekleyen herkes 'katıldı' sayılıp
--      güven puanı/maç sayısı şişiyordu); her tekrar çağrıda (çift dokunuş, ağ tekrarı) kadroya yeniden 'puanlama'
--      bildirimi gidiyor, haftalık seride iptal seri bile gelecek hafta yeniden ilana çıkıyor ya da organizatöre ardı
--      ardına 'seri_acilamadi' gidiyordu.
--   2) finalize_due_mvps için zamanlanmış iş yoktu, complete_event de onu çağırmıyordu: MVP hiç kesinleşmiyor,
--      maç sonsuza dek "oylama sürüyor" görünüyor, mvp_count ve "5× MVP" rozeti hep 0 kalıyordu.
--
-- Çözüm (complete_event / finalize_due_mvps imzaları, dönüş tipleri ve izinleri değişmez):
--   · complete_event maç satırını FOR UPDATE ile kilitler. Zaten 'tamamlandi' ise bildirim/ilan üretmeden mevcut
--     sayıları döner (idempotent). 'acik'/'doldu' dışındaki durumda (iptal) hata('kapali_ilan'). Sonunda fırsatçı
--     olarak finalize_due_mvps() çağrılır (hatası tamamlamayı geri almaz).
--   · finalize_due_mvps: satırları FOR UPDATE SKIP LOCKED ile alır (cron ile complete_event aynı anda çalışsa da bir maç
--     bir kez kesinleşir). 30 günden eski maçlar BİLDİRİMSİZ kesinleşir (ilk cron turunda toplu bildirim yağmasın).
--   · pg_cron varsa 'eksikvar-mvp' saat başı :45'te çalışır; yoksa açık UYARI verir.
--   · setup.sql ve seri-devam.sql aynı tanımlarla güncellendi (yeniden çalışınca bu yama ezilmez).
--
-- Canlıda ÖNCE kontrol (panelden elle MVP cron'u kurulmuş olabilir; varsa silin, bu dosya kendi işini kurar):
--   select jobid, jobname, schedule, command from cron.job where command ilike '%mvp%';
--   -- elle kurulmuş eski iş:  select cron.unschedule(<jobid>);
-- Eski zincir (1-veritabani/16-mvp.sql) aynı adla var olmayan finalize_mvp()'yi zamanlıyordu; cron.schedule aynı adı
-- günceller, bu dosya o bozuk işi doğru fonksiyona çevirir.
-- Sonra kontrol:  select * from cron.job where jobname = 'eksikvar-mvp';
-- Kaç maç ilk turda kesinleşecek (önizleme):
--   select count(*) filter (where e.event_date >= now() - interval '30 days') as bildirimli,
--          count(*) filter (where e.event_date <  now() - interval '30 days') as bildirimsiz
--     from public.events e
--    where e.status = 'tamamlandi' and e.mvp_finalized_at is null and e.event_date < now() - interval '48 hours'
--      and exists (select 1 from public.mvp_votes v where v.event_id = e.id);
set search_path = public;

do $$ begin
  if to_regprocedure('public._seri_ilan_ac(uuid,timestamptz)') is null then
    raise exception 'Önce seri-devam.sql çalıştırın (_seri_ilan_ac yok)';
  end if;
  if to_regclass('public.mvp_votes') is null or to_regprocedure('public.finalize_due_mvps()') is null then
    raise exception 'Önce setup.sql çalıştırın (mvp_votes / finalize_due_mvps yok)';
  end if;
end $$;

create or replace function public.finalize_due_mvps()
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; r record;
begin
  for r in
    select e.id, e.event_date, w.voted_id from public.events e
    join lateral (select voted_id from public.mvp_votes v where v.event_id = e.id
                   group by voted_id order by count(*) desc, min(created_at) limit 1) w on true
    where e.status = 'tamamlandi' and e.mvp_finalized_at is null and e.event_date < now() - interval '48 hours'
    for update of e skip locked                                                 -- cron ile complete_event aynı anda: bir maç bir kez
  loop
    update public.events set mvp_user_id = r.voted_id, mvp_finalized_at = now()
     where id = r.id and mvp_finalized_at is null;
    continue when not found;
    update public.users set mvp_count = mvp_count + 1 where id = r.voted_id;
    if r.event_date >= now() - interval '30 days' then                          -- eski birikmiş maçlar bildirimsiz kesinleşir
      insert into public.notifications (user_id, type, title, body, data)
      values (r.voted_id, 'mvp', 'MVP seçildin 🏆', 'Takım arkadaşların seni maçın oyuncusu seçti', jsonb_build_object('eventId', r.id));
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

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

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('eksikvar-mvp', '45 * * * *', 'select public.finalize_due_mvps()');
  else
    raise warning 'pg_cron kurulu değil: MVP oyları yalnız organizatör bir maçı tamamladığında kesinleşir. Supabase → Database → Extensions → pg_cron''u açıp bu dosyayı yeniden çalıştırın (kontrol: select * from cron.job where jobname = ''eksikvar-mvp'').';
  end if;
end $$;
