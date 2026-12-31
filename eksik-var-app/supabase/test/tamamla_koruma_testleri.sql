-- ============================================================================
-- EKSİK VAR · Tamamlama koruması + MVP kesinleştirme testleri (yerel) — test_local.sh çağırır; tamamla-koruma.sql uygulanmış olmalı.
-- complete_event: iptal maç 'kapali_ilan'; ikinci çağrı 0 bildirim / 0 ilan; finalize_due_mvps fırsatçı çağrılır,
-- 48 saati geçmiş maçta MVP kesinleşir (tek bildirim), 30 günden eskisi bildirimsiz kesinleşir.
-- ============================================================================
\set ON_ERROR_STOP on

create sequence pg_temp.tkno;
grant usage on sequence pg_temp.tkno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ tk%  %', lpad(nextval('pg_temp.tkno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- 30 dk önce oynanmış maç kurar (haftalık ya da tek), dolu kişiyle kadroyu doldurur; organizatör her etikete ayrı
create function pg_temp.mac_kur(etiket text, haftalik boolean, dolu int) returns uuid language plpgsql as $$
declare org uuid; ev uuid; u uuid; i int;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+9053266' || lpad((abs(hashtext(etiket)) % 100000)::text, 5, '0'),
     jsonb_build_object('full_name', 'Tamam Org ' || etiket, 'username', 'tk_org_' || etiket, 'city_id', '6'));
  select id into org from public.users where username = 'tk_org_' || etiket;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date,
                             total_capacity, needed_count, recurrence)
  values (org, 1, 6, 'Tamam ' || etiket, 'Arena', now() - interval '30 minutes', 14, 4,
          case when haftalik then 'haftalik' else 'yok' end)
  returning id into ev;
  for i in 1..dolu loop
    insert into auth.users (phone, raw_user_meta_data) values
      ('+9053255' || lpad((abs(hashtext(etiket || i)) % 100000)::text, 5, '0'),
       jsonb_build_object('full_name', 'Tamam Oyuncu ' || etiket || i, 'username', 'tk_' || etiket || '_' || i, 'city_id', '6'));
    select id into u from public.users where username = 'tk_' || etiket || '_' || i;
    insert into public.participants (event_id, user_id) values (ev, u);
  end loop;
  return ev;
end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.mac_kur(text, boolean, int) to public;

do $testler$
declare ev uuid; ev2 uuid; ev_eski uuid; org uuid; org2 uuid; a uuid; b uuid; c uuid; v record; v2 record;
        n_bildirim int; n_ilan int; v_int int;
