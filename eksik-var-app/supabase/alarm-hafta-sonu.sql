-- EKSİK VAR — Hafta sonu alarm penceresi + "Son çağrı" (bir kez, Supabase SQL Editor → Run; eksik-alarmi.sql ve
-- mac-gunu.sql'den SONRA; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · Eksik Alarmı'nın saat penceresi (alarm_saat_bas/bit, varsayılan 17–24) maçın saatine uygulanıyor; ayarına
--     dokunmamış hiçbir oyuncu Cumartesi 10:00 maçının alarmını almıyordu.
--   · Alarm yalnız ilan eklendiğinde bir kez çalışıyor (trg_event_alarm, AFTER INSERT); maça 2 saat kala hâlâ
--     eksik olan ilan bir daha duyurulmuyordu.
-- Çözüm:
--   · users.alarm_hs_bas / alarm_hs_bit (varsayılan 8–24): Cumartesi ve Pazar maçları için ayrı pencere. Mevcut
--     hafta içi değerlerine dokunulmaz. Göç anında hafta içi penceresini varsayılandan (17–24) farklı seçmiş olanların
--     hafta sonu penceresi de aynı yapılır (bilinçli tercihleri hafta sonu genişlemesin).
--   · alarm_pencerede(): gün + pencere kuralı tek yerde; trg_event_alarm ve eksik_alarm_yay ikisi de onu kullanır.
--   · events.son_cagri_sayisi / son_cagri_at: maç başına en çok 2 "Son çağrı".
--   · son_cagri_tara() (pg_cron, 15 dk'da bir): eksik süren açık ilan için maça ≤6 sa kala 1., ≤2 sa kala 2. çağrı.
--   · alarm_son_cagri(event): organizatörün elle "Tüm şehre duyur"u — aynı 2 hakkı kullanır (30 dk ara, maça ≤12 sa).
--   · Son çağrının alıcısı: aynı şehir (ilçe ve saat penceresi şartı yok), bildirim tercihi + sessiz saat
--     (push_izinli), branş ve mevki eşleşmesi, kadroda/başvurmuş değil, bu maç için daha önce alarm almamış, engel yok,
--     günde en çok 2 alarm (son çağrı da bu sınıra sayılır).
-- İhlal anahtarları: 'yetki_yok', 'kapali_ilan', 'son_cagri_hakki_yok', 'son_cagri_erken', 'son_cagri_bekle'.
set search_path = public;

-- 0) Ön koşul: eksik-alarmi.sql (alarm tercih sütunları) kurulmuş olmalı
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'alarm_saat_bas') then
    raise exception 'Önce eksik-alarmi.sql çalıştırılmalı (users.alarm_saat_bas yok)';
  end if;
end $$;

-- 1) Hafta sonu penceresi ----------------------------------------------------------------------------------
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'alarm_hs_bas') then
    alter table public.users add column alarm_hs_bas smallint not null default 8;
    alter table public.users add column alarm_hs_bit smallint not null default 24;
    -- yalnız ilk eklemede: hafta içi penceresini kendisi değiştirmiş olanın tercihi hafta sonuna da geçer
    update public.users set alarm_hs_bas = alarm_saat_bas, alarm_hs_bit = alarm_saat_bit
     where (alarm_saat_bas, alarm_saat_bit) is distinct from (17::smallint, 24::smallint)
       and alarm_saat_bas between 0 and 23 and alarm_saat_bit between 1 and 24 and alarm_saat_bas < alarm_saat_bit;
  end if;
end $$;
alter table public.users drop constraint if exists users_alarm_hs_chk;
alter table public.users add constraint users_alarm_hs_chk
  check (alarm_hs_bas between 0 and 23 and alarm_hs_bit between 1 and 24 and alarm_hs_bas < alarm_hs_bit);
grant select (alarm_hs_bas, alarm_hs_bit), update (alarm_hs_bas, alarm_hs_bit) on public.users to authenticated;

-- alarm_pencerede(kullanıcı, maç zamanı): Eksik Alarmı'nın gün + saat penceresi kuralı (maçın Türkiye saatiyle).
-- Cumartesi/Pazar maçları alarm_hs_bas/bit (varsayılan 08–24, alarm-hafta-sonu.sql), diğer günler alarm_saat_bas/bit
-- (varsayılan 17–24). Sütunlar to_jsonb ile okunur: göç sırası ne olursa olsun tanım ve çağıranlar derlenir; sütunu
-- henüz olmayan kurulumda hafta sonu da hafta içi penceresini kullanır (eski davranış). AYNI tanım: setup.sql, eksik-alarmi.sql, mac-gunu.sql,
-- alarm-hafta-sonu.sql (test_local.sh dördünün aynı olduğunu denetler).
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

