-- ============================================================================
-- EKSİK VAR · Oturumsuz (anon) çağrı ve misafir yetkisi düzeltmesi
-- Canlı veritabanına bir kez yapıştırıp çalıştırın (yeniden çalıştırmak güvenlidir).
-- setup.sql'in güncel hâli bu düzeltmeleri zaten içerir; bu dosya kurulu projeler içindir.
--
-- 1) "e.organizer_id <> auth.uid()" kontrolü JWT yokken (auth.uid() = NULL) NULL
--    döndüğü için hiç tetiklenmiyordu: anon anahtarı + maç kimliğini bilen biri
--    complete_event, cancel_event, record_score, ask_availability, remind_payments,
--    send_iban, event_updated_notice, rebalance_price çağırabiliyordu.
--    → Kontrol "is distinct from" ile NULL'da da reddeder.
-- 2) Fonksiyonların anon EXECUTE yetkisi kaldırılır (vitrin fonksiyonları hariç).
-- 3) Misafiri yalnız maçın/serinin organizatörü ekler; organizatör kendi maçındaki
--    misafiri silebilir. guests ↔ guest_records kurallarındaki özyineleme giderilir.
-- Alan/tablo silinmez; istemci imzaları değişmez (geriye uyumlu).
-- ============================================================================
set search_path = public;

-- 1) Canlı tanımı yerinde düzelt: hangi dosyadan gelmiş olursa olsun en güncel gövde korunur
do $$
declare r record; v_def text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
       and p.prosrc ~ 'organizer_id\s*<>\s*auth\.uid\(\)'
  loop
    v_def := pg_get_functiondef(r.oid);
    v_def := regexp_replace(v_def, 'organizer_id\s*<>\s*auth\.uid\(\)', 'organizer_id is distinct from auth.uid()', 'g');
    execute v_def;                                   -- create or replace: yetkiler (ACL) korunur
    raise notice 'düzeltildi: %', r.oid::regprocedure;
  end loop;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.prosrc ~ '(organizer_id\s*<>\s*auth\.uid\(\)|auth\.uid\(\)\s*<>\s*e\.organizer_id)') then
    raise exception 'NULL-güvensiz organizatör kontrolü hâlâ var';
  end if;
end $$;

-- 3) Misafir: yalnız organizatör ekler, organizatör de silebilir
create or replace function public.seri_organizatoru_mu(p_series uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (
    select 1 from public.events where (series_id = p_series or id = p_series) and organizer_id = p_user)
$$;
drop policy if exists p_guests_read on public.guests;
-- okuma kontrolü SECURITY DEFINER yardımcıda: guests ↔ guest_records kuralları birbirini
-- çağırınca "infinite recursion detected in policy" hatası veriyordu (kadro misafirleri görünmüyordu)
create or replace function public.misafiri_gorebilir_mi(p_guest uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (
    select 1 from public.guest_records gr where gr.guest_id = p_guest
      and (public.katilimci_mi(gr.event_id, p_user) or public.organizatoru_mu(gr.event_id, p_user)))
$$;
create policy p_guests_read on public.guests for select to authenticated
  using (owner_id = auth.uid() or public.misafiri_gorebilir_mi(id, auth.uid()));
drop policy if exists p_guests_write on public.guests;
create policy p_guests_write on public.guests for insert to authenticated with check (
  owner_id = auth.uid()
  and (event_id is null or public.organizatoru_mu(event_id, auth.uid()))
  and (series_id is null or public.seri_organizatoru_mu(series_id, auth.uid())));
drop policy if exists p_guests_delete on public.guests;
create policy p_guests_delete on public.guests for delete to authenticated using (
  owner_id = auth.uid()
  or (event_id is not null and public.organizatoru_mu(event_id, auth.uid()))
  or (series_id is not null and public.seri_organizatoru_mu(series_id, auth.uid())));

-- ---------------------------------------------------------------------------
-- 2) Fonksiyon yetkileri: girişsiz (anon) istemci yalnız herkese açık vitrin
-- fonksiyonlarını çağırabilir. Supabase varsayılanı yeni fonksiyonlara anon
-- EXECUTE verir; SECURITY DEFINER bir RPC'de yetki kontrolü unutulursa bu,
-- anahtarı uygulama paketinden çıkaran herkese açık kapı demektir.
-- authenticated/service_role'ün bugünkü yetkisi aynen korunur.
-- Yeniden çalıştırılabilir.
-- ---------------------------------------------------------------------------
do $$
declare r record; v_service boolean := exists (select 1 from pg_roles where rolname = 'service_role');
begin
  for r in
    select p.oid, p.oid::regprocedure as f,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_ok,
           v_service and has_function_privilege('service_role', p.oid, 'execute') as svc_ok
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind in ('f','p')
       and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
                        and d.objid = p.oid and d.deptype = 'e')        -- eklenti fonksiyonlarına dokunma
  loop
    if r.auth_ok then execute format('grant execute on function %s to authenticated', r.f); end if;
    if r.svc_ok  then execute format('grant execute on function %s to service_role', r.f); end if;
    execute format('revoke execute on function %s from public, anon', r.f);
  end loop;

  -- yalnız vitrin (web sitesi, paylaşım bağlantısı) anon'a açık
  for r in
    select p.oid::regprocedure as f
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('public_event', 'public_feed', 'public_stats', 'public_slots', 'public_davetci')
  loop
    execute format('grant execute on function %s to anon', r.f);
  end loop;

  -- bundan sonra oluşturulan fonksiyonlar da anon'a kendiliğinden açılmasın
  -- PUBLIC'in varsayılan EXECUTE'u şemaya özgü değil, küresel: şema düzeyinde revoke onu kaldıramaz
  execute 'alter default privileges revoke execute on functions from public';
  execute 'alter default privileges in schema public revoke execute on functions from public, anon';
  execute 'alter default privileges in schema public grant execute on functions to authenticated';
  if v_service then
    execute 'alter default privileges in schema public grant execute on functions to service_role';
  end if;
end $$;

-- Kontrol (elle): üçü de false dönmeli
--   select has_function_privilege('anon', 'public.complete_event(uuid)', 'execute'),
--          has_function_privilege('anon', 'public.ask_availability(uuid)', 'execute'),
--          has_function_privilege('anon', 'public.remind_payments(uuid)', 'execute');

-- Temizlik (elle, önce incele): sahibi maçın/serinin organizatörü olmayan misafirler.
-- Silme kararı ürün sahibinindir; satırları gözden geçirip gerekirse "select" yerine "delete" yazın.
--   select g.* from public.guests g
--    where (g.event_id  is not null and not public.organizatoru_mu(g.event_id, g.owner_id))
--       or (g.series_id is not null and not public.seri_organizatoru_mu(g.series_id, g.owner_id));
