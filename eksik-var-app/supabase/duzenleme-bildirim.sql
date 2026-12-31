-- EKSİK VAR — Maç düzenlenince farkı söyleyen bildirim (Supabase SQL Editor → Run; yeniden çalıştırılabilir,
-- geriye uyumlu, alan silmez)
--
-- Sorun:
--   event_updated_notice(p_event) herkese aynı 'Etkinlik güncellendi · detayları kontrol et' metnini, yalnız kadroya
--   (participants) yazıyordu. Bekleyen başvuranlar ve yedekler saat/saha değişikliğini duymuyordu; organizatör de
--   hariç tutulmuyordu. Açıklamada tek harf düzeltmek de saat değişikliğiyle aynı bildirimi gönderiyordu.
--
-- Çözüm (fark sunucuda hesaplanır, istemcinin söylediğine güvenilmez):
--   1) events.degisiklik_bekleyen jsonb: BEFORE UPDATE tetikleyicisi (trg_event_degisiklik) organizatörün yaptığı
--      güncellemede önemli alanlardaki farkı biriktirir: tarih/saat, saha, ilçe, ücret, kadro (kapasite), seviye.
--      Her alan için ilk 'eski' ve son 'yeni' değer tutulur; eski değere geri dönülürse alan listeden düşer.
--   2) event_updated_notice(p_event) — AYNI İMZA, dönüşü artık int (bildirim giden kişi sayısı; eski istemci dönüşü
--      kullanmıyor). Önemli fark yoksa bildirim YAZILMAZ ve 0 döner (yalnız açıklama/başlık düzeltmesi = sessiz kayıt).
--      Varsa farkı yazan tek bildirim: 'Yeni saat: 21:00 · Saha: Moda Arena · Ücret 150₺ → 120₺' (Türkiye saati).
--      Alıcılar: kadro ∪ bekleyen başvuranlar ∪ yedekler, organizatör hariç, tekil. data.degisiklik = yapısal fark
--      (Bildirimler ekranı ve maç kartındaki 'Değişti' rozeti bunu okur). Push mevcut yoldan gider
--      (notifications → Database Webhook → send-push); tür 'hatirlatma' kalır, tercihler ve sessiz saatler aynı.
--   3) event_update_audience(p_event): organizatöre kaydetmeden önce '7 kadro + 2 bekleyen + 1 yedek' sayısı.
-- setup.sql aynı tanımlarla güncellendi; yeniden çalıştırılsa da bu yama ezilmez.
-- tr_saat: setup.sql'de tanımlı; eski kurulumlarda yok (canlıda Aralık 2026'da eksik çıktı) → burada da tanımla
create or replace function public.tr_saat(ts timestamptz, fmt text) returns text
language sql stable set search_path = pg_catalog as $$
  select to_char(ts at time zone 'Europe/Istanbul', fmt)
$$;

set search_path = public;

alter table public.events add column if not exists degisiklik_bekleyen jsonb;

-- 1) Farkı biriktiren tetikleyici -----------------------------------------------------------------------------
create or replace function public.trg_event_degisiklik() returns trigger
language plpgsql set search_path = public as $$
declare d jsonb := coalesce(new.degisiklik_bekleyen, '{}'::jsonb); k text; o jsonb; n jsonb;
begin
  -- yalnız organizatörün kendi düzenlemesi (sunucu içi güncellemeler — dengeleme, yoklama, skor — duyurulmaz)
  if auth.uid() is null or auth.uid() is distinct from old.organizer_id then return new; end if;
  if old.status not in ('acik','doldu') then return new; end if;
  -- bir saatten eski, duyurulmamış fark bayatlamıştır: baştan başla
  if (d->>'_at') is not null and (d->>'_at')::timestamptz < now() - interval '1 hour' then d := '{}'::jsonb; end if;
  foreach k in array array['event_date','venue_name','district_id','price_per_person','total_capacity','skill_level'] loop
    o := to_jsonb(old) -> k; n := to_jsonb(new) -> k;
    if k = 'price_per_person' then o := to_jsonb((old.price_per_person)::numeric(8,2)); n := to_jsonb((new.price_per_person)::numeric(8,2)); end if;
    if o is distinct from n then
      if d ? k then
        if (d->k->'eski') = n then d := d - k;                       -- eski değere döndü: fark yok
        else d := jsonb_set(d, array[k, 'yeni'], coalesce(n, 'null'::jsonb)); end if;
      else
        d := d || jsonb_build_object(k, jsonb_build_object('eski', o, 'yeni', n));
      end if;
    end if;
  end loop;
  d := d - '_at';
  new.degisiklik_bekleyen := case when d = '{}'::jsonb then null else d || jsonb_build_object('_at', now()) end;
  return new;
end $$;
drop trigger if exists zz_event_degisiklik on public.events;   -- zz: diğer BEFORE tetikleyicilerinden (ör. trg_events_price_from_total) sonra çalışır
create trigger zz_event_degisiklik before update on public.events
  for each row execute function public.trg_event_degisiklik();

-- 2) Farkı yazan bildirim ----------------------------------------------------------------------------------------
-- Dönüş türü void → int değiştiği için eski tanım bir kez kaldırılır (yalnız void ise; yeniden çalıştırmada dokunulmaz)
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
              where s.nspname = 'public' and p.proname = 'event_updated_notice'
                and p.proargtypes = '2950'::oidvector and p.prorettype = 'void'::regtype) then
    drop function public.event_updated_notice(uuid);
  end if;
