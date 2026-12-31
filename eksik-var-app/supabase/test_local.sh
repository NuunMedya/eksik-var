#!/usr/bin/env bash
# Yerel güvenlik testi: temiz veritabanı → auth saplaması → setup → iller → testler (sonda: KURULUM_SIRASI.txt ile tek listeli kurulum)
set -euo pipefail
cd "$(dirname "$0")"
DB=eksikvar_test
run() { su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f '$PWD/$1'"; }
su postgres -c "dropdb --if-exists $DB && createdb $DB"
run test/auth_stub.sql
run setup.sql 2>&1 | grep -v "skipping" || true
# Temiz kurulumda (tek çalıştırma) sonradan eklenen participants sütunları da okunabilmeli
su postgres -c "psql -tA -d $DB -c \"select has_column_privilege('authenticated', 'public.participants', 'checkin_kodlu', 'SELECT') and not has_column_privilege('authenticated', 'public.participants', 'payment_status', 'SELECT')\"" | grep -qx t \
  && echo "✓ temiz kurulum: checkin_kodlu okunur, payment_status okunmaz" || { echo "✗ temiz kurulumda participants sütun izinleri yanlış"; exit 1; }
run setup.sql > /dev/null 2>&1 && echo "✓ setup.sql ikinci kez de sorunsuz (yeniden çalıştırılabilir)"
run seed_iller.sql
for i in 1 2; do run chat-gizli.sql > /dev/null 2>&1 || run chat-gizli.sql; done   # hata olursa ikinci deneme çıktıyı gösterip durdurur
echo "✓ chat-gizli.sql iki kez de sorunsuz (yeniden çalıştırılabilir)"
run test/guvenlik_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
run test/chat_gizli_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Sohbet rol kilidi: eski açık izinli kurulumda sahte yönetici → göç iki kez → temizlik + kilit
DB=$DB bash test/sohbet_rol_kilit.sh
# Ödeme: kolay ödeme → güvenli "ödedim" yaması (iki kez: yeniden çalıştırılabilir olmalı)
run odeme-kolay.sql > /dev/null
run odeme-guvenli.sql > /dev/null 2>&1 && run odeme-guvenli.sql > /dev/null 2>&1 && echo "✓ odeme-guvenli.sql iki kez sorunsuz"
run test/odeme_guvenli_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Yoklama kodu: göç iki kez (yeniden çalıştırılabilir) → testler
run yoklama-kodu.sql > /dev/null 2>&1 && run yoklama-kodu.sql > /dev/null 2>&1 && echo "✓ yoklama-kodu.sql iki kez sorunsuz"
run test/yoklama_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Lig Vitrini: kişi başı günde 1 sayaç (iki kez: yeniden çalıştırılabilir olmalı)
run test/admin_stub.sql > /dev/null
run lig-vitrini.sql > /dev/null 2>&1 || run lig-vitrini.sql
run lig-sayac-tekil.sql > /dev/null 2>&1 && run lig-sayac-tekil.sql > /dev/null 2>&1 && echo "✓ lig-sayac-tekil.sql iki kez sorunsuz" || run lig-sayac-tekil.sql
run test/lig_sayac_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Push belirteci tek sahip (iki kez: yeniden çalıştırılabilir olmalı)
run push-belirteci.sql > /dev/null 2>&1 && run push-belirteci.sql > /dev/null 2>&1 && echo "✓ push-belirteci.sql iki kez sorunsuz"
run test/push_belirteci_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Görev alma koşulu: gorev-arayan → gorev-kosul (iki kez: yeniden çalıştırılabilir olmalı)
run gorev-arayan.sql > /dev/null 2>&1 || run gorev-arayan.sql
run gorev-kosul.sql > /dev/null 2>&1 && run gorev-kosul.sql > /dev/null 2>&1 && echo "✓ gorev-kosul.sql iki kez sorunsuz" || run gorev-kosul.sql
run test/gorev_kosul_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Kurulum sapması: güven/davet/alarm göçleri → onarım göçü (iki kez) → setup.sql YENİDEN → yamalar geri dönmemeli
for f in eksik-alarmi.sql herkese-acik.sql guven-vitrini.sql davet.sql odeme-bolustur.sql koruma-duzelt.sql guven-duzelt.sql; do
  run $f > /dev/null 2>&1 || run $f
done
run kurulum-sapma-onar.sql > /dev/null 2>&1 && run kurulum-sapma-onar.sql > /dev/null 2>&1 && echo "✓ kurulum-sapma-onar.sql iki kez sorunsuz" || run kurulum-sapma-onar.sql
run setup.sql > /dev/null 2>&1 && echo "✓ setup.sql göçlerden SONRA yeniden çalıştı" || run setup.sql
run test/kurulum_sapma_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Kadro kilidi: göç iki kez (yeniden çalıştırılabilir) → setup.sql yeniden (kilit ezilmemeli) → iki oturumlu yarış testi
run kadro-kilit.sql > /dev/null 2>&1 && run kadro-kilit.sql > /dev/null 2>&1 && echo "✓ kadro-kilit.sql iki kez sorunsuz" || run kadro-kilit.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
DB=$DB bash test/kadro_kilit_testi.sh
# İptal haberi: göç iki kez (yeniden çalıştırılabilir) → setup.sql ve eksik-alarmi.sql yeniden (yama ezilmemeli) → testler
run iptal-bildirim.sql > /dev/null 2>&1 && run iptal-bildirim.sql > /dev/null 2>&1 && echo "✓ iptal-bildirim.sql iki kez sorunsuz" || run iptal-bildirim.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run eksik-alarmi.sql > /dev/null 2>&1 || run eksik-alarmi.sql
run test/iptal_bildirim_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Haftalık seri devamı: göç iki kez (yeniden çalıştırılabilir) → setup.sql yeniden (düzeltme ezilmemeli) → seri testleri
run seri-devam.sql > /dev/null 2>&1 && run seri-devam.sql > /dev/null 2>&1 && echo "✓ seri-devam.sql iki kez sorunsuz" || run seri-devam.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run test/seri_devam_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Hızlı katılım: tek onaylı açık başvuru + güvenilir oyunculara oto-onay (iki kez: yeniden çalıştırılabilir olmalı)
run hizli-katilim.sql > /dev/null 2>&1 && run hizli-katilim.sql > /dev/null 2>&1 && echo "✓ hizli-katilim.sql iki kez sorunsuz" || run hizli-katilim.sql
run test/hizli_katilim_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
DB=$DB bash test/hizli_kilit.sh
# Başvuru koruması: istemci status/onay/sunucu alanlarını taklit edemez (iki kez: yeniden çalıştırılabilir olmalı)
run basvuru-koruma.sql > /dev/null 2>&1 && run basvuru-koruma.sql > /dev/null 2>&1 && echo "✓ basvuru-koruma.sql iki kez sorunsuz" || run basvuru-koruma.sql
run test/basvuru_koruma_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Keşfet içerik şikayeti + iki yönlü engel süzgeci (iki kez: yeniden çalıştırılabilir olmalı)
run test/admin_stub.sql > /dev/null
run icerik-sikayet.sql > /dev/null 2>&1 && run icerik-sikayet.sql > /dev/null 2>&1 && echo "✓ icerik-sikayet.sql iki kez sorunsuz" || run icerik-sikayet.sql
run test/icerik_sikayet_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Katılım gizliliği: participants satır + sütun kuralı (iki kez: yeniden çalıştırılabilir olmalı)
run katilim-gizlilik.sql > /dev/null 2>&1 && run katilim-gizlilik.sql > /dev/null 2>&1 && echo "✓ katilim-gizlilik.sql iki kez sorunsuz" || run katilim-gizlilik.sql
run test/katilim_gizlilik_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Teklif koruması: takım daveti yalnız sahibinden, yalnız status güncellenir (iki kez) → setup.sql yeniden (ezilmemeli) → testler
run teklif-koruma.sql > /dev/null 2>&1 && run teklif-koruma.sql > /dev/null 2>&1 && echo "✓ teklif-koruma.sql iki kez sorunsuz" || run teklif-koruma.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run test/teklif_koruma_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Gizlilik sunucuda: yedek listesi + engel/kadro kapsamı (iki kez) → setup.sql yeniden (ezilmemeli) → testler
run gizlilik-sunucu.sql > /dev/null 2>&1 && run gizlilik-sunucu.sql > /dev/null 2>&1 && echo "✓ gizlilik-sunucu.sql iki kez sorunsuz" || run gizlilik-sunucu.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run test/gizlilik_sunucu_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Maç günü durumu + hatırlatma: göç iki kez (yeniden çalıştırılabilir) → setup.sql ve eksik-alarmi.sql yeniden (ezilmemeli) → testler
run mac-gunu.sql > /dev/null 2>&1 && run mac-gunu.sql > /dev/null 2>&1 && echo "✓ mac-gunu.sql iki kez sorunsuz" || run mac-gunu.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run eksik-alarmi.sql > /dev/null 2>&1 || run eksik-alarmi.sql
run alarm-erisim.sql > /dev/null 2>&1 || run alarm-erisim.sql   # alarm eşleşme kuralı (alarm_alicilari) burada
run test/mac_gunu_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Eksik düzenleme: durum yeniden hesabı + artışta tek alarm (iki kez) → setup.sql, eksik-alarmi.sql, mac-gunu.sql yeniden (ezilmemeli) → testler
run eksik-duzenle.sql > /dev/null 2>&1 && run eksik-duzenle.sql > /dev/null 2>&1 && echo "✓ eksik-duzenle.sql iki kez sorunsuz" || run eksik-duzenle.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run eksik-alarmi.sql > /dev/null 2>&1 || run eksik-alarmi.sql
run mac-gunu.sql > /dev/null 2>&1 || run mac-gunu.sql
run test/eksik_duzenle_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Puan yorumu koruması: şikayet + engel süzgeci + public_reviews (iki kez) → testler (2. aşama testin içinde uygulanır)
run puan-yorum-koruma.sql > /dev/null 2>&1 && run puan-yorum-koruma.sql > /dev/null 2>&1 && echo "✓ puan-yorum-koruma.sql iki kez sorunsuz" || run puan-yorum-koruma.sql
run test/puan_yorum_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
run setup.sql > /dev/null 2>&1 || run setup.sql
# Gerçek hesap silme: göç iki kez (yeniden çalıştırılabilir) → setup.sql yeniden (ezilmemeli) → testler
run hesap-silme-gercek.sql > /dev/null 2>&1 && run hesap-silme-gercek.sql > /dev/null 2>&1 && echo "✓ hesap-silme-gercek.sql iki kez sorunsuz" || run hesap-silme-gercek.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run test/hesap_silme_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Uygulamasız "Varım": web başvurusu, organizatör listesi/kararı, kayıtta bağlama (iki kez) → testler
run web-varim.sql > /dev/null 2>&1 && run web-varim.sql > /dev/null 2>&1 && echo "✓ web-varim.sql iki kez sorunsuz" || run web-varim.sql
run test/web_varim_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Keşfet düzenle/arşivle (posts UPDATE kuralı) + MVP oyu kadro içi: göç iki kez → setup.sql yeniden (ezilmemeli) → testler
run posts-guncelle-mvp.sql > /dev/null 2>&1 && run posts-guncelle-mvp.sql > /dev/null 2>&1 && echo "✓ posts-guncelle-mvp.sql iki kez sorunsuz" || run posts-guncelle-mvp.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run test/posts_mvp_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Düzenleme bildirimi: göç iki kez (yeniden çalıştırılabilir) → setup.sql yeniden (ezilmemeli) → testler
run duzenleme-bildirim.sql > /dev/null 2>&1 && run duzenleme-bildirim.sql > /dev/null 2>&1 && echo "✓ duzenleme-bildirim.sql iki kez sorunsuz" || run duzenleme-bildirim.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run test/duzenleme_bildirim_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Yedek listesi terfisi + eksik RPC'ler: göç iki kez → setup.sql ve hizli-katilim.sql yeniden (yedek dalı ezilmemeli) → testler
run yedek-terfi.sql > /dev/null 2>&1 && run yedek-terfi.sql > /dev/null 2>&1 && echo "✓ yedek-terfi.sql iki kez sorunsuz" || run yedek-terfi.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run hizli-katilim.sql > /dev/null 2>&1 || run hizli-katilim.sql
run test/yedek_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
DB=$DB bash test/yedek_kilit.sh
# Eksik Alarmı erişim tahmini: göç iki kez → eski dosyalar (setup/eksik-alarmi/mac-gunu) yeniden (tek kural ezilmemeli) → testler
run alarm-erisim.sql > /dev/null 2>&1 && run alarm-erisim.sql > /dev/null 2>&1 && echo "✓ alarm-erisim.sql iki kez sorunsuz" || run alarm-erisim.sql
for f in setup.sql eksik-alarmi.sql mac-gunu.sql; do run $f > /dev/null 2>&1 || run $f; done
su postgres -c "psql -tA -d $DB -c \"select pg_get_functiondef('public.trg_event_alarm()'::regprocedure) like '%alarm_alicilari%' and pg_get_functiondef('public.eksik_alarm_yay(uuid,uuid)'::regprocedure) like '%alarm_alicilari%'\"" | grep -qx t \
  && echo "✓ eski dosyalar yeniden çalışınca da alarm tek kuralı (alarm_alicilari) kullanıyor" || { echo "✗ eski dosya alarm kuralını ezdi"; exit 1; }
bash test/alarm_erisim_govde.sh
run test/alarm_erisim_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Gizli alanlar: me_hesap() (iki kez) → setup.sql yeniden → testler (2. aşama kullanici-gizli-alanlar-kapat.sql testin içinde uygulanır)
run kullanici-gizli-alanlar.sql > /dev/null 2>&1 && run kullanici-gizli-alanlar.sql > /dev/null 2>&1 && echo "✓ kullanici-gizli-alanlar.sql iki kez sorunsuz" || run kullanici-gizli-alanlar.sql
run setup.sql > /dev/null 2>&1 || run setup.sql
run kurulum-sapma-onar.sql > /dev/null 2>&1 || run kurulum-sapma-onar.sql
run test/gizli_alanlar_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Hafta sonu alarm penceresi + Son çağrı: göç iki kez → setup.sql, eksik-alarmi.sql, mac-gunu.sql, alarm-erisim.sql yeniden (ezilmemeli) → testler
run alarm-hafta-sonu.sql > /dev/null 2>&1 && run alarm-hafta-sonu.sql > /dev/null 2>&1 && echo "✓ alarm-hafta-sonu.sql iki kez sorunsuz" || run alarm-hafta-sonu.sql
for f in setup.sql eksik-alarmi.sql mac-gunu.sql alarm-erisim.sql; do run $f > /dev/null 2>&1 || run $f; done
run test/alarm_hafta_sonu_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
DB=$DB bash test/son_cagri_kilit.sh
# Göç anı: hafta içi penceresini kendisi değiştirmiş kişinin tercihi hafta sonuna geçer, varsayılandaki 08–24 alır
GDB=eksikvar_hs_goc
su postgres -c "dropdb --if-exists $GDB && createdb $GDB"
g() { su postgres -c "psql -q -X -v ON_ERROR_STOP=1 -d $GDB -f '$PWD/$1'" > /dev/null 2>&1 || su postgres -c "psql -q -X -v ON_ERROR_STOP=1 -d $GDB -f '$PWD/$1'"; }
g test/auth_stub.sql; g setup.sql; g seed_iller.sql; g eksik-alarmi.sql; g mac-gunu.sql; g alarm-erisim.sql
su postgres -c "psql -q -X -v ON_ERROR_STOP=1 -d $GDB -c \"insert into auth.users (phone, raw_user_meta_data) values ('+905329980001', '{\\\"full_name\\\":\\\"Ali Özel\\\",\\\"username\\\":\\\"hg_ozel\\\",\\\"city_id\\\":\\\"6\\\"}'), ('+905329980002', '{\\\"full_name\\\":\\\"Berk Varsayılan\\\",\\\"username\\\":\\\"hg_vars\\\",\\\"city_id\\\":\\\"6\\\"}'); update public.users set alarm_saat_bas = 20, alarm_saat_bit = 24 where username = 'hg_ozel';\""
g alarm-hafta-sonu.sql; g alarm-hafta-sonu.sql
[[ "$(su postgres -c "psql -X -tA -d $GDB -c \"select string_agg(username || '=' || alarm_hs_bas || '-' || alarm_hs_bit, ',' order by username) from public.users where username like 'hg_%'\"")" == "hg_ozel=20-24,hg_vars=8-24" ]] \
  && echo "✓ göç anı: 20–24 seçenin hafta sonu da 20–24, varsayılandaki 08–24 (ikinci çalıştırma değiştirmez)" || { echo "✗ göç anı hafta sonu penceresi yanlış"; exit 1; }
su postgres -c "dropdb --if-exists $GDB"
# alarm_pencerede() ve alarm_alicilari() alarm-erisim.sql ile alarm-hafta-sonu.sql'de birebir aynı olmalı
tanim() { awk -v ad="$1" '$0 ~ "^create or replace function public." ad "\\(" {p=1} p {print} p && /^\$\$;/ {exit}' "$2" | md5sum; }
for ad in alarm_pencerede alarm_alicilari; do
  [[ "$(tanim $ad alarm-erisim.sql)" == "$(tanim $ad alarm-hafta-sonu.sql)" && "$(tanim $ad alarm-erisim.sql)" != "$(printf '' | md5sum)" ]] \
    && echo "✓ $ad() alarm-erisim.sql ve alarm-hafta-sonu.sql'de aynı" || { echo "✗ $ad() tanımları farklı"; exit 1; }
done
# Lansman paneli: admin_lansman() (iki kez) → testler
run lansman-paneli.sql > /dev/null 2>&1 && run lansman-paneli.sql > /dev/null 2>&1 && echo "✓ lansman-paneli.sql iki kez sorunsuz" || run lansman-paneli.sql
run test/lansman_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Tamamlama koruması + MVP cron'u: göç iki kez → setup.sql ve seri-devam.sql yeniden (koruma ezilmemeli) → testler
run tamamla-koruma.sql > /dev/null 2>&1 && run tamamla-koruma.sql > /dev/null 2>&1 && echo "✓ tamamla-koruma.sql iki kez sorunsuz" || run tamamla-koruma.sql
for f in setup.sql seri-devam.sql; do run $f > /dev/null 2>&1 || run $f; done
su postgres -c "psql -tA -d $DB -c \"select pg_get_functiondef('public.complete_event(uuid)'::regprocedure) like '%kapali_ilan%' and pg_get_functiondef('public.finalize_due_mvps()'::regprocedure) like '%skip locked%'\"" | grep -qx t \
  && echo "✓ setup.sql / seri-devam.sql yeniden çalışınca da tamamlama koruması duruyor" || { echo "✗ eski dosya tamamlama korumasını ezdi"; exit 1; }
govde() { awk -v ad="$1" '$0 ~ "^create or replace function public." ad "\\(" {p=1} p {print} p && /^end \$\$;/ {exit}' "$2" | md5sum; }
for ad in complete_event; do
  for d in setup.sql seri-devam.sql; do
    [[ "$(govde $ad tamamla-koruma.sql)" == "$(govde $ad $d)" && "$(govde $ad $d)" != "$(printf '' | md5sum)" ]] || { echo "✗ $ad() tamamla-koruma.sql ile $d'de farklı"; exit 1; }
  done
done
[[ "$(govde finalize_due_mvps tamamla-koruma.sql)" == "$(govde finalize_due_mvps setup.sql)" && "$(govde finalize_due_mvps setup.sql)" != "$(printf '' | md5sum)" ]] \
  || { echo "✗ finalize_due_mvps() tamamla-koruma.sql ile setup.sql'de farklı"; exit 1; }
echo "✓ complete_event() ve finalize_due_mvps() tamamla-koruma.sql, setup.sql ve seri-devam.sql'de aynı"
run test/tamamla_koruma_testleri.sql 2>&1 | sed 's/^psql:.*NOTICE:  //'
# Kurulum sırası: KURULUM_SIRASI.txt boş veritabanında İKİ KEZ (kur.sh) → tüm testler o kurulumda; yanlış sıra hiçbir şey yazmaz
bash test/kurulum_sirasi_testi.sh
# İstemcinin çağırdığı her rpc("…") adı tek listeli kurulumda tanımlı olmalı (PGRST202 önlemi)
eksik_rpc=""; rpc_adlari=$(grep -rhoE 'rpc\(\s*"[a-z_0-9]+"' ../src | sed -E 's/.*"([a-z_0-9]+)"/\1/' | sort -u)
for ad in $rpc_adlari; do
  [[ "$(su postgres -c "psql -X -tA -d eksikvar_kur -c \"select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '$ad'\"")" != 0 ]] || eksik_rpc="$eksik_rpc $ad"
done
[[ -z "$eksik_rpc" ]] || { echo "✗ istemcinin çağırdığı RPC'ler kurulumda yok:$eksik_rpc"; exit 1; }
echo "✓ istemcinin çağırdığı $(echo "$rpc_adlari" | wc -l) RPC adının hepsi tek listeli kurulumda tanımlı"
