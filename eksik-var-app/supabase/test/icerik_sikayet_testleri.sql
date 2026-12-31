-- ============================================================================
-- EKSİK VAR · Keşfet içerik şikayeti ve engel süzgeci testleri (yerel) — setup → admin_stub → icerik-sikayet.sql
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ s% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  a uuid; b uuid; c uuid; adm uuid; pb uuid; pc uuid; pa uuid; yb uuid; yc uuid; rid bigint; n int; ok boolean; v_text text;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329992001', '{"full_name":"Ali Okur","username":"sik_a","city_id":"6"}'),
    ('+905329992002', '{"full_name":"Bora Yazar","username":"sik_b","city_id":"6"}'),
    ('+905329992003', '{"full_name":"Can Üçüncü","username":"sik_c","city_id":"6"}'),
    ('+905329992004', '{"full_name":"Yönetici Deniz","username":"sik_adm","city_id":"6"}');
  select id into a from public.users where username = 'sik_a';
  select id into b from public.users where username = 'sik_b';
  select id into c from public.users where username = 'sik_c';
  select id into adm from public.users where username = 'sik_adm';
  insert into public.admins (user_id) values (adm);
  insert into public.posts (user_id, city_id, caption) values (b, 6, 'B gönderisi') returning id into pb;
  insert into public.posts (user_id, city_id, caption) values (c, 6, 'C gönderisi') returning id into pc;
  insert into public.posts (user_id, city_id, caption) values (a, 6, 'A gönderisi') returning id into pa;
  insert into public.post_comments (post_id, user_id, body) values (pa, b, 'B yorumu') returning id into yb;
  insert into public.post_comments (post_id, user_id, body) values (pa, c, 'C yorumu') returning id into yc;

  -- 1) A, B'nin gönderisini şikayet eder; şikayet edilen kişi içerik sahibinden alınır (istemci C yazsa da)
  perform pg_temp.ol(a);
  insert into public.reports (reporter_id, reported_user_id, post_id, reason) values (a, c, pb, 'spam');
  perform pg_temp.yonetici();
  select reported_user_id = b into ok from public.reports where reporter_id = a and post_id = pb;
  if not coalesce(ok, false) then raise exception 'şikayet edilen kişi içerik sahibi olmalı'; end if;
  perform pg_temp.gec('reports.post_id ile şikayet kaydedilir, şikayet edilen = gönderi sahibi');

  -- 2) Şikayet edilen gönderi şikayet edene gizlenir, başkasına görünür
  perform pg_temp.ol(a);
  select count(*) into n from public.posts where id = pb;
  if n <> 0 then raise exception 'şikayet eden gönderiyi hâlâ görüyor'; end if;
  perform pg_temp.ol(c);
  select count(*) into n from public.posts where id = pb;
  if n <> 1 then raise exception 'başkası gönderiyi görmeli: %', n; end if;
  perform pg_temp.gec('şikayet edilen gönderi yalnız şikayet edene gizlenir');

  -- 3) Aynı gönderi ikinci kez şikayet edilemez; aynı kişinin yorumu ayrıca şikayet edilebilir (kişi sınırına takılmaz)
  perform pg_temp.ol(a);
  begin
    insert into public.reports (reporter_id, reported_user_id, post_id, reason) values (a, b, pb, 'spam');
    raise exception 'ikinci şikayet kabul edildi';
  exception when others then
    if sqlerrm <> 'zaten_sikayet_icerik' then raise; end if;
  end;
  insert into public.reports (reporter_id, reported_user_id, comment_id, reason) values (a, b, yb, 'hakaret');
  select count(*) into n from public.post_comments where post_id = pa;
  if n <> 1 then raise exception 'şikayet edilen yorum gizlenmeli, diğeri kalmalı: %', n; end if;
  perform pg_temp.gec('aynı içerik bir kez; yorum şikayeti (reports.comment_id) yorumu şikayet edene gizler');

  -- 4) Kendi içeriğini şikayet edemez
  begin
    insert into public.reports (reporter_id, reported_user_id, post_id, reason) values (a, a, pa, 'spam');
    raise exception 'kendi gönderisi şikayet edildi';
  exception when others then
    if sqlerrm not in ('gecersiz') and sqlerrm not like '%check%' then raise; end if;
  end;
  perform pg_temp.gec('kendi içeriği şikayet edilemez');

  -- 5) RLS: kullanıcı başkasının (ve kendi) şikayetini okuyamaz; içerik önizlemesi yalnız yöneticiye
  perform pg_temp.ol(c);
  begin
    select count(*) into n from public.reports;
    if n <> 0 then raise exception 'C şikayetleri okuyabiliyor: %', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.admin_icerik_sikayetleri();
    raise exception 'sıradan kullanıcı içerik şikayetlerini okudu';
  exception when others then
    if sqlerrm <> 'yetki_yok' then raise; end if;
  end;
  perform pg_temp.gec('RLS başkasının şikayetini okutmaz; admin_icerik_sikayetleri yalnız yönetici');

  -- 6) İki yönlü engel: C, A'yı engeller → A, C'nin gönderi ve yorumunu görmez; C de A'nınkini görmez
  perform pg_temp.ol(c);
  insert into public.blocks (blocker_id, blocked_id) values (c, a);
  select count(*) into n from public.posts where id = pa;
  if n <> 0 then raise exception 'engelleyen, engellediğinin gönderisini görüyor'; end if;
  perform pg_temp.ol(a);
  select count(*) into n from public.posts where id = pc;
  if n <> 0 then raise exception 'engellenen, engelleyenin gönderisini görüyor'; end if;
  select count(*) into n from public.post_comments where id = yc;
  if n <> 0 then raise exception 'engellenen, engelleyenin yorumunu görüyor'; end if;
  select count(*) into n from public.posts where id = pa;
  if n <> 1 then raise exception 'kendi gönderisi her zaman görünmeli'; end if;
  perform pg_temp.ol(b);
  select count(*) into n from public.posts where id in (pa, pc);
  if n <> 2 then raise exception 'engel dışındaki kullanıcı ikisini de görmeli: %', n; end if;
  perform pg_temp.gec('iki yönlü engel: gönderi ve yorumlar Keşfet''te görünmez, kendi içeriği hep görünür');

  -- 7) Yönetici önizleme görür, içeriği kaldırır: gönderi arşivlenir, yorum silinir, şikayet incelendi olur
  perform pg_temp.ol(adm);
  select count(*) into n from public.admin_icerik_sikayetleri() where post_id = pb and caption = 'B gönderisi';
  if n <> 1 then raise exception 'yönetici gönderi önizlemesini görmeli'; end if;
  select comment_body into v_text from public.admin_icerik_sikayetleri() where comment_id = yb;
  if v_text is distinct from 'B yorumu' then raise exception 'yönetici yorum önizlemesini görmeli: %', v_text; end if;
  select report_id into rid from public.admin_icerik_sikayetleri() where post_id = pb;
  perform public.admin_icerik_kaldir(rid);
  select report_id into rid from public.admin_icerik_sikayetleri() where comment_id = yb;
  perform public.admin_icerik_kaldir(rid);
  perform pg_temp.yonetici();
  select archived into ok from public.posts where id = pb;
  if not ok then raise exception 'gönderi arşivlenmedi'; end if;
  if exists (select 1 from public.post_comments where id = yb) then raise exception 'yorum silinmedi'; end if;
  select count(*) into n from public.reports where reporter_id = a and status = 'incelendi';
  if n <> 2 then raise exception 'şikayetler incelendi olmalı: %', n; end if;
  perform pg_temp.gec('admin_icerik_kaldir gönderiyi arşivler, yorumu siler, şikayeti kapatır');

  -- 7b) Kaldırılan (arşivlenen) gönderi başkasına hiçbir sorguda (profil dahil) görünmez; sahibi ve yönetici görür
  perform pg_temp.ol(c);
  select count(*) into n from public.posts where user_id = b;
  if n <> 0 then raise exception 'kaldırılan gönderi başkasına görünüyor (profil sorgusu)'; end if;
  perform pg_temp.ol(b);
  select count(*) into n from public.posts where id = pb;
  if n <> 1 then raise exception 'sahibi arşivdeki gönderisini görmeli'; end if;
  perform pg_temp.ol(adm);
  select count(*) into n from public.posts where id = pb;
  if n <> 1 then raise exception 'yönetici arşivdeki gönderiyi görmeli'; end if;
  perform pg_temp.gec('kaldırılan gönderi profil dahil başkasına görünmez; sahibi ve yönetici görür');

  -- 8) Kişi şikayeti eski kuralla: aynı kişiye günde 1
  perform pg_temp.ol(b);
  insert into public.reports (reporter_id, reported_user_id, reason) values (b, c, 'taciz');
  begin
    insert into public.reports (reporter_id, reported_user_id, reason) values (b, c, 'diger');
    raise exception 'aynı kişiye ikinci şikayet kabul edildi';
  exception when others then
    if sqlerrm <> 'zaten_sikayet' then raise; end if;
  end;
  perform pg_temp.gec('kişi şikayeti: aynı kişiye günde 1 sınırı sürüyor');

  -- 9) anon içerik önizlemesi ve kaldırma çağıramaz
  perform pg_temp.yonetici();
  execute 'set local role anon';
  begin
    perform * from public.admin_icerik_sikayetleri();
    raise exception 'anon admin_icerik_sikayetleri çağırdı';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_icerik_kaldir(1);
    raise exception 'anon admin_icerik_kaldir çağırdı';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('anon yönetim fonksiyonlarını çağıramaz');

  raise notice '━━━ % içerik şikayeti testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
