-- ============================================================================
-- EKSİK VAR · Push belirteci tek sahip testleri (yerel) — setup → push-belirteci.sql sonrası
-- Çalıştırma: supabase/test_local.sh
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
-- send-push'un yaptığı sorgu: bildirimin sahibinin belirteci (yönetici olarak)
create function pg_temp.belirtec(kim uuid) returns text language sql as $$
  select push_token from public.users where id = kim $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.belirtec(uuid) to public;

do $testler$
declare
  a uuid; b uuid; c uuid; v_text text; v_ok boolean;
  tok text := 'ExponentPushToken[aileTelefonu123]';
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329991001', '{"full_name":"Ayşe Önceki","username":"push_a","city_id":"6"}'),
    ('+905329991002', '{"full_name":"Burak Sonraki","username":"push_b","city_id":"6"}'),
    ('+905329991003', '{"full_name":"Cem Eski","username":"push_c","city_id":"6"}');
  select id into a from public.users where username = 'push_a';
  select id into b from public.users where username = 'push_b';
  select id into c from public.users where username = 'push_c';

  -- 1) A belirtecini sahiplenir
  perform pg_temp.ol(a);
  perform public.claim_push_token(tok);
  perform pg_temp.yonetici();
  if pg_temp.belirtec(a) is distinct from tok then raise exception 'A belirteci yazılmadı'; end if;
  perform pg_temp.gec('claim_push_token belirteci kendi satırına yazar');

  -- 2) A çıkış yapar (istemci signOut öncesi kendi satırını boşaltır) → B aynı telefonda girer
  perform pg_temp.ol(a);
  update public.users set push_token = null where id = a;
  perform pg_temp.ol(b);
  perform public.claim_push_token(tok);
  perform pg_temp.yonetici();
  insert into public.notifications (user_id, type, title, body) values (a, 'odeme', 'Ödeme', 'A''ya özel');
  if pg_temp.belirtec(a) is not null then raise exception 'A çıkıştan sonra hâlâ belirteç taşıyor'; end if;
  if pg_temp.belirtec(b) is distinct from tok then raise exception 'B belirteci yazılmadı'; end if;
  perform pg_temp.gec('A çıkış → B giriş → A''ya bildirim: A''nın belirteci yok, B''nin cihazına push gitmez');

  -- 3) Çevrimdışı çıkış: B temizleyemeden çıktı; A tekrar girip sahiplenir → B satırı boşalır
  perform pg_temp.ol(a);
  perform public.claim_push_token(tok);
  perform pg_temp.yonetici();
  if pg_temp.belirtec(b) is not null then raise exception 'çevrimdışı çıkışta eski satır temizlenmedi'; end if;
  if pg_temp.belirtec(a) is distinct from tok then raise exception 'A yeniden sahiplenemedi'; end if;
  perform pg_temp.gec('çevrimdışı çıkış: yeni giriş belirteci sahiplenince önceki hesap boşalır');

  -- 4) Eski uygulama sürümü: doğrudan update ile yazar → tetikleyici diğer satırı boşaltır (hata vermez)
  perform pg_temp.ol(c);
  update public.users set push_token = tok where id = c;
  perform pg_temp.yonetici();
  if pg_temp.belirtec(a) is not null or pg_temp.belirtec(c) is distinct from tok then
    raise exception 'doğrudan update tek sahipliği korumadı';
  end if;
  perform pg_temp.gec('eski sürüm doğrudan update → belirteç tek hesapta kalır');

  -- 5) Geçersiz belirteç reddedilir
  perform pg_temp.ol(a);
  begin
    perform public.claim_push_token('https://kotu.example/x');
    raise exception 'geçersiz belirteç kabul edildi';
  exception when others then
    if sqlerrm not like '%gecersiz_belirtec%' then raise; end if;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('Expo biçiminde olmayan belirteç reddedilir');

  -- 6) Boş belirteç = kendi satırını boşalt; başkasının satırına dokunmaz
  perform pg_temp.ol(a);
  perform public.claim_push_token(null);
  perform pg_temp.yonetici();
  if pg_temp.belirtec(c) is distinct from tok then raise exception 'boş belirteç başkasını etkiledi'; end if;
  perform pg_temp.gec('boş belirteç yalnız kendi satırını boşaltır');

  -- 7) Oturumsuz (anon) çağrı yasak
  begin
    execute 'set local role anon';
    perform set_config('app.uid', '', true);
    perform public.claim_push_token(tok);
    raise exception 'anon çağırabildi';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('anon claim_push_token çağıramaz');

  -- 8) push_token istemciden okunamaz (sütun izni korunuyor)
  perform pg_temp.ol(c);
  begin
    execute 'select push_token from public.users where id = $1' into v_text using c;
    raise exception 'push_token okunabildi';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.yonetici();
  perform pg_temp.gec('push_token istemciden okunamaz');

  -- 9) Benzersiz indeks var
  select exists (select 1 from pg_indexes where indexname = 'users_push_token_tek') into v_ok;
  if not v_ok then raise exception 'benzersiz indeks yok'; end if;
  perform pg_temp.gec('users_push_token_tek kısmi benzersiz indeksi kurulu');
end $testler$;
