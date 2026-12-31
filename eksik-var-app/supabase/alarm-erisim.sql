-- EKSİK VAR — Eksik Alarmı erişim tahmini ("~N oyuncuya bildirim gidecek") + ilan başına "Tüm şehre aç"
-- (bir kez, Supabase SQL Editor → Run; eksik-alarmi.sql ve mac-gunu.sql'den SONRA; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · Talep açmanın son adımı organizatöre alarmın kaç kişiye gideceğini söylemiyordu. Alıcılar ilçe, alarm saat
--     penceresi (varsayılan 17–24), mevki, favori branş ve günde-2 sınırıyla daraldığı için sabah maçı ya da küçük
--     ilçe için bildirim hiç kimseye gitmeyebiliyordu; organizatör bunu ancak başvuru gelmeyince fark ediyordu.
-- Çözüm:
--   · alarm_alicilari(): Eksik Alarmı'nın eşleşme kuralı TEK yerde. trg_event_alarm (yeni ilan), eksik_alarm_yay
--     (yeniden yayın) ve alarm_erisim_tahmini (önizleme) üçü de bunu kullanır; sayı ile gerçek ayrışmaz.
--     Kural değişmedi (eksik-alarmi.sql ile aynı); tek ek: ilanın alarm_tum_il bayrağı ilçe şartını kaldırır.
--   · events.alarm_tum_il (varsayılan false): organizatör az erişimde "Tüm <il>'e aç" derse yalnız BU ilan için
--     ilçe şartı kalkar (oyuncunun kendi "tüm il" tercihi zaten vardı).
--   · alarm_erisim_tahmini(il, ilçe adı, branş, tarih, mevkiler): giriş yapmış aktif kullanıcı; sayıyı kaba kovaya
--     yuvarlar (0, 1-4, 5-9, 10+, 50+, 100+) ki kullanıcı sayısı sızmasın; kişi başı dakikada en çok 12 çağrı.
--     Dönüş: {"ilce": kova, "il": kova}  (il = tüm şehre açılırsa)
-- İhlal anahtarları: 'yetki_yok', 'cok_hizli'.
-- Not: trg_event_alarm'ın gövdesi eksik-alarmi.sql'de, eksik_alarm_yay'ınki mac-gunu.sql ve setup.sql'de BİREBİR
--      aynıdır (eski dosyalar yeniden çalıştırılınca bu göç ezilmesin diye); değiştirirken hepsini birlikte
--      değiştirin — test/alarm_erisim_govde.sh gövdelerin aynı olduğunu denetler. Eşleşme kuralı yalnız burada.
set search_path = public;

-- 0) Ön koşul ---------------------------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.trg_event_alarm()') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'alarm_saat_bas') then
    raise exception 'Önce eksik-alarmi.sql çalıştırın (alarm tercihleri yok)';
  end if;
  if to_regprocedure('public.eksik_alarm_yay(uuid, uuid)') is null then
    raise exception 'Önce mac-gunu.sql çalıştırın (eksik_alarm_yay yok)';
  end if;
end $$;

-- 1) İlan başına "tüm şehre aç" ---------------------------------------------------------------------------
alter table public.events add column if not exists alarm_tum_il boolean not null default false;
-- insert + update: setup.sql / kurulum-sapma-onar.sql sonradan gelen events sütunlarına ikisini birden verir; envanter ikisini arar
grant insert (alarm_tum_il), update (alarm_tum_il) on public.events to authenticated;

-- alarm_pencerede(kullanıcı, maç zamanı): Eksik Alarmı'nın gün + saat penceresi kuralı (maçın Türkiye saatiyle).
-- Cumartesi/Pazar maçları alarm_hs_bas/bit (varsayılan 08–24, alarm-hafta-sonu.sql), diğer günler alarm_saat_bas/bit
-- (varsayılan 17–24). Sütunlar to_jsonb ile okunur: göç sırası ne olursa olsun tanım ve çağıranlar derlenir; sütunu
-- henüz olmayan kurulumda hafta sonu da hafta içi penceresini kullanır (eski davranış). AYNI tanım: alarm-erisim.sql ve
-- alarm-hafta-sonu.sql (test_local.sh ikisinin aynı olduğunu denetler).
create or replace function public.alarm_pencerede(p_u public.users, p_tarih timestamptz)
returns boolean language sql stable set search_path = pg_catalog as $$
  with j as (select to_jsonb(p_u) as u),
       y as (select extract(dow from p_tarih at time zone 'Europe/Istanbul')::int as gun,
                    extract(hour from p_tarih at time zone 'Europe/Istanbul')::int as saat)
  select (not (j.u ? 'alarm_gunler') or jsonb_typeof(j.u->'alarm_gunler') <> 'array'
          or (j.u->'alarm_gunler') @> to_jsonb(y.gun))
     and case when y.gun in (0, 6)
              then y.saat >= coalesce((j.u->>'alarm_hs_bas')::int, (j.u->>'alarm_saat_bas')::int, 8)
                   and y.saat <  coalesce((j.u->>'alarm_hs_bit')::int, (j.u->>'alarm_saat_bit')::int, 24)
              else y.saat >= coalesce((j.u->>'alarm_saat_bas')::int, 17) and y.saat < coalesce((j.u->>'alarm_saat_bit')::int, 24) end
    from j, y
