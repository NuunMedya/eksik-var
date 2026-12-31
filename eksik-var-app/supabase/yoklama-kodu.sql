-- EKSİK VAR — Yoklama kodu gerçek kanıt olsun (bir kez, Supabase SQL Editor → Run; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · Kod events.checkin_code sütunundaydı ve events herkese okunur (p_events_read using(true)); uygulama akıştaki
--     her maçı "*" ile çektiği için her maçın yoklama kodu her istemciye iniyordu.
--   · check_in (kodsuz) istemciye açıktı: kod açılmış maçta bile evden "Sahadayım" denebiliyordu.
--   · open_checkin_code her çağrıda yeni kod yazıyordu; organizatör karta ikinci kez basınca oyuncuların girdiği
--     eski kod "kod_hatali" alıyordu.
--   · check_in_with_code'da deneme sınırı yoktu (4 hane = 10.000 olasılık).
-- Çözüm (geriye uyumlu):
--   · Kod istemcinin okuyamadığı ayrı tabloda (yoklama_kodlari: RLS açık, hiçbir istemci yetkisi yok).
--     events.checkin_code SİLİNMEZ ama boşaltılır ve artık hiç yazılmaz; eski istemcilerin "select *" sorguları kırılmaz.
--     events.checkin_opened_at görünür kalır: istemci "bu maçta kod açık" bilgisini buradan alır (kodun kendisi değil).
--   · open_checkin_code(p_event, p_yeni default false): geçerli (6 saat) kod varsa AYNI kodu döndürür;
--     yeni kod yalnız p_yeni = true ile (uygulamada onaylı "Yeni kod" eylemi).
--   · check_in: maçta geçerli kod varsa hata('kod_gerekli'); kod açılmamış maçta kodsuz yol sürer ama
--     participants.checkin_kodlu = false yazılır, organizatör listesinde "kodsuz" diye ayrışır.
--   · check_in_kodla(p_event, p_code) → jsonb: hatalı denemeleri SAYAR (hata fırlatmadan döndüğü için kayıt geri
--     alınmaz). 5 hatalı → 10 dakika kilit. {ok:true} | {ok:false, sebep:'kod_hatali', kalan:n}
--     | {ok:false, sebep:'kilitli', kilit_bitis:ts}.
--   · Eski check_in_with_code istemciye kapatılır: hata fırlattığı için hatalı denemeyi kaydedemez (kayıt geri
--     alınır), açık kalsa kilit dolanılabilirdi. Yeni istemci check_in_kodla'yı kullanır; fonksiyon yoksa eskiye düşer.
-- Yayın sırası: önce uygulama (EAS Update), sonra bu dosya.
set search_path = public;

-- 1) Gizli tablolar ---------------------------------------------------------
create table if not exists public.yoklama_kodlari (
  event_id   uuid primary key references public.events(id) on delete cascade,
  kod        text not null check (kod ~ '^[0-9]{4}$'),
  acildi     timestamptz not null default now()
);
create table if not exists public.yoklama_denemeleri (
  event_id    uuid not null references public.events(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  hatali      int not null default 0,
  kilit_bitis timestamptz,
  guncellendi timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.yoklama_kodlari    enable row level security;
alter table public.yoklama_denemeleri enable row level security;
revoke all on public.yoklama_kodlari, public.yoklama_denemeleri from public, anon, authenticated;
-- (politika yok: yalnız SECURITY DEFINER fonksiyonlar okur/yazar)

alter table public.participants add column if not exists checkin_kodlu boolean;   -- null: bu göçten önce
grant select (checkin_kodlu) on public.participants to authenticated;   -- katilim-gizlilik.sql sonrası da okunabilsin

-- 2) Var olan kodları taşı, herkese açık sütunu boşalt (sütun silinmez) -------
insert into public.yoklama_kodlari (event_id, kod, acildi)
select id, checkin_code, coalesce(checkin_opened_at, now()) from public.events
 where checkin_code ~ '^[0-9]{4}$'
on conflict (event_id) do nothing;
update public.events set checkin_code = null where checkin_code is not null;

-- 3) Fonksiyonlar -------------------------------------------------------------
-- Maçın geçerli (son 6 saatte açılmış) kodu; yoksa null
create or replace function public.gecerli_yoklama_kodu(p_event uuid) returns text
language sql stable security definer set search_path = public as $$
  select kod from public.yoklama_kodlari where event_id = p_event and acildi > now() - interval '6 hours'
$$;
revoke execute on function public.gecerli_yoklama_kodu(uuid) from public, anon, authenticated;

