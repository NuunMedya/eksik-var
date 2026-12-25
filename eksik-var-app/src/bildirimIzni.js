// Bildirim izni durumu — saf mantık (react-native içe aktarmaz; node test/run.mjs ile sınanır).
// Ayarlar'daki "Bildirim durumu" kartı ve Bildirimler sekmesindeki şerit bu fonksiyonlarla karar verir.

// expo-notifications getPermissionsAsync/requestPermissionsAsync yanıtı → "izinli" | "kapali" | "sorulmadi"
// iOS'ta geçici (provisional) ve kısa süreli (ephemeral) izin de bildirim teslim eder: izinli sayılır.
export function izinDurumu(perm) {
  if (!perm) return "sorulmadi";
  const ios = perm.ios && typeof perm.ios.status === "number" ? perm.ios.status : null;
  if (perm.granted || perm.status === "granted" || ios === 2 || ios === 3 || ios === 4) return "izinli";
  if (perm.status === "denied") return "kapali";
  return "sorulmadi";
}

// Kartın göstereceği hal. destek=false: web/simülatör. izinliyken belirteç alınamadı/kaydedilemedi → "hata".
export function kartDurumu({ yukleniyor = false, destek = true, izin = "sorulmadi", kayitHatasi = false } = {}) {
  if (yukleniyor) return "yukleniyor";
  if (!destek) return "desteklenmiyor";
  if (izin === "izinli") return kayitHatasi ? "hata" : "izinli";
  return izin === "kapali" ? "kapali" : "sorulmadi";
}

// Birincil düğme: sistem bir daha sormayacaksa (iOS'ta bir kez reddedildi, Android'de iki kez) yalnız sistem ayarı.
export function birincilEylem(durum, canAskAgain = true) {
  if (durum === "sorulmadi") return canAskAgain === false ? "ayarlar" : "sor";
  if (durum === "kapali") return canAskAgain === true ? "sor" : "ayarlar";
  if (durum === "hata") return "tekrar";
  if (durum === "izinli") return "deneme";
  return null;
}

// Tercih anahtarları cihazda izin yokken soluk ve dokunulamaz (tercih silinmez, yalnız gösterim)
export const anahtarlarSoluk = (durum) => durum === "kapali";

// Bildirimler sekmesinin üstündeki şerit: izin kapalıyken; kapatıldıysa 7 gün sonra yeniden
export const SERIT_ARA_MS = 7 * 24 * 60 * 60 * 1000;
export function seritGoster(durum, kapatildi, simdi = Date.now()) {
  if (durum !== "kapali" && durum !== "sorulmadi") return false;
  const k = Number(kapatildi);
  if (!k || !Number.isFinite(k)) return true;
  return simdi - k >= SERIT_ARA_MS;
}