end $$;

-- Bildirim metni (saf fonksiyon: test edilebilir). Saatler Türkiye saatiyle.
create or replace function public.degisiklik_metni(p_d jsonb) returns text
language plpgsql stable set search_path = public as $$
declare parca text[] := '{}'; eski timestamptz; yeni timestamptz; v_ilce text; lv jsonb :=
  '{"farketmez":"Farketmez","baslangic":"Başlangıç","orta":"Orta","ileri":"İleri"}';
begin
  if p_d ? 'event_date' then
    eski := (p_d->'event_date'->>'eski')::timestamptz; yeni := (p_d->'event_date'->>'yeni')::timestamptz;
    if (eski at time zone 'Europe/Istanbul')::date = (yeni at time zone 'Europe/Istanbul')::date then
      parca := parca || ('Yeni saat: ' || public.tr_saat(yeni, 'HH24:MI'));
    else
      parca := parca || ('Yeni tarih: ' || public.tr_saat(yeni, 'DD.MM') || ' '
        || (array['Paz','Pzt','Sal','Çar','Per','Cum','Cmt'])[extract(dow from yeni at time zone 'Europe/Istanbul')::int + 1]
        || ' ' || public.tr_saat(yeni, 'HH24:MI'));
    end if;
  end if;
  if p_d ? 'venue_name' and coalesce(p_d->'venue_name'->>'yeni', '') <> '' then
    parca := parca || ('Saha: ' || (p_d->'venue_name'->>'yeni'));
  end if;
  if p_d ? 'district_id' and (p_d->'district_id'->>'yeni') is not null then
    select name into v_ilce from public.districts where id = (p_d->'district_id'->>'yeni')::bigint;
    if v_ilce is not null then parca := parca || ('İlçe: ' || v_ilce); end if;
  end if;
  if p_d ? 'price_per_person' then
    parca := parca || ('Ücret ' || trim(to_char((p_d->'price_per_person'->>'eski')::numeric, 'FM99990.##'), '.') || '₺ → '
                                 || trim(to_char((p_d->'price_per_person'->>'yeni')::numeric, 'FM99990.##'), '.') || '₺');
  end if;
  if p_d ? 'total_capacity' then
    parca := parca || ('Kadro ' || (p_d->'total_capacity'->>'eski') || ' → ' || (p_d->'total_capacity'->>'yeni') || ' kişi');
  end if;
  if p_d ? 'skill_level' then
    parca := parca || ('Seviye: ' || coalesce(lv->>(p_d->'skill_level'->>'yeni'), p_d->'skill_level'->>'yeni'));
  end if;
  return array_to_string(parca, ' · ');
end $$;

create or replace function public.event_updated_notice(p_event uuid)
returns int language plpgsql security definer set search_path = public as $$
declare e record; d jsonb; n int := 0; v_metin text;
begin
  select * into e from public.events where id = p_event for update;
  if e is null or e.organizer_id is distinct from auth.uid() then perform public.hata('yetki_yok'); end if;
  d := coalesce(e.degisiklik_bekleyen, '{}'::jsonb) - '_at';
  update public.events set degisiklik_bekleyen = null where id = p_event and degisiklik_bekleyen is not null;
  if d = '{}'::jsonb or e.status not in ('acik','doldu') then return 0; end if;
  v_metin := public.degisiklik_metni(d);
  if coalesce(v_metin, '') = '' then return 0; end if;
  insert into public.notifications (user_id, type, title, body, data)
  select k.uid, 'hatirlatma', left(e.title, 60) || ' · değişiklik var', v_metin,
         jsonb_build_object('eventId', p_event, 'kind', 'degisiklik', 'degisiklik', d)
    from (select p.user_id as uid from public.participants p where p.event_id = p_event
          union
          select a.applicant_id from public.applications a where a.event_id = p_event and a.status = 'beklemede'
          union
          select w.user_id from public.waitlist w where w.event_id = p_event) k
   where k.uid is not null and k.uid is distinct from e.organizer_id;
  get diagnostics n = row_count;
  return n;
end $$;

-- 3) Kaydetmeden önce: kaç kişiye gidecek ----------------------------------------------------------------------
create or replace function public.event_update_audience(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e record;
begin
  select * into e from public.events where id = p_event;
  if e is null or e.organizer_id is distinct from auth.uid() then perform public.hata('yetki_yok'); end if;
  return jsonb_build_object(
    'kadro',   (select count(*) from public.participants p where p.event_id = p_event and p.user_id is distinct from e.organizer_id),
    'bekleyen',(select count(*) from public.applications a where a.event_id = p_event and a.status = 'beklemede' and a.applicant_id is distinct from e.organizer_id),
    'yedek',   (select count(*) from public.waitlist w where w.event_id = p_event and w.user_id is distinct from e.organizer_id));
end $$;

revoke execute on function public.event_updated_notice(uuid), public.event_update_audience(uuid) from public, anon;
grant execute on function public.event_updated_notice(uuid), public.event_update_audience(uuid) to authenticated;
revoke execute on function public.degisiklik_metni(jsonb), public.trg_event_degisiklik() from public, anon, authenticated;
