-- ============================================================================
-- EKSİK VAR · Yedek listesi gerçekten çalışsın + iki eksik RPC (Supabase SQL Editor → Run)
-- Yeniden çalıştırılabilir, geriye uyumlu, alan silmez. Sıra: KURULUM_SIRASI.txt'nin sonu (mac-gunu.sql'den sonra).
--
-- Sorun (ofis: uygulama-20261231-0944-1):
--   A) Uygulama yedeğe "yer açılınca 2 saatlik onay teklifi gelecek" diyor; bu şemada yedeği terfi ettiren kod yoktu.
--      Kadrodan biri çıkınca maç 'acik' oluyor, waitlist satırı duruyor, yedeğe ne teklif ne bildirim gidiyordu.
--      (Terfi yalnız eski 1-veritabani/12-yedek.sql'de vardı; yeni ağaca taşınmamıştı.)
--   B) İstemcinin çağırdığı withdraw_application ("Başvurunu geri çek", "Yedek ol" geçişi) ve
--      account_deletion_summary ("Hesabımı sil" önizlemesi) bu şemada tanımsızdı → PGRST202.
--   C) Ayrılan / geri çeken oyuncu aynı maça yeniden başvuramıyordu: eski 'iptal' satırı
--      applications_event_id_applicant_id_key tekil kısıtına takılıyordu.
--
-- Çözüm:
--   1) yedek_terfi(maç): maç kilitlenir (kadro-kilit.sql ile aynı sıra: önce events). Boş yer sayısı
--      needed_count − filled_count − süresi geçmemiş yedek teklifleri kadar, yedek listesindeki ilk kişilere
--      (geliş sırasıyla) organizatör onaylı teklif açılır: from_waitlist, invited_by = organizatör,
--      applicant_approved = false, offer_expires_at = en geç 2 saat, en geç maçtan 30 dk önce.
--      Kişi yedek listesinden çıkar; 'yedek' bildirimi + başvuru sohbetine sistem mesajı (send-push yolu:
--      notifications → Database Webhook). Maça 40 dakikadan az kaldıysa teklif açılmaz.
--      Teklif süresince yer o kişiye ayrılır: kadro + açık teklifler kontenjanı dolduruyorsa maç 'doldu' kalır
--      (akışta sahte '1 eksik' görünmez; başkaları yedek listesine yazılabilir).
--   2) Tetikleyiciler: kadrodan çıkış (AFTER DELETE ON participants) ve teklifin reddi / geri çekilmesi /
--      süresinin dolması (AFTER UPDATE ON applications) yedek_terfi'yi çağırır → sıradakine geçer.
--      Kadroya giriş (AFTER INSERT ON participants) durumu kadro + ayrılmış yerlere göre düzeltir (hızlı katılım
--      son gerçek boş yeri alınca maç 'doldu' olur, ayrılmış yer korunur). Eksik sayısı değişince
--      (AFTER UPDATE OF needed_count ON events) artan yer yedeğe teklif edilir, durum ayrılmış yerlerle düzeltilir.
--      BEFORE UPDATE application_rezerv: normal başvurunun onayı yedeğe ayrılmış yeri alamaz ('kadro_dolu');
--      süresi geçmiş teklif kabul edilemez ('TEKLIF_SURESI_DOLDU').
--   3) yedek_teklif_suresi_doldu(): süresi dolan teklifi 'iptal' yapar, kişiye haber verir, sıradakine geçer.
--      pg_cron varsa 5 dakikada bir; yoksa açık UYARI (sessiz atlama yok). Cron gecikse bile süresi geçmiş
--      teklif yer tutmaz (sayımlar offer_expires_at > now() ile yapılır).
--   4) withdraw_application(maç) ve account_deletion_summary(): bu şemaya göre yeniden yazıldı
--      (security definer, search_path = public, oturumsuz çağrı 'YETKI_YOK', anon/public yetkisi yok).
--   5) a0_application_reapply (BEFORE INSERT ON applications): aynı kişinin aynı maçtaki eski 'iptal' satırı silinir;
--      eski başvuru sohbetinde yalnız sistem mesajı varsa o sohbet de silinir (listede iki kez görünmesin).
--   6) trg_application_after_insert: yedek teklifi kendi metniyle duyurulur ("Kadroya davet edildin" değil).
--      setup.sql ve hizli-katilim.sql aynı dalla güncellendi; ikisi yeniden çalıştırılsa da bu yama ezilmez.
-- İhlal anahtarları: 'YETKI_YOK', 'BASVURU_YOK', 'DURUM_UYGUN_DEGIL', 'TEKLIF_SURESI_DOLDU', 'kadro_dolu'
-- (istemci HATA_MESAJI / friendly() bunları zaten tanıyor).
--
-- Canlıda önce (salt okuma) kontrol:
--   select proname from pg_proc where proname in ('withdraw_application','account_deletion_summary','promote_from_waitlist');
--   select tgname from pg_trigger where tgrelid in ('public.participants'::regclass, 'public.waitlist'::regclass) and not tgisinternal;
-- Uygulamadan sonra kontrol:
--   select * from cron.job where jobname = 'eksikvar-yedek-teklif';
--   -- yer var ama yedeği bekleyen maç (0 olmalı; varsa: select public.yedek_terfi(id) ...):
--   select e.id from public.events e where e.status in ('acik','doldu') and e.event_date > now() + interval '40 minutes'
--      and e.filled_count + public.yedek_teklif_sayisi(e.id) < e.needed_count
--      and exists (select 1 from public.waitlist w where w.event_id = e.id);
-- ============================================================================
set search_path = public;

