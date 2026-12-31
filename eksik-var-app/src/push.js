// Push bildirimleri (Expo). Gerektirir: npx expo install expo-notifications expo-device expo-constants
// Not: Expo Go'da push, iOS'ta çalışır; Android'de development build gerekir (SDK 53+).
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { izinDurumu } from "./bildirimIzni";
import { KATEGORI } from "./macGunu";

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

// Maç günü hatırlatmasının düğmeleri ("Geliyorum" / "Gelemiyorum"). Kimlik send-push'taki categoryId ile aynı
// (supabase/functions/send-push/handler.js KATEGORILER). opensAppToForeground: true — uygulama kapalıyken de
// yanıt dinleyicisi çalışsın (false iken uygulama öldürülmüşse dinleyici tetiklenmez; expo-notifications 58 türleri).
export async function bildirimKategorileriniKur() {
  try {
    if (Platform.OS === "web" || !Notifications || typeof Notifications.setNotificationCategoryAsync !== "function") return false;
    await Notifications.setNotificationCategoryAsync(KATEGORI, [
      { identifier: "geliyorum", buttonTitle: "Geliyorum ✓", options: { opensAppToForeground: true } },
      { identifier: "gelemiyorum", buttonTitle: "Gelemiyorum", options: { opensAppToForeground: true, isDestructive: true } },
    ]);
    return true;
  } catch {
    return false;   // Expo Go / desteklenmeyen platform: düğmesiz bildirim yine gelir
  }
}

// Bildirime dokununca (uygulama kapalıyken de) veriyi cb'ye ver. Düğmeyle yanıtlandıysa _eylem = düğme kimliği.
const yanitVerisi = (r) => {
  const data = (r && r.notification && r.notification.request && r.notification.request.content.data) || {};
  const eylem = r && r.actionIdentifier && r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER ? r.actionIdentifier : null;
  return eylem ? { ...data, _eylem: eylem } : data;
};
// Düğmeli yanıt bir kez işlenir: son yanıt temizlenmezse her açılışta aynı cevap yeniden gönderilirdi
const eylemiTemizle = (v) => {
  if (!v || !v._eylem) return;
  try { if (typeof Notifications.clearLastNotificationResponse === "function") Notifications.clearLastNotificationResponse(); } catch { /* yok */ }
};
export function onNotificationTap(cb) {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => { const v = yanitVerisi(r); cb(v); eylemiTemizle(v); });
  // SDK 58: getLastNotificationResponseAsync kullanımdan kalktı → getLastNotificationResponse (eşzamanlı); eskisi yedek
  try {
    if (typeof Notifications.getLastNotificationResponse === "function") {
      const r = Notifications.getLastNotificationResponse();
      if (r) { const v = yanitVerisi(r); cb(v); eylemiTemizle(v); }
    } else {
      Notifications.getLastNotificationResponseAsync().then((r) => { if (r) { const v = yanitVerisi(r); cb(v); eylemiTemizle(v); } }).catch(() => {});
    }
  } catch { /* modül yok */ }
  return () => sub.remove();
}
