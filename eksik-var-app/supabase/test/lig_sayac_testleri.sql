-- ============================================================================
-- EKSİK VAR · Lig ilanı sayaçları (kişi başı günde 1) — setup → lig-vitrini.sql → lig-sayac-tekil.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ L% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici() to public;

do $testler$
declare
  a uuid; b uuid; adm uuid; l1 uuid; l2 uuid; lbit uuid; lkapali uuid; i int; n bigint; hata text;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329991001', '{"full_name":"Ali Lig","username":"lig_a","city_id":"6"}'),
    ('+905329991002', '{"full_name":"Berk Lig","username":"lig_b","city_id":"6"}'),
    ('+905329991003', '{"full_name":"Yönetici Lig","username":"lig_adm","city_id":"6"}');
  select id into a   from auth.users where phone = '+905329991001';
  select id into b   from auth.users where phone = '+905329991002';
  select id into adm from auth.users where phone = '+905329991003';
  insert into public.admins (user_id) values (adm);
  insert into public.lig_ilanlari (baslik, odendi) values ('Test Ligi 1', true) returning id into l1;
  insert into public.lig_ilanlari (baslik) values ('Test Ligi 2') returning id into l2;
  insert into public.lig_ilanlari (baslik, bitis) values ('Bitmiş Lig', current_date - 1) returning id into lbit;
  insert into public.lig_ilanlari (baslik, aktif) values ('Kapalı Lig', false) returning id into lkapali;

  -- 1) Aynı kullanıcı aynı gün 100 kez tıklar → +1
  perform pg_temp.ol(a);
  for i in 1..100 loop perform public.lig_tikla(l1); end loop;
  perform pg_temp.yonetici();
  if (select tikla from public.lig_ilanlari where id = l1) <> 1 then
    raise exception 'tıklama şişti: %', (select tikla from public.lig_ilanlari where id = l1); end if;
  perform pg_temp.gec('aynı kişi aynı gün 100 kez lig_tikla → sayaç +1');

  -- 2) Gösterim: 10 kez açılış → +1; ikinci kişi → +1
  for i in 1..10 loop perform pg_temp.ol(a); perform public.lig_goster(array[l1, l2]); end loop;
  perform pg_temp.ol(b); perform public.lig_goster(array[l1]);
  perform pg_temp.yonetici();
  if (select goster from public.lig_ilanlari where id = l1) <> 2 or (select goster from public.lig_ilanlari where id = l2) <> 1 then
    raise exception 'gösterim yanlış: l1=% l2=%', (select goster from public.lig_ilanlari where id = l1), (select goster from public.lig_ilanlari where id = l2); end if;
  perform pg_temp.gec('lig_goster kişi başı günde 1 (10 açılış → +1, ikinci kişi → +1)');

  -- 3) Ertesi gün yeniden sayılır (dünkü kaydı geri tarihle)
  update public.lig_etkilesim set gun = gun - 1 where user_id = a and lig_id = l1 and tur = 'tikla';
  perform pg_temp.ol(a); perform public.lig_tikla(l1); perform pg_temp.yonetici();
  if (select tikla from public.lig_ilanlari where id = l1) <> 2 then raise exception 'ertesi gün sayılmadı'; end if;
  perform pg_temp.gec('ertesi gün aynı kişi yeniden sayılır');

  -- 4) Bitmiş ve kapalı ilan sayılmaz
  perform pg_temp.ol(a);
  perform public.lig_tikla(lbit); perform public.lig_tikla(lkapali); perform public.lig_goster(array[lbit, lkapali]);
  perform pg_temp.yonetici();
  if exists (select 1 from public.lig_ilanlari where id in (lbit, lkapali) and (goster > 0 or tikla > 0)) then
    raise exception 'bitmiş/kapalı ilan sayıldı'; end if;
  perform pg_temp.gec('bitiş tarihi geçmiş ya da kapalı ilan sayılmaz');

  -- 5) Girişsiz çağrı reddedilir; anon EXECUTE yok
  begin
    execute 'set local role authenticated'; perform set_config('app.uid', '', true);
    perform public.lig_tikla(l1); hata := null;
  exception when others then hata := sqlerrm; end;
  perform pg_temp.yonetici();
  if hata is distinct from 'GIRIS_GEREKLI' then raise exception 'girişsiz çağrı geçti: %', hata; end if;
  if has_function_privilege('anon', 'public.lig_tikla(uuid)', 'execute')
     or has_function_privilege('anon', 'public.lig_goster(uuid[])', 'execute') then raise exception 'anon çağırabiliyor'; end if;
  perform pg_temp.gec('girişsiz çağrı GIRIS_GEREKLI; anon EXECUTE yok');

  -- 6) İstemci sayaç tablosuna yazamaz, iç fonksiyonu doğrudan çağıramaz, başkasının kaydını göremez
  perform pg_temp.ol(b);
  begin insert into public.lig_etkilesim (lig_id, user_id, tur, gun) values (l2, b, 'goster', current_date + 5); hata := null;
  exception when others then hata := sqlerrm; end;
  if hata is null then raise exception 'istemci lig_etkilesim''e yazabildi'; end if;
  begin perform public.lig_etkilesim_yaz(array[l2], 'tikla'); hata := null;
  exception when others then hata := sqlerrm; end;
  if hata is null then raise exception 'iç fonksiyon istemciden çağrılabildi'; end if;
  if (select count(*) from public.lig_etkilesim) <> 0 then raise exception 'kullanıcı etkileşim kayıtlarını görebiliyor'; end if;
  begin update public.lig_ilanlari set tikla = 999 where id = l1; exception when others then null; end;
  perform pg_temp.yonetici();
  if (select tikla from public.lig_ilanlari where id = l1) = 999 then raise exception 'istemci sayacı elle yazabildi'; end if;
  perform pg_temp.gec('istemci lig_etkilesim''e yazamaz/okuyamaz, iç fonksiyonu ve sayacı elle değiştiremez');

  -- 7) Tek çağrıda en çok 20 ilan
  perform pg_temp.ol(a);
  perform public.lig_goster((select array_agg(gen_random_uuid()) from generate_series(1, 25)) || array[l2]);
  perform pg_temp.yonetici();
  if (select goster from public.lig_ilanlari where id = l2) <> 1 then raise exception '20 sınırı aşıldı'; end if;
  perform pg_temp.gec('tek çağrıda en çok 20 ilan işlenir');

  -- 8) Panel: tekil kişi sayısı yalnız yöneticiye
  perform pg_temp.ol(a);
  select count(*) into n from public.lig_tekil_sayilar();
  if n <> 0 then raise exception 'yönetici olmayan tekil sayıları gördü'; end if;
  perform pg_temp.ol(adm);
  select goster_kisi into n from public.lig_tekil_sayilar() where lig_id = l1;
  if n <> 2 then raise exception 'tekil gösterim kişi sayısı yanlış: %', n; end if;
  select tikla_kisi into n from public.lig_tekil_sayilar() where lig_id = l1;
  if n <> 1 then raise exception 'tekil tıklama kişi sayısı yanlış: %', n; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('lig_tekil_sayilar: yönetici tekil kişiyi görür, diğerleri boş');
end $testler$;

\echo
\echo ━━━ 8 lig sayaç testi geçti ━━━