do $$ begin
  if to_regclass('public.waitlist') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'applications' and column_name = 'offer_expires_at')
     or to_regprocedure('public.hata(text)') is null or to_regprocedure('public.engel_var(uuid,uuid)') is null then
    raise exception 'Önce setup.sql çalıştırın (waitlist / applications.offer_expires_at / hata / engel_var yok)';
  end if;
  if to_regprocedure('public.trg_application_party_guard()') is null then
    raise exception 'Önce basvuru-koruma.sql çalıştırın (trg_application_party_guard yok)';
  end if;
  -- Eski numaralı zincirin (1-veritabani/12-yedek.sql) tetikleyicisi canlıda kalmışsa sayaç iki kez düşer
  if exists (select 1 from pg_trigger where tgrelid = 'public.participants'::regclass and tgname = 'participants_deleted') then
    raise warning 'participants_deleted tetikleyicisi (eski 12-yedek.sql) duruyor: filled_count iki kez düşebilir. Kontrol edip kaldırın: drop trigger participants_deleted on public.participants;';
  end if;
end $$;

-- 1) Sayaç ve durum yardımcıları ---------------------------------------------------------------------------
-- Süresi geçmemiş, cevap bekleyen yedek teklifleri (yeri ayrılmış kişiler)
create or replace function public.yedek_teklif_sayisi(p_event uuid, p_haric uuid default null) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.applications
   where event_id = p_event and from_waitlist and status = 'beklemede' and offer_expires_at > now()
     and (p_haric is null or id <> p_haric)
$$;

