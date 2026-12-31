-- EKSİK VAR — Eksik sayısı düzenlenince ilan durumu ve alarm (bir kez, Supabase SQL Editor → Run; mac-gunu.sql'den
-- SONRA; yeniden çalıştırılabilir, alan silmez)
-- Sorun:
--   · Organizatör eksik sayısını düzenleme ekranından doğrudan UPDATE ile yazıyor (api.js updateEvent / updateEventNeeds),
--     ama events üzerinde durumu (acik/doldu) yeniden hesaplayan bir UPDATE tetikleyicisi yoktu.
--     2/2 dolu maçta eksik 4'e çıkarılınca durum 'doldu' kalıyor; akışta "2 eksik" görünen maça başvuran herkes
--     kadro_dolu hatası alıyordu. Tersine 2/3 açık maçta eksik 2'ye indirilince maç 'acik' kalıyor, yedek listesi kapanıyordu.
--   · Eksik Alarmı yalnız ilk eklemede (event_alarm, AFTER INSERT) gidiyordu; sonradan artan eksik kimseye duyurulmuyordu.
-- Çözüm:
--   · event_eksik_durum (BEFORE UPDATE OF needed_count): eksik kadrodakilerden az olamaz ('eksik_kadrodan_az');
--     durum acik/doldu ise filled_count >= needed_count → 'doldu', değilse 'acik'. Tüm yollar için geçerli
--     (apply_suggested_needed ve yerine_birini_bul zaten aynı durumu yazıyor; çakışmaz).
--   · event_eksik_alarm (AFTER UPDATE OF needed_count): eksik ARTTIYSA, maç ileri tarihli ve açıksa eksik_alarm_yay().
--     Yalnız istemcinin doğrudan düzenlemesinde çalışır (current_user = 'authenticated'); yerine_birini_bul gibi kendi
--     alarmını gönderen security definer RPC'ler çift alarm üretmez. Aynı maç için 1 saatte en çok bir yayın
--     (events.son_alarm_at; istemci yazamaz). Kişi başı günde-2 alarm sınırı eksik_alarm_yay içinde korunur.
-- İhlal anahtarı: 'eksik_kadrodan_az'.
set search_path = public;

-- Ön koşul (KURULUM_SIRASI.txt): eksikse hiçbir şey yazmadan durur.
do $$ begin
  if to_regprocedure('public.eksik_alarm_yay(uuid, uuid)') is null then
    raise exception 'Önce mac-gunu.sql çalıştırın (eksik_alarm_yay yok)';
  end if;
end $$;

-- 1) Tekrar sınırı sütunu (istemci yazamaz: setup.sql events için yalnız sayılı sütunlara update izni verir) -------
alter table public.events add column if not exists son_alarm_at timestamptz;

-- 2) Durum yeniden hesabı ---------------------------------------------------------------------------------
create or replace function public.trg_event_eksik_durum() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.needed_count < coalesce(new.filled_count, 0) then perform public.hata('eksik_kadrodan_az'); end if;
  if new.status in ('acik','doldu') then
    new.status := case when coalesce(new.filled_count, 0) >= new.needed_count then 'doldu' else 'acik' end;
  end if;
  return new;
end $$;
drop trigger if exists event_eksik_durum on public.events;
create trigger event_eksik_durum before update of needed_count on public.events
  for each row execute function public.trg_event_eksik_durum();

-- 3) Eksik artınca tek seferlik alarm ----------------------------------------------------------------------
create or replace function public.trg_event_eksik_alarm() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.needed_count <= old.needed_count or new.status <> 'acik' or new.kind is distinct from 'oyuncu'
     or new.event_date <= now() then
    return null;
  end if;
  -- aynı maç için saatte en çok bir yayın (aynı anda iki düzenleme: satır kilidi zaten UPDATE'te alınmış)
  update public.events set son_alarm_at = now()
   where id = new.id and (son_alarm_at is null or son_alarm_at < now() - interval '1 hour');
  if not found then return null; end if;
  perform public.eksik_alarm_yay(new.id, null);
  return null;
end $$;
drop trigger if exists event_eksik_alarm on public.events;
-- WHEN: yalnız istemci rolüyle yapılan doğrudan düzenleme (security definer RPC'ler kendi bildirimlerini yönetir)
create trigger event_eksik_alarm after update of needed_count on public.events
  for each row when (new.needed_count > old.needed_count and current_user = 'authenticated')
  execute function public.trg_event_eksik_alarm();
revoke execute on function public.trg_event_eksik_alarm(), public.trg_event_eksik_durum() from public, anon, authenticated;

-- 4) Tek seferlik onarım: düzenleme yüzünden yanlış kalmış açık/dolu ilanların durumu ----------------------------
-- (needed_count'a dokunmaz; event_eksik_durum yalnız UPDATE OF needed_count'ta çalışır, burada durum elle düzeltilir)
update public.events
   set status = case when filled_count >= needed_count then 'doldu' else 'acik' end
 where status in ('acik','doldu')
   and event_date > now()
   and status is distinct from case when filled_count >= needed_count then 'doldu' else 'acik' end;
