// Dinamik yapılandırma: app.json olduğu gibi okunur, üstüne yalnız ortam
// değişkeninden gelen değerler eklenir (app.json ortam değişkeni okuyamaz).
//
// GOOGLE_MAPS_ANDROID_API_KEY — Android'de react-native-maps her zaman Google
// Maps kullanır; mağaza/geliştirme derlemesinde anahtar AndroidManifest'e
// (com.google.android.geo.API_KEY) yazılmazsa "Saha seç" haritası çöker ya da
// gri açılır. Anahtar depoya konmaz: EAS ortam değişkeni olarak tanımlanır
// (eas env:create --name GOOGLE_MAPS_ANDROID_API_KEY --visibility sensitive).
// Google Cloud'da paket adı com.nuunmedya.eksikvar + imza SHA-1'leri (EAS ve
// Play App Signing) ve yalnız "Maps SDK for Android" ile kısıtlanmalıdır.
// iOS Apple Maps kullandığı için anahtar gerekmez.
//
// Sentry (@sentry/react-native eklentisi) — kaynak haritası yüklemesi derleme sırasında
// SENTRY_AUTH_TOKEN ister. Token tanımlı değilse yükleme kapatılır (disableAutoUpload),
// böylece EAS derlemesi "auth token yok" diye kırılmaz. SENTRY_ORG / SENTRY_PROJECT
// ortam değişkenleriyle kurum/proje verilir; token yalnız EAS ortam değişkeni olarak
// (--visibility secret) tanımlanır, depoya ve eklenti seçeneklerine yazılmaz.
// Çalışma anındaki DSN ayrı: EXPO_PUBLIC_SENTRY_DSN (src/config.js).
const ad = (p) => (Array.isArray(p) ? p[0] : p);
module.exports = ({ config }) => {
  const androidAnahtar = (process.env.GOOGLE_MAPS_ANDROID_API_KEY || "").trim();
  const plugins = (config.plugins || []).filter((p) => ad(p) !== "react-native-maps");
  plugins.push(androidAnahtar ? ["react-native-maps", { androidGoogleMapsApiKey: androidAnahtar }] : "react-native-maps");
  const sIdx = plugins.findIndex((p) => ad(p) === "@sentry/react-native");
  if (sIdx >= 0) {
    const onceki = Array.isArray(plugins[sIdx]) ? plugins[sIdx][1] || {} : {};
    const org = (process.env.SENTRY_ORG || "").trim(), proje = (process.env.SENTRY_PROJECT || "").trim();
    const { authToken: _yok, ...guvenli } = onceki; // token eklenti seçeneğine asla girmez
    plugins[sIdx] = ["@sentry/react-native", {
      ...guvenli,
      ...(org ? { organization: org } : {}),
      ...(proje ? { project: proje } : {}),
      disableAutoUpload: !(process.env.SENTRY_AUTH_TOKEN || "").trim(),
    }];
  }
  return {
    ...config,
    plugins,
    extra: {
      ...(config.extra || {}),
      // Uygulama anahtarın kendisini değil, yalnız var olup olmadığını bilir:
      // yoksa Android'de haritayı hiç açmadan liste görünümüne düşer.
      haritaAndroid: !!androidAnahtar,
    },
  };
};
