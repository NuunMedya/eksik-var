# Eksik Var · Supabase Kurulumu ve Güvenlik Modeli

## Kurulum (10 dakika)

1. [supabase.com](https://supabase.com) → yeni proje aç (bölge: Frankfurt `eu-central-1` Türkiye'ye en yakını).
2. **SQL Editor** → `setup.sql` içeriğini yapıştır → Run. ("Success" görmelisin; yeniden çalıştırmak güvenlidir.)
3. Aynı yerde `seed_iller.sql` → Run (81 il + 973 ilçe yüklenir).
   Ardından `KURULUM_SIRASI.txt`'teki göçleri **listedeki sırayla** tek tek Run (yerelde hepsi: `bash kur.sh --yerel <veritabani>`).
   Kurulu bir projede önce `envanter.sql`'i (salt okuma) çalıştır; yalnız `eksik` görünen dosyaları sırayla uygula.
4. **Authentication → Providers → Phone**: aç, SMS sağlayıcısı olarak Twilio/MessageBird bilgilerini gir.
5. **Project Settings → API**: `Project URL` ve `anon public` anahtarını kopyala → uygulamada `src/config.js` içine yaz.
6. Uygulamayı canlı modda başlat; kayıt ol ekranından ilk hesabı aç.

### Panelden yapılacak iki ayar
- **Auth → Rate Limits**: SMS gönderimini saatte 4-5 ile sınırla (OTP maliyet/istismar koruması — bu dosyada değil, panelde ayarlanır).
- **Database → Extensions → pg_cron**: aç. `setup.sql` / `tamamla-koruma.sql` MVP kesinleştirmeyi (`eksikvar-mvp`, saat başı :45 → `finalize_due_mvps()`) kendisi zamanlar; oylar maçtan 48 saat sonra kesinleşir. pg_cron yoksa MVP yalnız bir organizatör herhangi bir maçı tamamladığında (fırsatçı çağrı) kesinleşir — gecikme günlerce sürebilir. Kontrol: `select * from cron.job where jobname = 'eksikvar-mvp';` (elle kurulmuş eski bir MVP işi varsa `cron.unschedule` ile silin).

### Push bildirimleri (send-push) — sıra önemli
1. **Sır:** `supabase secrets set WEBHOOK_SECRET=$(openssl rand -hex 32)` — değeri kimseyle paylaşma, koda yazma.
2. **Fonksiyon:** `supabase functions deploy send-push --no-verify-jwt` (depo kökündeki `supabase/functions/send-push`).
   `WEBHOOK_SECRET` tanımlı değilse fonksiyon **her isteği 500 ile reddeder** (fail-closed); önce 1. adımı yap.
3. **Webhook:** Panel → Database → Webhooks → `notifications` (INSERT + UPDATE) → send-push → HTTP Headers:
   `x-webhook-secret: <1. adımdaki değer>`.
4. **SQL:** `push-belirteci.sql` → Run. Bir Expo belirteci aynı anda yalnız bir hesapta durur; çıkışta uygulama belirteci siler.

Fonksiyon başlık/gövdeyi istekten değil `notifications` tablosundan `record.id` ile okur; tabloda olmayan kayıt push üretmez.

### Göç sırası ve setup.sql'i yeniden çalıştırmak
Sonradan eklenen dosyaların bağımlılık sırası: `gorev-arayan.sql` → `gorev-kosul.sql` → `herkese-acik.sql` (gorev_* sütunlarını okur; `kisa_ad`'ı tanımlar)
→ `guven-vitrini.sql` / `davet.sql` (`kisa_ad`'ı kullanır) → `koruma-duzelt.sql` → `guven-duzelt.sql`. `eksik-alarmi.sql` ve `odeme-bolustur.sql` sırasızdır.

`setup.sql` artık sonraki göçlerin sütun izinlerini (güven, alarm, davet, hesap türü; ilanlarda gorev_*/total_cost) ve güven puanı
tetikleyicisini ezmez. Eski bir setup.sql yeniden çalıştırıldıysa ya da emin değilseniz: **`kurulum-sapma-onar.sql` → Run**
(yeniden çalıştırılabilir; izinleri geri verir, tetikleyiciyi düzeltir, `kisa_ad`'ı ters bölüsüz desene çevirir, herkesin puanını yeniden hesaplar).
Yerel doğrulama: `test_local.sh` göçlerden sonra setup.sql'i yeniden çalıştırıp `test/kurulum_sapma_testleri.sql`'i koşar.

**Kadro kilidi:** `kadro-kilit.sql` → Run (sırasız, yeniden çalıştırılabilir). Başvuru tetikleyicileri maç satırını `FOR UPDATE` ile kilitler,
katılımcı tetikleyicisi sayacı yalnız `filled_count < needed_count` iken artırır; eşzamanlı iki onay 5/4 kadro üretemez.
`saat-dilimi.sql` sonradan yeniden çalıştırılsa da kilitli gövdeyi taşır. Yerel doğrulama: `test/kadro_kilit_testi.sh` (iki oturum).

**İptal haberi:** `iptal-bildirim.sql` → Run (sırasız, yeniden çalıştırılabilir; `eksik-alarmi.sql`'den sonra). `cancel_event` ve hesap silme,
iç yardımcı `_iptal_bildir` ile kadroya, bekleyen başvuranlara ve yedeklere `etkinlik_iptal` bildirimi yazar; bekleyen başvurular `iptal`
olur, yedek listesi temizlenir. `etkinlik_iptal` sessiz saatlerden muaftır. Yerel doğrulama: `test/iptal_bildirim_testleri.sql`.
### Hızlı katılım (`hizli-katilim.sql`)
setup.sql'den sonra **Run** (yeniden çalıştırılabilir, alan silmez). `events.hizli_katilim` (varsayılan kapalı) açıkken güvenilirliği
≥%85 (en az 5 maç) olan oyuncu başvurduğu anda kadroya girer; karar maç satırı kilitlenerek verilir (son yere iki kişi giremez).
Davet ve yedek teklifinde son onay oyuncuda kalır. setup.sql yeniden çalıştırılırsa bu dosya da yeniden çalıştırılmalıdır
(`trg_application_after_insert` gövdesini yeniler). Uygulama `hizli_katilim` sütununu okuduğu için **göç, uygulama güncellemesinden önce** çalıştırılmalı.

### Teklif koruması (`teklif-koruma.sql`)
setup.sql'den sonra **Run** (yeniden çalıştırılabilir, alan silmez; KURULUM_SIRASI.txt'nin sonu). Takım daveti (`kind='takim'`) yalnız takımın
sahibinden, kulüp başvurusu (`kind='kulup'`) yalnız takım sahibine yazılabilir; oyuncu teklifinde takım yoktur; engelli kişiler arasında teklif
yazılamaz. `offers` yalnız `status` sütunundan güncellenir; `offer_karari()` teklifin kimliği (tür, takım, taraflar) değişirse ve kabul anında
takım sahibi tutmazsa `yetki_yok` verir. Uygulamadan sonra dosyanın başındaki **elle denetim sorgusu** ile son 60 günde şüpheli kabulle
takıma girenleri inceleyin (silme kararı yöneticide). Yerel doğrulama: `test/teklif_koruma_testleri.sql`.

### Gizlilik sunucuda (`gizlilik-sunucu.sql`)
setup.sql'den sonra **Run** (yeniden çalıştırılabilir, alan silmez; KURULUM_SIRASI.txt'nin sonu). Yedek listesi (`waitlist`) yalnız kişinin
kendisine ve maçın organizatörüne okunur; kartlardaki yedek sayısı `v_event_waitlist_count` (sahibinin yetkisiyle, yalnız sayı) ile, oyuncunun
kendi sırası `my_waitlist_rank()` ile gelir. Engel ve 'Sadece kadromdakiler' (`contact_scope='kadro'`) artık sunucuda: `iletisim_izinli(a,b)`
(engel yok ve b herkese açık ya da `ortak_kadro_mu`: aynı maç kadrosu, organizatör–kadro ya da aynı takım). `rpc_create_group` izinli olmayanı
eklemez; birebir sohbete üye eklemek aynı kurala bağlı; kişilerin kurduğu grupta, gruptaki bir üyenin engellediği kişi yazamaz (maç, seri ve
takım grupları hariç). Yerel doğrulama: `test/gizlilik_sunucu_testleri.sql`.

## Güvenlik modeli (özet)

**Çift kilit:** Her kural hem satır güvenliği (RLS) hem tetikleyici/RPC katmanında doğrulanır; istemciden gelen hiçbir yazma güvenilmez.

- **RLS her tabloda açık.** Mesajlar/anketler yalnızca sohbet üyelerine, bildirimler ve IBAN yalnızca sahibine, başvurular yalnızca taraflara görünür. Görünümler `security_invoker` — görünüm üzerinden RLS delinemez (bilinçli istisnalar: aşağıda "Katılım kayıtları" ve yalnız sayı veren `v_event_waitlist_count`).
- **Push belirteci tek sahipli:** `claim_push_token()` + `push_token_tek_sahip` tetikleyicisi aynı belirteci taşıyan diğer hesapları boşaltır; kısmi benzersiz indeks son güvencedir. Aynı telefonda hesap değişince önceki kişinin bildirimleri yeni kullanıcıya gitmez.
- **Sütun izinleri:** `users.push_token` istemciden okunamaz; `rating_avg`, `reliability_pct`, sayaçlar, `events.status/filled_count/skor/MVP` istemciden yazılamaz (yalnızca tetikleyici/RPC değiştirir).
- **Kimlik sahteciliği kapalı:** mesajda `sender_id`, ilanlarda `organizer_id`, başvuruda `applicant_id` = oturum kimliği olmak zorunda. Başvuran organizatör onayını, organizatör başvuran onayını işaretleyemez.
- **Hız sınırları (veritabanında):** mesaj 20/dk · ilan 5/gün ve 10 açık · başvuru 20/gün · şikayet 10/gün, aynı kişiye günde 1 · arama kaydı 30/gün.
- **Engelleme:** engelliyken başvuru, birebir sohbet, gruba ekleme, arama ve teklif (oyuncu/takım/kulüp) kurulamaz; kişilerin kurduğu grupta engellenen kişi yazamaz.
- **Keşfet içerik şikayeti (Apple 1.2):** gönderi ve yorum `reports.post_id` / `reports.comment_id` ile şikayet edilir; şikayet edilen kişi tetikleyicide içeriğin sahibinden alınır (istemci başkasını yazamaz), aynı içerik bir kez şikayet edilir. `posts` / `post_comments` okuma kuralı iki yönlü engeli ve okuyanın şikayet ettiği içeriği süzer (gizleme yalnız şikayet edene). Herkesten kaldırma yöneticide: `admin_icerik_sikayetleri()` önizleme, `admin_icerik_kaldir(rapor)` gönderiyi arşivler / yorumu siler. Kurulu projeler için: `icerik-sikayet.sql`.
- **Güvenilirlik:** "gelmedi" işaretleri, maça <24 saat kala iptal/ayrılma sayaçlara tetikleyiciyle işler.
- **Hesap silme:** uygulama `delete-account` Edge Function'ını çağırır (JWT doğrulaması açık; uid yalnız oturumdan). Fonksiyon önce kullanıcının JWT'siyle `delete_own_account()` (gelecekteki ilanlar iptal + haber, IBAN, gönderi/yorum/mesaj/bildirim silinir, puan yorumları boşalır, profil 'Ayrılan üye'), sonra service_role ile `avatars`/`posts`/`chat` kovalarındaki `{uid}/…` dosyalarını ve `auth.users` kaydını siler. `public.users` → `auth.users` FK'si yok; yerine `on_auth_user_deleted` tetikleyicisi 'kapali' olmayan profili siler, anonim profil geçmiş maç/puan bütünlüğü için kalır (hesap-silme-gercek.sql). service_role anahtarı yalnız Supabase sırlarında.
- **Girişsiz (anon) çağrı kapalı:** Fonksiyonların anon EXECUTE yetkisi yoktur; yalnız vitrin fonksiyonları (`public_event`, `public_feed`, `public_stats`, `public_slots`, `public_davetci`) açıktır. Organizatör kontrolleri `organizer_id is distinct from auth.uid()` biçimindedir — `<>` JWT yokken NULL döndüğü için kontrolü atlıyordu. Kurulu projeler için: `yetki-anon.sql`.
- **Yoklama kodu:** Kod istemcinin okuyamadığı `yoklama_kodlari` tablosundadır (`events.checkin_code` kullanılmaz, hep boş). `open_checkin_code` geçerli kodu aynen döndürür, yenisi yalnız `p_yeni = true` ile. Kod açık maçta kodsuz `check_in` → `kod_gerekli`; `check_in_kodla` hatalı denemeyi sayar (5 hata → 10 dk kilit). Kodsuz "Sahadayım" `participants.checkin_kodlu = false` ile ayrışır. Kurulu projeler için: `yoklama-kodu.sql`.
- **Hakem/kameraman görevi:** `gorev_al` yalnız organizatörün o maç için aradığı rolde (`gorev_hakem` / `gorev_medya`) ve görevlinin kendi şehrindeki maçta çalışır; hesap türü/onay `is distinct from` ile karşılaştırılır (NULL kontrolü atlatamaz), engelli taraflar görev alamaz. Organizatör işareti kapatınca görevli düşer ve maçta oyuncu değilse grup sohbetinden çıkar. Kurulu projeler için: `gorev-arayan.sql` sonrası `gorev-kosul.sql`.
- **Başvuru koruması:** İstemci başvuruda yalnız kendi kararını yazar: organizatör `organizer_approved` / ret, başvuran `applicant_approved` / geri çekme (`iptal`) / davet reddi, ikisi de yalnız `beklemede` iken. `status = 'onaylandi'` istemciden yazılamaz (yalnız çift onaydan tetikleyiciyle gelir); `offer_expires_at`, `from_waitlist`, `invited_by`, `event_id`, `applicant_id` değişmez. Kural `current_user` istemci rolüyken uygulanır; definer RPC'ler (davet, ayrılma, yedek) serbesttir. Kurulu projeler için: `basvuru-koruma.sql` (sonundaki denetim sorgularını bir kez çalıştırın).
- **Katılım kayıtları:** `participants` satırını yalnız kişinin kendisi, maçın organizatörü, o maçın kadrosundakiler ve görevlisi (hakem/kameraman) okur; yabancı boş dizi alır. Ödeme alanları (`payment_status`, `payment_claimed_at`, `payment_proof_url`) tablodan kimseye okunmaz; yalnız `v_event_payments` görünümünden, organizatöre (bütün kadro) ve kişinin kendisine (kendi satırı). `v_event_payments` ve mevki doluluğu sayan `v_event_position_fill` bilerek görünüm sahibinin yetkisiyle çalışır (süzgeç içeride, girişsize kapalı). Kurulu projeler için: `katilim-gizlilik.sql`.
- **Misafir:** Yalnız maçın/serinin organizatörü misafir ekler; organizatör kendi maçındaki misafiri silebilir.
- **Hata sözleşmesi:** Sunucu kısa anahtar döner (`cok_hizli`, `kadro_dolu`, `engellendi`…); uygulama `LiveApp.friendly()` ile Türkçeleştirir.

## Yerel test

```bash
supabase/test_local.sh     # PostgreSQL 16 gerekir
```

Temiz veritabanında saplama auth şemasını kurar, `setup.sql`'i iki kez koşar (yeniden çalıştırılabilirlik kanıtı), illeri yükler ve 43 güvenlik senaryosunu (+ yoklama kodu, sohbet gizliliği ve ödeme testleri) kullanıcı taklidiyle doğrular: RLS sızıntıları, sahte onay, hız sınırları, çift onay akışı, haftalık seri, MVP kesinleştirme, hesap silme…

> `test/auth_stub.sql` yalnızca yerel test içindir; **Supabase'e yapıştırmayın** (orada gerçek `auth` şeması var).
