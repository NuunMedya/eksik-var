-- ============================================================================
-- EKSİK VAR · Güvenli "Ödedim" testleri (yerel) — setup → odeme-kolay.sql → odeme-guvenli.sql sonrası
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ ö% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- Organizatörün ödeme bildirimi sayısı (yönetici olarak okunur)
create function pg_temp.bildirim(kim uuid) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = kim and type = 'odeme' $$;
-- setup.sql fonksiyonların varsayılan PUBLIC EXECUTE'unu kaldırdığı için yardımcılara açıkça izin ver
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.bildirim(uuid) to public;

do $testler$
declare
  org uuid; onayli uuid; bek uuid; ev uuid; i int; n0 bigint; v_text text;
  proje text := 'https://rxmngndtwndqbmlljhth.supabase.co/storage/v1/object/public/chat/';
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329990001', '{"full_name":"Orhan Organizatör","username":"odeme_org","city_id":"6"}'),
    ('+905329990002', '{"full_name":"Osman Onaylı","username":"odeme_onayli","city_id":"6"}'),
    ('+905329990003', '{"full_name":"Bekir Bekleyen","username":"odeme_bek","city_id":"6"}');
  select id into org    from public.users where username = 'odeme_org';
  select id into onayli from public.users where username = 'odeme_onayli';
  select id into bek    from public.users where username = 'odeme_bek';

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date,
                             total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Ödeme Testi', 'Test Saha', now() + interval '2 days', 14, 2, 350)
  returning id into ev;
  perform pg_temp.yonetici();
  insert into public.participants (event_id, user_id, payment_status) values
    (ev, onayli, 'odendi'), (ev, bek, 'bekliyor')
  on conflict (event_id, user_id) do update set payment_status = excluded.payment_status;

  -- 1) Onaylanmış kişi 5 kez "ödedim" → 0 bildirim, durum bozulmaz
  n0 := pg_temp.bildirim(org);
  for i in 1..5 loop
    perform pg_temp.ol(onayli);
    perform public.claim_payment(ev);
  end loop;
  perform pg_temp.yonetici();
  if pg_temp.bildirim(org) <> n0 then raise exception 'onaylı kişi bildirim üretti: %', pg_temp.bildirim(org) - n0; end if;
  if (select payment_status from public.participants where event_id = ev and user_id = onayli) <> 'odendi' then
    raise exception 'onaylı durum bozuldu';
  end if;
  perform pg_temp.gec('onaylı katılımcı 5 kez "ödedim" → organizatöre 0 bildirim');

  -- 2) Bekleyen kişi: ilk çağrı tek bildirim; 2 dk sonra ikinci çağrı yeni bildirim üretmez
  n0 := pg_temp.bildirim(org);
  perform pg_temp.ol(bek);
  perform public.claim_payment(ev);
  perform pg_temp.yonetici();
  update public.participants set payment_claimed_at = now() - interval '2 minutes' where event_id = ev and user_id = bek;
  perform pg_temp.ol(bek);
  perform public.claim_payment(ev);
  perform pg_temp.yonetici();
  if pg_temp.bildirim(org) - n0 <> 1 then raise exception 'bekleyen 2 çağrı: % bildirim (1 beklenirdi)', pg_temp.bildirim(org) - n0; end if;
  if (select payment_status from public.participants where event_id = ev and user_id = bek) <> 'odedim' then
    raise exception 'durum odedim olmadı';
  end if;
  perform pg_temp.gec('bekleyen katılımcı 2 dk arayla iki kez → tek bildirim');

  -- 3) 10 dakika geçince hatırlatma yine gidebilir
  update public.participants set payment_claimed_at = now() - interval '11 minutes' where event_id = ev and user_id = bek;
  perform pg_temp.ol(bek);
  perform public.claim_payment(ev);
  perform pg_temp.yonetici();
  if pg_temp.bildirim(org) - n0 <> 2 then raise exception '10 dk sonra hatırlatma gitmedi'; end if;
  perform pg_temp.gec('10 dakika sonra ikinci "ödedim" yeniden bildirim üretiyor');

  -- 4) Dış bağlantı dekont olarak reddedilir
  perform pg_temp.ol(bek);
  foreach v_text in array array[
    'https://ornek.com/x',
    'https://baska.supabase.co/storage/v1/object/public/chat/' || bek || '/dekont-1.jpg',
    proje || onayli || '/dekont-1.jpg',                 -- başkasının klasörü
    proje || bek || '/../' || onayli || '/dekont-1.jpg',
    bek || '/resim-1.jpg',                              -- dekont değil
    'javascript:alert(1)'
  ] loop
    begin
      perform public.claim_payment_proof(ev, v_text);
      raise exception 'BEKLENEN_HATA_YOK: %', v_text;
    exception when others then
      if sqlerrm <> 'gecersiz_dekont' then raise exception 'yanlış hata (%): %', v_text, sqlerrm; end if;
    end;
  end loop;
  perform pg_temp.gec('claim_payment_proof: dış / başkasının / dekont olmayan bağlantı → gecersiz_dekont');

  -- 5) Kendi dekontu: eski istemcinin herkese açık adresi ve gizli kova yolu kabul
  perform public.claim_payment_proof(ev, proje || bek || '/dekont-' || ev || '-1.jpg');
  perform pg_temp.yonetici();
  if (select payment_proof_url from public.participants where event_id = ev and user_id = bek) not like proje || '%' then
    raise exception 'herkese açık dekont adresi yazılmadı';
  end if;
  perform pg_temp.ol(bek);
  perform public.claim_payment_proof(ev, bek || '/dekont-' || ev || '-2.jpg');
  perform public.claim_payment_proof(ev, null);        -- dekontsuz "ödedim" hâlâ çalışır
  perform pg_temp.yonetici();
  if (select payment_proof_url from public.participants where event_id = ev and user_id = bek) <> bek || '/dekont-' || ev || '-2.jpg' then
    raise exception 'gizli kova yolu yazılmadı';
  end if;
  perform pg_temp.gec('claim_payment_proof: kendi dekontu (adres ya da yol) kabul, dekontsuz çağrı çalışır');

  -- 6) Onaylandıktan sonra dekont değiştirilemez
  perform pg_temp.ol(onayli);
  perform public.claim_payment_proof(ev, onayli || '/dekont-sonradan.jpg');
  perform pg_temp.yonetici();
  if (select payment_proof_url from public.participants where event_id = ev and user_id = onayli) is not null then
    raise exception 'onaylı kişinin dekontu sonradan değişti';
  end if;
  perform pg_temp.gec('onaylı katılımcının dekontu sonradan değiştirilemiyor');

  raise notice '';
  raise notice '━━━ % ödeme testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
