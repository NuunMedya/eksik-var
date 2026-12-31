-- EKSİK VAR — Uçtan uca testleri gerçek kullanıcılardan ayır (bir kez, Supabase SQL Editor → Run; yeniden çalıştırılabilir)
-- Sorun: testler Ankara'da (city_id 6) ilan açıyordu → gerçek kullanıcılar sahte ilanları görüyor, Eksik Alarmı ve
--        hakem/kameraman bildirimleri gerçek kişilere gidebiliyordu; test hesapları "Ayrılan üye" olarak birikiyordu
--        (Aralık 2026'da 879 test hesabı + 577 ilan elle silindi).
-- Çözüm:
--   · Gizli test şehri (id 999). Uygulamanın il listesinde yok, kimse seçemez; web sitesi ve yönetim paneli atlar.
--   · e2e_hesap_sil(): yalnız test numarasıyla (+90 555 09xxxxx) açılmış hesabın kendisini, ilanlarını ve
--     ilanlarına bağlı bildirimleri tamamen siler. Gerçek hesapta çağrılırsa hiçbir şey yapmaz.
set search_path = public;

insert into public.cities (id, name) values (999, 'E2E Test') on conflict (id) do nothing;

create or replace function public.e2e_hesap_sil() returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tel text;
begin
  if me is null then return false; end if;
  select phone into tel from auth.users where id = me;
  if tel is null or not (tel like '9055509%' or tel like '+9055509%') then return false; end if;
  delete from public.notifications where data->>'eventId' in (select id::text from public.events where organizer_id = me);
  delete from public.events where organizer_id = me;
  delete from public.users where id = me;            -- hesap-silme-gercek.sql: profil auth ile cascade gitmez
  delete from auth.users where id = me;
  return true;
end $$;
revoke execute on function public.e2e_hesap_sil() from public, anon;
grant execute on function public.e2e_hesap_sil() to authenticated;
