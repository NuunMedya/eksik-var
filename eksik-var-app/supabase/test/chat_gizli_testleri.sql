-- ============================================================================
-- EKSİK VAR · chat kovası gizlilik testleri (yerel)
-- Çalıştırma: supabase/test_local.sh  (auth_stub → setup → chat-gizli → bu dosya)
-- Kullanıcı taklidi: set local role authenticated|anon + app.uid ayarı
-- ============================================================================
\set ON_ERROR_STOP on

create sequence pg_temp.gizlino;
grant usage on sequence pg_temp.gizlino to public;
create function pg_temp.gec(isim text) returns void language plpgsql as $$
begin raise notice '✓ G% %', lpad(nextval('pg_temp.gizlino')::text, 2, '0'), isim; end $$;
create function pg_temp.ol(kim uuid) returns void language plpgsql as $$
begin execute 'set local role authenticated'; perform set_config('app.uid', kim::text, true); end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'set local role anon'; perform set_config('app.uid', '', true); end $$;
create function pg_temp.yonetici() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('app.uid', '', true); end $$;
-- setup.sql fonksiyonların varsayılan PUBLIC EXECUTE'unu kaldırdığı için yardımcılara açıkça izin ver
grant execute on function pg_temp.gec(text), pg_temp.ol(uuid), pg_temp.anon(), pg_temp.yonetici() to public;

do $gizli$
declare
  org uuid; uye uuid; yabanci uuid; ev uuid; v_conv bigint;
  f_foto text; f_ses text; f_dekont text; f_yabanci text;
  v_int int; v_text text;
  m_uye bigint; m_org bigint; m_yabanci bigint; v_conv2 bigint;
