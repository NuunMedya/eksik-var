-- EKSİK VAR — Puan yorumu korumasının 2. AŞAMASI: kim kime kaç yıldız verdi başkasına görünmesin
-- (bir kez, Supabase SQL Editor → Run; puan-yorum-koruma.sql'den SONRA; yeniden çalıştırılabilir, alan silmez).
--
-- ⚠ YAYIN SIRASI: Bu dosyayı ancak profil yorumlarını public_reviews() ile, puanladığım maçları my_rated_event_ids()
--   ile okuyan istemci (EAS Update) kullanıcılara ulaştıktan SONRA çalıştırın. Eski istemci ratings'ten
--   rater_id / comment okuduğu için bu dosyadan sonra eski istemcide profil yorumları boş görünür.
--   Bu yüzden KURULUM_SIRASI.txt'te henüz YOK; çalıştırdıktan sonra listenin sonuna ekleyin
--   (setup.sql yeniden çalışırsa ratings'e tam SELECT verir; o durumda bu dosya da yeniden çalıştırılmalı).
--
-- Yaptığı: authenticated rolü ratings'ten yalnız (id, event_id, rated_id, score, created_at) okuyabilir.
--   rater_id ve comment yalnız security definer fonksiyonlardan gelir: public_reviews (yorum adla), my_rated_event_ids.
--   Yeni puan ekleme (insert) etkilenmez; ortalama/güven/MVP hesapları security definer olduğu için etkilenmez.
set search_path = public;

do $on$
begin
  if to_regprocedure('public.public_reviews(uuid)') is null or to_regprocedure('public.my_rated_event_ids()') is null then
    raise exception 'Önce puan-yorum-koruma.sql çalıştırın (public_reviews ve my_rated_event_ids gerekir)';
  end if;
end $on$;

revoke select on public.ratings from authenticated;
grant select (id, event_id, rated_id, score, created_at) on public.ratings to authenticated;