-- açık/dolu maçın durumunu kadro + ayrılmış yerlere göre düzelt (iptal/tamamlandı dokunulmaz)
create or replace function public._yedek_durum(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.events e
     set status = case when e.filled_count + public.yedek_teklif_sayisi(e.id) >= e.needed_count then 'doldu' else 'acik' end
   where e.id = p_event and e.status in ('acik','doldu')
     and e.status is distinct from case when e.filled_count + public.yedek_teklif_sayisi(e.id) >= e.needed_count then 'doldu' else 'acik' end;
end $$;

-- 2) Terfi --------------------------------------------------------------------------------------------------
create or replace function public.yedek_terfi(p_event uuid) returns int
language plpgsql security definer set search_path = public as $$
declare e record; w record; v_bos int; v_n int := 0; v_son timestamptz;
begin
  select * into e from public.events where id = p_event for update;   -- kilit sırası: önce events
  if not found or e.status not in ('acik','doldu') then return 0; end if;
  v_son := least(now() + interval '2 hours', e.event_date - interval '30 minutes');
  if v_son < now() + interval '10 minutes' then          -- maça 40 dk'dan az: teklif anlamsız
    perform public._yedek_durum(p_event);
    return 0;
  end if;
  v_bos := e.needed_count - e.filled_count - public.yedek_teklif_sayisi(p_event);
  for w in select * from public.waitlist where event_id = p_event order by created_at, user_id loop
    exit when v_bos <= 0;
    -- artık uygun olmayanlar listeden düşer (kapalı hesap, engel, zaten kadroda)
    if not public.aktif_mi(w.user_id) or public.engel_var(e.organizer_id, w.user_id)
       or exists (select 1 from public.participants where event_id = p_event and user_id = w.user_id) then
      delete from public.waitlist where event_id = p_event and user_id = w.user_id;
      continue;
    end if;
    -- bekleyen başvurusu olan (ör. davet) atlanır, listede kalır
    if exists (select 1 from public.applications where event_id = p_event and applicant_id = w.user_id and status = 'beklemede') then
      continue;
    end if;
    begin
      insert into public.applications (event_id, applicant_id, position, organizer_approved, applicant_approved,
                                       invited_by, from_waitlist, offer_expires_at)
      values (p_event, w.user_id, w.position, true, false, e.organizer_id, true, v_son);
    exception when others then
      -- ör. organizatörün daha önce reddettiği başvuru (tekil kısıt): bu kişi atlanır, sıradakine geçilir
      continue;
    end;
    delete from public.waitlist where event_id = p_event and user_id = w.user_id;
    v_bos := v_bos - 1; v_n := v_n + 1;
  end loop;
  perform public._yedek_durum(p_event);
  return v_n;
end $$;
revoke execute on function public.yedek_terfi(uuid) from public, anon, authenticated;
revoke execute on function public._yedek_durum(uuid) from public, anon, authenticated;
revoke execute on function public.yedek_teklif_sayisi(uuid, uuid) from public, anon;
grant execute on function public.yedek_teklif_sayisi(uuid, uuid) to authenticated;   -- yalnız sayı döner

-- 3) Tetikleyiciler -----------------------------------------------------------------------------------------
-- Kadrodan çıkış (ayrılma, çıkarma, hesap silme): participant_after_delete sayacı düşürdükten SONRA çalışır
-- ("participant_after_delete" < "participant_yedek_terfi", alfabetik)
create or replace function public.trg_participant_yedek_terfi() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.yedek_terfi(old.event_id);
  return old;
end $$;
revoke execute on function public.trg_participant_yedek_terfi() from public, anon;
drop trigger if exists participant_yedek_terfi on public.participants;
create trigger participant_yedek_terfi after delete on public.participants
  for each row execute function public.trg_participant_yedek_terfi();

-- Kadroya giriş (onay, hızlı katılım, davet): kadro + ayrılmış yerler kontenjanı doldurduysa maç 'doldu' olur
-- ("participant_after_insert" < "participant_yedek_durum": sayaç önce artar)
create or replace function public.trg_participant_yedek_durum() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._yedek_durum(new.event_id);
  return new;
end $$;
revoke execute on function public.trg_participant_yedek_durum() from public, anon;
drop trigger if exists participant_yedek_durum on public.participants;
create trigger participant_yedek_durum after insert on public.participants
  for each row execute function public.trg_participant_yedek_durum();

-- Eksik sayısı değişti (eksik-duzenle.sql durumu yalnız kadroya göre hesaplar): artışta yedeğe teklif açılır,
-- her durumda durum ayrılmış yerlerle düzeltilir ("event_eksik_alarm" < "event_yedek_terfi": alarm kararı önce)
create or replace function public.trg_event_yedek_terfi() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.yedek_terfi(new.id);
  return null;
