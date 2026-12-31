-- ============================================================================
-- EKSİK VAR · Kullanıcının gizli alanları testleri (yerel) — setup → kullanici-gizli-alanlar.sql sonrası.
-- Önce 1. aşamada (sütunlar henüz açık) me_hesap'ı sınar, sonra 2. aşamayı (kullanici-gizli-alanlar-kapat.sql,
-- iki kez) bu veritabanında uygular.
-- status_reason / suspended_until / quiet_* / notif_* başkasına kapalı, me_hesap() yalnız kendi satırını verir,
-- uygulamanın USER_COLS'u ve organizatör seçimi okunur, tercih yazma ve sunucu tarafı push süzgeci çalışır.
-- Çalıştırma: supabase/test_local.sh
-- ============================================================================
\set ON_ERROR_STOP on
create sequence pg_temp.testno;
grant usage on sequence pg_temp.testno to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ ga% %', lpad(nextval('pg_temp.testno')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- beklenen: yetki hatası (42501)
create function pg_temp.kapali(q text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'BEKLENEN_HATA_YOK: %', q;
exception when insufficient_privilege then null;
end $$;
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.yonetici(), pg_temp.kapali(text) to public;

-- 1. aşama: me_hesap var, sütunlar henüz açık (eski istemci çalışmaya devam eder)
do $asama1$
declare v_text text; u uuid;
begin
  insert into auth.users (phone, raw_user_meta_data) values ('+905329970009', '{"full_name":"Eski İstemci","username":"ga_eski","city_id":"6"}');
  select id into u from public.users where username = 'ga_eski';
  perform pg_temp.ol(u);
  select status_reason::text into v_text from public.users where id = u;   -- 1. aşamada hâlâ okunur
  if public.me_hesap() is null then raise exception '1. aşamada me_hesap yok'; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('1. aşama: me_hesap var, eski istemcinin sütunları henüz açık (geriye uyum)');
end $asama1$;

\ir ../kullanici-gizli-alanlar-kapat.sql
\ir ../kullanici-gizli-alanlar-kapat.sql

do $testler$
declare
  ben uuid; askida uuid; v jsonb; v_text text; c text; v_int int;
  -- src/live/api.js USER_COLS (ilişkiler hariç) — istemciyle aynı tutulmalı
  user_cols text := 'id, full_name, username, bio, skill_level, avatar_url, rating_avg, rating_count, reliability_pct, events_joined, events_organized, no_show_count, city_id, district_id, positions, fav_cat, fav_cats, cat_levels, team_name, mvp_count, is_verified, status, contact_mode, contact_scope, hesap_turu, hesap_onay, alarm_gunler, alarm_saat_bas, alarm_saat_bit, alarm_tum_il, odeme_pct, odeme_sayisi, katilim_seri, guven_puani, kurucu, davet_sayisi';
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905329970001', '{"full_name":"Gizli Ben","username":"ga_ben","city_id":"6"}'),
    ('+905329970002', '{"full_name":"Askıda Biri","username":"ga_askida","city_id":"6"}');
  select id into ben    from public.users where username = 'ga_ben';
  select id into askida from public.users where username = 'ga_askida';
  update public.users set status = 'askida', status_reason = 'Taciz sikayetleri (3)', suspended_until = now() + interval '7 day',
         quiet_enabled = true, quiet_start = '22:00', quiet_end = '08:00', notif_mesaj = false where id = askida;
  update public.users set quiet_enabled = true, quiet_start = '23:00', quiet_end = '07:00', notif_basvuru = false where id = ben;

  -- 1) Başkasının (ve kendinin bile doğrudan) gizli sütunları kapalı
  perform pg_temp.ol(ben);
  foreach c in array array['status_reason','suspended_until','quiet_enabled','quiet_start','quiet_end',
                           'notif_basvuru','notif_mesaj','notif_hatirlatma','notif_yakin'] loop
    perform pg_temp.kapali(format('select %I from public.users where id = %L', c, askida));
  end loop;
  perform pg_temp.kapali('select username, status_reason, suspended_until from public.users where status <> ''aktif''');
  perform pg_temp.yonetici();
  perform pg_temp.gec('status_reason, suspended_until, quiet_*, notif_* başkasına 42501 (askıya alınanlar listesi inmez)');

  -- 2) status hâlâ görünür (askıda mı bilgisi), contact_* kalır
  perform pg_temp.ol(ben);
  select status into v_text from public.users where id = askida;
  if v_text is distinct from 'askida' then raise exception 'status okunamadı: %', v_text; end if;
  select contact_scope into v_text from public.users where id = askida;
  if v_text is null then raise exception 'contact_scope okunamadı'; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('status ve contact_mode/contact_scope okunur (mesaj düğmesi kararı)');

  -- 3) USER_COLS ve ilan sorgusundaki organizatör seçimi okunur (istemci kırılmaz)
  perform pg_temp.ol(ben);
  execute format('select count(*) from (select %s from public.users) x', user_cols) into v_int;
  if v_int < 2 then raise exception 'USER_COLS okunamadı'; end if;
  execute 'select count(*) from (select id, full_name, username, avatar_url, rating_avg, rating_count, reliability_pct, events_joined, no_show_count, guven_puani, kurucu, odeme_pct, contact_mode, contact_scope from public.users) x' into v_int;
  perform pg_temp.yonetici();
  perform pg_temp.gec('uygulamanın USER_COLS''u ve EVENT_COLS organizatör seçimi yetki hatası vermez');

  -- 4) me_hesap: yalnız kendi satırı
  perform pg_temp.ol(askida);
  v := public.me_hesap();
  if v->>'status_reason' is distinct from 'Taciz sikayetleri (3)' or (v->>'notif_mesaj')::boolean is distinct from false
     or (v->>'quiet_enabled')::boolean is distinct from true or v->>'suspended_until' is null then
    raise exception 'me_hesap kendi değerlerini vermedi: %', v;
  end if;
  perform pg_temp.ol(ben);
  v := public.me_hesap();
  if v->>'status_reason' is not null or (v->>'notif_basvuru')::boolean is distinct from false
     or left(v->>'quiet_start', 5) <> '23:00' or left(v->>'quiet_end', 5) <> '07:00' then
    raise exception 'me_hesap başkasının değerini ya da yanlış değer verdi: %', v;
  end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('me_hesap() yalnız auth.uid() satırının gizli alanlarını verir');

  -- 5) Girişsiz: me_hesap yok; oturumsuz authenticated boş döner
  execute 'set local role anon';
  begin
    perform public.me_hesap();
    raise exception 'anon me_hesap çağırabildi';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.yonetici();
  execute 'set local role authenticated'; perform set_config('app.uid', '', true);
  if public.me_hesap() is not null then raise exception 'uid yokken me_hesap veri döndü'; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('anon me_hesap çağıramaz; uid yoksa boş');

  -- 6) Kişi kendi tercihlerini yazmaya devam eder (istemci updateSettings), başkasınınkini yazamaz
  perform pg_temp.ol(ben);
  update public.users set quiet_enabled = false, quiet_start = '21:00', notif_basvuru = true, notif_yakin = false, contact_scope = 'kadro' where id = ben;
  update public.users set notif_mesaj = true where id = askida;     -- RLS: 0 satır
  v := public.me_hesap();
  if (v->>'quiet_enabled')::boolean or (v->>'notif_basvuru')::boolean is distinct from true or (v->>'notif_yakin')::boolean then
    raise exception 'kendi tercihleri yazılamadı: %', v;
  end if;
  perform pg_temp.yonetici();
  if (select notif_mesaj from public.users where id = askida) then raise exception 'başkasının tercihi değişti'; end if;
  perform pg_temp.gec('kendi sessiz saat/bildirim tercihi yazılır; başkasınınki değişmez');

  -- 7) Sunucu tarafı okumalar (security definer) etkilenmez
  update public.users set push_token = 'ExponentPushToken[ga]', quiet_enabled = false where id = askida;
  perform pg_temp.ol(ben);
  if public.push_izinli(askida, 'mesaj') then raise exception 'push_izinli notif_mesaj=false''ı okumadı'; end if;
  if not public.push_izinli(askida, 'basvuru') then raise exception 'push_izinli basvuru''yu yanlış süzdü'; end if;
  if public.aktif_mi(askida) then raise exception 'aktif_mi suspended_until''i okumadı'; end if;
  perform pg_temp.yonetici();
  perform pg_temp.gec('push_izinli ve aktif_mi gizli sütunları sunucuda okumaya devam ediyor');

  raise notice '━━━ % gizli alan testi geçti ━━━', currval('pg_temp.testno');
end $testler$;