$$;

-- 2) Eşleşme kuralı (tek kaynak)
create or replace function public.alarm_alicilari(p_organizer uuid, p_city int, p_district bigint, p_category int,
  p_event_date timestamptz, p_positions jsonb, p_tum_il boolean default false)
returns table (user_id uuid, ayni_ilce boolean, guven numeric)
language sql stable security definer set search_path = public as $$
  select u.id, (u.district_id = p_district), u.reliability_pct
    from public.users u
   where u.id is distinct from p_organizer
     and u.status = 'aktif'
     and u.notif_yakin
     and u.push_token is not null
     and u.city_id = p_city
     and (coalesce(p_tum_il, false) or u.alarm_tum_il or u.district_id is null or p_district is null or u.district_id = p_district)
     and (u.fav_cats = '[]'::jsonb or u.fav_cats @> to_jsonb(p_category))
     and public.alarm_pencerede(u, p_event_date)        -- gün + saat (hafta içi; hafta sonu penceresi alarm-hafta-sonu.sql)
     and (
       coalesce(p_positions, '{}'::jsonb) = '{}'::jsonb
       or u.positions = '[]'::jsonb
       or exists (select 1 from jsonb_object_keys(p_positions) k where u.positions ? k)
     )
     and (select count(*) from public.notifications nn where nn.user_id = u.id and nn.type = 'alarm' and nn.created_at >= now() - interval '24 hours') < 2
     and not exists (select 1 from public.blocks b where (b.blocker_id = u.id and b.blocked_id = p_organizer) or (b.blocker_id = p_organizer and b.blocked_id = u.id))
$$;
revoke execute on function public.alarm_alicilari(uuid, int, bigint, int, timestamptz, jsonb, boolean) from public, anon, authenticated;

-- 3) Yeni ilan → eşleşen oyunculara bildirim (en çok 300 kişi, organizatör hariç) -----------------------------
create or replace function public.trg_event_alarm() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  yerel timestamptz; ilce text; il text; mevki_metin text;
begin
  if new.kind is distinct from 'oyuncu' or coalesce(new.needed_count, 0) <= 0 or new.status <> 'acik' then return new; end if;
  if to_regprocedure('public.alarm_alicilari(uuid, integer, bigint, integer, timestamp with time zone, jsonb, boolean)') is null then return new; end if;
  yerel := new.event_date at time zone 'Europe/Istanbul';
  select d.name into ilce from public.districts d where d.id = new.district_id;
  select c.name into il from public.cities c where c.id = new.city_id;
  select string_agg(k || ' ' || v, ', ') into mevki_metin
    from jsonb_each_text(coalesce(new.needed_positions, '{}'::jsonb)) as t(k, v);

  insert into public.notifications (user_id, type, title, body, data)
  select a.user_id, 'alarm',
         '⚡ Yakınında eksik var · ' || case when coalesce(new.alarm_tum_il, false) then coalesce(il, '') else coalesce(ilce, il, '') end,
         to_char(yerel, 'DD Mon HH24:MI') || ' · ' || new.needed_count || ' eksik' ||
           case when mevki_metin is not null then ' (' || mevki_metin || ')' else '' end ||
           case when coalesce(new.price_per_person, 0) > 0 then ' · ' || new.price_per_person::int || '₺' else ' · ücretsiz' end ||
           ' · ' || left(new.title, 40),
         jsonb_build_object('eventId', new.id, 'alarm', true)
    from public.alarm_alicilari(new.organizer_id, new.city_id, new.district_id, new.category_id, new.event_date,
                                new.needed_positions, coalesce(new.alarm_tum_il, false)) a
   order by a.ayni_ilce desc, a.guven desc nulls last
   limit 300;
  return new;
end $$;
drop trigger if exists event_alarm on public.events;
create trigger event_alarm after insert on public.events
  for each row execute function public.trg_event_alarm();

