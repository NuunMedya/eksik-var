-- ============================================================================
-- EKSİK VAR · Lansman paneli testleri (yerel) — admin_stub → web-varim.sql → lansman-paneli.sql sonrası
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ l% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $t$
declare adm uuid; oy uuid; j jsonb; bugun jsonb; ok boolean;
begin
  insert into public.cities (id, name) values (999, 'E2E Test') on conflict do nothing;
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329990101', '{"full_name":"Lansman Yönetici","username":"ln_adm","city_id":"6"}'),
    ('+905329990102', '{"full_name":"Lansman Oyuncu","username":"ln_oy","city_id":"6"}'),
    ('+905329990103', '{"full_name":"Test Şehri","username":"ln_test","city_id":"999"}');
  select id into adm from public.users where username = 'ln_adm';
  select id into oy from public.users where username = 'ln_oy';
  insert into public.admins (user_id) values (adm) on conflict do nothing;
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date, total_capacity, needed_count, price_per_person, skill_level, kind)
  values (oy, 1, 6, 'Lansman ilanı', 'Saha', now() + interval '1 day', 14, 2, 0, 'farketmez', 'oyuncu');

  perform pg_temp.ol(oy);
  begin
    perform public.admin_lansman();
    raise exception 'BEKLENEN_HATA_YOK';
  exception when others then
    if sqlerrm <> 'yetki_yok' then raise; end if;
  end;
  perform pg_temp.gec('yönetici olmayan çağıramaz');

  perform pg_temp.ol(adm);
  j := public.admin_lansman();
  if jsonb_array_length(j->'gunler') <> 14 then raise exception 'gün sayısı: %', jsonb_array_length(j->'gunler'); end if;
  bugun := j->'gunler'->13;
  if (bugun->>'ilan')::int < 1 or (bugun->>'uye')::int < 2 then raise exception 'bugün: %', bugun; end if;
  perform pg_temp.gec('son 14 gün; bugünün üye ve ilan sayısı');

  select bool_and(x->>'sehir' <> 'E2E Test') into ok from jsonb_array_elements(j->'sehirler') x;
  if not coalesce(ok, true) then raise exception 'test şehri listede'; end if;
  if (j->'kota'->>'db_mb')::numeric <= 0 or (j->'kota'->>'db_sinir_mb')::int <> 500 then raise exception 'kota: %', j->'kota'; end if;
  perform pg_temp.gec('test şehri sayılmaz; veritabanı boyutu ve sınırı gelir');
  perform pg_temp.yonetici();
end $t$;
