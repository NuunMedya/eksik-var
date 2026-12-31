-- ============================================================================
-- EKSİK VAR · Maç düzenleme bildirimi testleri (yerel) — setup → … → duzenleme-bildirim.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ d% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  org uuid; kadro uuid; bekleyen uuid; yedek uuid; yabanci uuid;
  ev uuid; v_int int; v_text text; v_json jsonb; t0 timestamptz;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329993001', '{"full_name":"Orhan Düzenler","username":"dzn_org","city_id":"6"}'),
    ('+905329993002', '{"full_name":"Kerem Kadro","username":"dzn_kadro","city_id":"6"}'),
    ('+905329993003', '{"full_name":"Berk Bekleyen","username":"dzn_bekleyen","city_id":"6"}'),
    ('+905329993004', '{"full_name":"Yiğit Yedek","username":"dzn_yedek","city_id":"6"}'),
    ('+905329993005', '{"full_name":"Yasin Yabancı","username":"dzn_yabanci","city_id":"6"}');
  select id into org from public.users where username = 'dzn_org';
  select id into kadro from public.users where username = 'dzn_kadro';
  select id into bekleyen from public.users where username = 'dzn_bekleyen';
  select id into yedek from public.users where username = 'dzn_yedek';
  select id into yabanci from public.users where username = 'dzn_yabanci';

  -- Maç: Türkiye saatiyle yarından sonra 20:00; 1 kadro, 1 bekleyen, 1 yedek
  t0 := ((now() at time zone 'Europe/Istanbul')::date + 2 + time '20:00') at time zone 'Europe/Istanbul';
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person, venue_name)
  values (org, 'Düzenleme Provası', 1, t0, 6, 10, 2, 150, 'Moda Arena') returning id into ev;
  perform pg_temp.yonetici();
  insert into public.applications (event_id, applicant_id) values (ev, kadro), (ev, bekleyen);
  update public.applications set organizer_approved = true where event_id = ev and applicant_id = kadro;
  if not exists (select 1 from public.participants where event_id = ev and user_id = kadro) then
    raise exception 'hazırlık: kadro kurulamadı';
  end if;
  update public.events set status = 'doldu' where id = ev;
  insert into public.waitlist (event_id, user_id) values (ev, yedek);
  update public.events set status = 'acik' where id = ev;
  if (select degisiklik_bekleyen from public.events where id = ev) is not null then
    raise exception 'sunucu/yönetici güncellemesi fark biriktirmemeli';
  end if;
  delete from public.notifications where user_id in (org, kadro, bekleyen, yedek, yabanci);
  perform pg_temp.gec('yönetici/sunucu güncellemeleri fark biriktirmez');

  -- 1) Kaydetmeden önce alıcı sayısı (yalnız organizatör)
  perform pg_temp.ol(org);
  v_json := public.event_update_audience(ev);
  if v_json <> '{"kadro":1,"bekleyen":1,"yedek":1}'::jsonb then raise exception 'alıcı sayısı yanlış: %', v_json; end if;
  perform pg_temp.yonetici();
  perform pg_temp.ol(yabanci);
  begin
    perform public.event_update_audience(ev);
    raise exception 'BEKLENEN_HATA_YOK';
  exception when others then if sqlerrm <> 'yetki_yok' then raise; end if;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('event_update_audience: organizatöre 1 kadro + 1 bekleyen + 1 yedek; başkasına yetki_yok');

  -- 2) Yalnız açıklama değişti → sessiz kayıt (0, bildirim yok)
  perform pg_temp.ol(org);
  update public.events set description = 'Krampon getirin' where id = ev;
  v_int := public.event_updated_notice(ev);
  perform pg_temp.yonetici();
  if v_int <> 0 then raise exception 'açıklama değişikliği bildirim göndermemeli, giden: %', v_int; end if;
  if exists (select 1 from public.notifications where data->>'eventId' = ev::text and data->>'kind' = 'degisiklik') then raise exception 'sessiz kayıtta bildirim yazıldı'; end if;
  perform pg_temp.gec('yalnız açıklama değişince bildirim gitmez (sessiz kayıt)');

  -- 3) Saat 20:00 → 21:00 + ücret 150 → 120 → kadro, bekleyen, yedek; organizatör değil; metin Türkiye saatiyle
  perform pg_temp.ol(org);
  update public.events set event_date = t0 + interval '1 hour', price_per_person = 120 where id = ev;
  v_int := public.event_updated_notice(ev);
  perform pg_temp.yonetici();
  if v_int <> 3 then raise exception 'saat değişikliği 3 kişiye gitmeliydi, giden: %', v_int; end if;
  if (select count(distinct user_id) from public.notifications where data->>'eventId' = ev::text and data->>'kind' = 'degisiklik' and user_id in (kadro, bekleyen, yedek)) <> 3 then
    raise exception 'alıcılar kadro + bekleyen + yedek olmalı';
  end if;
  if exists (select 1 from public.notifications where user_id in (org, yabanci) and data->>'kind' = 'degisiklik') then raise exception 'organizatöre ya da yabancıya bildirim gitti'; end if;
  select body into v_text from public.notifications where user_id = yedek and data->>'eventId' = ev::text and data->>'kind' = 'degisiklik';
  if v_text <> 'Yeni saat: 21:00 · Ücret 150₺ → 120₺' then raise exception 'bildirim metni yanlış: %', v_text; end if;
  select data into v_json from public.notifications where user_id = kadro and data->>'eventId' = ev::text and data->>'kind' = 'degisiklik';
  if v_json->>'kind' <> 'degisiklik' or not (v_json->'degisiklik' ? 'event_date') or (v_json->'degisiklik' ? '_at') then
    raise exception 'bildirim verisinde yapısal fark yok: %', v_json;
  end if;
  if (select degisiklik_bekleyen from public.events where id = ev) is not null then raise exception 'duyurulan fark temizlenmedi'; end if;
  perform pg_temp.gec('saat + ücret değişince kadro, bekleyen ve yedeğe farkı yazan tek bildirim (21:00 TR saati, organizatör hariç)');

  -- 4) Aynı farkı ikinci kez duyurma yok
  perform pg_temp.ol(org);
  v_int := public.event_updated_notice(ev);
  perform pg_temp.yonetici();
  if v_int <> 0 then raise exception 'duyurulmuş fark yeniden gitti'; end if;
  perform pg_temp.gec('aynı değişiklik ikinci çağrıda yeniden duyurulmaz');

  -- 5) Değiştirip geri almak (21:00 → 22:00 → 21:00) fark bırakmaz
  perform pg_temp.ol(org);
  update public.events set event_date = t0 + interval '2 hour' where id = ev;
  update public.events set event_date = t0 + interval '1 hour' where id = ev;
  v_int := public.event_updated_notice(ev);
  perform pg_temp.yonetici();
  if v_int <> 0 then raise exception 'geri alınan değişiklik duyuruldu'; end if;
  perform pg_temp.gec('değiştirip geri alınan alan fark bırakmaz');

  -- 6) Tarih günü değişirse gün ve tarih yazılır; saha ve seviye de
  delete from public.notifications where data->>'eventId' = ev::text;
  perform pg_temp.ol(org);
  update public.events set event_date = t0 + interval '1 day', venue_name = 'Fenerbahçe Halı Saha', skill_level = 'orta' where id = ev;
  v_int := public.event_updated_notice(ev);
  perform pg_temp.yonetici();
  select body into v_text from public.notifications where user_id = kadro and data->>'eventId' = ev::text and data->>'kind' = 'degisiklik';
  if v_text not like 'Yeni tarih: ' || public.tr_saat(t0 + interval '1 day', 'DD.MM') || ' % 20:00 · Saha: Fenerbahçe Halı Saha · Seviye: Orta' then
    raise exception 'tarih/saha/seviye metni yanlış: %', v_text;
  end if;
  perform pg_temp.gec('gün değişince tarih + gün adı, saha ve seviye yazılır');

  -- 7) Başkası çağıramaz; NULL kimlik reddedilir
  perform pg_temp.ol(yabanci);
  begin
    perform public.event_updated_notice(ev);
    raise exception 'BEKLENEN_HATA_YOK';
  exception when others then if sqlerrm <> 'yetki_yok' then raise; end if;
  end;
  perform pg_temp.yonetici();
  if has_function_privilege('anon', 'public.event_updated_notice(uuid)', 'execute')
     or has_function_privilege('anon', 'public.event_update_audience(uuid)', 'execute') then
    raise exception 'anon bu RPC''leri çağırabilmemeli';
  end if;
  if not has_function_privilege('authenticated', 'public.event_updated_notice(uuid)', 'execute') then
    raise exception 'authenticated event_updated_notice yetkisini kaybetti';
  end if;
  if has_column_privilege('authenticated', 'public.events', 'degisiklik_bekleyen', 'UPDATE') then
    raise exception 'istemci degisiklik_bekleyen yazabilmemeli';
  end if;
  perform pg_temp.gec('yabancı yetki_yok; anon yetkisi yok; istemci farkı elle yazamaz');

  -- 8) İptal edilmiş maçta duyuru yok
  perform pg_temp.ol(org);
  update public.events set price_per_person = 100 where id = ev;
  perform public.cancel_event(ev, 'Saha kapandı');
  v_int := public.event_updated_notice(ev);
  perform pg_temp.yonetici();
  if v_int <> 0 then raise exception 'iptal maçta değişiklik duyuruldu'; end if;
  perform pg_temp.gec('iptal edilmiş maçta değişiklik duyurulmaz');

  raise notice '━━━ % düzenleme bildirimi testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
