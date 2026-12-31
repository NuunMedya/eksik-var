# App Store gizlilik bildirimi ve "Gizlilik etiketi" — tek veri envanteri

Bu dosya üç yeri aynı listede tutar:

1. **Uygulama içi gizlilik bildirimi (privacy manifest).** Kaynağı `eksik-var-app/app.json` → `ios.privacyManifests`. Expo prebuild bunu `ios/EksikVar/PrivacyInfo.xcprivacy` dosyasına yazar.
2. **App Store Connect → Uygulama Gizliliği** (gizlilik etiketi) cevapları.
3. **KVKK aydınlatma metni ve Google Play Veri güvenliği formu.** Bunlarda güncellenmesi gereken yerler en altta.

Bu liste `eksik-var-app/test/gizlilik-bildirimi.mjs` ile korunur (`npm test`). Yeni bir paket yeni bir "required reason" API getirirse, ya da app.json'daki veri listesi bu tablodan ayrılırsa test kırılır.

## Şifreleme beyanı

`ios.config.usesNonExemptEncryption: false` ayarı Info.plist'e `ITSAppUsesNonExemptEncryption = NO` yazar. Uygulama yalnız standart HTTPS/TLS kullanıyor (Supabase, Expo push, Sentry, PostHog) ve kendi şifreleme algoritması yok. Bu ayarla TestFlight her yüklemede "Export Compliance" sorusunu sormaz. App Store Connect'te bu soru sorulursa cevap: **"None of the algorithms mentioned above"** / muaf.

## Required reason API'ler (app.json → NSPrivacyAccessedAPITypes)

| API | Gerekçe kodları | Getiren paketler |
|---|---|---|
| UserDefaults | CA92.1 | react-native, expo-constants, expo-notifications, Sentry |
| FileTimestamp | C617.1, 0A2A.1, 3B52.1 | react-native (+folly/glog/boost), async-storage, expo-application, expo-file-system, react-native-maps |
| SystemBootTime | 35F9.1 | react-native (timing, boost), expo-device, Sentry |
| DiskSpace | E174.1, 85F4.1 | expo-file-system |

Gerekçe kodları paketlerin kendi `PrivacyInfo.xcprivacy` dosyalarından birebir alındı. Kod uydurulmadı.

## Toplanan veri (NSPrivacyCollectedDataTypes = App Store gizlilik etiketi)

Bu türlerin hiçbiri izleme (tracking) ya da reklam amaçlı değil. `NSPrivacyTracking = false`; ATT izni gerekmez.

| App Store veri türü | Kullanıcıya bağlı | Amaç | Koddaki kaynağı |
|---|---|---|---|
| Ad (Name) | Evet | Uygulama işlevi | Kayıt formu (AuthScreen) |
| E-posta adresi | Evet | Uygulama işlevi | Kayıt ve şifre sıfırlama |
| Telefon numarası | Evet | Uygulama işlevi | Giriş ve kayıt (telefon + şifre) |
| Kullanıcı kimliği (User ID) | Evet | Uygulama işlevi, Analitik | Supabase uuid; `izleme.js` → PostHog `identify`, Sentry `setUser({id})` |
| Fotoğraf veya video | Evet | Uygulama işlevi | Profil fotoğrafı, ilan görseli, dekont (expo-image-picker) |
| Ses verisi (Audio Data) | Evet | Uygulama işlevi | Sohbette sesli mesaj (expo-audio) |
| Hassas konum (Precise Location) | Evet | Uygulama işlevi | Sohbette "konum gönder" (expo-location), saha seçimi |
| E-posta veya metin mesajları | Evet | Uygulama işlevi | Uygulama içi grup ve birebir sohbet mesajları (`src/live/api.js`) |
| Diğer kullanıcı içeriği | Evet | Uygulama işlevi | Yorumlar, puanlar, şikayetler |
| Ürün etkileşimi | Evet | Analitik | PostHog olayları (`olay()`) |
| Çökme verisi | Evet | Uygulama işlevi | Sentry (`sendDefaultPii:false`) |
| Performans verisi | Evet | Uygulama işlevi | Sentry `tracesSampleRate 0.1` |
| Cihaz kimliği | Evet | Uygulama işlevi | Hesaba kaydedilen Expo push belirteci (`src/push.js`, `claim_push_token`) |

Notlar:
- Sentry ve PostHog anahtarları boşsa veri gitmez (`src/config.js`). Etikette ikisi yine de beyan edilir, çünkü az beyan ret nedenidir, fazla beyan değildir. İkisi canlıda hiç açılmayacaksa bu üç satır (Ürün etkileşimi, Çökme, Performans) ve User ID'deki "Analitik" amacı çıkarılır. Test de buna göre güncellenir.
- Push belirteci hesaba bağlı saklandığı için temkinli davranılıp "Cihaz kimliği" olarak beyan edildi. KVKK metninde "işlem güvenliği" altında zaten geçiyor.
- Takvim: uygulama yalnız etkinlik yazar ve takvimden veri okumaz, bu yüzden toplanan veri değildir. İzin metni açık PR #35'te.

## Uyumsuzluklar: Gaye ve hukuk danışmanı karar verecek

Kod, aşağıdaki metinlerin söylediğinden fazlasını yapıyor. Hukuki metinler bu PR'da **değiştirilmedi**: hepsi taslak ve avukat onayı gerekiyor. Gereken değişiklikler şunlar:

1. **KVKK aydınlatma metni, §2 "Konum bilgisi".** Şu an "Beyan ettiğiniz il ve ilçe (cihaz konumu işlenmez)" diyor. Önerilen metin: "Beyan ettiğiniz il ve ilçe; sohbette konum paylaşmayı seçtiğinizde ve saha seçerken, izninizle cihazınızın anlık konumu."
2. **KVKK §2 "Mesajlaşma".** "Sesli mesajlar ve paylaştığınız konum/fotoğraflar" eklenmeli.
3. **KVKK §2 "İşlem güvenliği".** "Hata ve çökme kayıtları, anonim kullanım olayları (kullanıcı kimliğiyle)" eklenmeli.
4. **KVKK §6.2.** "[Hata izleme / analitik sağlayıcısı, kullanılıyorsa]" yer tutucusu, Sentry (Functional Software, Inc.) ve PostHog (PostHog Inc., AB sunucusu eu.i.posthog.com) ile doldurulmalı. GlitchTip'e geçilirse onun adı yazılır.
5. **`google-play-veri-guvenligi.md`.** Satırlar şöyle güncellenmeli: "Konum: hassas konum, isteğe bağlı (sohbette paylaşım)", "Ses kayıtları: Evet, isteğe bağlı", "Kilitlenme/tanılama: Evet", "Uygulama etkileşimleri: analitik amacı da". Ayrıca dipnottaki "Reklam / analitik SDK yoktur" cümlesi düzeltilmeli.

KVKK metninin kopyaları (`kvkk-aydinlatma-metni.html`, `hukuk/kvkk-aydinlatma-metni.{md,html}`, `site/kvkk.html`) aynı anda güncellenmeli.