end $$;
revoke execute on function public.trg_event_yedek_terfi() from public, anon;
drop trigger if exists event_yedek_terfi on public.events;
create trigger event_yedek_terfi after update of needed_count on public.events
  for each row when (new.needed_count is distinct from old.needed_count)
  execute function public.trg_event_yedek_terfi();

-- Teklif reddedildi / geri çekildi / süresi doldu → sıradaki yedek; kabul edildi → durum yeniden hesaplanır
create or replace function public.trg_application_yedek_sonra() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.from_waitlist and old.status = 'beklemede' and new.status in ('iptal','reddedildi') then
    perform public.yedek_terfi(new.event_id);
  elsif old.from_waitlist and old.status = 'beklemede' and new.status = 'onaylandi' then
    -- kabul: kadro satırı BEFORE UPDATE içinde eklenirken teklif hâlâ 'beklemede' sayılıyordu (çift sayım);
    -- başvuru 'onaylandi' olduktan sonra durum yeniden hesaplanır
    perform public._yedek_durum(new.event_id);
  end if;
  return new;
end $$;
revoke execute on function public.trg_application_yedek_sonra() from public, anon;
drop trigger if exists application_yedek_sonra on public.applications;
-- "after update" ("of status" değil): kabulde status BEFORE tetikleyicide değişir, SET listesinde yoktur
create trigger application_yedek_sonra after update on public.applications
  for each row execute function public.trg_application_yedek_sonra();

-- Ayrılmış yer: onay anında kontrol. "application_party_guard" < "application_rezerv" < "application_update"
-- (alfabetik): koruma önce, kadroya alma sonra.
create or replace function public.trg_application_rezerv() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  if not (new.organizer_approved and new.applicant_approved and old.status = 'beklemede'
          and new.status in ('beklemede','onaylandi')) then
    return new;
  end if;
  if new.from_waitlist and new.offer_expires_at is not null and new.offer_expires_at <= now() then
    perform public.hata('TEKLIF_SURESI_DOLDU');
  end if;
  select * into e from public.events where id = new.event_id for update;
  if e.filled_count + public.yedek_teklif_sayisi(new.event_id, new.id) >= e.needed_count then
    perform public.hata('kadro_dolu');
  end if;
  return new;
end $$;
revoke execute on function public.trg_application_rezerv() from public, anon;
drop trigger if exists application_rezerv on public.applications;
create trigger application_rezerv before update on public.applications
  for each row execute function public.trg_application_rezerv();

-- 4) Süresi dolan teklifler (cron) --------------------------------------------------------------------------
create or replace function public.yedek_teklif_suresi_doldu() returns int
language plpgsql security definer set search_path = public as $$
declare a record; v_n int := 0;
begin
  for a in select ap.id, ap.applicant_id, ap.event_id, ev.title
             from public.applications ap join public.events ev on ev.id = ap.event_id
            where ap.from_waitlist and ap.status = 'beklemede' and ap.offer_expires_at <= now()
            order by ap.offer_expires_at
              for update of ap skip locked loop
    insert into public.notifications (user_id, type, title, body, data)
    values (a.applicant_id, 'yedek', 'Yedek teklifinin süresi doldu',
            a.title || ' · yer sıradaki yedeğe geçti', jsonb_build_object('eventId', a.event_id));
    update public.applications set status = 'iptal' where id = a.id;   -- tetikleyici: sıradaki yedek
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function public.yedek_teklif_suresi_doldu() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('eksikvar-yedek-teklif', '*/5 * * * *', 'select public.yedek_teklif_suresi_doldu()');
  else
    raise warning 'pg_cron kurulu değil: süresi dolan yedek teklifleri sıradakine GEÇMEZ (yer de tutmaz, ama sıradaki yedeğe haber gitmez). Supabase → Database → Extensions → pg_cron''u açıp bu dosyayı yeniden çalıştırın (kontrol: select * from cron.job where jobname = ''eksikvar-yedek-teklif'').';
  end if;
