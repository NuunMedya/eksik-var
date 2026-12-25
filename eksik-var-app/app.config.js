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
module.exports = ({ config }) => {
  const androidAnahtar = (process.env.GOOGLE_MAPS_ANDROID_API_KEY || "").trim();
  const plugins = (config.plugins || []).filter((p) => (Array.isArray(p) ? p[0] : p) !== "react-native-maps");
  plugins.push(androidAnahtar ? ["react-native-maps", { androidGoogleMapsApiKey: androidAnahtar }] : "react-native-maps");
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
