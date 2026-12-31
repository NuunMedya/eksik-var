-- ============================================================================
-- EKSİK VAR · Keşfet düzenle/arşivle + MVP oyu kadro içi testleri (yerel)
-- setup → admin_stub → icerik-sikayet.sql → posts-guncelle-mvp.sql sonrası. Çalıştırma: supabase/test_local.sh
-- Dosya kendi içinde göçü bir kez daha çalıştırır (\ir): önce bozuk veri kurulur, göçün veri düzeltmesi denetlenir.
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ p% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;
create temp table pm_kim (ad text primary key, id uuid);
grant select on pm_kim to public;

-- 0) Hesaplar, tamamlanmış maç (org + kadroda a, b; c kadro dışı; g 'gelmedi') ve düzeltilecek bozuk veri
do $hazirla$
declare org uuid; a uuid; b uuid; c uuid; g uuid; adm uuid; ev uuid; ev_eski uuid; pa uuid;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329994001', '{"full_name":"Orhan Organizatör","username":"pm_org","city_id":"6"}'),
    ('+905329994002', '{"full_name":"Ayşe Oyuncu","username":"pm_a","city_id":"6"}'),
    ('+905329994003', '{"full_name":"Bekir Oyuncu","username":"pm_b","city_id":"6"}'),
    ('+905329994004', '{"full_name":"Cem Dışarıda","username":"pm_c","city_id":"6"}'),
    ('+905329994005', '{"full_name":"Gökhan Gelmedi","username":"pm_g","city_id":"6"}'),
    ('+905329994006', '{"full_name":"Yönetici Pelin","username":"pm_adm","city_id":"6"}');
  select id into org from public.users where username = 'pm_org';
  select id into a   from public.users where username = 'pm_a';
  select id into b   from public.users where username = 'pm_b';
  select id into c   from public.users where username = 'pm_c';
  select id into g   from public.users where username = 'pm_g';
  select id into adm from public.users where username = 'pm_adm';
  insert into public.admins (user_id) values (adm) on conflict do nothing;

  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'MVP testi', 'Test Saha', now() + interval '1 day', 10, 4, 0) returning id into ev;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'MVP eski maç', 'Test Saha', now() + interval '1 day', 10, 4, 0) returning id into ev_eski;
  insert into public.participants (event_id, user_id) values (ev, a), (ev, b), (ev, g), (ev_eski, a), (ev_eski, b);
  update public.participants set attendance = 'gelmedi' where event_id = ev and user_id = g;
  update public.events set event_date = now() - interval '3 hours', status = 'tamamlandi', completed_at = now() where id = ev;
  update public.events set event_date = now() - interval '3 days', status = 'tamamlandi', completed_at = now() where id = ev_eski;

  -- Bozuk veri (göçten önceki açıktan kalmış gibi): eski maçta c'ye 2 kadro dışı oy + a'ya 1 geçerli oy,
  -- kesinleşmiş MVP c (mvp_count 1); yeni maçta c'ye 1 kadro dışı oy (henüz kesinleşmemiş)
  alter table public.mvp_votes disable trigger mvp_check;
  insert into public.mvp_votes (event_id, voter_id, voted_id, created_at) values
    (ev_eski, a, c, now() - interval '2 days'), (ev_eski, org, c, now() - interval '2 days'),
    (ev_eski, b, a, now() - interval '2 days'), (ev, b, c, now());
  alter table public.mvp_votes enable trigger mvp_check;
  update public.events set mvp_user_id = c, mvp_finalized_at = now() - interval '1 day' where id = ev_eski;
  update public.users set mvp_count = 1 where id = c;

  insert into public.posts (user_id, city_id, caption) values (a, 6, 'A gönderisi') returning id into pa;
  insert into pm_kim values ('org', org), ('a', a), ('b', b), ('c', c), ('g', g), ('adm', adm), ('ev', ev), ('ev_eski', ev_eski), ('pa', pa);
end $hazirla$;

-- Göç bir kez daha (yeniden çalıştırılabilir olmalı; veri düzeltmesi bu koşuda bozuk satırları bulur)
\ir ../posts-guncelle-mvp.sql

do $testler$
declare
  org uuid; a uuid; b uuid; c uuid; g uuid; adm uuid; ev uuid; ev_eski uuid; pa uuid; n int; v_text text; v_bool boolean;