end $$;

-- 5) Eksik iki RPC ------------------------------------------------------------------------------------------
-- Başvuruyu geri çek: yalnız başvuranın kendisi, yalnız kadroya girmemiş (beklemede) başvuru. Yedek teklifi
-- geri çekilirse yer sıradaki yedeğe geçer (application_yedek_sonra).
create or replace function public.withdraw_application(p_event uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare a record; v_ad text;
begin
  if auth.uid() is null then perform public.hata('YETKI_YOK'); end if;
  select * into a from public.applications where event_id = p_event and applicant_id = auth.uid() for update;
  if not found then perform public.hata('BASVURU_YOK'); end if;
  if a.status <> 'beklemede' then perform public.hata('DURUM_UYGUN_DEGIL'); end if;
  update public.applications set status = 'iptal' where id = a.id;
  if a.conversation_id is not null then
    select split_part(coalesce(nullif(trim(full_name), ''), 'Oyuncu'), ' ', 1) into v_ad from public.users where id = auth.uid();
    insert into public.messages (conversation_id, sender_id, type, content)
    values (a.conversation_id, null, 'sistem', coalesce(v_ad, 'Oyuncu') ||
            case when a.from_waitlist then ' yedek teklifini geri çevirdi' else ' başvurusunu geri çekti' end);
  end if;
  return a.id;
end $$;
revoke execute on function public.withdraw_application(uuid) from public, anon;
grant execute on function public.withdraw_application(uuid) to authenticated;

-- Hesap silme önizlemesi: delete_own_account (iptal-bildirim.sql) ile aynı kapsam
create or replace function public.account_deletion_summary()
returns table (organized_upcoming int, joined_upcoming int)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then perform public.hata('YETKI_YOK'); end if;
  return query select
    (select count(*)::int from public.events
      where organizer_id = auth.uid() and status in ('acik','doldu') and event_date > now()),
    (select count(*)::int from public.participants p join public.events e on e.id = p.event_id
      where p.user_id = auth.uid() and e.organizer_id <> auth.uid()
        and e.status in ('acik','doldu') and e.event_date > now());
end $$;
revoke execute on function public.account_deletion_summary() from public, anon;
grant execute on function public.account_deletion_summary() to authenticated;

-- 6) Yeniden başvuru ----------------------------------------------------------------------------------------
-- Adı "a0_" ile başlar: BEFORE INSERT tetikleyicileri ada göre sıralanır, application_check'ten önce çalışır.
create or replace function public.trg_application_reapply() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_conv bigint;
begin
  delete from public.applications
   where event_id = new.event_id and applicant_id = new.applicant_id and status = 'iptal'
  returning conversation_id into v_conv;
  if v_conv is not null
     and not exists (select 1 from public.messages where conversation_id = v_conv and sender_id is not null)
     and not exists (select 1 from public.applications where conversation_id = v_conv) then
    delete from public.conversations where id = v_conv;
  end if;
  return new;
end $$;
revoke execute on function public.trg_application_reapply() from public, anon;
drop trigger if exists a0_application_reapply on public.applications;
create trigger a0_application_reapply before insert on public.applications
  for each row execute function public.trg_application_reapply();

