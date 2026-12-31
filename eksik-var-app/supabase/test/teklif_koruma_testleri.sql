-- ============================================================================
-- EKSİK VAR · Teklif koruması testleri (yerel) — setup → teklif-koruma.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ t% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- beklenen hata: SQL'i çalıştırır, 'yetki_yok', satır kuralı ya da sütun izni (42501) bekler
create function pg_temp.yasak(q text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'BEKLENEN_HATA_YOK: %', q;
exception when others then
  if sqlerrm <> 'yetki_yok' and sqlstate <> '42501' then raise exception 'yanlış hata (%): % — %', sqlstate, sqlerrm, q; end if;
end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.yasak(text) to public;

do $testler$
declare
  kap uuid; sal uuid; yrd uuid; oy uuid; bas uuid; eng uuid;
  tk uuid; tk_sal uuid; of_id uuid; of_eski uuid; v_conv bigint;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Kaan Kaptan","username":"tk_kap","city_id":"6"}'),
    ('+905329970002', '{"full_name":"Sami Saldırgan","username":"tk_sal","city_id":"6"}'),
    ('+905329970003', '{"full_name":"Yusuf Yardımcı","username":"tk_yrd","city_id":"6"}'),
    ('+905329970004', '{"full_name":"Onur Oyuncu","username":"tk_oy","city_id":"6"}'),
    ('+905329970005', '{"full_name":"Bahar Başvuran","username":"tk_bas","city_id":"6"}'),
    ('+905329970006', '{"full_name":"Engin Engelli","username":"tk_eng","city_id":"6"}');
  select id into kap from public.users where username = 'tk_kap';
  select id into sal from public.users where username = 'tk_sal';
  select id into yrd from public.users where username = 'tk_yrd';
  select id into oy  from public.users where username = 'tk_oy';
  select id into bas from public.users where username = 'tk_bas';
  select id into eng from public.users where username = 'tk_eng';

  perform pg_temp.ol(kap);
  insert into public.teams (owner_id, name, city_id) values (kap, 'Hedef Spor', 6) returning id into tk;
  perform pg_temp.ol(sal);
  insert into public.teams (owner_id, name, city_id) values (sal, 'Sami FC', 6) returning id into tk_sal;
  perform pg_temp.yonetici();
  select id into v_conv from public.conversations where team_id = tk;

  -- 1) Başkasının takımı adına davet yazılamaz (iki hesaplı yol)
  perform pg_temp.ol(sal);
  perform pg_temp.yasak(format('insert into public.offers (kind, from_user, to_user, team_id) values (%L, %L, %L, %L)', 'takim', sal, yrd, tk));
  perform pg_temp.yasak(format('insert into public.offers (kind, from_user, to_user, team_id) values (%L, %L, %L, null)', 'takim', sal, yrd));
  perform pg_temp.gec('başkasının takımıyla (ya da takımsız) takım daveti yazılamaz');

  -- 2) Kulüp başvurusu yalnız takım sahibine; oyuncu teklifinde takım olmaz; yeni teklif hep 'bekliyor'
  perform pg_temp.yasak(format('insert into public.offers (kind, from_user, to_user, team_id) values (%L, %L, %L, %L)', 'kulup', sal, yrd, tk));
  perform pg_temp.yasak(format('insert into public.offers (kind, from_user, to_user, team_id) values (%L, %L, %L, %L)', 'oyuncu', sal, yrd, tk));
  perform pg_temp.yasak(format('insert into public.offers (kind, from_user, to_user, status) values (%L, %L, %L, %L)', 'oyuncu', sal, yrd, 'kabul'));
  perform pg_temp.gec('kulüp başvurusu yalnız kaptana, oyuncu teklifi takımsız, durum bekliyor');

  -- 3) Tek hesaplı yol: gelen oyuncu teklifini takım davetine çevirip kabul etmek
  perform pg_temp.ol(yrd);
  insert into public.offers (kind, from_user, to_user, message) values ('oyuncu', yrd, sal, 'transfer?') returning id into of_id;
  perform pg_temp.ol(sal);
  perform pg_temp.yasak(format('update public.offers set status = %L, kind = %L, team_id = %L where id = %L', 'kabul', 'takim', tk, of_id));
  perform pg_temp.yasak(format('update public.offers set team_id = %L where id = %L', tk, of_id));
  perform pg_temp.yasak(format('update public.offers set from_user = %L where id = %L', kap, of_id));
  perform pg_temp.yonetici();
  if exists (select 1 from public.team_members where team_id = tk and user_id = sal) then raise exception 'saldırgan takıma girdi'; end if;
  if (select (kind, team_id, status) is distinct from ('oyuncu'::text, null::uuid, 'bekliyor'::text) from public.offers where id = of_id) then
    raise exception 'teklif değişti';
  end if;
  -- yönetici yetkisiyle bile teklifin kimliği değişmez (tetikleyici)
  perform pg_temp.yasak(format('update public.offers set kind = %L, team_id = %L where id = %L', 'takim', tk, of_id));
  perform pg_temp.gec('kind/team_id/from_user güncellenemez; saldırgan takıma girmez');

  -- 4) Kural öncesi yazılmış kötü niyetli bekleyen teklif kabulde durur
  insert into public.offers (kind, from_user, to_user, team_id) values ('takim', sal, yrd, tk) returning id into of_eski;
  perform pg_temp.ol(yrd);
  perform pg_temp.yasak(format('update public.offers set status = %L where id = %L', 'kabul', of_eski));
  perform pg_temp.yonetici();
  if exists (select 1 from public.team_members where team_id = tk and user_id = yrd) then raise exception 'eski teklifle takıma girildi'; end if;
  if exists (select 1 from public.conversation_members where conversation_id = v_conv and user_id = yrd) then raise exception 'eski teklifle sohbete girildi'; end if;
  perform pg_temp.ol(yrd);
  update public.offers set status = 'ret' where id = of_eski;
  perform pg_temp.yonetici();
  if (select status from public.offers where id = of_eski) <> 'ret' then raise exception 'ret yazılamadı'; end if;
  perform pg_temp.gec('kaptan dışından gelmiş eski davet kabul edilemez (ret edilebilir)');

  -- 5) Kaptanın meşru daveti: kabulde üye takıma ve takım sohbetine eklenir
  perform pg_temp.ol(kap);
  insert into public.offers (kind, from_user, to_user, team_id, message) values ('takim', kap, oy, tk, 'gel') returning id into of_id;
  perform pg_temp.ol(oy);
  update public.offers set status = 'kabul' where id = of_id;
  perform pg_temp.yonetici();
  if not exists (select 1 from public.team_members where team_id = tk and user_id = oy) then raise exception 'meşru davet üye eklemedi'; end if;
  if not exists (select 1 from public.conversation_members where conversation_id = v_conv and user_id = oy) then raise exception 'üye sohbete girmedi'; end if;
  if (select decided_at from public.offers where id = of_id) is null then raise exception 'decided_at yazılmadı'; end if;
  perform pg_temp.gec('kaptanın daveti kabulde üyeyi takıma ve sohbete ekler');

  -- 6) Kulüp başvurusu: kaptan kabul edince başvuran takıma girer; başvuran kendi başvurusunu kabul edemez
  perform pg_temp.ol(bas);
  insert into public.offers (kind, from_user, to_user, team_id, message) values ('kulup', bas, kap, tk, 'katılmak istiyorum') returning id into of_id;
  perform pg_temp.yasak(format('update public.offers set status = %L where id = %L', 'kabul', of_id));
  perform pg_temp.ol(kap);
  update public.offers set status = 'kabul' where id = of_id;
  perform pg_temp.yonetici();
  if not exists (select 1 from public.team_members where team_id = tk and user_id = bas) then raise exception 'kulüp başvurusu üye eklemedi'; end if;
  perform pg_temp.gec('kulüp başvurusu kaptan kabulünde çalışır');

  -- 7) Gönderen kendi teklifini geri çekebilir
  perform pg_temp.ol(kap);
  insert into public.offers (kind, from_user, to_user, team_id) values ('takim', kap, yrd, tk) returning id into of_id;
  update public.offers set status = 'iptal' where id = of_id;
  perform pg_temp.yonetici();
  if (select status from public.offers where id = of_id) <> 'iptal' then raise exception 'geri çekilemedi'; end if;
  perform pg_temp.gec('gönderen teklifini geri çekebilir');

  -- 8) Engel varsa teklif yazılamaz (iki yön)
  insert into public.blocks (blocker_id, blocked_id) values (eng, kap);
  perform pg_temp.ol(kap);
  perform pg_temp.yasak(format('insert into public.offers (kind, from_user, to_user, team_id) values (%L, %L, %L, %L)', 'takim', kap, eng, tk));
  perform pg_temp.ol(eng);
  perform pg_temp.yasak(format('insert into public.offers (kind, from_user, to_user, team_id) values (%L, %L, %L, %L)', 'kulup', eng, kap, tk));
  perform pg_temp.yonetici();
  perform pg_temp.gec('engelli kişiler arasında teklif yazılamaz');

  -- 9) Yetki: UPDATE yalnız status sütununda
  if has_column_privilege('authenticated', 'public.offers', 'team_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.offers', 'kind', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.offers', 'status', 'UPDATE') then
    raise exception 'offers sütun izinleri yanlış';
  end if;
  perform pg_temp.gec('authenticated yalnız offers.status güncelleyebilir');

  raise notice '━━━ % teklif koruması testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
