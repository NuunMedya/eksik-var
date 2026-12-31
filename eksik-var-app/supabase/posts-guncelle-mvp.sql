-- ============================================================================
-- EKSİK VAR · Keşfet gönderisi düzenle/arşivle + MVP oyu kadro içi — Supabase SQL Editor → Run
-- Yeniden çalıştırılabilir, geriye uyumlu, alan silmez. Sıra: KURULUM_SIRASI.txt'nin sonu
-- (icerik-sikayet.sql'den ve mac-gunu.sql'den SONRA).
--
-- Sorun (ofis: uygulama-20261231-0744-3):
--   A) posts için UPDATE kuralı yoktu (yalnız read/insert/delete), ama caption/archived sütunlarına UPDATE izni
--      vardı. RLS satırı süzünce PostgREST hata dönmüyor → 'Düzenle' ve 'Arşivle' hiçbir satırı değiştirmeden
--      'Kaydedildi ✓' / 'Arşivlendi 🗄' gösteriyordu; gönderi Keşfet'te herkese açık kalıyordu.
--   B) trg_mvp_check yalnız oy VERENİN kadroda olduğuna bakıyordu; oy ALAN için denetim yoktu → maçta olmayan
--      bir arkadaşa / ikinci hesaba MVP, mvp_count ve 'MVP seçildin 🏆' bildirimi kazandırılabiliyordu.
--
-- Çözüm:
--   1) p_posts_update: yalnız sahibi, yalnız kendi gönderisini (using + with check). Sütun izni değişmez
--      (caption, archived).
--   2) trg_posts_guncelle: istemciden arşivden çıkarma (archived true → false) yasak (yönetici hariç); yönetici
--      kaldırması (admin_icerik_kaldir → archived = true) sahibi tarafından geri alınamaz. SQL Editor serbest.
--   3) trg_mvp_check: oy alan da kadroda (ya da organizatör) olmalı ve yoklamada 'gelmedi' olmamalı → 'yetki_yok'.
--      setup.sql aynı tanımla güncellendi; setup.sql yeniden çalıştırılsa da bu yama ezilmez.
--   4) Tek seferlik veri düzeltmesi (yeniden çalıştırılabilir; ikinci koşuda 0 satır):
--      · kadro dışına verilmiş mvp_votes satırları silinir;
--      · MVP'si kesinleşmiş ama kazananı kadro dışı olan maçlarda o kişinin mvp_count'u 1 düşer, kazanan geçerli
--        oylardan yeniden seçilir (yoksa boş kalır). Yeni kazanana yeni bildirim GÖNDERİLMEZ.
--      Sonuç NOTICE olarak yazılır ("MVP düzeltmesi: …").
--
-- ÖNCE SAY (salt okuma; çalıştırmadan önce bir kez bakın — etkilenecek oy ve kullanıcı sayısı):
--   select count(*) as kadro_disi_oy,
--          count(distinct v.voted_id) as etkilenen_kisi,
--          count(*) filter (where e.mvp_finalized_at is not null and e.mvp_user_id = v.voted_id) as kesinlesmis_yanlis_mvp
--     from public.mvp_votes v join public.events e on e.id = v.event_id
--    where not (public.katilimci_mi(v.event_id, v.voted_id) or e.organizer_id = v.voted_id);
-- ============================================================================
set search_path = public;

do $$ begin
  if to_regclass('public.posts') is null or to_regclass('public.mvp_votes') is null
     or to_regprocedure('public.katilimci_mi(uuid,uuid)') is null then
    raise exception 'Önce setup.sql çalıştırın (posts / mvp_votes / katilimci_mi() yok)';
  end if;
  if to_regprocedure('public.icerik_yonetici()') is null then
    raise exception 'Önce icerik-sikayet.sql çalıştırın (icerik_yonetici() yok)';
  end if;
end $$;

-- 1) Gönderi güncelleme kuralı ------------------------------------------------------------------------------
drop policy if exists p_posts_update on public.posts;
create policy p_posts_update on public.posts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant update (caption, archived) on public.posts to authenticated;

-- 2) Arşivden çıkarma yalnız yönetici (yönetici kaldırması sahibince geri alınamaz) ---------------------------
create or replace function public.trg_posts_guncelle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- istemci (auth.uid() dolu) yalnız yöneticiyse çıkarabilir; SQL Editor / service_role (auth.uid() boş) serbest
  if old.archived and not new.archived and auth.uid() is not null and not public.icerik_yonetici() then
    perform public.hata('yetki_yok');
  end if;
  return new;
end $$;
drop trigger if exists trg_posts_guncelle on public.posts;
create trigger trg_posts_guncelle before update on public.posts
  for each row execute function public.trg_posts_guncelle();

-- 3) MVP oyu: tamamlanan maçta, katılan katılana (oy alan da kadroda; 'gelmedi' olana oy yok) ----------------
create or replace function public.trg_mvp_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  select * into e from public.events where id = new.event_id;
  if e is null or e.status <> 'tamamlandi' then perform public.hata('mac_tamamlanmadi'); end if;
  if e.mvp_finalized_at is not null then perform public.hata('oylama_kapandi'); end if;
  if not (public.katilimci_mi(new.event_id, new.voter_id) or e.organizer_id = new.voter_id) then perform public.hata('yetki_yok'); end if;
  if new.voted_id = new.voter_id then return new; end if;   -- kendine oy: tablo kısıtı (check_violation) reddeder
  if not (public.katilimci_mi(new.event_id, new.voted_id) or e.organizer_id = new.voted_id) then perform public.hata('yetki_yok'); end if;
  if exists (select 1 from public.participants p
              where p.event_id = new.event_id and p.user_id = new.voted_id and p.attendance = 'gelmedi') then
    perform public.hata('yetki_yok');
  end if;
  return new;
end $$;
drop trigger if exists mvp_check on public.mvp_votes;
create trigger mvp_check before insert on public.mvp_votes
  for each row execute function public.trg_mvp_check();

-- 4) Tek seferlik veri düzeltmesi ------------------------------------------------------------------------------
do $$
declare n_oy int := 0; n_mac int := 0; r record; w uuid;
begin
  delete from public.mvp_votes v using public.events e
   where e.id = v.event_id
     and not (public.katilimci_mi(v.event_id, v.voted_id) or e.organizer_id = v.voted_id);
  get diagnostics n_oy = row_count;

  for r in
    select e.id, e.mvp_user_id from public.events e
     where e.mvp_finalized_at is not null and e.mvp_user_id is not null
       and not (public.katilimci_mi(e.id, e.mvp_user_id) or e.organizer_id = e.mvp_user_id)
     for update
  loop
    update public.users set mvp_count = greatest(mvp_count - 1, 0) where id = r.mvp_user_id;
    select v.voted_id into w from public.mvp_votes v where v.event_id = r.id
     group by v.voted_id order by count(*) desc, min(v.created_at) limit 1;
    update public.events set mvp_user_id = w where id = r.id;
    if w is not null then update public.users set mvp_count = mvp_count + 1 where id = w; end if;
    n_mac := n_mac + 1;
  end loop;

  raise notice 'MVP düzeltmesi: % kadro dışı oy silindi, % maçın kesinleşmiş MVP''si düzeltildi', n_oy, n_mac;
end $$;
