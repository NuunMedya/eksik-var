-- ============================================================================
-- EKSİK VAR · Haftalık seri devamı testleri (yerel) — test_local.sh çağırır; seri-devam.sql uygulanmış olmalı.
-- complete_event: sonraki hafta aynı eksik sayısıyla açılır; dolu kadroda CHECK ihlali olmaz;
-- sonraki ilan açılamazsa tamamlama yine biter ve organizatöre 'seri_acilamadi' gider.
-- ============================================================================
\set ON_ERROR_STOP on

create sequence pg_temp.sdno;
grant usage on sequence pg_temp.sdno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ sd%  %', lpad(nextval('pg_temp.sdno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- n oyuncuyla haftalık seri maçı (30 dk önce oynandı) kurar, kadroyu doldurur
create function pg_temp.seri_kur(etiket text, kapasite int, eksik int, dolu int) returns uuid language plpgsql as $$
declare org uuid; ev uuid; u uuid; i int;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+9053288' || lpad((abs(hashtext(etiket)) % 100000)::text, 5, '0'),
     jsonb_build_object('full_name', 'Seri Org ' || etiket, 'username', 'sd_org_' || etiket, 'city_id', '6'));
  select id into org from public.users where username = 'sd_org_' || etiket;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date,
                             total_capacity, needed_count, recurrence)
  values (org, 1, 6, 'Seri ' || etiket, 'Arena', now() - interval '30 minutes', kapasite, eksik, 'haftalik')
  returning id into ev;
  for i in 1..dolu loop
    insert into auth.users (phone, raw_user_meta_data) values
      ('+9053277' || lpad((abs(hashtext(etiket || i)) % 100000)::text, 5, '0'),
       jsonb_build_object('full_name', 'Seri Oyuncu ' || etiket || i, 'username', 'sd_' || etiket || '_' || i, 'city_id', '6'));
    select id into u from public.users where username = 'sd_' || etiket || '_' || i;
    insert into public.participants (event_id, user_id) values (ev, u);
  end loop;
  return ev;
end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.seri_kur(text, int, int, int) to public;

do $testler$
declare ev uuid; org uuid; sonraki record; v_n record; i int;
begin
  -- ==== 1) eksik 4, 4'ü doldu (kapasite 14) → gelecek hafta yine 4 eksik ====
  ev := pg_temp.seri_kur('dort', 14, 4, 4);
  select organizer_id into org from public.events where id = ev;
  if (select filled_count from public.events where id = ev) <> 4 then raise exception 'hazırlık: kadro 4/4 değil'; end if;
  perform pg_temp.ol(org);
  perform public.complete_event(ev);
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev) <> 'tamamlandi' then raise exception 'maç tamamlanmadı (4/4)'; end if;
  select * into sonraki from public.events where series_id = ev and id <> ev;
  if sonraki.id is null then raise exception 'gelecek haftanın ilanı açılmadı (4/4)'; end if;
  if sonraki.needed_count <> 4 then raise exception 'eksik şişti: % (4 bekleniyordu)', sonraki.needed_count; end if;
  if sonraki.filled_count <> 0 or sonraki.status <> 'acik' then raise exception 'yeni ilan boş/açık başlamadı'; end if;
  if sonraki.event_date <> (select event_date from public.events where id = ev) + interval '7 days' then
    raise exception 'yeni ilan 7 gün sonraya açılmadı';
  end if;
  perform pg_temp.gec('seri 4/4 dolu → tamamlandı, gelecek hafta yine 4 eksik (8 değil), 0/4 açık');

  -- ==== 2) eksik 7, 7'si doldu, kapasite 14 → eskiden CHECK ihlaliyle her şey geri alınıyordu ====
  ev := pg_temp.seri_kur('yedi', 14, 7, 7);
  select organizer_id into org from public.events where id = ev;
  perform pg_temp.ol(org);
  perform public.complete_event(ev);
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev) <> 'tamamlandi' then raise exception 'maç tamamlanmadı (7/7)'; end if;
  if (select count(*) from public.notifications where type = 'puanlama' and (data->>'eventId')::uuid = ev) <> 7 then
    raise exception 'puanlama daveti 7 oyuncuya gitmedi';
  end if;
  if (select needed_count from public.events where series_id = ev and id <> ev) is distinct from 7 then
    raise exception 'gelecek hafta 7 eksikle açılmadı';
  end if;
  if exists (select 1 from public.notifications where type = 'seri_acilamadi' and (data->>'eventId')::uuid = ev) then
    raise exception 'başarılı seride seri_acilamadi gitmemeliydi';
  end if;
  perform pg_temp.gec('seri 7/7 dolu (kapasite 14) → tamamlandı, puanlama 7 kişiye, gelecek hafta 7 eksik');

  -- ==== 3) sonraki ilan açılamıyor (günde 5 ilan sınırı) → tamamlama yine biter, organizatör bilgilendirilir ====
  ev := pg_temp.seri_kur('sinir', 14, 3, 3);
  select organizer_id into org from public.events where id = ev;
  for i in 1..4 loop
    insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count)
    values (org, 1, 6, 'Doldurma ' || i, 'Saha', now() + (i || ' days')::interval, 10, 2);
  end loop;
  perform pg_temp.ol(org);
  perform public.complete_event(ev);
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev) <> 'tamamlandi' then raise exception 'seri açılamayınca tamamlama geri alındı'; end if;
  if exists (select 1 from public.events where series_id = ev and id <> ev) then raise exception 'sınırda ilan yine de açıldı'; end if;
  if (select count(*) from public.notifications where type = 'puanlama' and (data->>'eventId')::uuid = ev) <> 3 then
    raise exception 'seri açılamayınca puanlama daveti gitmedi';
  end if;
  select * into v_n from public.notifications where type = 'seri_acilamadi' and user_id = org;
  if v_n.id is null then raise exception 'organizatöre seri_acilamadi bildirimi gitmedi'; end if;
  if v_n.data->>'hata' is distinct from 'cok_hizli_ilan' then raise exception 'bildirimde hata nedeni yok: %', v_n.data; end if;
  if (v_n.data->>'seriesId')::uuid is distinct from ev or v_n.data->>'nextDate' is null then
    raise exception 'bildirimde seri bilgisi eksik: %', v_n.data;
  end if;
  perform pg_temp.gec('seri açılamadı (cok_hizli_ilan) → maç yine tamamlandı, puanlama gitti, organizatöre seri_acilamadi (hata+seri+tarih)');
end $testler$;
