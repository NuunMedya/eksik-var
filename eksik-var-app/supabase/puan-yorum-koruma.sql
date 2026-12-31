-- EKSİK VAR — Oyuncu puan yorumları: şikayet, engel süzgeci ve kimliği saklayan profil okuması
-- (bir kez, Supabase SQL Editor → Run; icerik-sikayet.sql'den SONRA; yeniden çalıştırılabilir, alan silmez).
-- Apple App Review 1.2 (kullanıcı içeriği: süzme, şikayet, engelleme) için.
-- Sorun:
--   · ratings.comment 200 karakterlik kullanıcı içeriği; okuma kuralı using (true): engel süzgeci yok.
--   · İçerik şikayeti yalnız gönderi ve Keşfet yorumu için vardı; puan yorumu şikayet edilemiyor, yönetici
--     kaldıramıyordu. Engellenen kişinin hakaret içeren yorumu mağdurun profilinde kalıyordu.
--   · Girişli herkes ratings'ten rater_id + score çekip kendisine düşük puan vereni bulabiliyordu.
-- Çözüm (1. aşama — bu dosya; eski istemciyi bozmaz):
--   · reports.rating_id: puan yorumu şikayeti. Şikayet edilen kişi sunucuda puanı verenden alınır, aynı yorum bir
--     kez şikayet edilir, "günde 10" sınırı sürer. Şikayet edilen yorum şikayet edene hemen gizlenir.
--   · ratings okuma kuralı: kendi verdiğin hep görünür; diğerleri iki yönlü engel varsa ya da şikayet ettiysen gizli.
--   · public_reviews(kullanıcı): profilde gösterilecek YORUMLAR (yalnız yorumu dolu satırlar). Yorum adla görünür;
--     yalnız yıldız verenlerin kimliği dönmez (Nil kararı: "yorum adla, yıldız anonim"). Profil sahibi yazanı
--     engellediyse ya da okuyanla yazan arasında engel varsa yorum dönmez.
--   · my_rated_event_ids(): istemcinin "puanladığım maçlar" listesi rater_id sütununu okumadan gelsin (2. aşama için).
--   · admin_puan_sikayetleri() önizleme; admin_icerik_kaldir(rapor) puan yorumunda comment = null yapar (yıldız kalır,
--     ortalama değişmez).
-- 2. aşama (puan-yorum-anonim.sql): yeni istemci yayıldıktan SONRA rater_id/comment sütun okuması kapatılır.
-- İhlal anahtarları: 'gecersiz', 'bulunamadi', 'zaten_sikayet_icerik', 'cok_hizli', 'yetki_yok'.
set search_path = public;

do $on$
begin
  if to_regprocedure('public.icerik_gizli_mi(uuid,uuid)') is null then
    raise exception 'Önce icerik-sikayet.sql çalıştırın (reports.post_id / comment_id ve icerik_gizli_mi gerekir)';
  end if;
end $on$;

alter table public.reports add column if not exists rating_id bigint references public.ratings(id) on delete set null;
create index if not exists ix_reports_rating on public.reports (reporter_id, rating_id) where rating_id is not null;

-- Şikayet kuralları: icerik-sikayet.sql'deki gövde + puan yorumu dalı
create or replace function public.trg_report_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare sahip uuid; v_comment text;
begin
  if (case when new.post_id is not null then 1 else 0 end) + (case when new.comment_id is not null then 1 else 0 end)
     + (case when new.rating_id is not null then 1 else 0 end) > 1 then
    perform public.hata('gecersiz');
  end if;
  if new.post_id is not null then
    select user_id into sahip from public.posts where id = new.post_id;
    if sahip is null then perform public.hata('bulunamadi'); end if;
    new.reported_user_id := sahip;
    if exists (select 1 from public.reports where reporter_id = new.reporter_id and post_id = new.post_id) then
      perform public.hata('zaten_sikayet_icerik');
    end if;
  elsif new.comment_id is not null then
    select user_id into sahip from public.post_comments where id = new.comment_id;
    if sahip is null then perform public.hata('bulunamadi'); end if;
    new.reported_user_id := sahip;
    if exists (select 1 from public.reports where reporter_id = new.reporter_id and comment_id = new.comment_id) then
      perform public.hata('zaten_sikayet_icerik');
    end if;
  elsif new.rating_id is not null then
    select rater_id, comment into sahip, v_comment from public.ratings where id = new.rating_id;
    -- yalnız yorumu olan puan şikayet edilir (yıldızın kendisi içerik değil)
    if sahip is null or nullif(btrim(coalesce(v_comment, '')), '') is null then perform public.hata('bulunamadi'); end if;
    new.reported_user_id := sahip;
    if exists (select 1 from public.reports where reporter_id = new.reporter_id and rating_id = new.rating_id) then
      perform public.hata('zaten_sikayet_icerik');
    end if;
  elsif exists (select 1 from public.reports where reporter_id = new.reporter_id
                 and reported_user_id = new.reported_user_id and post_id is null and comment_id is null
                 and rating_id is null and created_at > now() - interval '1 day') then
    perform public.hata('zaten_sikayet');
  end if;
  if new.reporter_id = new.reported_user_id then perform public.hata('gecersiz'); end if;
  if (select count(*) from public.reports
       where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 10 then
    perform public.hata('cok_hizli');
  end if;
  return new;
end $$;
drop trigger if exists report_check on public.reports;
create trigger report_check before insert on public.reports
  for each row execute function public.trg_report_check();

-- Okuyan bu puan yorumunu şikayet etti mi (reports istemciden okunamaz; bu yüzden security definer)
create or replace function public.puan_gizli_mi(p_rating bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.reports r where r.reporter_id = auth.uid() and r.rating_id = p_rating)
$$;
revoke all on function public.puan_gizli_mi(bigint) from public, anon;
grant execute on function public.puan_gizli_mi(bigint) to authenticated;

-- ratings okuma: kendi verdiğin hep görünür; yönetici hepsini görür; diğerleri engel (iki yön) ve şikayet yoksa.
-- (Ortalama, güven puanı ve MVP hesapları security definer fonksiyonlarda; bu kuraldan etkilenmez.)
drop policy if exists p_ratings_read on public.ratings;
create policy p_ratings_read on public.ratings for select to authenticated
  using (rater_id = auth.uid() or public.icerik_yonetici()
         or (not public.engel_var(auth.uid(), rater_id) and not public.puan_gizli_mi(id)));

-- Profil yorumları: yalnız yorumu dolu satırlar; puanı verenin kimliği yalnız yorumla birlikte döner
create or replace function public.public_reviews(p_user uuid)
returns table (id bigint, score int, comment text, created_at timestamptz,
               rater_id uuid, rater_name text, rater_avatar text, event_title text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then perform public.hata('yetki_yok'); end if;
  return query
    select r.id, r.score, r.comment, r.created_at, r.rater_id, u.full_name, u.avatar_url, e.title
      from public.ratings r
      left join public.users u on u.id = r.rater_id
      left join public.events e on e.id = r.event_id
     where r.rated_id = p_user
       and nullif(btrim(coalesce(r.comment, '')), '') is not null
       and not public.engel_var(auth.uid(), r.rater_id)   -- okuyanla yazan arasında engel
       and not public.engel_var(p_user, r.rater_id)       -- profil sahibi yazanı engelledi (ya da tersi)
       and not public.puan_gizli_mi(r.id)                 -- okuyan bu yorumu şikayet etti
     order by r.created_at desc
     limit 30;
end $$;
revoke all on function public.public_reviews(uuid) from public, anon;
grant execute on function public.public_reviews(uuid) to authenticated;

-- Puanladığım maçlar (istemci rater_id sütununu okumadan)
create or replace function public.my_rated_event_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct r.event_id from public.ratings r where auth.uid() is not null and r.rater_id = auth.uid()
$$;
revoke all on function public.my_rated_event_ids() from public, anon;
grant execute on function public.my_rated_event_ids() to authenticated;

-- Yönetim: puan yorumu şikayetleri önizlemesi (yalnız yönetici)
create or replace function public.admin_puan_sikayetleri()
returns table (report_id bigint, rating_id bigint, created_at timestamptz, reason text, status text,
               score int, comment text, rater_id uuid, rater_name text, rated_id uuid, rated_name text, reporter_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_admin() then perform public.hata('yetki_yok'); end if;
  return query
    select rp.id, rp.rating_id, rp.created_at, rp.reason, rp.status, ra.score, ra.comment,
           ra.rater_id, ur.full_name, ra.rated_id, ud.full_name, us.full_name
      from public.reports rp
      join public.ratings ra on ra.id = rp.rating_id
      left join public.users ur on ur.id = ra.rater_id
      left join public.users ud on ud.id = ra.rated_id
      left join public.users us on us.id = rp.reporter_id
     where rp.rating_id is not null
     order by rp.created_at desc
     limit 300;
end $$;
revoke all on function public.admin_puan_sikayetleri() from public, anon;
grant execute on function public.admin_puan_sikayetleri() to authenticated;

-- Yönetim: şikayet edilen içeriği herkesten kaldır (gönderi arşivlenir, yorum silinir, puan yorumu boşalır;
-- yıldız ve ortalama kalır), şikayet "incelendi" olur
create or replace function public.admin_icerik_kaldir(p_report bigint)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if auth.uid() is null or not public.is_admin() then perform public.hata('yetki_yok'); end if;
  select * into r from public.reports where id = p_report;
  if r is null or (r.post_id is null and r.comment_id is null and r.rating_id is null) then perform public.hata('bulunamadi'); end if;
  if r.post_id is not null then update public.posts set archived = true where id = r.post_id; end if;
  if r.comment_id is not null then delete from public.post_comments where id = r.comment_id; end if;
  if r.rating_id is not null then update public.ratings set comment = null where id = r.rating_id; end if;
  update public.reports set status = 'incelendi' where id = p_report;
end $$;
revoke all on function public.admin_icerik_kaldir(bigint) from public, anon;
grant execute on function public.admin_icerik_kaldir(bigint) to authenticated;
