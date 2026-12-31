-- ============================================================================
-- EKSİK VAR · Gizlilik sunucuda testleri (yerel) — setup → gizlilik-sunucu.sql sonrası
-- Yedek listesi okuma kuralı, yedek sayacı, my_waitlist_rank, grup kurma / grup mesajı / birebir üye ekleme
-- (engel + 'Sadece kadromdakiler'). Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ gs% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- beklenen hata: 'engellendi' / 'yetki_yok' ya da satır kuralı (42501)
create function pg_temp.yasak(q text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'BEKLENEN_HATA_YOK: %', q;
exception when others then
  if sqlerrm not in ('engellendi', 'yetki_yok') and sqlstate <> '42501' then raise exception 'yanlış hata (%): % — %', sqlstate, sqlerrm, q; end if;
end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.yasak(text) to public;

do $testler$
declare
  org uuid; y1 uuid; y2 uuid; yab uuid; a uuid; eng uuid; gizli uuid; kadrolu uuid;
  ev uuid; ev2 uuid; g bigint; g2 bigint; g_mac bigint; dm bigint; v_int int; r record;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329960001', '{"full_name":"Osman Organizatör","username":"gs_org","city_id":"6"}'),
    ('+905329960002', '{"full_name":"Yedek Bir","username":"gs_y1","city_id":"6"}'),
    ('+905329960003', '{"full_name":"Yedek İki","username":"gs_y2","city_id":"6"}'),
    ('+905329960004', '{"full_name":"Yavuz Yabancı","username":"gs_yab","city_id":"6"}'),
    ('+905329960005', '{"full_name":"Ahmet Engellenen","username":"gs_a","city_id":"6"}'),
    ('+905329960006', '{"full_name":"Ece Engelleyen","username":"gs_eng","city_id":"6"}'),
    ('+905329960007', '{"full_name":"Gül Gizli","username":"gs_gizli","city_id":"6"}'),
    ('+905329960008', '{"full_name":"Kerem Kadrolu","username":"gs_kadrolu","city_id":"6"}');
  select id into org     from public.users where username = 'gs_org';
  select id into y1      from public.users where username = 'gs_y1';
  select id into y2      from public.users where username = 'gs_y2';
  select id into yab     from public.users where username = 'gs_yab';
  select id into a       from public.users where username = 'gs_a';
  select id into eng     from public.users where username = 'gs_eng';
  select id into gizli   from public.users where username = 'gs_gizli';
  select id into kadrolu from public.users where username = 'gs_kadrolu';

  -- Hazırlık: dolu maç + iki yedek; Gizli ile Kadrolu aynı maçın kadrosunda; Gizli 'Sadece kadromdakiler'; Ece, Ahmet'i engelledi
  perform pg_temp.ol(org);
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (org, 'Yedekli Maç', 1, now() + interval '3 day', 6, 10, 2, 0) returning id into ev;
  insert into public.events (organizer_id, title, category_id, event_date, city_id, total_capacity, needed_count, price_per_person)
  values (org, 'Kadro Maçı', 1, now() + interval '4 day', 6, 10, 4, 0) returning id into ev2;
  perform pg_temp.yonetici();
  update public.events set status = 'doldu' where id = ev;
  insert into public.waitlist (event_id, user_id, created_at) values (ev, y1, now() - interval '2 minutes'), (ev, y2, now() - interval '1 minute');
  insert into public.participants (event_id, user_id) values (ev2, gizli), (ev2, kadrolu) on conflict do nothing;
  update public.users set contact_scope = 'kadro' where id = gizli;
  insert into public.blocks (blocker_id, blocked_id) values (eng, a);

  -- 1) Yabancı yedek listesini okuyamaz; yedek yalnız kendi satırını, organizatör tam listeyi görür
  perform pg_temp.ol(yab);
  select count(*) into v_int from public.waitlist where event_id = ev;
  if v_int <> 0 then raise exception 'yabancı yedek listesini okudu (%)', v_int; end if;
  select count(*) into v_int from public.waitlist where user_id = y1;
  if v_int <> 0 then raise exception 'yabancı kişinin yedek kayıtlarını okudu'; end if;
  perform pg_temp.ol(y1);
  select count(*) into v_int from public.waitlist where event_id = ev;
  if v_int <> 1 then raise exception 'yedek % satır gördü (1 olmalı)', v_int; end if;
  perform pg_temp.ol(org);
  select count(*) into v_int from public.waitlist where event_id = ev;
  if v_int <> 2 then raise exception 'organizatör % satır gördü (2 olmalı)', v_int; end if;
  perform pg_temp.gec('yedek listesi: yabancı boş, yedek kendi satırı, organizatör tam liste');

  -- 2) Kart sayacı herkese aynı; oyuncu kendi sırasını RPC'den alır
  perform pg_temp.ol(yab);
  select waiting into v_int from public.v_event_waitlist_count where event_id = ev;
  if v_int is distinct from 2 then raise exception 'yabancı sayacı % gördü (2 olmalı)', v_int; end if;
  if exists (select 1 from public.my_waitlist_rank(ev)) then raise exception 'yabancıya sıra döndü'; end if;
  perform pg_temp.ol(y2);
  select * into r from public.my_waitlist_rank(ev);
  if r.sira is distinct from 2 or r.toplam is distinct from 2 then raise exception 'y2 sırası %/% (2/2 olmalı)', r.sira, r.toplam; end if;
  select * into r from public.my_waitlist_rank();
  if r.event_id is distinct from ev or r.sira <> 2 then raise exception 'tüm kayıtlar için sıra yanlış'; end if;
  perform pg_temp.ol(y1);
  select sira into v_int from public.my_waitlist_rank(ev);
  if v_int <> 1 then raise exception 'y1 sırası % (1 olmalı)', v_int; end if;
  perform pg_temp.gec('yedek sayacı herkese 2; my_waitlist_rank: y1 → 1, y2 → 2/2, yabancıya boş');

  -- 3) Engellenen kişi engelleyeni gruba ekleyemez; diğerleri eklenir
  perform pg_temp.ol(a);
  g := public.rpc_create_group('Halısaha', array[eng, yab]);
  perform pg_temp.yonetici();
  if exists (select 1 from public.conversation_members where conversation_id = g and user_id = eng) then raise exception 'engelleyen gruba eklendi'; end if;
  if not exists (select 1 from public.conversation_members where conversation_id = g and user_id = yab) then raise exception 'yabancı gruba eklenmedi'; end if;
  perform pg_temp.gec('rpc_create_group: engel varsa eklemez, diğerlerini ekler');

  -- 4) 'Sadece kadromdakiler': ortak kadro yoksa eklenmez, ortak kadrodaki ekler
  perform pg_temp.ol(yab);
  g2 := public.rpc_create_group('Yabancının Grubu', array[gizli]);
  perform pg_temp.yonetici();
  if exists (select 1 from public.conversation_members where conversation_id = g2 and user_id = gizli) then raise exception 'kadro ayarlı kişi yabancının grubuna eklendi'; end if;
  perform pg_temp.ol(kadrolu);
  g2 := public.rpc_create_group('Kadro Grubu', array[gizli]);
  perform pg_temp.yonetici();
  if not exists (select 1 from public.conversation_members where conversation_id = g2 and user_id = gizli) then raise exception 'ortak kadrodaki kişi eklenemedi'; end if;
  if not public.ortak_kadro_mu(org, gizli) then raise exception 'organizatör–kadro ortak sayılmadı'; end if;
  if public.ortak_kadro_mu(yab, gizli) then raise exception 'yabancı ortak kadro sayıldı'; end if;
  perform pg_temp.gec('kadro ayarı: yabancı ekleyemez, ortak kadrodaki ve organizatör ekler');

  -- 5) Kişilerin kurduğu grupta engellenen kişi yazamaz; maç grubunda yazabilir
  perform pg_temp.ol(yab);
  g := public.rpc_create_group('Karışık', array[a, eng]);
  perform pg_temp.ol(a);
  perform pg_temp.yasak(format('insert into public.messages (conversation_id, sender_id, content) values (%s, %L, %L)', g, a, 'selam'));
  perform pg_temp.ol(yab);
  insert into public.messages (conversation_id, sender_id, content) values (g, yab, 'herkese selam');
  perform pg_temp.ol(eng);
  insert into public.messages (conversation_id, sender_id, content) values (g, eng, 'engelleyen yazabilir');
  perform pg_temp.yonetici();
  insert into public.conversations (type, name, event_id, created_by) values ('grup', 'Maç Grubu', ev2, org) returning id into g_mac;
  insert into public.conversation_members (conversation_id, user_id) values (g_mac, a), (g_mac, eng) on conflict do nothing;
  perform pg_temp.ol(a);
  insert into public.messages (conversation_id, sender_id, content) values (g_mac, a, 'maç kaçta');
  perform pg_temp.yonetici();
  perform pg_temp.gec('grup mesajı: engellenen yazamaz (kişi grubu), maç grubunda yazabilir');

  -- 6) Birebir: engelli ve 'kadro' ayarlı kişiye yabancı üye ekleyemez; ortak kadrodaki ekler
  perform pg_temp.ol(yab);
  insert into public.conversations (type, created_by) values ('birebir', yab) returning id into dm;
  insert into public.conversation_members (conversation_id, user_id) values (dm, yab);
  perform pg_temp.yasak(format('insert into public.conversation_members (conversation_id, user_id) values (%s, %L)', dm, gizli));
  perform pg_temp.ol(a);
  insert into public.conversations (type, created_by) values ('birebir', a) returning id into dm;
  perform pg_temp.yasak(format('insert into public.conversation_members (conversation_id, user_id) values (%s, %L)', dm, eng));
  perform pg_temp.ol(kadrolu);
  insert into public.conversations (type, created_by) values ('birebir', kadrolu) returning id into dm;
  insert into public.conversation_members (conversation_id, user_id) values (dm, kadrolu), (dm, gizli);
  perform pg_temp.yonetici();
  if (select count(*) from public.conversation_members where conversation_id = dm) <> 2 then raise exception 'ortak kadro birebir kurulamadı'; end if;
  update public.users set contact_scope = 'herkes' where id = gizli;
  perform pg_temp.ol(yab);
  insert into public.conversations (type, created_by) values ('birebir', yab) returning id into dm;
  insert into public.conversation_members (conversation_id, user_id) values (dm, yab), (dm, gizli);
  perform pg_temp.yonetici();
  perform pg_temp.gec('birebir üye ekleme: engel ve kadro ayarı sunucuda; herkese açıkta serbest');

  raise notice '━━━ % gizlilik sunucu testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