-- 7) Teklif bildirimi: hizli-katilim.sql'deki gövde + yedek dalı (en başta) -----------------------------------
create or replace function public.trg_application_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record; v_conv bigint; v_name text;
begin
  select * into e from public.events where id = new.event_id;
  select full_name into v_name from public.users where id = new.applicant_id;
  -- başvuru sohbeti (birebir, etkinliğe bağlı)
  insert into public.conversations (type, event_id, created_by)
  values ('birebir', new.event_id, new.applicant_id) returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id)
  values (v_conv, new.applicant_id), (v_conv, e.organizer_id);
  update public.applications set conversation_id = v_conv where id = new.id;
  if new.from_waitlist then
    -- yedek teklifi: yer bu kişiye ayrıldı, son onay oyuncuda (yedek-terfi.sql)
    insert into public.messages (conversation_id, sender_id, type, content) values (v_conv, null, 'sistem',
      'Yedek listesinden yer açıldı: "' || e.title || '". Son onay ' || public.tr_saat(new.offer_expires_at, 'HH24:MI') ||
      ' · onaylarsan yerin kesinleşir, onaylamazsan sıradaki yedeğe geçer.');
    insert into public.notifications (user_id, type, title, body, data)
    values (new.applicant_id, 'yedek', 'Yer açıldı 🎉 Onayını bekliyor',
            e.title || ' · ' || public.tr_saat(e.event_date, 'DD.MM HH24:MI') ||
            ' · son onay ' || public.tr_saat(new.offer_expires_at, 'HH24:MI'),
            jsonb_build_object('eventId', e.id, 'chatId', v_conv));
  elsif new.invited_by is not null then
    insert into public.messages (conversation_id, sender_id, type, content) values (v_conv, null, 'sistem',
      (select full_name from public.users where id = e.organizer_id) || ' seni "' || e.title || '" kadrosuna davet etti. Kabul edersen yerin kesinleşir.');
    insert into public.notifications (user_id, type, title, body, data)
    values (new.applicant_id, 'davet', 'Kadroya davet edildin',
            e.title || case when new.position is not null then ' · ' || new.position else '' end,
            jsonb_build_object('eventId', e.id, 'chatId', v_conv));
  elsif new.status = 'onaylandi' then
    -- hızlı katılım: yer kesin
    insert into public.participants (event_id, user_id, position)
    values (new.event_id, new.applicant_id, new.position) on conflict do nothing;
    insert into public.messages (conversation_id, sender_id, type, content) values (v_conv, null, 'sistem',
      v_name || ', "' || e.title || '" kadrosuna hızlı katılımla girdi ⚡' ||
      case when coalesce(new.message,'') <> '' then ' Not: "' || new.message || '"' else '' end);
    insert into public.notifications (user_id, type, title, body, data)
    values (new.applicant_id, 'onay', 'Kadrodasın 🎉', e.title || ' · ' || public.tr_saat(e.event_date, 'DD.MM HH24:MI'),
            jsonb_build_object('eventId', e.id));
    insert into public.notifications (user_id, type, title, body, data)
    values (e.organizer_id, 'basvuru', 'Hızlı katılım ⚡',
            v_name || ', ' || e.title || ' kadrosuna girdi',
            jsonb_build_object('eventId', e.id, 'chatId', v_conv));
  else
    insert into public.messages (conversation_id, sender_id, type, content) values (v_conv, null, 'sistem',
      v_name || ', "' || e.title || '" için başvurdu.' ||
      case when coalesce(new.message,'') <> '' then ' Not: "' || new.message || '"' else '' end);
    insert into public.notifications (user_id, type, title, body, data)
    values (e.organizer_id, 'basvuru', 'Yeni başvuru',
            v_name || ', ' || e.title || ' için başvurdu' ||
            case when coalesce(new.message,'') <> '' then ': "' || new.message || '"' else '' end,
            jsonb_build_object('eventId', e.id, 'chatId', v_conv));
  end if;
  return new;
end $$;

-- 8) Kurulumdan önce boşalmış yerler: yedeği bekleyen açık maçlara bir kez teklif aç (bildirim gider)
do $$ declare r record; begin
  for r in select e.id from public.events e
            where e.status in ('acik','doldu') and e.event_date > now() + interval '40 minutes'
              and e.filled_count + public.yedek_teklif_sayisi(e.id) < e.needed_count
              and exists (select 1 from public.waitlist w where w.event_id = e.id) loop
    perform public.yedek_terfi(r.id);
  end loop;
end $$;