begin
  -- ==== 1) iptal edilmiş haftalık maç tamamlanamaz: kapali_ilan; hiçbir şey yazılmaz ====
  ev := pg_temp.mac_kur('iptal', true, 3);
  select organizer_id into org from public.events where id = ev;
  update public.events set status = 'iptal', cancelled_reason = 'test' where id = ev;
  perform pg_temp.ol(org);
  begin
    perform public.complete_event(ev);
    raise exception 'BEKLENEN_HATA_YOK: iptal maç tamamlandı';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'kapali_ilan' then raise; end if;
  end;
  perform pg_temp.yonetici();
  if (select status from public.events where id = ev) <> 'iptal' then raise exception 'iptal maçın durumu değişti'; end if;
  if exists (select 1 from public.participants where event_id = ev and attendance = 'katildi') then
    raise exception 'iptal maçta kadro katıldı sayıldı';
  end if;
  if exists (select 1 from public.notifications where (data->>'eventId')::uuid = ev and type in ('puanlama', 'seri_acilamadi')) then
    raise exception 'iptal maç bildirim üretti';
  end if;
  if exists (select 1 from public.events where series_id = ev and id <> ev) then raise exception 'iptal seriden yeni ilan açıldı'; end if;
  perform pg_temp.gec('iptal maç: kapali_ilan; durum, kadro, bildirim ve seri değişmedi');

  -- ==== 2) ikinci çağrı (çift dokunuş / ağ tekrarı): 0 yeni bildirim, 0 yeni ilan, aynı sayılar ====
  ev := pg_temp.mac_kur('cift', true, 3);
  select organizer_id into org from public.events where id = ev;
  update public.participants set attendance = 'gelmedi'
   where event_id = ev and user_id = (select id from public.users where username = 'tk_cift_1');
  perform pg_temp.ol(org);
  select * into v from public.complete_event(ev);
  perform pg_temp.yonetici();
  if v.attended <> 2 or v.noshow <> 1 then raise exception 'ilk çağrı sayıları yanlış: %/%', v.attended, v.noshow; end if;
  select count(*) into n_bildirim from public.notifications;
  select count(*) into n_ilan from public.events;
  perform pg_temp.ol(org);
  select * into v2 from public.complete_event(ev);
  select * into v2 from public.complete_event(ev);
  perform pg_temp.yonetici();
  if v2.attended <> 2 or v2.noshow <> 1 then raise exception 'tekrar çağrı sayıları değişti: %/%', v2.attended, v2.noshow; end if;
  if (select count(*) from public.notifications) <> n_bildirim then raise exception 'tekrar çağrı yeni bildirim üretti'; end if;
  if (select count(*) from public.events) <> n_ilan then raise exception 'tekrar çağrı yeni ilan açtı'; end if;
  if (select count(*) from public.events where series_id = ev and id <> ev) <> 1 then raise exception 'seri tek hafta açmadı'; end if;
  if (select count(*) from public.notifications where type = 'puanlama' and (data->>'eventId')::uuid = ev) <> 3 then
    raise exception 'puanlama daveti kişi başı bir kez gitmedi';
  end if;
  perform pg_temp.gec('tekrar çağrı: 0 yeni bildirim, 0 yeni ilan, aynı katıldı/gelmedi sayıları');

  -- ==== 3) yetki tekrar çağrıda da korunur: başkası tamamlanmış maçı çağıramaz ====
  select id into a from public.users where username = 'tk_cift_2';
  perform pg_temp.ol(a);
  begin
    perform public.complete_event(ev);
    raise exception 'BEKLENEN_HATA_YOK: yabancı tekrar çağrı';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'yetki_yok' then raise; end if;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('yetki: tamamlanmış maçta da yabancı çağrı yetki_yok');

  -- ==== 4) MVP: 48 saati geçmiş, oy almış maç bir sonraki complete_event ile kesinleşir (tek bildirim) ====
  ev := pg_temp.mac_kur('mvp', false, 3);
  select organizer_id into org from public.events where id = ev;
  select id into a from public.users where username = 'tk_mvp_1';
  select id into b from public.users where username = 'tk_mvp_2';
  select id into c from public.users where username = 'tk_mvp_3';
  perform pg_temp.ol(org);
  perform public.complete_event(ev);
  perform pg_temp.ol(a); insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, a, b);
  perform pg_temp.ol(c); insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, c, b);
  perform pg_temp.yonetici();
  if (select mvp_finalized_at from public.events where id = ev) is not null then raise exception 'MVP 48 saat dolmadan kesinleşti'; end if;
  update public.events set event_date = now() - interval '49 hours' where id = ev;
  -- başka bir organizatör başka bir maçı tamamlar → fırsatçı kesinleştirme
  ev2 := pg_temp.mac_kur('tetik', false, 2);
  select organizer_id into org2 from public.events where id = ev2;
  perform pg_temp.ol(org2);
  perform public.complete_event(ev2);
  perform pg_temp.yonetici();
  if (select mvp_user_id from public.events where id = ev) is distinct from b
     or (select mvp_finalized_at from public.events where id = ev) is null then
    raise exception 'complete_event MVP''yi fırsatçı kesinleştirmedi';
  end if;
  if (select mvp_count from public.users where id = b) <> 1 then raise exception 'mvp_count +1 olmadı'; end if;
  if (select count(*) from public.notifications where type = 'mvp' and user_id = b and (data->>'eventId')::uuid = ev) <> 1 then
    raise exception 'MVP bildirimi tek değil';
  end if;
  select public.finalize_due_mvps() into v_int;
  if (select mvp_count from public.users where id = b) <> 1
     or (select count(*) from public.notifications where type = 'mvp' and (data->>'eventId')::uuid = ev) <> 1 then
    raise exception 'ikinci finalize_due_mvps MVP''yi yeniden saydı';
  end if;
  perform pg_temp.gec('MVP: 48 saat sonra complete_event ile kesinleşti; mvp_count +1, tek bildirim; tekrar turda değişmez');

  -- ==== 5) 30 günden eski birikmiş maç bildirimsiz kesinleşir ====
  ev_eski := pg_temp.mac_kur('eski', false, 2);
  select organizer_id into org from public.events where id = ev_eski;
  select id into a from public.users where username = 'tk_eski_1';
  select id into b from public.users where username = 'tk_eski_2';
  perform pg_temp.ol(org);
  perform public.complete_event(ev_eski);
  perform pg_temp.ol(a); insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev_eski, a, b);
  perform pg_temp.yonetici();
  update public.events set event_date = now() - interval '40 days' where id = ev_eski;
  select public.finalize_due_mvps() into v_int;
  if v_int < 1 or (select mvp_user_id from public.events where id = ev_eski) is distinct from b then
    raise exception 'eski maç kesinleşmedi';
  end if;
  if (select mvp_count from public.users where id = b) <> 1 then raise exception 'eski maçta mvp_count artmadı'; end if;
  if exists (select 1 from public.notifications where type = 'mvp' and (data->>'eventId')::uuid = ev_eski) then
    raise exception 'eski maç için MVP bildirimi gitti';
  end if;
  perform pg_temp.gec('MVP: 30 günden eski maç kesinleşti, sayaç arttı, bildirim gitmedi');

  -- ==== 6) izinler değişmedi ====
  if has_function_privilege('anon', 'public.complete_event(uuid)', 'execute') then raise exception 'anon complete_event çağırabiliyor'; end if;
  if not has_function_privilege('authenticated', 'public.complete_event(uuid)', 'execute') then raise exception 'authenticated complete_event çağıramıyor'; end if;
  if has_function_privilege('anon', 'public.finalize_due_mvps()', 'execute') then raise exception 'anon finalize_due_mvps çağırabiliyor'; end if;
  perform pg_temp.gec('izinler: anon complete_event/finalize_due_mvps çağıramaz, authenticated complete_event çağırır');
end $testler$;
