// Push bildirimleri (Expo). Gerektirir: npx expo install expo-notifications expo-device expo-constants
// Not: Expo Go'da push, iOS'ta çalışır; Android'de development build gerekir (SDK 53+).
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { izinDurumu } from "./bildirimIzni";

try {
  if (Notifications && typeof Notifications.setNotificationHandler === "function") Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});
} catch { /* Expo Go: bildirim modülü söküldü — mağaza derlemesinde gerçek push */ }

// Cihazın bildirim izni — sistem penceresi açmadan okur. destek=false: web ya da simülatör.
export async function bildirimIzniOku() {
  try {
    if (Platform.OS === "web" || !Device.isDevice) return { destek: false, izin: "sorulmadi", canAskAgain: false };
    const p = await Notifications.getPermissionsAsync();
    return { destek: true, izin: izinDurumu(p), canAskAgain: p?.canAskAgain !== false };
  } catch {
    return { destek: false, izin: "sorulmadi", canAskAgain: false }; // Expo Go: bildirim modülü yok
  }
}

// İzni (sor=true ise gerekirse sorarak) alıp belirteci döndürür.
// Sonuç: { destek, izin: "izinli"|"kapali"|"sorulmadi", canAskAgain, token, hata }
// 'reddedildi' ile 'belirteç alınamadı' artık ayrı: izinli ama token yoksa hata=true.
export async function registerForPush({ sor = true } = {}) {
  const once = await bildirimIzniOku();
  if (!once.destek) return { ...once, token: null, hata: false };
  // İzin penceresinden sonra belirteç alınamazsa (ör. çevrimdışı) güncel izin korunur → kart "Cihaz kaydedilemedi" der
  let { izin, canAskAgain } = once;
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Eksik Var", importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 250, 250, 250], lightColor: "#17994F",
      });
    }
    if (izin !== "izinli" && sor && canAskAgain) {
      const r = await Notifications.requestPermissionsAsync();
      izin = izinDurumu(r); canAskAgain = r?.canAskAgain !== false;
    }
    if (izin !== "izinli") return { destek: true, izin, canAskAgain, token: null, hata: false };
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId || Constants?.easConfig?.projectId;
    if (!Notifications || typeof Notifications.getExpoPushTokenAsync !== "function") return { destek: true, izin, canAskAgain, token: null, hata: true };
    const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    return { destek: true, izin, canAskAgain, token: token || null, hata: !token };
  } catch {
    // Expo Go'da EAS projectId yoksa belirteç alınamaz; build'de çalışır
    return { destek: true, izin, canAskAgain, token: null, hata: izin === "izinli" };
  }
}

// Ayarlar › "Deneme gönder": cihazın bildirimi gösterebildiğini anında doğrular (yerel bildirim, sunucuya gitmez)
export async function denemeBildirimi(title, body) {
  await Notifications.scheduleNotificationAsync({ content: { title, body, data: { type: "test" } }, trigger: null });
}

// Bildirime dokununca (uygulama kapalıyken de) veriyi cb'ye ver
export function onNotificationTap(cb) {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => cb(r.notification.request.content.data || {}));
  Notifications.getLastNotificationResponseAsync().then((r) => { if (r) cb(r.notification.request.content.data || {}); }).catch(() => {});
  return () => sub.remove();
}