-- 4) Eksik alarmı (yeniden yayın) — aynı kural; kadrodakiler ve hariç tutulan atlanır (mac-gunu.sql'in güncel hâli)
create or replace function public.eksik_alarm_yay(p_event uuid, p_haric uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare e record; yerel timestamptz; ilce text; il text; n int := 0;
begin
  -- Eksik Alarmı kurulmamışsa sessizce 0 döner; eksik sayısı yine artmıştır
  if to_regprocedure('public.alarm_alicilari(uuid, integer, bigint, integer, timestamp with time zone, jsonb, boolean)') is null then return 0; end if;
  -- iç yardımcı: istemci yetkisi kaldırıldı; yetki yeniden verilse bile yalnız sistem (cron) ya da maçın organizatörü
  if auth.uid() is not null and not coalesce(public.organizatoru_mu(p_event, auth.uid()), false) then perform public.hata('yetki_yok'); end if;
  select * into e from public.events where id = p_event;
  if not found or e.kind is distinct from 'oyuncu' or e.status <> 'acik' or coalesce(e.needed_count, 0) <= coalesce(e.filled_count, 0) then
    return 0;
  end if;
  yerel := e.event_date at time zone 'Europe/Istanbul';
  select d.name into ilce from public.districts d where d.id = e.district_id;
  select c.name into il from public.cities c where c.id = e.city_id;
  insert into public.notifications (user_id, type, title, body, data)
  select a.user_id, 'alarm',
         '⚡ Son dakika eksik · ' || coalesce(ilce, il, ''),
         to_char(yerel, 'DD Mon HH24:MI') || ' · ' || (e.needed_count - e.filled_count) || ' eksik' ||
           case when coalesce(e.price_per_person, 0) > 0 then ' · ' || e.price_per_person::int || '₺' else ' · ücretsiz' end ||
           ' · ' || left(e.title, 40),
         jsonb_build_object('eventId', e.id, 'alarm', true)
    from public.alarm_alicilari(e.organizer_id, e.city_id, e.district_id, e.category_id, e.event_date,
                                e.needed_positions, coalesce(e.alarm_tum_il, false)) a
   where a.user_id is distinct from p_haric
     and not exists (select 1 from public.participants p where p.event_id = e.id and p.user_id = a.user_id)
   order by a.ayni_ilce desc, a.guven desc nulls last
   limit 300;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.eksik_alarm_yay(uuid, uuid) from public, anon, authenticated;

-- 5) Erişim tahmini (önizleme) --------------------------------------------------------------------------------
create table if not exists public.alarm_erisim_sayac (
  user_id uuid primary key references public.users(id) on delete cascade,
  pencere timestamptz not null default now(),
  sayi    int not null default 0
);
alter table public.alarm_erisim_sayac enable row level security;   -- politika yok: yalnız security definer RPC yazar
revoke all on public.alarm_erisim_sayac from anon, authenticated;

create or replace function public.alarm_kova(n bigint) returns text
language sql immutable set search_path = public as $$
  select case when coalesce(n, 0) <= 0 then '0' when n < 5 then '1-4' when n < 10 then '5-9'
              when n < 50 then '10+' when n < 100 then '50+' else '100+' end
$$;

create or replace function public.alarm_erisim_tahmini(p_city int, p_district text, p_category int,
  p_event_date timestamptz, p_positions jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_ilce bigint; v_sayi int; v_mevki jsonb; n_ilce bigint; n_il bigint;
begin
  if v_uid is null or not public.aktif_mi(v_uid) then perform public.hata('yetki_yok'); end if;
  -- hız sınırı: dakikada 12 (aşınca hata; sayaç hatayla geri alınır, pencere dolunca açılır)
  insert into public.alarm_erisim_sayac as s (user_id, pencere, sayi) values (v_uid, now(), 1)
  on conflict (user_id) do update set
    sayi    = case when s.pencere > now() - interval '1 minute' then s.sayi + 1 else 1 end,
    pencere = case when s.pencere > now() - interval '1 minute' then s.pencere else now() end
  returning sayi into v_sayi;
  if v_sayi > 12 then perform public.hata('cok_hizli'); end if;
  if p_city is null or p_event_date is null then perform public.hata('gecersiz'); end if;

  select d.id into v_ilce from public.districts d where d.city_id = p_city and d.name = p_district;
  v_mevki := case when jsonb_typeof(p_positions) = 'object' then p_positions else '{}'::jsonb end;
  select count(*) into n_ilce from public.alarm_alicilari(v_uid, p_city, v_ilce, p_category, p_event_date, v_mevki, false);
  select count(*) into n_il   from public.alarm_alicilari(v_uid, p_city, v_ilce, p_category, p_event_date, v_mevki, true);
  return jsonb_build_object('ilce', public.alarm_kova(n_ilce), 'il', public.alarm_kova(n_il));
end $$;
revoke execute on function public.alarm_erisim_tahmini(int, text, int, timestamptz, jsonb) from public, anon;
grant execute on function public.alarm_erisim_tahmini(int, text, int, timestamptz, jsonb) to authenticated;
