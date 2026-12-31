-- ============================================================================
-- EKSİK VAR · Katılım kayıtları gizliliği testleri (yerel) — katilim-gizlilik.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- Roller: organizatör A, katılımcı B, yabancı C, aynı maçtan D, görevli (hakem) H
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ k% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.girissiz() returns void language plpgsql as $$
begin execute 'set local role anon'; perform set_config('app.uid', '', true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.girissiz(), pg_temp.yonetici() to public;

do $testler$
declare
  a uuid; b uuid; c uuid; d uuid; h uuid; ev uuid; ev2 uuid;
  v_int int; v_text text; v_hakem boolean;
  dekont text;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329992001', '{"full_name":"Aylin Organizatör","username":"kg_a","city_id":"6"}'),
    ('+905329992002', '{"full_name":"Barış Katılımcı","username":"kg_b","city_id":"6"}'),
    ('+905329992003', '{"full_name":"Cenk Yabancı","username":"kg_c","city_id":"6"}'),
    ('+905329992004', '{"full_name":"Deniz Takımarkadaşı","username":"kg_d","city_id":"6"}'),
    ('+905329992005', '{"full_name":"Hakan Hakem","username":"kg_h","city_id":"6"}');
  select id into a from public.users where username = 'kg_a';
  select id into b from public.users where username = 'kg_b';
  select id into c from public.users where username = 'kg_c';
  select id into d from public.users where username = 'kg_d';
  select id into h from public.users where username = 'kg_h';

  perform pg_temp.ol(a);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date,
                             total_capacity, needed_count, price_per_person, needed_positions)
  values (a, 1, 6, 'Gizlilik Maçı K', 'Test Saha', now() + interval '2 days', 14, 4, 150, '{"kaleci":1}')
  returning id into ev;
  perform pg_temp.ol(c);   -- yabancının kendi (ücretsiz) maçı: kendi katılımı ona açık kalmalı
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date,
                             total_capacity, needed_count, price_per_person)
  values (c, 1, 6, 'Cenk Maçı', 'Test Saha', now() + interval '3 days', 10, 2, 0)
  returning id into ev2;
  perform pg_temp.yonetici();
  dekont := b::text || '/dekont-' || ev || '-1.jpg';
  insert into public.participants (event_id, user_id, position) values (ev, b, 'kaleci'), (ev, d, null);
  insert into public.participants (event_id, user_id) values (ev2, b);
  update public.participants set payment_status = 'odedim', payment_claimed_at = now(), payment_proof_url = dekont,
                                 attendance = 'gelmedi'
   where event_id = ev and user_id = b;
  v_hakem := exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'events' and column_name = 'hakem_id');
  if v_hakem then execute 'update public.events set hakem_id = $1 where id = $2' using h, ev; end if;

  -- 1) Yabancı C, B'nin bu maçtaki satırını göremez; kendi maçındaki B satırını görür
  perform pg_temp.ol(c);
  select count(*) into v_int from public.participants where user_id = b and event_id = ev;
  if v_int <> 0 then raise exception 'yabancı başkasının katılım kaydını gördü (%)', v_int; end if;
  select count(*) into v_int from public.participants where user_id = b;
  if v_int <> 1 then raise exception 'yabancı B''nin geçmişinden % satır gördü (yalnız kendi maçı: 1)', v_int; end if;
  perform pg_temp.gec('yabancı başkasının maç geçmişini göremiyor (yalnız kendi maçındaki satır)');

  -- 2) Ödeme sütunları tablodan kimseye açık değil (select payment_* → izin hatası)
  begin
    perform payment_proof_url from public.participants where event_id = ev2;
    raise exception 'BEKLENEN_HATA_YOK: dekont sütunu okundu';
  exception when insufficient_privilege then null; end;
  perform pg_temp.ol(a);
  begin
    perform payment_status from public.participants where event_id = ev;
    raise exception 'BEKLENEN_HATA_YOK: ödeme sütunu okundu';
  exception when insufficient_privilege then null; end;
  perform pg_temp.gec('payment_status / payment_proof_url tablodan okunamıyor (yalnız v_event_payments)');

  -- 3) Organizatör A: B'nin satırı, yoklaması ve ödemesi + dekontu görünür
  select attendance into v_text from public.participants where event_id = ev and user_id = b;
  if v_text is distinct from 'gelmedi' then raise exception 'organizatör yoklamayı göremedi (%)', v_text; end if;
  select status into v_text from public.v_event_payments where event_id = ev and user_id = b;
  if v_text is distinct from 'odedim' then raise exception 'organizatör ödeme durumunu göremedi (%)', v_text; end if;
  select proof_url into v_text from public.v_event_payments where event_id = ev and user_id = b;
  if v_text is distinct from dekont then raise exception 'organizatör dekontu göremedi'; end if;
  select count(*) into v_int from public.v_event_payments where event_id = ev;
  if v_int <> 2 then raise exception 'organizatör ödeme listesinde % kişi (2 bekleniyor)', v_int; end if;
  perform pg_temp.gec('organizatör kadronun yoklama + ödeme + dekont bilgisini görüyor');

  -- 4) Aynı maçtan D: kadroyu görür, B'nin ödemesini/dekontunu görmez; yalnız kendi ödemesi
  perform pg_temp.ol(d);
  select count(*) into v_int from public.participants where event_id = ev;
  if v_int <> 2 then raise exception 'takım arkadaşı kadroyu göremedi (%)', v_int; end if;
  select count(*) into v_int from public.v_event_payments where event_id = ev and user_id = b;
  if v_int <> 0 then raise exception 'takım arkadaşı başkasının ödemesini gördü'; end if;
  select count(*) into v_int from public.v_event_payments where event_id = ev;
  if v_int <> 1 then raise exception 'takım arkadaşı ödeme listesinde % satır (yalnız kendisi: 1)', v_int; end if;
  perform pg_temp.gec('aynı maçtaki oyuncu kadroyu görüyor, başkasının ödeme/dekontunu görmüyor');

  -- 5) B kendi ödemesini ve dekontunu görür; tüm geçmişi kendine açık
  perform pg_temp.ol(b);
  select proof_url into v_text from public.v_event_payments where event_id = ev and user_id = b;
  if v_text is distinct from dekont then raise exception 'kişi kendi dekontunu göremedi'; end if;
  select count(*) into v_int from public.participants where user_id = b;
  if v_int <> 2 then raise exception 'kişi kendi maç geçmişini göremedi (%)', v_int; end if;
  perform pg_temp.gec('kişi kendi ödemesini, dekontunu ve bütün maç geçmişini görüyor');

  -- 6) Mevki doluluğu herkese açık sayı olarak kaldı (Keşfet kartı bozulmaz)
  perform pg_temp.ol(c);
  select filled into v_int from public.v_event_position_fill where event_id = ev and position = 'kaleci';
  if v_int is distinct from 1 then raise exception 'mevki doluluğu yabancıya görünmüyor (%)', v_int; end if;
  perform pg_temp.gec('mevki doluluğu (v_event_position_fill) yabancıya sayı olarak açık');

  -- 7) Görevli (hakem) kadroyu görür; ödeme görmez
  if v_hakem then
    perform pg_temp.ol(h);
    select count(*) into v_int from public.participants where event_id = ev;
    if v_int <> 2 then raise exception 'hakem kadroyu göremedi (%)', v_int; end if;
    select count(*) into v_int from public.v_event_payments where event_id = ev;
    if v_int <> 0 then raise exception 'hakem ödemeleri gördü'; end if;
    perform pg_temp.gec('görevli (hakem) kadroyu görüyor, ödemeleri görmüyor');
  end if;

  -- 8) Girişsiz: tablo da görünümler de kapalı
  perform pg_temp.girissiz();
  begin
    perform 1 from public.participants limit 1;
    raise exception 'BEKLENEN_HATA_YOK: anon participants';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.v_event_payments limit 1;
    raise exception 'BEKLENEN_HATA_YOK: anon v_event_payments';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.v_event_position_fill limit 1;
    raise exception 'BEKLENEN_HATA_YOK: anon v_event_position_fill';
  exception when insufficient_privilege then null; end;
  perform pg_temp.gec('girişsiz: participants, v_event_payments, v_event_position_fill kapalı');

  -- 9) Organizatör işlemleri bozulmadı: yoklama yazar, kadrodan çıkarır (returning user_id)
  perform pg_temp.ol(a);
  update public.participants set attendance = 'katildi' where event_id = ev and user_id = b;
  select attendance into v_text from public.participants where event_id = ev and user_id = b;
  if v_text <> 'katildi' then raise exception 'organizatör yoklama yazamadı'; end if;
  delete from public.participants where event_id = ev and user_id = d returning user_id into v_text;
  if v_text is distinct from d::text then raise exception 'organizatör kadrodan çıkaramadı'; end if;
  perform pg_temp.gec('organizatör yoklama yazıyor ve kadrodan çıkarıyor (returning çalışıyor)');

  -- 10) Çıkarılan D artık o maçın kadrosunu görmez
  perform pg_temp.ol(d);
  select count(*) into v_int from public.participants where event_id = ev;
  if v_int <> 0 then raise exception 'kadrodan çıkan oyuncu hâlâ kadroyu görüyor (%)', v_int; end if;
  perform pg_temp.gec('kadrodan çıkarılan oyuncu o maçın kayıtlarını artık görmüyor');

  perform pg_temp.yonetici();
  raise notice '━━━ % katılım gizliliği testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