begin
  select id into org from pm_kim where ad = 'org';  select id into a from pm_kim where ad = 'a';
  select id into b from pm_kim where ad = 'b';      select id into c from pm_kim where ad = 'c';
  select id into g from pm_kim where ad = 'g';      select id into adm from pm_kim where ad = 'adm';
  select id into ev from pm_kim where ad = 'ev';    select id into ev_eski from pm_kim where ad = 'ev_eski';
  select id into pa from pm_kim where ad = 'pa';

  -- ==== A) Keşfet: düzenle / arşivle ====
  -- 1) Sahibi açıklamayı gerçekten değiştirir; güncellenen satır geri döner (istemci .select('id') ile bunu bekler)
  perform pg_temp.ol(a);
  update public.posts set caption = 'değişti' where id = pa returning id into v_text;
  if v_text is null then raise exception 'sahibinin güncellemesi satır döndürmedi'; end if;
  perform pg_temp.yonetici();
  if (select caption from public.posts where id = pa) <> 'değişti' then raise exception 'açıklama değişmedi'; end if;
  perform pg_temp.gec('sahibi açıklamayı düzenler; satır veritabanında değişir');

  -- 2) Başkası düzenleyemez / arşivleyemez: 0 satır (istemci bunu hataya çevirir), veri aynı
  perform pg_temp.ol(b);
  update public.posts set caption = 'ele geçirildi', archived = true where id = pa;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'başkasının gönderisi güncellendi: %', n; end if;
  perform pg_temp.yonetici();
  if (select caption from public.posts where id = pa) <> 'değişti' or (select archived from public.posts where id = pa) then
    raise exception 'başkasının güncellemesi veriyi değiştirdi';
  end if;
  perform pg_temp.gec('başkasının gönderisinde UPDATE 0 satır, veri değişmez');

  -- 3) Gönderiyi başka kullanıcıya devredemez (with check), yalnız caption/archived sütunları yazılabilir
  perform pg_temp.ol(a);
  begin
    update public.posts set user_id = b where id = pa;
    raise exception 'BEKLENEN_HATA_YOK: user_id değişti';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.gec('user_id yazılamaz (sütun izni)');

  -- 4) Sahibi arşivler → başkasının akışından kalkar, sahibi görmeye devam eder
  perform pg_temp.ol(a);
  update public.posts set archived = true where id = pa returning id into v_text;
  if v_text is null then raise exception 'arşivleme satır döndürmedi'; end if;
  perform pg_temp.ol(b);
  select count(*) into n from public.posts where id = pa;
  if n <> 0 then raise exception 'arşivlenen gönderi başkasına görünüyor'; end if;
  perform pg_temp.ol(a);
  select count(*) into n from public.posts where id = pa;
  if n <> 1 then raise exception 'sahibi arşivdeki gönderisini görmeli'; end if;
  perform pg_temp.gec('arşivlenen gönderi Keşfet''ten kalkar, sahibine görünür');

  -- 5) Arşivden çıkarma yalnız yönetici (yönetici kaldırması sahibince geri alınamaz)
  begin
    update public.posts set archived = false where id = pa;
    raise exception 'BEKLENEN_HATA_YOK: sahibi arşivden çıkardı';
  exception when others then
    if sqlerrm <> 'yetki_yok' then raise exception 'yanlış hata: %', sqlerrm; end if;
  end;
  -- arşivdeki gönderinin açıklaması yine düzenlenebilir (arşivde kalır)
  update public.posts set caption = 'arşivde düzenlendi' where id = pa;
  perform pg_temp.yonetici();   -- SQL Editor / service_role (auth.uid() boş) geri alabilir
  update public.posts set archived = false where id = pa returning id into v_text;
  if v_text is null then raise exception 'SQL Editor arşivden çıkaramadı'; end if;
  perform pg_temp.gec('sahibi arşivden çıkaramaz (yetki_yok); SQL Editor çıkarabilir');

  -- 6) Açıklama sınırı 300 karakter (istemci sayacıyla aynı)
  perform pg_temp.ol(a);
  begin
    update public.posts set caption = repeat('x', 301) where id = pa;
    raise exception 'BEKLENEN_HATA_YOK: 301 karakter';
  exception when check_violation then null;
  end;
  update public.posts set caption = repeat('x', 300) where id = pa;
  perform pg_temp.yonetici();
  perform pg_temp.gec('açıklama 300 karakterde kabul, 301''de check hatası');

  -- ==== B) MVP oyu ====
  -- 7) Veri düzeltmesi: kadro dışı oylar silindi; eski maçın MVP'si geçerli oylardan yeniden seçildi
  select count(*) into n from public.mvp_votes where voted_id = c;
  if n <> 0 then raise exception 'kadro dışı oy kaldı: %', n; end if;
  if (select mvp_user_id from public.events where id = ev_eski) is distinct from a then
    raise exception 'eski maçın MVP''si a olmalı: %', (select mvp_user_id from public.events where id = ev_eski);
  end if;
  if (select mvp_count from public.users where id = c) <> 0 then raise exception 'c''nin mvp_count''u düşmedi'; end if;
  if (select mvp_count from public.users where id = a) <> 1 then raise exception 'a''nın mvp_count''u artmadı'; end if;
  if (select count(*) from public.mvp_votes where event_id = ev_eski and voted_id = a) <> 1 then raise exception 'geçerli oy silindi'; end if;
  perform pg_temp.gec('veri düzeltmesi: kadro dışı oy silinir, kesinleşmiş yanlış MVP geçerli oylardan düzelir');

  -- 8) Kadrodaki oyuncu kadro dışına oy veremez
  perform pg_temp.ol(a);
  begin
    insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, a, c);
    raise exception 'BEKLENEN_HATA_YOK: kadro dışına oy';
  exception when others then
    if sqlerrm <> 'yetki_yok' then raise exception 'yanlış hata: %', sqlerrm; end if;
  end;
  perform pg_temp.gec('kadro dışına MVP oyu yetki_yok');

  -- 9) 'gelmedi' işaretlenen oyuncuya oy verilemez
  begin
    insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, a, g);
    raise exception 'BEKLENEN_HATA_YOK: gelmedi olana oy';
  exception when others then
    if sqlerrm <> 'yetki_yok' then raise exception 'yanlış hata: %', sqlerrm; end if;
  end;
  perform pg_temp.gec('gelmedi işaretli oyuncuya MVP oyu yetki_yok');

  -- 10) Takım arkadaşına ve organizatöre oy serbest; kadro dışı kişi oy veremez (eski kural korunur)
  insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, a, b);
  perform pg_temp.ol(org);
  insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, org, a);
  perform pg_temp.ol(b);
  insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, b, org);
  perform pg_temp.ol(c);
  begin
    insert into public.mvp_votes (event_id, voter_id, voted_id) values (ev, c, a);
    raise exception 'BEKLENEN_HATA_YOK: kadro dışından oy';
  exception when others then
    if sqlerrm <> 'yetki_yok' then raise exception 'yanlış hata: %', sqlerrm; end if;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('takım arkadaşına ve organizatöre oy serbest; kadro dışından oy yok');

  raise notice '━━━ % gönderi + MVP testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
