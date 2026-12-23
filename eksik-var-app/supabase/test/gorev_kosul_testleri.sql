-- ============================================================================
-- EKSİK VAR · Görev alma koşulu testleri (yerel) — setup → gorev-arayan.sql → gorev-kosul.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ g% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  org uuid; kam uuid; hak uuid; uzak uuid; bos uuid; oyuncu uuid;
  ev_yok uuid; ev_var uuid; ev_hakem uuid; conv bigint; v_err text; v_ok boolean;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Görev Organizatör","username":"gk_org","city_id":"6"}'),
    ('+905329970002', '{"full_name":"Kamil Kameraman","username":"gk_kam","city_id":"6"}'),
    ('+905329970003', '{"full_name":"Hakan Hakem","username":"gk_hak","city_id":"6"}'),
    ('+905329970004', '{"full_name":"Uzak Kameraman","username":"gk_uzak","city_id":"34"}'),
    ('+905329970005', '{"full_name":"Türsüz Hesap","username":"gk_bos","city_id":"6"}'),
    ('+905329970006', '{"full_name":"Oyuncu Kameraman","username":"gk_oyuncu","city_id":"6"}');
  select id into org    from public.users where username = 'gk_org';
  select id into kam    from public.users where username = 'gk_kam';
  select id into hak    from public.users where username = 'gk_hak';
  select id into uzak   from public.users where username = 'gk_uzak';
  select id into bos    from public.users where username = 'gk_bos';
  select id into oyuncu from public.users where username = 'gk_oyuncu';
  update public.users set hesap_turu = 'medya', hesap_onay = 'onayli' where id in (kam, uzak, oyuncu);
  update public.users set hesap_turu = 'hakem', hesap_onay = 'onayli' where id = hak;
  update public.users set hesap_turu = null, hesap_onay = null where id = bos;

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Kameramansız Maç', 'Test Saha', now() + interval '1 day', 14, 2, 0) returning id into ev_yok;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, gorev_medya)
  values (org, 1, 6, 'Kameramanlı Maç', 'Test Saha', now() + interval '1 day', 14, 2, 0, true) returning id into ev_var;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, gorev_hakem, gorev_medya)
  values (org, 1, 6, 'Hakemli Maç', 'Test Saha', now() + interval '1 day', 14, 2, 0, true, true) returning id into ev_hakem;
  perform pg_temp.yonetici();

  -- 1) gorev_medya=false maçta kameraman → hata, sohbete satır eklenmez
  select id into conv from public.conversations where event_id = ev_yok;
  perform pg_temp.ol(kam);
  begin perform public.gorev_al(ev_yok, 'medya'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.yonetici();
  if v_err is distinct from 'Bu maç için kameraman aranmıyor' then raise exception 'aranmayan maçta medya görevi alınabildi: %', v_err; end if;
  if exists (select 1 from public.conversation_members where conversation_id = conv and user_id = kam) then raise exception 'aranmayan maçta sohbete eklendi'; end if;
  if (select medya_id from public.events where id = ev_yok) is not null then raise exception 'medya_id atandı'; end if;
  perform pg_temp.gec('gorev_medya=false maçta gorev_al(medya) hata verir, sohbete eklenmez');

  -- 2) yalnız kameraman aranan maçta hakem → hata
  perform pg_temp.ol(hak);
  begin perform public.gorev_al(ev_var, 'hakem'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.yonetici();
  if v_err is distinct from 'Bu maç için hakem aranmıyor' then raise exception 'aranmayan rolde hakem görevi alınabildi: %', v_err; end if;
  perform pg_temp.gec('yalnız kameraman aranan maçta hakem görevi alınamaz');

  -- 3) başka şehirdeki onaylı kameraman → hata
  perform pg_temp.ol(uzak);
  begin perform public.gorev_al(ev_var, 'medya'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.yonetici();
  if v_err is distinct from 'Bu görev senin şehrinde değil' then raise exception 'başka şehirden görev alındı: %', v_err; end if;
  perform pg_temp.gec('başka şehirdeki kameraman görev alamaz');

  -- 4) hesap türü/onayı NULL olan hesap kontrolü atlatamaz
  perform pg_temp.ol(bos);
  begin perform public.gorev_al(ev_var, 'medya'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  perform pg_temp.yonetici();
  if v_err is null or v_err not like 'Bu görev için onaylı%' then raise exception 'NULL hesap türüyle görev alındı: %', v_err; end if;
  perform pg_temp.gec('hesap_turu/hesap_onay NULL hesap görev alamaz');

  -- 5) gorev_medya=true maçta çağrı başarılı, sohbete eklenir
  select id into conv from public.conversations where event_id = ev_var;
  perform pg_temp.ol(kam);
  v_ok := public.gorev_al(ev_var, 'medya');
  perform pg_temp.yonetici();
  if not v_ok or (select medya_id from public.events where id = ev_var) is distinct from kam then raise exception 'aranan maçta görev alınamadı'; end if;
  if not exists (select 1 from public.conversation_members where conversation_id = conv and user_id = kam) then raise exception 'görevli sohbete eklenmedi'; end if;
  perform pg_temp.gec('gorev_medya=true maçta gorev_al(medya) başarılı, sohbete eklenir');

  -- 6) organizatör işareti kapatır → atama düşer, sohbetten çıkar, bildirim alır
  perform pg_temp.ol(org);
  update public.events set gorev_medya = false where id = ev_var;
  perform pg_temp.yonetici();
  if (select medya_id from public.events where id = ev_var) is not null then raise exception 'işaret kapanınca atama kalmış'; end if;
  if exists (select 1 from public.conversation_members where conversation_id = conv and user_id = kam) then raise exception 'işaret kapanınca sohbet üyeliği kalmış'; end if;
  if not exists (select 1 from public.notifications where user_id = kam and type = 'gorev' and title = 'Görevden çıkarıldın' and data->>'eventId' = ev_var::text) then raise exception 'görevliye bildirim gitmedi'; end if;
  perform pg_temp.gec('işaret kapanınca görevli düşer, sohbetten çıkar, bildirim alır');

  -- 7) görevli maçta oyuncuysa işaret kapanınca sohbette kalır
  select id into conv from public.conversations where event_id = ev_hakem;
  insert into public.participants (event_id, user_id) values (ev_hakem, oyuncu) on conflict do nothing;
  insert into public.conversation_members (conversation_id, user_id, role) values (conv, oyuncu, 'uye') on conflict do nothing;
  perform pg_temp.ol(oyuncu);
  perform public.gorev_al(ev_hakem, 'medya');
  perform pg_temp.ol(org);
  update public.events set gorev_medya = false where id = ev_hakem;
  perform pg_temp.yonetici();
  if (select medya_id from public.events where id = ev_hakem) is not null then raise exception 'oyuncu görevlinin ataması kalmış'; end if;
  if not exists (select 1 from public.conversation_members where conversation_id = conv and user_id = oyuncu) then raise exception 'oyuncu sohbetten atıldı'; end if;
  perform pg_temp.gec('maçta oyuncu olan görevli işaret kapanınca sohbette kalır');

  -- 8) gorev_birak kapat-aç akışı bozulmadı: hakem alır, bırakır, işaret açık kalır
  perform pg_temp.ol(hak);
  perform public.gorev_al(ev_hakem, 'hakem');
  perform public.gorev_birak(ev_hakem, 'hakem');
  perform pg_temp.yonetici();
  if (select hakem_id from public.events where id = ev_hakem) is not null or not (select gorev_hakem from public.events where id = ev_hakem) then raise exception 'gorev_birak akışı bozuldu'; end if;
  perform pg_temp.gec('gorev_birak sonrası işaret açık kalır, yeniden aranır');

  -- 9) istemci kendi hesap onayını yazamaz
  perform pg_temp.ol(bos);
  begin update public.users set hesap_turu = 'medya', hesap_onay = 'onayli' where id = bos; v_err := null;
  exception when insufficient_privilege then v_err := 'yetki'; end;
  perform pg_temp.yonetici();
  if v_err is null or (select hesap_onay from public.users where id = bos) is not null then raise exception 'kullanıcı kendi hesap_onay değerini değiştirdi'; end if;
  perform pg_temp.gec('kullanıcı kendi hesap_turu/hesap_onay değerini değiştiremez');

  -- 10) anon gorev_al çağıramaz
  begin
    execute 'set local role anon';
    perform public.gorev_al(ev_hakem, 'hakem'); v_err := null;
  exception when insufficient_privilege then v_err := 'yetki'; end;
  perform pg_temp.yonetici();
  if v_err is null then raise exception 'anon gorev_al çağırabildi'; end if;
  perform pg_temp.gec('anon gorev_al çağıramaz');

  -- 11) bir kerelik temizlik: işareti kapalı maçtaki eski atama göç yeniden koşunca temizlenir
  update public.events set medya_id = kam where id = ev_yok;   -- eski açıkla girilmiş gibi (tetikleyiciyi atlar)
  insert into public.conversation_members (conversation_id, user_id, role)
  select c.id, kam, 'uye' from public.conversations c where c.event_id = ev_yok on conflict do nothing;
end $testler$;

\ir ../gorev-kosul.sql
do $$
declare ev uuid; kam uuid;
begin
  select id into kam from public.users where username = 'gk_kam';
  select id into ev from public.events where title = 'Kameramansız Maç';
  if (select medya_id from public.events where id = ev) is not null then raise exception 'temizlik ataması kaldırmadı'; end if;
  if exists (select 1 from public.conversation_members m join public.conversations c on c.id = m.conversation_id where c.event_id = ev and m.user_id = kam) then raise exception 'temizlik sohbet üyeliğini kaldırmadı'; end if;
  perform pg_temp.gec('göç, aranmayan rolde atanmış eski görevliyi ve sohbet üyeliğini temizler');
end $$;
