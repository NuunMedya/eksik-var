-- EKSİK VAR — Keşfet içerik şikayeti ve iki yönlü engel süzgeci (bir kez, Supabase SQL Editor → Run;
-- yeniden çalıştırılabilir, alan silmez). Apple App Review 1.2 (kullanıcı içeriği) için.
-- Sorun:
--   · Gönderi ve yorumlar şikayet edilemiyordu: reports tablosunda içerik sütunu yok.
--   · Engellenen kişinin Keşfet gönderileri ve yorumları görünmeye devam ediyordu (süzgeç yalnız maç akışında).
-- Çözüm:
--   · reports.post_id / reports.comment_id (boş olabilir, içerik silinince boşalır).
--   · report_check tetikleyicisi: içerik şikayetinde şikayet edilen kişi içeriğin sahibinden alınır (istemci
--     başkasını yazamaz), aynı içerik bir kez şikayet edilir; kişi şikayetindeki "aynı kişiye günde 1" ve
--     herkes için "günde 10" sınırı aynen sürer (içerik şikayetleri kişi sınırına takılmaz, toplam sınıra sayılır).
--   · posts / post_comments okuma kuralı: iki yönlü engel varsa ya da okuyan o içeriği şikayet ettiyse görünmez.
--     Gizleme yalnız şikayet eden içindir; içeriği herkesten kaldırmak yöneticinin kararıdır.
--   · Yönetim paneli: admin_icerik_sikayetleri() içerik önizlemesi, admin_icerik_kaldir(rapor) kaldırma.
set search_path = public;

alter table public.reports add column if not exists post_id    uuid references public.posts(id)         on delete set null;
alter table public.reports add column if not exists comment_id uuid references public.post_comments(id) on delete set null;
create index if not exists ix_reports_post    on public.reports (reporter_id, post_id)    where post_id is not null;
create index if not exists ix_reports_comment on public.reports (reporter_id, comment_id) where comment_id is not null;

-- Şikayet kuralları (önceki sürümün sınırlarını korur)
create or replace function public.trg_report_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare sahip uuid;
begin
  if new.post_id is not null and new.comment_id is not null then perform public.hata('gecersiz'); end if;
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
  elsif exists (select 1 from public.reports where reporter_id = new.reporter_id
                 and reported_user_id = new.reported_user_id and post_id is null and comment_id is null
                 and created_at > now() - interval '1 day') then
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

-- Okuyan bu içeriği şikayet etti mi (reports istemciden okunamaz; bu yüzden security definer)
create or replace function public.icerik_gizli_mi(p_post uuid, p_comment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.reports r
     where r.reporter_id = auth.uid()
       and ((p_post is not null and r.post_id = p_post) or (p_comment is not null and r.comment_id = p_comment)))
$$;
revoke all on function public.icerik_gizli_mi(uuid, uuid) from public, anon;
grant execute on function public.icerik_gizli_mi(uuid, uuid) to authenticated;

-- Yönetici mi (is_admin() canlı projede yönetici şemasından gelir; yoksa false — kural kurulumu kırılmaz)
create or replace function public.icerik_yonetici() returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or to_regprocedure('public.is_admin()') is null then return false; end if;
  return public.is_admin();
end $$;
revoke all on function public.icerik_yonetici() from public, anon;
grant execute on function public.icerik_yonetici() to authenticated;

-- Keşfet okuma: kendi içeriğin hep görünür (arşivdekiler dahil); yönetici hepsini görür (panel);
-- başkasınınki yalnız arşivde değilse (yönetici kaldırması profilde de geçerli), engel (iki yön) ve şikayet yoksa
drop policy if exists p_posts_read on public.posts;
create policy p_posts_read on public.posts for select to authenticated
  using (user_id = auth.uid() or public.icerik_yonetici()
         or (not archived and not public.engel_var(auth.uid(), user_id) and not public.icerik_gizli_mi(id, null)));
drop policy if exists p_pc_read on public.post_comments;
create policy p_pc_read on public.post_comments for select to authenticated
  using (user_id = auth.uid()
         or (not public.engel_var(auth.uid(), user_id) and not public.icerik_gizli_mi(null, id)));

-- Yönetim: içerik şikayetleri önizlemesi (yalnız yönetici; is_admin() canlı projede yönetici şemasından gelir)
create or replace function public.admin_icerik_sikayetleri()
returns table (report_id bigint, post_id uuid, comment_id uuid, caption text, image_url text, video_url text,
               archived boolean, comment_body text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_admin() then perform public.hata('yetki_yok'); end if;
  return query
    select r.id, r.post_id, r.comment_id,
           coalesce(p.caption, cp.caption), coalesce(p.image_url, cp.image_url), coalesce(p.video_url, cp.video_url),
           coalesce(p.archived, cp.archived), c.body
      from public.reports r
      left join public.posts p on p.id = r.post_id
      left join public.post_comments c on c.id = r.comment_id
      left join public.posts cp on cp.id = c.post_id
     where r.post_id is not null or r.comment_id is not null
     order by r.created_at desc
     limit 300;
end $$;

-- Yönetim: şikayet edilen içeriği herkesten kaldır (gönderi arşivlenir, yorum silinir), şikayet "incelendi" olur
create or replace function public.admin_icerik_kaldir(p_report bigint)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if auth.uid() is null or not public.is_admin() then perform public.hata('yetki_yok'); end if;
  select * into r from public.reports where id = p_report;
  if r is null or (r.post_id is null and r.comment_id is null) then perform public.hata('bulunamadi'); end if;
  if r.post_id is not null then update public.posts set archived = true where id = r.post_id; end if;
  if r.comment_id is not null then delete from public.post_comments where id = r.comment_id; end if;
  update public.reports set status = 'incelendi' where id = p_report;
end $$;
revoke all on function public.admin_icerik_sikayetleri() from public, anon;
revoke all on function public.admin_icerik_kaldir(bigint) from public, anon;
grant execute on function public.admin_icerik_sikayetleri() to authenticated;
grant execute on function public.admin_icerik_kaldir(bigint) to authenticated;
