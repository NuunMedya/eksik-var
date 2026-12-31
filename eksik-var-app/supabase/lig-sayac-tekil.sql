-- EKSİK VAR — Lig ilanı sayaçları: kişi başı günde 1 (bir kez, Supabase SQL Editor → Run; yeniden çalıştırılabilir, alan silmez)
-- lig-vitrini.sql'den SONRA çalıştırın. lig-vitrini.sql yeniden çalıştırılırsa bunu da tekrar çalıştırın
-- (oradaki eski lig_goster / lig_tikla tanımları bunları ezer).
-- Sorun:
--   · lig_goster / lig_tikla her çağrıda sayacı +1 yapıyordu; kişi başı tekilleştirme, hız sınırı yoktu.
--     Herhangi bir hesap döngüde rpc('lig_tikla') çağırıp ücretli ilanın (odendi) tıklamasını şişirebiliyordu.
--   · lig_tikla bitiş tarihini denetlemiyordu.
-- Çözüm:
--   · lig_etkilesim (lig, kişi, tür, gün) tekil kaydı; sayaç yalnız o gün o kişi için İLK kayıtta artar.
--     Yani goster/tikla artık "kişi-gün" sayısıdır (aynı kişi aynı gün 100 kez → +1).
--   · Giriş zorunlu, ilan aktif ve bitiş tarihi geçmemiş olmalı; tek çağrıda en çok 20 ilan.
--   · Panel için tekil kişi sayısı: lig_tekil_sayilar() (yalnız yönetici).
--   · Eski (şişik) sayıları olan ilanlara tekil_sayim_baslangic yazılır; panel "yeni sayım şu tarihten beri" der.
set search_path = public;

-- Ön koşul (KURULUM_SIRASI.txt): eksikse hiçbir şey yazmadan durur.
do $$ begin
  if to_regclass('public.lig_ilanlari') is null then
    raise exception 'Önce lig-vitrini.sql çalıştırın (lig_ilanlari yok)';
  end if;
end $$;

create table if not exists public.lig_etkilesim (
  lig_id     uuid not null references public.lig_ilanlari(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  tur        text not null check (tur in ('goster','tikla')),
  gun        date not null,                                  -- Türkiye saatine göre gün
  created_at timestamptz not null default now(),
  primary key (lig_id, user_id, tur, gun)
);
create index if not exists lig_etkilesim_lig_tur on public.lig_etkilesim (lig_id, tur);

alter table public.lig_etkilesim enable row level security;
-- istemci yazamaz; yalnız RPC (security definer) yazar. Okuma: yalnız yönetici.
revoke all on public.lig_etkilesim from anon, authenticated;
grant select on public.lig_etkilesim to authenticated;
drop policy if exists p_lige_read on public.lig_etkilesim;
create policy p_lige_read on public.lig_etkilesim for select to authenticated using (is_admin());

-- Eski sayımla şişmiş ilanlar: yeni sayımın başladığı an (yeni kayıt almış ilana dokunmaz → yeniden çalıştırılabilir)
alter table public.lig_ilanlari add column if not exists tekil_sayim_baslangic timestamptz;
update public.lig_ilanlari l set tekil_sayim_baslangic = now()
 where l.tekil_sayim_baslangic is null and (l.goster > 0 or l.tikla > 0)
   and not exists (select 1 from public.lig_etkilesim e where e.lig_id = l.id);

-- Ortak: o gün bu kişi için ilk kayıtsa sayacı artır
create or replace function public.lig_etkilesim_yaz(p_ids uuid[], p_tur text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_gun date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if v_uid is null then raise exception 'GIRIS_GEREKLI'; end if;
  if p_ids is null or cardinality(p_ids) = 0 then return; end if;
  if cardinality(p_ids) > 20 then p_ids := p_ids[1:20]; end if;
  with yeni as (
    insert into public.lig_etkilesim (lig_id, user_id, tur, gun)
    select l.id, v_uid, p_tur, v_gun
      from public.lig_ilanlari l
     where l.id = any(p_ids) and l.aktif and (l.bitis is null or l.bitis >= current_date)
    on conflict do nothing
    returning lig_id
  )
  update public.lig_ilanlari l
     set goster = l.goster + case when p_tur = 'goster' then 1 else 0 end,
         tikla  = l.tikla  + case when p_tur = 'tikla'  then 1 else 0 end
    from yeni where l.id = yeni.lig_id;
end $$;
revoke all on function public.lig_etkilesim_yaz(uuid[], text) from public, anon, authenticated;

-- İmzalar aynı kaldı: eski uygulama sürümleri de bunları çağırır, artık tekilleşmiş olarak sayılır.
create or replace function public.lig_goster(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin perform public.lig_etkilesim_yaz(p_ids, 'goster'); end $$;
create or replace function public.lig_tikla(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin perform public.lig_etkilesim_yaz(array[p_id], 'tikla'); end $$;
revoke all on function public.lig_goster(uuid[]), public.lig_tikla(uuid) from public, anon;
grant execute on function public.lig_goster(uuid[]), public.lig_tikla(uuid) to authenticated;

-- Panel: ilan başına tekil kişi sayısı (yönetici değilse boş döner)
create or replace function public.lig_tekil_sayilar()
returns table (lig_id uuid, goster_kisi bigint, tikla_kisi bigint)
language sql stable security definer set search_path = public as $$
  select e.lig_id,
         count(distinct e.user_id) filter (where e.tur = 'goster'),
         count(distinct e.user_id) filter (where e.tur = 'tikla')
    from public.lig_etkilesim e
   where is_admin()
   group by e.lig_id
$$;
revoke all on function public.lig_tekil_sayilar() from public, anon;
grant execute on function public.lig_tekil_sayilar() to authenticated;
