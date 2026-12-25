-- ============================================================================
-- EKSİK VAR · Katılım kayıtları gizliliği (participants)
-- Kurulu projeler için: SQL Editor → Run. Yeniden çalıştırmak güvenlidir; alan silmez.
-- Sıra: setup.sql → … → odeme-kolay.sql / odeme-guvenli.sql → yoklama-kodu.sql → bu dosya.
--
-- Sorun: p_part_read "using (true)" ve sütun kısıtı yoktu; girişli herkes başkasının bütün
-- maç geçmişini, ödeme durumunu ve dekont yolunu çekebiliyordu
-- (GET /rest/v1/participants?user_id=eq.<başkası>&select=*).
--
-- Yeni kural:
--   · Satır: kendi kaydın · organizatörü olduğun maç · kadrosunda olduğun maç · görevli
--     (hakem/kameraman) olduğun maç. Yabancı boş dizi alır.
--   · Sütun: ödeme alanları (payment_status, payment_claimed_at, payment_proof_url) tablodan
--     okunamaz; yalnız v_event_payments üzerinden, o da yalnız organizatöre ve kişinin
--     kendi satırına açıktır. Aynı maçtaki diğer oyuncu başkasının ödemesini/dekontunu görmez.
--   · Herkese açık sayılar (mevki doluluğu) v_event_position_fill ile, kişi bilgisi olmadan.
-- ============================================================================

-- ödeme göçleri uygulanmamış projede görünüm kurulabilsin (odeme-kolay.sql ile aynı satır)
alter table public.participants add column if not exists payment_proof_url text;

-- 1) Görebilir mi? (SECURITY DEFINER: participants politikasının içinden participants'ı
--    RLS'e takılmadan okur, döngüye girmez). Görevli sütunları gorev-arayan.sql'den gelir;
--    o göç yoksa to_jsonb ile hata vermeden "görevli değil" sayılır.
create or replace function public.katilim_gorur(p_event uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and (
       exists (select 1 from public.participants where event_id = p_event and user_id = p_user)
    or exists (select 1 from public.events e
                where e.id = p_event
                  and (e.organizer_id = p_user
                       or p_user::text in (to_jsonb(e) ->> 'hakem_id', to_jsonb(e) ->> 'medya_id')))
  )
$$;
revoke execute on function public.katilim_gorur(uuid, uuid) from public, anon;
grant execute on function public.katilim_gorur(uuid, uuid) to authenticated;

-- 2) Satır kuralı
drop policy if exists p_part_read on public.participants;
create policy p_part_read on public.participants for select to authenticated
  using (user_id = auth.uid() or public.katilim_gorur(event_id, auth.uid()));

-- 3) Sütun izinleri: ödeme alanları dışındaki her sütun okunur (sonradan eklenen sütunlar da
--    bu dosya yeniden çalıştırılınca kapsanır). anon zaten hiçbir şey okuyamaz.
revoke select on public.participants from anon, authenticated;
do $$
declare v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'participants'
     and column_name not in ('payment_status', 'payment_claimed_at', 'payment_proof_url');
  execute format('grant select (%s) on public.participants to authenticated', v_cols);
end $$;

-- 4) Ödeme görünümü: yalnız organizatör (bütün kadro) ve kişinin kendisi (kendi satırı).
--    Sütun izni kaldırıldığı için görünüm sahibinin yetkisiyle çalışır (security_invoker
--    kapalı); satır süzgeci görünümün içinde, auth.uid() ile yapılır.
drop view if exists public.v_event_payments;
create view public.v_event_payments as
  select p.event_id, p.user_id, u.full_name, u.avatar_url,
         e.price_per_person as amount, p.payment_status as status,
         p.payment_proof_url as proof_url, p.payment_claimed_at as claimed_at
    from public.participants p
    join public.events e on e.id = p.event_id
    join public.users u on u.id = p.user_id
   where e.price_per_person > 0
     and auth.uid() is not null
     and (p.user_id = auth.uid() or e.organizer_id = auth.uid());
revoke all on public.v_event_payments from public, anon;
grant select on public.v_event_payments to authenticated;

-- 5) Mevki doluluğu herkese açık bir sayı: satır kuralı daraldığı için görünüm sahibinin
--    yetkisiyle sayar (kişi, ödeme, yoklama bilgisi içermez). Keşfet/ilan kartı aynı kalır.
drop view if exists public.v_event_position_fill;
create view public.v_event_position_fill as
  select event_id, position, count(*)::int as filled
    from public.participants where position is not null group by event_id, position;
revoke all on public.v_event_position_fill from public, anon;
grant select on public.v_event_position_fill to authenticated;

-- Bitti. Doğrulama (rastgele hesapla): GET /rest/v1/participants?user_id=eq.<başkası> → []
