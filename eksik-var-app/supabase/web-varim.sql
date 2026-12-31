-- EKSİK VAR · Uygulamasız "Varım" — Supabase SQL Editor → Run (yeniden çalıştırılabilir, alan silmez)
-- Sıra: KURULUM_SIRASI.txt'nin sonu. Ön koşul: setup.sql (events, guests, notifications).
--
-- WhatsApp grubuna atılan ilan linkini (eksikvarapp.com/e/<id>) açan kişi, uygulamayı indirmeden adını ve
-- telefonunu yazıp "Varım" der. Organizatör uygulamada "Web'den gelenler" listesinde görür, arar ya da WhatsApp'tan
-- yazar, isterse "Kadroya al" ile misafir olarak ekler. Kişi sonra aynı numarayla uygulamaya kaydolursa
-- kayıt hesabına bağlanır ve ikisine de haber gider.
--
-- Gizlilik: telefon yalnız o maçın organizatörüne görünür (tabloya doğrudan erişim yok, yalnız fonksiyonlar);
-- maçtan 7 gün sonra kayıtlar silinir. Kötüye kullanım: maç başına en çok 30 bekleyen, numara başına günde 5.
set search_path = public;

create table if not exists public.web_varim (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  ad         text not null check (char_length(ad) between 2 and 40),
  tel        text not null check (tel ~ '^\+905[0-9]{9}$'),
  mevki      text check (mevki is null or char_length(mevki) <= 20),
  durum      text not null default 'bekliyor' check (durum in ('bekliyor', 'alindi', 'reddedildi')),
  user_id    uuid references public.users(id) on delete set null,
  guest_id   uuid references public.guests(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (event_id, tel)
);
create index if not exists idx_web_varim_tel on public.web_varim (tel);
alter table public.web_varim enable row level security;
revoke all on public.web_varim from public, anon, authenticated;   -- yalnız aşağıdaki fonksiyonlar

-- "+90 532 123 45 67", "0532…", "532…", "905…" → "+905321234567"; geçersizse null
create or replace function public.tr_cep(p text) returns text
language sql immutable as $$
  select case
    when d ~ '^905[0-9]{9}$' then '+' || d
    when d ~ '^05[0-9]{9}$'  then '+9' || d
    when d ~ '^5[0-9]{9}$'   then '+90' || d
    else null end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x
$$;

-- Herkes (giriş gerekmez): web sayfasındaki "Varım" düğmesi
create or replace function public.web_varim_gonder(p_event uuid, p_ad text, p_tel text, p_mevki text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e record; v_tel text := public.tr_cep(p_tel); v_ad text := left(btrim(regexp_replace(coalesce(p_ad, ''), '\s+', ' ', 'g')), 40);
        v_uid uuid; v_id uuid;
begin
  -- eski kayıtları temizle (maçtan 7 gün sonra)
  delete from public.web_varim w using public.events x where x.id = w.event_id and x.event_date < now() - interval '7 days';
  if char_length(v_ad) < 2 then raise exception 'Adını yaz (en az 2 harf)'; end if;
  if v_tel is null then raise exception 'Telefon numarası geçersiz (ör. 0532 123 45 67)'; end if;
  select * into e from public.events where id = p_event;
  if e is null then raise exception 'İlan bulunamadı'; end if;
  if e.status <> 'acik' or e.event_date < now() or coalesce(e.kind, 'oyuncu') <> 'oyuncu' then raise exception 'Bu ilan artık katılıma açık değil'; end if;
  if exists (select 1 from public.web_varim where event_id = p_event and tel = v_tel) then
    return jsonb_build_object('ok', true, 'durum', 'zaten');
  end if;
  if (select count(*) from public.web_varim where event_id = p_event and durum = 'bekliyor') >= 30 then raise exception 'Bu ilana çok başvuru geldi; organizatörle WhatsApp grubundan iletişime geç'; end if;
  if (select count(*) from public.web_varim where tel = v_tel and created_at > now() - interval '1 day') >= 5 then raise exception 'Bugün çok fazla ilana başvurdun; yarın yeniden dene'; end if;
  -- numara uygulamada kayıtlıysa bağla (auth telefonu "+" ile ya da onsuz saklanabilir)
  select u.id into v_uid from auth.users a join public.users u on u.id = a.id
   where regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g') = substr(v_tel, 2) and u.status = 'aktif' limit 1;
  if v_uid = e.organizer_id then raise exception 'Kendi ilanına başvuramazsın'; end if;
  insert into public.web_varim (event_id, ad, tel, mevki, user_id)
  values (p_event, v_ad, v_tel, nullif(left(btrim(coalesce(p_mevki, '')), 20), ''), v_uid) returning id into v_id;
  insert into public.notifications (user_id, type, title, body, data)
  values (e.organizer_id, 'web_varim', '🙋 Web''den katılmak isteyen var',
          v_ad || coalesce(' · ' || nullif(btrim(coalesce(p_mevki, '')), ''), '') || ' · ' || left(e.title, 40) || ' · ara ya da kadroya al',
          jsonb_build_object('eventId', p_event, 'webVarim', v_id));
  return jsonb_build_object('ok', true, 'durum', 'gonderildi', 'uygulamada', v_uid is not null);
end $$;
revoke execute on function public.web_varim_gonder(uuid, text, text, text) from public;
grant execute on function public.web_varim_gonder(uuid, text, text, text) to anon, authenticated;

-- Organizatör: maçın web başvuruları (telefon dahil)
create or replace function public.web_varim_listesi(p_event uuid)
returns table (id uuid, ad text, tel text, mevki text, durum text, uygulamada boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select w.id, w.ad, w.tel, w.mevki, w.durum, w.user_id is not null, w.created_at
    from public.web_varim w join public.events e on e.id = w.event_id
   where w.event_id = p_event and e.organizer_id = auth.uid()
   order by (w.durum = 'bekliyor') desc, w.created_at
$$;
revoke execute on function public.web_varim_listesi(uuid) from public, anon;
grant execute on function public.web_varim_listesi(uuid) to authenticated;

-- Organizatör: "al" → misafir olarak kadroya ekle; "reddet" → listede reddedildi
create or replace function public.web_varim_karar(p_id uuid, p_karar text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare w record; e record; v_guest uuid;
begin
  if p_karar not in ('al', 'reddet') then raise exception 'Geçersiz karar'; end if;
  select * into w from public.web_varim where id = p_id for update;
  if w is null then raise exception 'Kayıt bulunamadı'; end if;
  select * into e from public.events where id = w.event_id;
  if e.organizer_id is distinct from auth.uid() then raise exception 'yetki_yok'; end if;
  if p_karar = 'reddet' then
    update public.web_varim set durum = 'reddedildi' where id = p_id;
    return jsonb_build_object('ok', true, 'durum', 'reddedildi');
  end if;
  if w.durum = 'alindi' and w.guest_id is not null then return jsonb_build_object('ok', true, 'durum', 'alindi', 'guestId', w.guest_id); end if;
  insert into public.guests (owner_id, event_id, name, position)
  values (e.organizer_id, e.id, left(w.ad, 40), w.mevki) returning id into v_guest;
  update public.web_varim set durum = 'alindi', guest_id = v_guest where id = p_id;
  if w.user_id is not null then
    insert into public.notifications (user_id, type, title, body, data)
    values (w.user_id, 'web_varim_alindi', '✅ Kadroya alındın', left(e.title, 40) || ' · organizatör web''den verdiğin "Varım"ı onayladı',
            jsonb_build_object('eventId', e.id));
  end if;
  return jsonb_build_object('ok', true, 'durum', 'alindi', 'guestId', v_guest);
end $$;
revoke execute on function public.web_varim_karar(uuid, text) from public, anon;
grant execute on function public.web_varim_karar(uuid, text) to authenticated;

-- Aynı numarayla uygulamaya kayıt olunca: web kayıtlarını hesaba bağla, iki tarafa haber ver
create or replace function public.trg_web_varim_bagla() returns trigger
language plpgsql security definer set search_path = public as $$
declare w record; v_tel text := public.tr_cep(new.phone);
begin
  if v_tel is null then return new; end if;
  for w in select v.id, v.event_id, v.durum, v.ad, e.title, e.organizer_id
             from public.web_varim v join public.events e on e.id = v.event_id
            where v.tel = v_tel and v.user_id is null and e.event_date > now() loop
    update public.web_varim set user_id = new.id where id = w.id;
    insert into public.notifications (user_id, type, title, body, data) values
      (new.id, 'web_varim_bagli', '⚽ Maçın seni bekliyor',
       left(w.title, 40) || case when w.durum = 'alindi' then ' · kadrodasın, grup sohbetine katılmak için maça başvur' else ' · web''den verdiğin "Varım" organizatörde, maçtan başvurunu tamamla' end,
       jsonb_build_object('eventId', w.event_id)),
      (w.organizer_id, 'web_varim', '📲 ' || w.ad || ' uygulamaya katıldı', left(w.title, 40) || ' · web''den "Varım" demişti; artık uygulamadan da ulaşabilirsin',
       jsonb_build_object('eventId', w.event_id));
  end loop;
  return new;
exception when others then
  return new;   -- kayıt asla bu yüzden durmasın
end $$;
drop trigger if exists web_varim_bagla on auth.users;
create trigger web_varim_bagla after insert on auth.users for each row execute function public.trg_web_varim_bagla();

-- Herkese açık maç sayfası için: bekleyen web başvurusu sayısı (kişi bilgisi yok)
create or replace function public.web_varim_sayisi(p_event uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.web_varim where event_id = p_event and durum <> 'reddedildi'
$$;
revoke execute on function public.web_varim_sayisi(uuid) from public;
grant execute on function public.web_varim_sayisi(uuid) to anon, authenticated;