drop function if exists public.open_checkin_code(uuid);
create or replace function public.open_checkin_code(p_event uuid, p_yeni boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not public.organizatoru_mu(p_event, auth.uid()) then perform public.hata('yetki_yok'); end if;
  v := public.gecerli_yoklama_kodu(p_event);
  if v is not null and not coalesce(p_yeni, false) then return v; end if;   -- aynı kod: girilen kodlar bozulmaz
  loop
    v := lpad(floor(random() * 10000)::int::text, 4, '0');
    exit when v is distinct from public.gecerli_yoklama_kodu(p_event);      -- "yeni kod" eskisiyle aynı çıkmasın
  end loop;
  insert into public.yoklama_kodlari (event_id, kod, acildi) values (p_event, v, now())
  on conflict (event_id) do update set kod = excluded.kod, acildi = excluded.acildi;
  update public.events set checkin_opened_at = now(), checkin_code = null where id = p_event;
  return v;
end $$;

create or replace function public.check_in(p_event uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e record;
begin
  select * into e from public.events where id = p_event;
  if e is null or not public.katilimci_mi(p_event, auth.uid()) then perform public.hata('yetki_yok'); end if;
  if abs(extract(epoch from (e.event_date - now()))) > 6 * 3600 then perform public.hata('erken'); end if;
  if public.gecerli_yoklama_kodu(p_event) is not null then perform public.hata('kod_gerekli'); end if;
  update public.participants set checked_in_at = now(), checkin_kodlu = false
   where event_id = p_event and user_id = auth.uid();
end $$;

create or replace function public.check_in_kodla(p_event uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e record; v_kod text; d record; v_hatali int;
begin
  select * into e from public.events where id = p_event;
  if e is null or not public.katilimci_mi(p_event, auth.uid()) then perform public.hata('yetki_yok'); end if;
  if abs(extract(epoch from (e.event_date - now()))) > 6 * 3600 then perform public.hata('erken'); end if;
  v_kod := public.gecerli_yoklama_kodu(p_event);
  if v_kod is null then perform public.hata('kod_kapali'); end if;

  select * into d from public.yoklama_denemeleri where event_id = p_event and user_id = auth.uid() for update;
  if d.kilit_bitis is not null and d.kilit_bitis > now() then
    return jsonb_build_object('ok', false, 'sebep', 'kilitli', 'kilit_bitis', d.kilit_bitis);
  end if;

  if v_kod = lpad(trim(coalesce(p_code, '')), 4, '0') then
    update public.participants set checked_in_at = now(), checkin_kodlu = true
     where event_id = p_event and user_id = auth.uid();
    delete from public.yoklama_denemeleri where event_id = p_event and user_id = auth.uid();
    return jsonb_build_object('ok', true);
  end if;

  -- hatalı: hata FIRLATMADAN say (fırlatırsa sayaç geri alınırdı)
  v_hatali := case when d.kilit_bitis is not null then 0 else coalesce(d.hatali, 0) end + 1;   -- süresi dolan kilitten sonra baştan
  if v_hatali >= 5 then
    insert into public.yoklama_denemeleri (event_id, user_id, hatali, kilit_bitis, guncellendi)
    values (p_event, auth.uid(), 0, now() + interval '10 minutes', now())
    on conflict (event_id, user_id) do update set hatali = 0, kilit_bitis = excluded.kilit_bitis, guncellendi = now();
    return jsonb_build_object('ok', false, 'sebep', 'kilitli', 'kilit_bitis', now() + interval '10 minutes');
  end if;
  insert into public.yoklama_denemeleri (event_id, user_id, hatali, kilit_bitis, guncellendi)
  values (p_event, auth.uid(), v_hatali, null, now())
  on conflict (event_id, user_id) do update set hatali = excluded.hatali, kilit_bitis = null, guncellendi = now();
  return jsonb_build_object('ok', false, 'sebep', 'kod_hatali', 'kalan', 5 - v_hatali);
end $$;

-- Eski imza: gövde yeni tabloya bakar ama istemciye kapalı (bkz. üst not)
create or replace function public.check_in_with_code(p_event uuid, p_code text)
returns void language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := public.check_in_kodla(p_event, p_code);
  if not (r->>'ok')::boolean then perform public.hata(case when r->>'sebep' = 'kilitli' then 'kod_kilitli' else 'kod_hatali' end); end if;
end $$;

revoke execute on function public.check_in_with_code(uuid, text) from public, anon, authenticated;
revoke execute on function public.open_checkin_code(uuid, boolean), public.check_in(uuid),
  public.check_in_kodla(uuid, text) from public, anon;
grant execute on function public.open_checkin_code(uuid, boolean), public.check_in(uuid),
  public.check_in_kodla(uuid, text) to authenticated;
