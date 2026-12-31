-- EKSİK VAR — "Hesabımı sil" gerçekten silsin (Supabase SQL Editor → Run; yeniden çalıştırılabilir, geriye uyumlu, alan silmez)
--
-- Sorun:
--   delete_own_account() yalnız public.users satırını 'kapali / Ayrılan üye' yapıyordu. auth.users (telefon + giriş
--   kimliği), Keşfet gönderileri, yorumlar, mesajlar, puan yorumları ve kovadaki dosyalar duruyordu. Aynı numarayla
--   dönen kişi eski 'kapali' profile düşüyor, hiçbir şey yapamıyordu; hesap-silme.html ise bunların silindiğini söylüyordu.
--
-- Çözüm (bu dosya + supabase/functions/delete-account):
--   1) public._hesap_icerik_sil(uid): gönderiler, gönderi yorumları ve beğenileri, mesajlar ve tepkileri, bildirimler
--      silinir; verilen puanların yorum metni boşaltılır (puanın kendisi rakibin ortalaması için kalır).
--      Yalnız iç kullanım + service_role (temizlik betiği): anon/authenticated EXECUTE yok.
--   2) delete_own_account() bunu da çağırır (imza ve dönüş aynı; iptal/bildirim davranışı iptal-bildirim.sql ile aynı).
--   3) public.users → auth.users FK'si (on delete cascade) kaldırılır, yerine tetikleyici: auth kullanıcısı silinince
--      'kapali' OLMAYAN profil eskisi gibi silinir; 'kapali' (anonim 'Ayrılan üye') profil kalır. Böylece Edge Function
--      auth kullanıcısını silebilir, ama rakiplerin geçmiş maç/skor/puan kayıtları cascade ile kaybolmaz.
--      Aynı numarayla yeniden kayıt yeni bir auth kimliği → yeni, aktif profil (handle_new_user) demektir.
--   4) lig_ilanlari.created_by → auth.users FK'si 'on delete set null' olur (yoksa auth silmesini engellerdi).
--   5) e2e_hesap_sil(): test hesabının profilini de açıkça siler (eskiden FK cascade'i siliyordu).
--   6) Daha önce 'kapali' yapılmış hesapların içerikleri bir kez temizlenir; kaç hesabın auth kaydı ve kova dosyası
--      kaldığı NOTICE olarak yazılır. Onları supabase/hesap-temizlik.mjs (service_role, yerelden) siler.
--
-- Uygulamadan sonra kontrol:
--   select count(*) from public.users u join auth.users a on a.id = u.id where u.status = 'kapali';
--   (temizlik betiğinden sonra 0 olmalı)
set search_path = public;

-- 1) İçerik silme yardımcısı --------------------------------------------------
create or replace function public._hesap_icerik_sil(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n_post int; n_yorum int; n_mesaj int; n_puan int;
begin
  if p_uid is null then return '{}'::jsonb; end if;
  delete from public.post_comments where user_id = p_uid;  get diagnostics n_yorum = row_count;
  delete from public.post_likes    where user_id = p_uid;
  delete from public.posts         where user_id = p_uid;  get diagnostics n_post = row_count;  -- başkalarının yorum/beğenisi cascade
  delete from public.message_reactions where user_id = p_uid;
  delete from public.messages where sender_id = p_uid and type <> 'sistem';  get diagnostics n_mesaj = row_count;
  update public.ratings set comment = null where rater_id = p_uid and comment is not null;  get diagnostics n_puan = row_count;
  delete from public.notifications where user_id = p_uid;
  return jsonb_build_object('gonderi', n_post, 'yorum', n_yorum, 'mesaj', n_mesaj, 'puan_yorumu', n_puan);
end $$;
revoke execute on function public._hesap_icerik_sil(uuid) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public._hesap_icerik_sil(uuid) to service_role;
  end if;
end $$;

-- 2) delete_own_account: iptal + haber (iptal-bildirim.sql) + içerik silme ----
create or replace function public.delete_own_account()
returns void language plpgsql security definer set search_path = public as $$
declare v uuid := auth.uid(); r record;
begin
  if v is null then perform public.hata('yetki_yok'); end if;
  -- İptal edilen her ilan için kadro, bekleyen başvuranlar ve yedekler haberdar edilir (ad tutulmaz: 'Organizatör')
  for r in update public.events set status = 'iptal', cancelled_reason = 'Organizatör hesabını kapattı'
            where organizer_id = v and status in ('acik','doldu') and event_date > now()
           returning id, title
  loop
    perform public._iptal_bildir(r.id, 'Organizatör hesabını kapattı',
                                 'Organizatör hesabını kapattı — ' || r.title || ' iptal');
  end loop;
  delete from public.participants where user_id = v
    and event_id in (select id from public.events where event_date > now());
  delete from public.payment_details where user_id = v;
  delete from public.waitlist where user_id = v;
  perform public._hesap_icerik_sil(v);                 -- gönderi, yorum, mesaj, puan yorumu, bildirim
  update public.users set status = 'kapali', full_name = 'Ayrılan üye', bio = null, avatar_url = null,
    push_token = null, team_name = null, positions = '[]'::jsonb,
    username = 'ayrilan_' || left(replace(v::text, '-', ''), 8)
  where id = v;
