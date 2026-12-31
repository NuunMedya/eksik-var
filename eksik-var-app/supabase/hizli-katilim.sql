-- EKSİK VAR — Hızlı katılım (bir kez, Supabase SQL Editor → Run; setup.sql'den SONRA; yeniden çalıştırılabilir, alan silmez)
-- Ofis fikri: uygulama-20261223-1646-3
--
-- 1) Açık ilan başvurusu tek onaylı kalır: applications.applicant_approved varsayılanı zaten true (başvuru = "geliyorum").
--    Bu göç bunu güvenceye alır: istemci başvuruda applicant_approved=false yollasa bile (eski sürüm) davet ve
--    yedek teklifi DIŞINDA başvuru anında true yazılır. Son onay yalnız organizatör davetinde ve yedek teklifinde kalır.
-- 2) events.hizli_katilim (varsayılan false): açıkken güvenilirliği ≥%85 olan oyuncu başvurduğu anda kadroya girer.
--    Güvenilirlik istemcideki relInfo() ile aynı: en az 5 maç (katıldı + gelmedi) ve yumuşatılmış oran
--    (katıldı + 4) / (toplam + 4) ≥ %85. Yeni oyuncu, rakip ilanı, davet, yedek teklifi ve dolu mevki kotası
--    normal başvuruya düşer (organizatör onaylar).
-- 3) Son yer yarışı: karar verilirken maç satırı kilitlenir (select ... for update); iki hızlı başvuru aynı son yeri
--    alamaz, ikincisi normal başvuru olarak organizatöre gider. (Organizatör onayı yolundaki kilit: uygulama-20261223-1446-1.)
--
-- Sıra: setup.sql → … → bu dosya. setup.sql yeniden çalıştırılırsa bu dosya da yeniden çalıştırılmalı
-- (trg_application_after_insert gövdesini yeniler).
-- tr_saat: setup.sql'de tanımlı; eski kurulumlarda yok (canlıda Aralık 2026'da eksik çıktı) → burada da tanımla
create or replace function public.tr_saat(ts timestamptz, fmt text) returns text
language sql stable set search_path = pg_catalog as $$
  select to_char(ts at time zone 'Europe/Istanbul', fmt)
$$;

set search_path = public;

alter table public.events add column if not exists hizli_katilim boolean not null default false;
grant insert (hizli_katilim) on public.events to authenticated;
grant update (hizli_katilim) on public.events to authenticated;

-- Haftalık seri: complete_event gelecek haftayı açık sütun listesiyle açar (hizli_katilim yok → varsayılan false).
-- Seriden gelen yeni ilan, serinin en son ilanındaki ayarı devralır. İstemci series_id yazamaz (sütun izni yok).
create or replace function public.trg_event_hizli_seri() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.series_id is not null and new.series_id <> new.id and not new.hizli_katilim then
    new.hizli_katilim := coalesce((select e.hizli_katilim from public.events e
      where e.series_id = new.series_id order by e.event_date desc limit 1), false);
  end if;
  return new;
end $$;
drop trigger if exists event_hizli_seri on public.events;
create trigger event_hizli_seri before insert on public.events
  for each row execute function public.trg_event_hizli_seri();
revoke execute on function public.trg_event_hizli_seri() from public, anon;

-- Güvenilirlik eşiği (istemci: src/data.js relInfo)
create or replace function public.hizli_uygun(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select (u.events_joined + u.no_show_count) >= 5
       and (u.events_joined + 4) * 100.0 / (u.events_joined + u.no_show_count + 4) >= 85
      from public.users u where u.id = p_user), false)
$$;
revoke execute on function public.hizli_uygun(uuid) from public, anon, authenticated;

-- Mevki kotasında yer var mı (istemci: src/data.js positionSlots). Mevkisiz ilan: her zaman true.
create or replace function public.mevki_yer_var(p_event uuid, p_position text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare e record; v_quota int; v_specified int; v_filled int;
begin
  select needed_count, needed_positions into e from public.events where id = p_event;
  if e is null then return false; end if;
  if e.needed_positions is null or e.needed_positions = '{}'::jsonb then return true; end if;
  if p_position is not null and e.needed_positions ? p_position then
    v_quota := coalesce((e.needed_positions ->> p_position)::int, 0);
    select count(*) into v_filled from public.participants where event_id = p_event and position = p_position;
    return v_filled < v_quota;
  end if;
  select coalesce(sum((v.value)::int), 0) into v_specified from jsonb_each_text(e.needed_positions) v;
  select count(*) into v_filled from public.participants
   where event_id = p_event and (position is null or not (e.needed_positions ? position));
  return v_filled < e.needed_count - v_specified;
end $$;
revoke execute on function public.mevki_yer_var(uuid, text) from public, anon, authenticated;

-- BEFORE INSERT (application_check'ten sonra çalışır: "application_check" < "application_hizli", alfabetik)
create or replace function public.trg_application_hizli() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  if new.invited_by is not null or new.from_waitlist then return new; end if;   -- davet / yedek: son onay oyuncuda
  new.applicant_approved := true;                                                 -- başvuru = "geliyorum"
  select hizli_katilim into e from public.events where id = new.event_id;
  if not coalesce(e.hizli_katilim, false) then return new; end if;
  -- son yer yarışı: karar boyunca maç satırı kilitli (katılımcı ekleme aynı işlemde sayaç artırır)
  select * into e from public.events where id = new.event_id for update;
  if e.kind <> 'oyuncu' or e.status <> 'acik' or e.event_date < now() then return new; end if;
  if e.filled_count >= e.needed_count then return new; end if;
  if not public.hizli_uygun(new.applicant_id) then return new; end if;
  if not public.mevki_yer_var(new.event_id, new.position) then return new; end if;
  new.organizer_approved := true;      -- organizatör ilanda önceden onay verdi
  new.status := 'onaylandi';
  return new;
end $$;
drop trigger if exists application_hizli on public.applications;
create trigger application_hizli before insert on public.applications
  for each row execute function public.trg_application_hizli();
revoke execute on function public.trg_application_hizli() from public, anon;

-- AFTER INSERT: setup.sql'deki gövde + hızlı katılım dalı (kadro, "Kadrodasın", organizatöre bilgi)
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
    -- yedek teklifi: yer bu kişiye ayrıldı, son onay oyuncuda (yedek-terfi.sql ile aynı)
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