-- 2) İlk alarm (eksik-alarmi.sql'deki tanımın güncel hâli; o dosya da aynısını içerir) -----------------------
create or replace function public.trg_event_alarm() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  yerel timestamptz; ilce text; il text; mevki_metin text;
begin
  if new.kind is distinct from 'oyuncu' or coalesce(new.needed_count, 0) <= 0 or new.status <> 'acik' then return new; end if;
  yerel := new.event_date at time zone 'Europe/Istanbul';
  select d.name into ilce from public.districts d where d.id = new.district_id;
  select c.name into il from public.cities c where c.id = new.city_id;
  select string_agg(k || ' ' || v, ', ') into mevki_metin
    from jsonb_each_text(coalesce(new.needed_positions, '{}'::jsonb)) as t(k, v);

  insert into public.notifications (user_id, type, title, body, data)
  select u.id, 'alarm',
         '⚡ Yakınında eksik var · ' || coalesce(ilce, il, ''),
         to_char(yerel, 'DD Mon HH24:MI') || ' · ' || new.needed_count || ' eksik' ||
           case when mevki_metin is not null then ' (' || mevki_metin || ')' else '' end ||
           case when coalesce(new.price_per_person, 0) > 0 then ' · ' || new.price_per_person::int || '₺' else ' · ücretsiz' end ||
           ' · ' || left(new.title, 40),
         jsonb_build_object('eventId', new.id, 'alarm', true)
    from public.users u
   where u.id <> new.organizer_id
     and u.status = 'aktif'
     and u.notif_yakin
     and u.push_token is not null
     and u.city_id = new.city_id
     and (u.alarm_tum_il or u.district_id is null or new.district_id is null or u.district_id = new.district_id)
     and (u.fav_cats = '[]'::jsonb or u.fav_cats @> to_jsonb(new.category_id))
     and public.alarm_pencerede(u, new.event_date)                -- gün + saat (hafta içi / hafta sonu penceresi)
     and (
       coalesce(new.needed_positions, '{}'::jsonb) = '{}'::jsonb
       or u.positions = '[]'::jsonb
       or exists (select 1 from jsonb_object_keys(new.needed_positions) k where u.positions ? k)
     )
     and (select count(*) from public.notifications nn where nn.user_id = u.id and nn.type = 'alarm' and nn.created_at >= now() - interval '24 hours') < 2
     and not exists (select 1 from public.blocks b where (b.blocker_id = u.id and b.blocked_id = new.organizer_id) or (b.blocker_id = new.organizer_id and b.blocked_id = u.id))
   order by (u.district_id = new.district_id) desc, u.reliability_pct desc nulls last
   limit 300;
  return new;
end $$;
drop trigger if exists event_alarm on public.events;
create trigger event_alarm after insert on public.events
  for each row execute function public.trg_event_alarm();

-- 3) Yeniden yayın ("Yerine birini bul") — mac-gunu.sql / setup.sql'deki tanımın güncel hâli ----------------
create or replace function public.eksik_alarm_yay(p_event uuid, p_haric uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare e record; yerel timestamptz; ilce text; il text; n int := 0;
begin
  -- eksik-alarmi.sql kurulmamışsa (alarm tercih sütunları yok) sessizce 0 döner; eksik sayısı yine artmıştır
  if to_regprocedure('public.trg_event_alarm()') is null then return 0; end if;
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
  select u.id, 'alarm',
         '⚡ Son dakika eksik · ' || coalesce(ilce, il, ''),
         to_char(yerel, 'DD Mon HH24:MI') || ' · ' || (e.needed_count - e.filled_count) || ' eksik' ||
           case when coalesce(e.price_per_person, 0) > 0 then ' · ' || e.price_per_person::int || '₺' else ' · ücretsiz' end ||
           ' · ' || left(e.title, 40),
         jsonb_build_object('eventId', e.id, 'alarm', true)
    from public.users u
   where u.id <> e.organizer_id
     and u.id is distinct from p_haric
     and not exists (select 1 from public.participants p where p.event_id = e.id and p.user_id = u.id)
     and u.status = 'aktif'
     and u.notif_yakin
     and u.push_token is not null
     and u.city_id = e.city_id
     and (u.alarm_tum_il or u.district_id is null or e.district_id is null or u.district_id = e.district_id)
     and (u.fav_cats = '[]'::jsonb or u.fav_cats @> to_jsonb(e.category_id))
     and public.alarm_pencerede(u, e.event_date)                  -- gün + saat (hafta içi / hafta sonu penceresi)
     and (   -- eksik-alarmi.sql ile aynı mevki eşleşmesi: yalnız aranan mevkiye uyan (ya da mevki seçmemiş) oyuncu
       coalesce(e.needed_positions, '{}'::jsonb) = '{}'::jsonb
       or u.positions = '[]'::jsonb
       or exists (select 1 from jsonb_object_keys(e.needed_positions) k where u.positions ? k)
     )
     and (select count(*) from public.notifications nn where nn.user_id = u.id and nn.type = 'alarm' and nn.created_at >= now() - interval '24 hours') < 2
     and not exists (select 1 from public.blocks b where (b.blocker_id = u.id and b.blocked_id = e.organizer_id) or (b.blocker_id = e.organizer_id and b.blocked_id = u.id))
   order by (u.district_id = e.district_id) desc, u.reliability_pct desc nulls last
   limit 300;
  get diagnostics n = row_count;
  return n;
end $$;

-- 4) Son çağrı ------------------------------------------------------------------------------------------------
alter table public.events add column if not exists son_cagri_sayisi smallint not null default 0;
alter table public.events add column if not exists son_cagri_at timestamptz;
-- istemci okur (organizatör şeridi: hak ve son duyuru saati); yazma yalnız aşağıdaki fonksiyonlardan
grant select (son_cagri_sayisi, son_cagri_at) on public.events to authenticated;

