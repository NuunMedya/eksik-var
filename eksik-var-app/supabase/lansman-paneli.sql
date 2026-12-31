-- EKSİK VAR · Lansman paneli (yönetim sayfası → Özet) — Supabase SQL Editor → Run (yeniden çalıştırılabilir, alan silmez)
-- Sıra: KURULUM_SIRASI.txt'nin sonu. Ön koşul: yönetici şeması (is_admin()), web-varim.sql (yoksa web sayısı 0 gelir).
--
-- Lansman haftası için tek bakışta: son 14 günün yeni üye / ilan / dolan maç / web "Varım" sayıları, şehir dağılımı
-- ve ücretsiz plan kotalarına yakınlık (veritabanı 500 MB, dosya deposu 1 GB). Aylık veri trafiği (egress) SQL'den
-- okunamaz; Supabase → Usage sayfasında bakılır (panel bağlantıyı gösterir). Yalnız yöneticiler çağırabilir.
set search_path = public;

create or replace function public.admin_lansman() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_gun jsonb; v_sehir jsonb; v_db bigint; v_dosya bigint; v_web boolean := to_regclass('public.web_varim') is not null;
        v_web_say jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then raise exception 'yetki_yok'; end if;

  if v_web then
    execute $q$ select coalesce(jsonb_object_agg(g, n), '{}'::jsonb) from (
               select to_char(created_at at time zone 'Europe/Istanbul', 'YYYY-MM-DD') g, count(*) n
                 from public.web_varim where created_at > now() - interval '14 days' group by 1) x $q$ into v_web_say;
  end if;

  select jsonb_agg(jsonb_build_object(
           'gun', to_char(g, 'YYYY-MM-DD'),
           'uye', (select count(*) from public.users u where (u.created_at at time zone 'Europe/Istanbul')::date = g and u.city_id is distinct from 999),
           'ilan', (select count(*) from public.events e where (e.created_at at time zone 'Europe/Istanbul')::date = g and e.city_id <> 999),
           'dolan', (select count(*) from public.events e where (e.event_date at time zone 'Europe/Istanbul')::date = g and e.city_id <> 999
                       and e.status in ('doldu', 'tamamlandi')),
           'web', coalesce((v_web_say ->> to_char(g, 'YYYY-MM-DD'))::int, 0)
         ) order by g)
    into v_gun
    from generate_series((now() at time zone 'Europe/Istanbul')::date - 13, (now() at time zone 'Europe/Istanbul')::date, interval '1 day') g;

  select coalesce(jsonb_agg(x order by (x->>'uye')::int desc), '[]'::jsonb) into v_sehir from (
    select jsonb_build_object('sehir', c.name,
             'uye', count(distinct u.id),
             'acik', (select count(*) from public.events e where e.city_id = c.id and e.status in ('acik', 'doldu') and e.event_date > now())) x
      from public.cities c join public.users u on u.city_id = c.id and u.status = 'aktif'
     where c.id <> 999
     group by c.id, c.name
     order by count(distinct u.id) desc limit 8) s;

  v_db := pg_database_size(current_database());
  begin
    select coalesce(sum((metadata->>'size')::bigint), 0) into v_dosya from storage.objects;
  exception when others then v_dosya := null;
  end;

  return jsonb_build_object(
    'gunler', v_gun, 'sehirler', v_sehir,
    'toplam', jsonb_build_object(
      'uye', (select count(*) from public.users where status = 'aktif' and city_id is distinct from 999),
      'uye_7g', (select count(*) from public.users where created_at > now() - interval '7 days' and city_id is distinct from 999),
      'acik_ilan', (select count(*) from public.events where status in ('acik', 'doldu') and event_date > now() and city_id <> 999),
      'push_acik', (select count(*) from public.users where status = 'aktif' and push_token is not null and city_id is distinct from 999)),
    'kota', jsonb_build_object('db_mb', round(v_db / 1048576.0, 1), 'db_sinir_mb', 500,
                               'dosya_mb', case when v_dosya is null then null else round(v_dosya / 1048576.0, 1) end, 'dosya_sinir_mb', 1024),
    'zaman', now());
end $$;
revoke execute on function public.admin_lansman() from public, anon;
grant execute on function public.admin_lansman() to authenticated;
