-- EKSİK VAR — chat kovasını gizliye çevir (bir kez, Supabase SQL Editor → Run; yeniden çalıştırmak güvenlidir)
--
-- Sorun: sohbet fotoğrafları, sesli mesajlar ve banka dekontları herkese açık 'chat' kovasındaydı ve
-- okuma kuralı girişsiz (anon) isteği de kapsıyordu. Anon anahtarı olan herkes listeleyip indirebiliyordu.
-- Çözüm: kova gizli; bir dosyayı yalnız
--   · yükleyen kişi,
--   · dosyanın gönderildiği sohbetin üyeleri,
--   · dekontsa yalnız o maçın organizatörü
-- okuyabilir. Uygulama dosyayı createSignedUrl ile 1 saatlik imzalı bağlantıyla açar.
--
-- SIRA: Bu dosyayı, uygulamanın imzalı bağlantı kullanan sürümü (EAS Update) yayınlanmadan HEMEN önce çalıştırın.
-- Eski mesajlar silinmez/değişmez: herkese açık adreslerden dosya yolu çıkarılıp yeni dosya_yolu alanına yazılır.
set search_path = public;

-- 1) Mesajın eklediği dosyanın kova içindeki yolu (foto: image_url, ses: "🎙VOICE|<adres ya da yol>|sn")
alter table public.messages add column if not exists dosya_yolu text;
create index if not exists idx_msg_dosya on public.messages (dosya_yolu) where dosya_yolu is not null;
alter table public.participants add column if not exists payment_proof_url text;   -- odeme-kolay.sql uygulanmamışsa

-- Herkese açık / imzalı adresten ya da çıplak yoldan chat kovasındaki yolu çıkarır; başka bir adresse null
create or replace function public.chat_yolu(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when p is null or btrim(p) = '' then null
    when p ~ '/storage/v1/object/(public|sign|authenticated)/chat/' then
      nullif(split_part(split_part(regexp_replace(p, '^.*/storage/v1/object/(public|sign|authenticated)/chat/', ''), '?', 1), '#', 1), '')
    when p ~* '^[a-z][a-z0-9+.-]*:' then null                     -- başka bir adres (http, file, data…)
    else nullif(regexp_replace(split_part(p, '?', 1), '^/+', ''), '')
  end
$$;

-- Mesajın dosya yolu — yalnız gönderenin kendi klasöründeyse (başkasının dosyasını "paylaşarak" erişim açılamaz)
create or replace function public.mesaj_dosya_yolu(p_image text, p_content text, p_sender uuid) returns text
language sql immutable set search_path = public as $$
  select case when y is not null and p_sender is not null
                   and split_part(y, '/', 1) = p_sender::text and position('..' in y) = 0
              then y end
    from (select coalesce(public.chat_yolu(p_image),
                          case when p_content ~ '^.{0,6}VOICE\|'
                               then public.chat_yolu(split_part(substring(p_content from 'VOICE\|(.*)$'), '|', 1)) end) as y) s
$$;

create or replace function public.trg_message_dosya() returns trigger
language plpgsql set search_path = public as $$
begin
  new.dosya_yolu := public.mesaj_dosya_yolu(new.image_url, new.content, new.sender_id);   -- istemci değeri yok sayılır
  return new;
end $$;
drop trigger if exists message_dosya on public.messages;
create trigger message_dosya before insert or update on public.messages
  for each row execute function public.trg_message_dosya();

-- 2) Geçiş: mevcut foto/ses mesajlarının yolunu doldur (tetikleyici aynı hesabı yapar)
update public.messages
   set dosya_yolu = public.mesaj_dosya_yolu(image_url, content, sender_id)
 where dosya_yolu is null and (image_url is not null or content like '%VOICE|%');

-- 3) Okuma yetkisi: sahibi · sohbet üyesi · (dekontsa) maçın organizatörü
create or replace function public.chat_dosyasi_okunur(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_name is not null and (
       split_part(p_name, '/', 1) = auth.uid()::text
    or exists (select 1 from public.messages m
                where m.dosya_yolu = p_name and public.uyesi_mi(m.conversation_id, auth.uid()))
    or exists (select 1 from public.participants p
                 join public.events e on e.id = p.event_id
                where p.user_id::text = split_part(p_name, '/', 1)
                  and e.organizer_id = auth.uid()
                  and public.chat_yolu(p.payment_proof_url) = p_name)
  )
$$;
revoke execute on function public.chat_dosyasi_okunur(text) from public, anon;
grant execute on function public.chat_dosyasi_okunur(text) to authenticated;

-- 4) Kova gizli + kurallar (storage şeması yoksa — yerel test dışı ortam — sessizce atlanır)
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public) values ('chat', 'chat', false) on conflict (id) do nothing;
    update storage.buckets set public = false where id = 'chat';
    -- genel okuma kuralından chat çıkarıldı (setup.sql ile aynı)
    execute 'drop policy if exists p_storage_read on storage.objects';
    execute $p$create policy p_storage_read on storage.objects for select using (bucket_id in ('avatars','sponsors','posts'))$p$;
    execute 'drop policy if exists p_storage_chat_read on storage.objects';
    execute $p$create policy p_storage_chat_read on storage.objects for select to authenticated
      using (bucket_id = 'chat' and public.chat_dosyasi_okunur(name))$p$;
  end if;
end $$;

-- 5) Aynı temadan: security definer fonksiyonlar girişsiz (anon) çağrılamasın
revoke execute on function public.payment_stats(uuid) from public, anon;
grant  execute on function public.payment_stats(uuid) to authenticated;      -- profildeki ödeme karnesi
revoke execute on function public.finalize_due_mvps() from public, anon;     -- pg_cron sahibi olarak çalışır
do $$
begin
  if to_regprocedure('public.guven_hesapla(uuid)') is not null then          -- guven-vitrini.sql uygulandıysa
    execute 'revoke execute on function public.guven_hesapla(uuid) from public, anon';
  end if;
end $$;

-- Bitti. Kontrol: anon anahtarla storage.from('chat').list() boş, eski public adres 400 dönmeli.
