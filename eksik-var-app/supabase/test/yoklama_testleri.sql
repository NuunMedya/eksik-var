-- ============================================================================
-- EKSİK VAR · Yoklama kodu testleri (yerel) — setup → yoklama-kodu.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ y% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  org uuid; oyuncu uuid; evdeki uuid; yabanci uuid; ev uuid; ev2 uuid;
  k1 text; k2 text; yanlis text; r jsonb; i int; v_text text; v_bool boolean;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329980001', '{"full_name":"Yusuf Organizatör","username":"yok_org","city_id":"6"}'),
    ('+905329980002', '{"full_name":"Sahadaki Oyuncu","username":"yok_saha","city_id":"6"}'),
    ('+905329980003', '{"full_name":"Evdeki Oyuncu","username":"yok_ev","city_id":"6"}'),
    ('+905329980004', '{"full_name":"Yabancı Yasin","username":"yok_yabanci","city_id":"6"}');
  select id into org     from public.users where username = 'yok_org';
  select id into oyuncu  from public.users where username = 'yok_saha';
  select id into evdeki  from public.users where username = 'yok_ev';
  select id into yabanci from public.users where username = 'yok_yabanci';

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Yoklama Testi', 'Test Saha', now() + interval '1 hour', 14, 2, 0) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Kodsuz Maç', 'Test Saha', now() + interval '1 hour', 14, 2, 0) returning id into ev2;
  perform pg_temp.yonetici();
  insert into public.participants (event_id, user_id) values (ev, oyuncu), (ev, evdeki), (ev2, oyuncu)
  on conflict do nothing;

  -- 1) Yabancı kod açamaz; organizatör art arda iki çağrıda AYNI kodu alır
  perform pg_temp.ol(yabanci);
  begin perform public.open_checkin_code(ev); raise exception 'yabancı kod açtı';
  exception when others then if sqlerrm <> 'yetki_yok' then raise; end if; end;
  perform pg_temp.ol(org);
  k1 := public.open_checkin_code(ev);
  k2 := public.open_checkin_code(ev);
  if k1 is null or k1 !~ '^[0-9]{4}$' or k1 <> k2 then raise exception 'aynı kod dönmedi: % / %', k1, k2; end if;
  perform pg_temp.gec('open_checkin_code: yabancı açamaz, art arda iki çağrı aynı kodu döndürür');

  -- 2) Kod hiçbir istemciye inmez: events.checkin_code boş, gizli tablo okunamaz
  perform pg_temp.ol(evdeki);
  select checkin_code into v_text from public.events where id = ev;
  if v_text is not null then raise exception 'kod events üzerinden okundu: %', v_text; end if;
  if (select checkin_opened_at from public.events where id = ev) is null then raise exception 'kod açık bilgisi görünmüyor'; end if;
  begin perform 1 from public.yoklama_kodlari; raise exception 'yoklama_kodlari okundu';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.yoklama_denemeleri; raise exception 'yoklama_denemeleri okundu';
  exception when insufficient_privilege then null; end;
  begin perform public.gecerli_yoklama_kodu(ev); raise exception 'gecerli_yoklama_kodu çağrıldı';
  exception when insufficient_privilege then null; end;
  perform pg_temp.gec('kod istemciye inmez: events.checkin_code boş, gizli tablo ve yardımcı fonksiyon kapalı');

  -- 3) Kod açık maçta kodsuz "Sahadayım" reddedilir; eski check_in_with_code istemciye kapalı
  begin perform public.check_in(ev); raise exception 'kod açıkken kodsuz check_in geçti';
  exception when others then if sqlerrm <> 'kod_gerekli' then raise; end if; end;
  begin perform public.check_in_with_code(ev, k1); raise exception 'eski check_in_with_code açık';
  exception when insufficient_privilege then null; end;
  perform pg_temp.gec('kod açıkken check_in → kod_gerekli; eski check_in_with_code istemciye kapalı');

  -- 4) Hatalı denemeler sayılır (kalan 4,3,2,1); doğru kod → kodlu yoklama, sayaç sıfırlanır
  yanlis := lpad(((k1::int + 1) % 10000)::text, 4, '0');
  for i in 1..4 loop
    r := public.check_in_kodla(ev, yanlis);
    if (r->>'ok')::boolean or r->>'sebep' <> 'kod_hatali' or (r->>'kalan')::int <> 5 - i then raise exception 'hatalı deneme %: %', i, r; end if;
  end loop;
  r := public.check_in_kodla(ev, k1);
  if not (r->>'ok')::boolean then raise exception 'doğru kod reddedildi: %', r; end if;
  perform pg_temp.yonetici();
  select checkin_kodlu into v_bool from public.participants where event_id = ev and user_id = evdeki and checked_in_at is not null;
  if v_bool is distinct from true then raise exception 'kodlu işaret yok'; end if;
  if exists (select 1 from public.yoklama_denemeleri where event_id = ev and user_id = evdeki) then raise exception 'sayaç sıfırlanmadı'; end if;
  perform pg_temp.gec('hatalı denemeler kalan hakla döner, doğru kod checkin_kodlu = true yazar');

  -- 5) 5 hatalı → 10 dk kilit; kilitteyken doğru kod da reddedilir; kilit bitince doğru kod geçer
  perform pg_temp.ol(oyuncu);
  for i in 1..4 loop r := public.check_in_kodla(ev, yanlis); end loop;
  r := public.check_in_kodla(ev, yanlis);
  if r->>'sebep' <> 'kilitli' or (r->>'kilit_bitis')::timestamptz < now() + interval '9 minutes' then raise exception '5. hatada kilit yok: %', r; end if;
  r := public.check_in_kodla(ev, k1);
  if (r->>'ok')::boolean or r->>'sebep' <> 'kilitli' then raise exception 'kilitte doğru kod geçti: %', r; end if;
  perform pg_temp.yonetici();
  if exists (select 1 from public.participants where event_id = ev and user_id = oyuncu and checked_in_at is not null) then raise exception 'kilitliyken yoklama yazıldı'; end if;
  update public.yoklama_denemeleri set kilit_bitis = now() - interval '1 second' where event_id = ev and user_id = oyuncu;
  perform pg_temp.ol(oyuncu);
  r := public.check_in_kodla(ev, yanlis);
  if r->>'sebep' <> 'kod_hatali' or (r->>'kalan')::int <> 4 then raise exception 'kilit sonrası sayaç baştan başlamadı: %', r; end if;
  r := public.check_in_kodla(ev, k1);
  if not (r->>'ok')::boolean then raise exception 'kilit sonrası doğru kod reddedildi: %', r; end if;
  perform pg_temp.gec('5 hatalı → 10 dk kilit (doğru kod da beklemeli), kilit bitince sayaç baştan');

  -- 6) Kod açılmamış maçta kodsuz yol sürer ama "kodsuz" diye ayrışır
  perform public.check_in(ev2);
  begin perform public.check_in_kodla(ev2, '1234'); raise exception 'kod yokken kodla geçti';
  exception when others then if sqlerrm <> 'kod_kapali' then raise; end if; end;
  perform pg_temp.ol(org);
  select checkin_kodlu into v_bool from public.participants where event_id = ev2 and user_id = oyuncu and checked_in_at is not null;
  if v_bool is distinct from false then raise exception 'kodsuz işaret yok: %', v_bool; end if;
  perform pg_temp.gec('kod açılmamış maçta check_in çalışır, organizatör "kodsuz" (checkin_kodlu = false) görür');

  -- 7) "Yeni kod" (p_yeni) farklı kod üretir; eski kod artık geçmez
  k2 := public.open_checkin_code(ev, true);
  if k2 = k1 or k2 !~ '^[0-9]{4}$' then raise exception 'yeni kod üretilmedi: % / %', k1, k2; end if;
  if public.open_checkin_code(ev) <> k2 then raise exception 'yeni kod sonrası aynı kod dönmedi'; end if;
  perform pg_temp.yonetici();
  if (select count(*) from public.events where checkin_code is not null) > 0 then raise exception 'events.checkin_code yazıldı'; end if;
  perform pg_temp.gec('onaylı "yeni kod" farklı kod üretir, sonra yine sabit kalır; events.checkin_code hep boş');

  -- 8) Girişsiz (anon) hiçbirini çağıramaz
  execute 'set local role anon'; perform set_config('app.uid', '', true);
  begin perform public.open_checkin_code(ev); raise exception 'anon kod açtı';
  exception when insufficient_privilege then null; end;
  begin perform public.check_in_kodla(ev, k2); raise exception 'anon kodla çağırdı';
  exception when insufficient_privilege then null; end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('anon: open_checkin_code / check_in_kodla çağrılamaz');

  raise notice '';
  raise notice '━━━ % yoklama testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