begin
  insert into auth.users (phone, raw_user_meta_data) values
    ('+905321120001', '{"full_name":"Oya Organizatör","username":"gz_org","city_id":"6"}'),
    ('+905321120002', '{"full_name":"Umut Üye","username":"gz_uye","city_id":"6"}'),
    ('+905321120003', '{"full_name":"Yasin Yabancı","username":"gz_yabanci","city_id":"6"}');
  select id into org     from public.users where username = 'gz_org';
  select id into uye     from public.users where username = 'gz_uye';
  select id into yabanci from public.users where username = 'gz_yabanci';

  perform pg_temp.ol(org);
  insert into public.events (organizer_id, category_id, city_id, title, venue_name, event_date,
                             total_capacity, needed_count, price_per_person)
  values (org, 1, 6, 'Gizlilik Maçı', 'Test Saha', now() + interval '2 days', 14, 2, 100)
  returning id into ev;
  perform pg_temp.yonetici();
  select id into v_conv from public.conversations where event_id = ev and type = 'grup';
  insert into public.conversation_members (conversation_id, user_id) values (v_conv, uye);
  insert into public.participants (event_id, user_id) values (ev, uye) on conflict do nothing;

  f_foto    := org::text || '/resim-' || v_conv || '-1.jpg';
  f_ses     := uye::text || '/ses-' || v_conv || '-2.m4a';
  f_dekont  := uye::text || '/dekont-' || ev || '-3.jpg';
  f_yabanci := yabanci::text || '/4.jpg';
  insert into storage.objects (bucket_id, name, owner) values
    ('chat', f_foto, org), ('chat', f_ses, uye), ('chat', f_dekont, uye), ('chat', f_yabanci, yabanci),
    ('avatars', org::text || '/avatar.jpg', org);

  -- ==== kova ayarı ====
  if (select public from storage.buckets where id = 'chat') then raise exception 'chat kovası hâlâ herkese açık'; end if;
  perform pg_temp.gec('kova: chat gizli (public=false)');

  -- ==== girişsiz (anon) ====
  perform pg_temp.anon();
  if (select count(*) from storage.objects where bucket_id = 'chat') <> 0 then
    raise exception 'anon chat kovasını listeleyebiliyor';
  end if;
  if (select count(*) from storage.objects where bucket_id = 'avatars') < 1 then
    raise exception 'herkese açık avatars kovası okunamaz oldu';
  end if;
  perform pg_temp.gec('anon: chat listelenemez, avatars okunmaya devam eder');

  -- ==== mesajlar: eski (public URL) foto + yeni (çıplak yol) ses ====
  perform pg_temp.ol(org);
  insert into public.messages (conversation_id, sender_id, type, image_url)
  values (v_conv, org, 'resim', 'https://x.supabase.co/storage/v1/object/public/chat/' || f_foto);
  perform pg_temp.ol(uye);
  insert into public.messages (conversation_id, sender_id, content)
  values (v_conv, uye, E'\U0001F399VOICE|' || f_ses || '|7');
  perform pg_temp.yonetici();
  if (select count(*) from public.messages where conversation_id = v_conv and dosya_yolu in (f_foto, f_ses)) <> 2 then
    raise exception 'dosya_yolu public URL / çıplak yoldan çıkarılamadı';
  end if;
  perform pg_temp.gec('mesaj: dosya_yolu hem eski public adresten hem çıplak yoldan dolar');

  -- ==== sahibi + sohbet üyesi okur, yabancı okuyamaz ====
  perform pg_temp.ol(uye);
  if (select count(*) from storage.objects where bucket_id = 'chat' and name in (f_foto, f_ses)) <> 2 then
    raise exception 'sohbet üyesi foto/sesi okuyamıyor';
  end if;
  perform pg_temp.ol(org);
  if (select count(*) from storage.objects where bucket_id = 'chat' and name in (f_foto, f_ses)) <> 2 then
    raise exception 'organizatör (üye) foto/sesi okuyamıyor';
  end if;
  perform pg_temp.ol(yabanci);
  if (select count(*) from storage.objects where bucket_id = 'chat' and name <> f_yabanci) <> 0 then
    raise exception 'sohbete üye olmayan kullanıcı başkalarının dosyalarını görüyor';
  end if;
  if (select count(*) from storage.objects where bucket_id = 'chat' and name = f_yabanci) <> 1 then
    raise exception 'kullanıcı kendi dosyasını okuyamıyor';
  end if;
  perform pg_temp.gec('okuma: sahibi ve sohbet üyesi okur, üye olmayan oturumlu kullanıcı okuyamaz');

  -- ==== sahtecilik: başkasının dosya yolunu mesaja yazmak erişim açmaz ====
  perform pg_temp.ol(uye);
  insert into public.messages (conversation_id, sender_id, type, image_url) values (v_conv, uye, 'resim', f_yabanci);
  if (select count(*) from storage.objects where bucket_id = 'chat' and name = f_yabanci) <> 0 then
    raise exception 'başkasının dosya yolu mesaja yazılarak erişim açıldı';
  end if;
  perform pg_temp.yonetici();
  if exists (select 1 from public.messages where image_url = f_yabanci and dosya_yolu is not null) then
    raise exception 'başkasının klasörü dosya_yolu olarak kabul edildi';
  end if;
  perform pg_temp.gec('sahtecilik: başkasının klasöründeki dosya mesajla paylaşılamaz');

  -- ==== dekont: yalnız sahibi ve maçın organizatörü ====
  update public.participants set payment_proof_url = f_dekont where event_id = ev and user_id = uye;
  perform pg_temp.ol(org);
  if (select count(*) from storage.objects where bucket_id = 'chat' and name = f_dekont) <> 1 then
    raise exception 'organizatör dekontu açamıyor';
  end if;
  perform pg_temp.ol(yabanci);
  if (select count(*) from storage.objects where bucket_id = 'chat' and name = f_dekont) <> 0 then
    raise exception 'yabancı dekontu görüyor';
  end if;
  perform pg_temp.gec('dekont: sahibi ve organizatör açar, başkası açamaz');

  -- ==== anon security definer fonksiyonları çağıramaz ====
  perform pg_temp.anon();
  begin
    perform public.payment_stats(org);
    raise exception 'BEKLENEN_HATA_YOK: anon payment_stats';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.finalize_due_mvps();
    raise exception 'BEKLENEN_HATA_YOK: anon finalize_due_mvps';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.chat_dosyasi_okunur(f_foto);
    raise exception 'BEKLENEN_HATA_YOK: anon chat_dosyasi_okunur';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.ol(uye);
  perform public.payment_stats(org);   -- oturumlu kullanıcı çağırabilmeli
  perform pg_temp.gec('fonksiyonlar: anon çağıramaz, oturumlu kullanıcı payment_stats çağırır');

  -- ==== sohbet rol kilidi (sohbet-rol-kilit.sql): üye kendini yönetici yapıp sahte mesaj sabitleyemez ====
  perform pg_temp.yonetici();
  insert into public.messages (conversation_id, sender_id, content) values (v_conv, uye, 'SAHTE: ödemeyi bu IBAN''a yatırın')
    returning id into m_uye;
  insert into public.messages (conversation_id, sender_id, content) values (v_conv, org, 'Saat 21:00, sahada buluşalım')
    returning id into m_org;
  insert into public.conversations (type, name, created_by) values ('grup', 'Başka grup', yabanci) returning id into v_conv2;
  insert into public.conversation_members (conversation_id, user_id, role) values (v_conv2, yabanci, 'yonetici');
  insert into public.messages (conversation_id, sender_id, content) values (v_conv2, yabanci, 'Başka grubun mesajı')
    returning id into m_yabanci;

  perform pg_temp.ol(uye);
  begin
    update public.conversation_members set role = 'yonetici' where conversation_id = v_conv and user_id = uye;
    raise exception 'BEKLENEN_HATA_YOK: üye kendi rolünü yönetici yaptı';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.conversation_members set conversation_id = v_conv2 where conversation_id = v_conv and user_id = uye;
    raise exception 'BEKLENEN_HATA_YOK: üye conversation_id değiştirdi';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.conversation_members set joined_at = now() - interval '1 year' where conversation_id = v_conv and user_id = uye;
    raise exception 'BEKLENEN_HATA_YOK: üye joined_at değiştirdi';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.yonetici();
  if (select role from public.conversation_members where conversation_id = v_conv and user_id = uye) <> 'uye' then
    raise exception 'üyenin rolü değişti';
  end if;
  perform pg_temp.gec('sohbet: üye role / conversation_id / joined_at güncelleyemez (permission denied)');

  -- istemcinin yazdığı dört sütun çalışmaya devam eder (okundu, sessiz, arşiv, gizle)
  perform pg_temp.ol(uye);
  update public.conversation_members set last_read_message_id = m_org, is_muted = true, archived = true, hidden_at = now()
   where conversation_id = v_conv and user_id = uye;
  update public.conversation_members set archived = false, hidden_at = null where conversation_id = v_conv and user_id = uye;
  perform pg_temp.yonetici();
  if (select last_read_message_id from public.conversation_members where conversation_id = v_conv and user_id = uye) <> m_org
     or not (select is_muted from public.conversation_members where conversation_id = v_conv and user_id = uye) then
    raise exception 'okundu / sessiz güncellemesi yazılmadı';
  end if;
  perform pg_temp.gec('sohbet: üye okundu, sessiz, arşiv ve gizle sütunlarını güncelleyebilir');

  -- birebir sohbet açarken kendine rol yazılamaz
  perform pg_temp.ol(yabanci);
  begin
    insert into public.conversation_members (conversation_id, user_id, role) values (v_conv2, yabanci, 'yonetici');
    raise exception 'BEKLENEN_HATA_YOK: istemci role sütunuyla üyelik ekledi';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.gec('sohbet: istemci üyelik eklerken role yazamaz');

  -- pin_message: üye → yetki_yok; yönetici başka sohbetin mesajı → gecersiz; kendi sohbeti → sabitler
  perform pg_temp.ol(uye);
  begin
    perform public.pin_message(v_conv, m_uye);
    raise exception 'BEKLENEN_HATA_YOK: üye mesaj sabitledi';
  exception when raise_exception then
    if sqlerrm <> 'yetki_yok' then raise; end if;
  end;
  perform pg_temp.ol(org);
  begin
    perform public.pin_message(v_conv, m_yabanci);
    raise exception 'BEKLENEN_HATA_YOK: başka sohbetin mesajı sabitlendi';
  exception when raise_exception then
    if sqlerrm <> 'gecersiz' then raise; end if;
  end;
  perform pg_temp.yonetici();
  if (select pinned_message_id from public.conversations where id = v_conv) is not null then
    raise exception 'reddedilen sabitleme yine de yazıldı';
  end if;
  perform pg_temp.ol(org);
  perform public.pin_message(v_conv, m_org);
  perform pg_temp.yonetici();
  if (select pinned_message_id from public.conversations where id = v_conv) is distinct from m_org then
    raise exception 'organizatör kendi sohbetinde sabitleyemedi';
  end if;
  perform pg_temp.ol(org);
  perform public.pin_message(v_conv, null);
  perform pg_temp.yonetici();
  if (select pinned_message_id from public.conversations where id = v_conv) is not null then
    raise exception 'sabitleme kaldırılamadı';
  end if;
  perform pg_temp.gec('pin_message: üye yetki_yok, başka sohbetin mesajı gecersiz, yönetici sabitler/kaldırır');

  perform pg_temp.yonetici();
  raise notice '';
  raise notice '━━━ % chat gizlilik testi geçti ━━━', currval('pg_temp.gizlino');
end $gizli$;