-- İç gönderici: kilit + hak sayımı + bildirim. Çağıran yetkiyi denetler (cron ya da alarm_son_cagri).
create or replace function public.son_cagri_gonder(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e record; il text; v_eksik int; v_mevki text; v_kalan jsonb; v_saat text; n int := 0;
begin
  select * into e from public.events where id = p_event for update;
  if not found then perform public.hata('bulunamadi'); end if;
  if e.kind is distinct from 'oyuncu' or e.status <> 'acik' or e.event_date <= now()
     or coalesce(e.needed_count, 0) <= coalesce(e.filled_count, 0) then perform public.hata('kapali_ilan'); end if;
  if coalesce(e.son_cagri_sayisi, 0) >= 2 then perform public.hata('son_cagri_hakki_yok'); end if;

  v_eksik := e.needed_count - e.filled_count;
  select c.name into il from public.cities c where c.id = e.city_id;
  -- kalan mevkiler: aranan − kadroda o mevkide olan (metin ve alıcı eşleşmesi aynı hesabı kullanır)
  select string_agg((v::int - coalesce(f.filled, 0)) || ' ' || k, ', '),
         coalesce(jsonb_object_agg(k, v::int - coalesce(f.filled, 0)), '{}'::jsonb)
    into v_mevki, v_kalan
    from jsonb_each_text(coalesce(e.needed_positions, '{}'::jsonb)) as t(k, v)
    left join public.v_event_position_fill f on f.event_id = e.id and f.position = t.k
   where v ~ '^[0-9]+$' and v::int - coalesce(f.filled, 0) > 0;
  v_saat := (array['Paz','Pzt','Sal','Çar','Per','Cum','Cmt'])[extract(dow from e.event_date at time zone 'Europe/Istanbul')::int + 1]
            || ' ' || public.tr_saat(e.event_date, 'HH24:MI');

  insert into public.notifications (user_id, type, title, body, data)
  select u.id, 'alarm',
         '📣 Son çağrı · ' || coalesce(il, ''),
         v_saat || case when coalesce(e.venue_name, '') <> '' then ' ' || left(e.venue_name, 30) else '' end
           || ' · ' || v_eksik || ' eksik' || case when v_mevki is not null then ' (' || v_mevki || ')' else '' end
           || case when coalesce(e.price_per_person, 0) > 0 then ' · ' || e.price_per_person::int || '₺' else '' end,
         jsonb_build_object('eventId', e.id, 'alarm', true, 'sonCagri', true)
    from public.users u
   where u.id <> e.organizer_id
     and u.status = 'aktif'
     and u.city_id = e.city_id                                   -- ilçe şartı ve saat penceresi YOK
     and public.push_izinli(u.id, 'alarm')                       -- belirteç + Eksik Alarmı anahtarı + sessiz saat
     and (u.fav_cats = '[]'::jsonb or u.fav_cats @> to_jsonb(e.category_id))
     and (   -- yalnız HÂLÂ boş mevkiler: dolan mevkiye uyan oyuncu çağrılmaz (aranan mevkiler dolduysa serbest yer → herkes)
       v_kalan = '{}'::jsonb
       or u.positions = '[]'::jsonb
       or exists (select 1 from jsonb_object_keys(v_kalan) k where u.positions ? k)
     )
     and not exists (select 1 from public.participants p where p.event_id = e.id and p.user_id = u.id)
     and not exists (select 1 from public.applications a where a.event_id = e.id and a.applicant_id = u.id and a.status <> 'iptal')
     and not exists (select 1 from public.notifications nn where nn.user_id = u.id and nn.type = 'alarm' and nn.data->>'eventId' = e.id::text)
     and (select count(*) from public.notifications nn where nn.user_id = u.id and nn.type = 'alarm' and nn.created_at >= now() - interval '24 hours') < 2
     and not exists (select 1 from public.blocks b where (b.blocker_id = u.id and b.blocked_id = e.organizer_id) or (b.blocker_id = e.organizer_id and b.blocked_id = u.id))
   order by (u.district_id = e.district_id) desc, u.reliability_pct desc nulls last
   limit 300;
  get diagnostics n = row_count;

  update public.events set son_cagri_sayisi = coalesce(son_cagri_sayisi, 0) + 1, son_cagri_at = now() where id = e.id;
  return jsonb_build_object('gonderilen', n, 'kalan', 2 - (coalesce(e.son_cagri_sayisi, 0) + 1), 'at', now());
end $$;

-- Organizatör: "Tüm şehre duyur"
create or replace function public.alarm_son_cagri(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); e record;
begin
  if v_uid is null or not coalesce(public.organizatoru_mu(p_event, v_uid), false) then perform public.hata('yetki_yok'); end if;
  -- satır kilidi bekleme kontrolünden ÖNCE: eşzamanlı iki dokunuşta ikincisi birincinin yazdığı son_cagri_at'i görür
  select event_date, son_cagri_at into e from public.events where id = p_event for update;
  if e.event_date > now() + interval '12 hours' then perform public.hata('son_cagri_erken'); end if;
  if e.son_cagri_at is not null and e.son_cagri_at > now() - interval '30 minutes' then perform public.hata('son_cagri_bekle'); end if;
  return public.son_cagri_gonder(p_event);
end $$;

-- Cron: maça ≤6 sa kala 1., ≤2 sa kala 2. çağrı (ilan en az 1 saatlik olmalı; çağrılar arası en az 1 saat)
create or replace function public.son_cagri_tara() returns int
language plpgsql security definer set search_path = public as $$
declare e record; n int := 0;
begin
  for e in select id from public.events
            where kind = 'oyuncu' and status = 'acik' and needed_count > filled_count
              and event_date > now() + interval '15 minutes'
              and created_at < now() - interval '1 hour'
              and ((coalesce(son_cagri_sayisi, 0) = 0 and event_date <= now() + interval '6 hours')
                or (son_cagri_sayisi = 1 and event_date <= now() + interval '2 hours'
                    and (son_cagri_at is null or son_cagri_at < now() - interval '1 hour')))
            order by event_date
            for update skip locked loop
    begin
      perform public.son_cagri_gonder(e.id);
      n := n + 1;
    exception when others then
      raise warning 'son_cagri_tara: % atlandı (%)', e.id, sqlerrm;   -- bir ilan bütün taramayı durdurmasın
    end;
  end loop;
  return n;
end $$;

grant execute on function public.alarm_son_cagri(uuid) to authenticated;
revoke execute on function public.alarm_son_cagri(uuid) from public, anon;
revoke execute on function public.son_cagri_gonder(uuid), public.son_cagri_tara() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('eksikvar-son-cagri', '*/15 * * * *', 'select public.son_cagri_tara()');
  else
    raise warning 'pg_cron kurulu değil: otomatik "Son çağrı" GİTMEZ (organizatörün "Tüm şehre duyur" düğmesi çalışır). Supabase → Database → Extensions → pg_cron''u açıp bu dosyayı yeniden çalıştırın (kontrol: select * from cron.job where jobname = ''eksikvar-son-cagri'').';
  end if;
end $$;
