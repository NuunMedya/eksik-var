-- EKSİK VAR — Kurulum sapması onarımı (Supabase SQL Editor → Run; yeniden çalıştırılabilir, alan silmez)
--
-- Sorun: setup.sql "yeniden çalıştırılabilir" ama sonradan gelen yamaları eziyordu:
--   · trg_participant_attendance'ı guven_hesapla çağırmayan eski sürümle yeniden tanımlıyordu → ücretsiz
--     maçlarda yoklama sonrası guven_puani NULL kalıyor, profilde deneyimli oyuncu "Yeni" görünüyordu.
--   · "revoke all on public.users" sonrası sütun izin listesinde guven_puani, kurucu, katilim_seri, odeme_*,
--     hesap_turu/onay, alarm_*, davet_sayisi yoktu → authenticated "permission denied" alır, uygulamanın
--     USER_COLS sorgusu (src/live/api.js) profil yüklemesini tümden kırar. alarm_* güncelleme izni de gidiyordu.
--   · "revoke insert, update on public.events" gorev_hakem/gorev_medya/total_cost izinlerini de alıyordu
--     → hakem/kameraman aranan ya da toplam ücretli ilan açılamıyordu.
--   · kisa_ad '\s+' deseni kullanıyordu; ters bölü yolda kaybolursa (SQL bir JS/JSON dizesinden gelirse ya da
--     standard_conforming_strings=off ise) desen 's+' olur, ad bölünmez ve herkese açık maç sayfasında
--     organizatörün TAM ADI görünür (KVKK).
-- Bu dosya hepsini yerine koyar. setup.sql de aynı hâle getirildi; bundan sonra setup.sql yeniden çalışsa bile
-- bu dosyayı ardından bir kez daha çalıştırmak güvenlidir.
--
-- Önce canlıda hangi durumdayız (sonucu kaydedin):
--   select pg_get_functiondef('public.kisa_ad'::regproc);
--   select pg_get_functiondef('public.trg_participant_attendance'::regproc);
--   select column_name from information_schema.column_privileges
--    where table_schema = 'public' and table_name = 'users' and grantee = 'authenticated' and privilege_type = 'SELECT'
--    order by 1;
set search_path = public;

-- ---------- 1) Organizatör adı kısaltma: ters bölüsüz desen ----------
-- [[:space:]] POSIX sınıfı ters bölü gerektirmez; bölünmez boşluklar (NBSP vb.) önce normal boşluğa çevrilir,
-- baştaki/sondaki boşluklar aynı sınıfla kırpılır.
create or replace function public.kisa_ad(p text) returns text
language sql immutable as $$
  select case when t = '' then 'Organizatör'
              when array_length(w, 1) >= 2 then w[1] || ' ' || left(w[array_length(w, 1)], 1) || '.'
              else t end
  from (select t, regexp_split_to_array(t, '[[:space:]]+') w
          from (select regexp_replace(translate(coalesce(p, ''), chr(160) || chr(8199) || chr(8239), '   '), '^[[:space:]]+|[[:space:]]+$', '', 'g') t) a) b
$$;

-- ---------- 2) Yoklama/ödeme değişince güven puanı yeniden hesaplanır ----------
-- guven_hesapla kuruluysa (guven-vitrini.sql / toplu-2026-11.sql) onu çağırır; değilse yalnız sayaçları günceller.
-- setup.sql'deki tanım bununla aynıdır, böylece kurulum yeniden çalışsa da tetikleyici geri dönmez.
create or replace function public.trg_participant_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.attendance is distinct from old.attendance or new.payment_status is distinct from old.payment_status then
    if to_regprocedure('public.guven_hesapla(uuid)') is not null then
      execute 'select public.guven_hesapla($1)' using new.user_id;
    else
      -- Sessiz kalma: güven puanı bu durumda NULL kalır, profilde deneyimli oyuncu "Yeni" görünür.
      raise warning 'guven_hesapla kurulu değil: guven_puani güncellenmedi (KURULUM_SIRASI.txt: guven-vitrini.sql, guven-duzelt.sql)';
      if new.attendance is distinct from old.attendance then
        update public.users u set
          events_joined  = s.j, no_show_count = s.n,
          reliability_pct = case when s.j + s.n > 0 then round(s.j * 100.0 / (s.j + s.n), 2) end
        from (select count(*) filter (where attendance = 'katildi') j,
                     count(*) filter (where attendance = 'gelmedi') n
                from public.participants where user_id = new.user_id) s
        where u.id = new.user_id;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists participant_attendance on public.participants;
create trigger participant_attendance after update on public.participants
  for each row execute function public.trg_participant_attendance();

-- ---------- 3) Sonradan eklenen sütunların izinleri ----------
-- Yalnız var olan sütunlara verilir (eksik göç varsa hata vermez). push_token, davet_eden, telefon kapalı kalır.
do $$
declare c text;
begin
  foreach c in array array['guven_puani','kurucu','katilim_seri','odeme_pct','odeme_sayisi','hesap_turu','hesap_onay',
                           'alarm_gunler','alarm_saat_bas','alarm_saat_bit','alarm_tum_il','davet_sayisi',
                           'alarm_hs_bas','alarm_hs_bit'] loop
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = c) then
      execute format('grant select (%I) on public.users to authenticated', c);
    end if;
  end loop;
  foreach c in array array['alarm_gunler','alarm_saat_bas','alarm_saat_bit','alarm_tum_il','alarm_hs_bas','alarm_hs_bit'] loop          -- eksik-alarmi.sql
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = c) then
      execute format('grant update (%I) on public.users to authenticated', c);
    end if;
  end loop;
  foreach c in array array['gorev_hakem','gorev_medya','total_cost','alarm_tum_il'] loop                                -- gorev-arayan / odeme-bolustur
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = c) then
      execute format('grant insert (%1$I), update (%1$I) on public.events to authenticated', c);
    end if;
  end loop;
end $$;

-- ---------- 3b) Sohbet üyeliği: role/conversation_id/joined_at istemciden yazılamaz (sohbet-rol-kilit.sql) ----------
-- Eski bir setup.sql yeniden çalıştırılırsa tablo düzeyinde INSERT/UPDATE geri gelir; burada yeniden daraltılır.
revoke insert, update on public.conversation_members from authenticated;
grant insert (conversation_id, user_id) on public.conversation_members to authenticated;
grant update (is_muted, archived, hidden_at, last_read_message_id) on public.conversation_members to authenticated;

-- ---------- 4) Tek seferlik: herkesin puanını yeniden hesapla (500'lük partiler) ----------
-- Tetikleyici geri döndüğü dönemde ücretsiz maçlarda kalan NULL puanlar düzelir. Büyük tabloda gece çalıştırın.
-- (SQL Editor tek işlemde çalıştırır: tablo kilidi alınmaz, güncellenen satırlar işlem bitene dek kilitli kalır.)
do $$
declare son uuid := '00000000-0000-0000-0000-000000000000'; ids uuid[]; uid uuid;
begin
  if to_regprocedure('public.guven_hesapla(uuid)') is null then
    raise notice 'guven_hesapla kurulu değil (guven-vitrini.sql) — yeniden hesap atlandı'; return;
  end if;
  loop
    select array_agg(id order by id) into ids
      from (select id from public.users where id > son order by id limit 500) x;
    exit when ids is null;
    foreach uid in array ids loop perform public.guven_hesapla(uid); end loop;
    son := ids[array_length(ids, 1)];
  end loop;
end $$;