end $$;
revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

-- 3) public.users ↔ auth.users: cascade yerine tetikleyici --------------------
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.users'::regclass and confrelid = 'auth.users'::regclass and contype = 'f'
  loop
    execute format('alter table public.users drop constraint %I', c);
  end loop;
end $$;

create or replace function public._auth_kullanici_silindi() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Eski davranış (cascade) aktif/askıdaki hesaplar için aynen sürer; 'kapali' anonim profil geçmiş kayıtlar için kalır
  -- E2E test numaraları (+90 555 09xxxxx, e2e-izole.sql) iz bırakmaz: anonim profil de silinir
  delete from public.users where id = old.id
     and (status is distinct from 'kapali' or coalesce(old.phone, '') like '9055509%' or coalesce(old.phone, '') like '+9055509%');
  return old;
end $$;
revoke execute on function public._auth_kullanici_silindi() from public, anon, authenticated;
drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function public._auth_kullanici_silindi();

-- 4) Lig ilanı oluşturanı auth silmesini engellemesin -------------------------
do $$
declare c text;
begin
  if to_regclass('public.lig_ilanlari') is null then return; end if;
  for c in select conname from pg_constraint
            where conrelid = 'public.lig_ilanlari'::regclass and confrelid = 'auth.users'::regclass and contype = 'f'
              and confdeltype <> 'n'
  loop
    execute format('alter table public.lig_ilanlari drop constraint %I', c);
    execute 'alter table public.lig_ilanlari add constraint lig_ilanlari_created_by_fkey
             foreign key (created_by) references auth.users(id) on delete set null';
  end loop;
end $$;

-- 5) Test hesabı silme: profil artık auth ile cascade gitmez, açıkça silinir --
create or replace function public.e2e_hesap_sil() returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tel text;
begin
  if me is null then return false; end if;
  select phone into tel from auth.users where id = me;
  if tel is null or not (tel like '9055509%' or tel like '+9055509%') then return false; end if;
  delete from public.notifications where data->>'eventId' in (select id::text from public.events where organizer_id = me);
  delete from public.events where organizer_id = me;
  delete from public.users where id = me;
  delete from auth.users where id = me;
  return true;
end $$;
revoke execute on function public.e2e_hesap_sil() from public, anon;
grant execute on function public.e2e_hesap_sil() to authenticated;

-- 6) Daha önce kapatılmış hesaplar: içerik bir kez temizlenir, kalan iş raporlanır
do $$
declare u record; n int := 0; kalan int;
begin
  for u in select id from public.users where status = 'kapali' loop
    perform public._hesap_icerik_sil(u.id); n := n + 1;
  end loop;
  select count(*) into kalan from public.users p join auth.users a on a.id = p.id where p.status = 'kapali';
  raise notice 'hesap-silme-gercek: % kapalı hesabın içeriği temizlendi; % hesabın auth kaydı duruyor → supabase/hesap-temizlik.mjs', n, kalan;
end $$;
