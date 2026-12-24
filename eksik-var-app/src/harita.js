import { Platform } from "react-native";
import Constants from "expo-constants";

/* Harita kullanılabilir mi?
   Android'de react-native-maps Google Maps SDK'sını kullanır; derlemede
   API anahtarı yoksa MapView açılır açılmaz çöker ("API key not found").
   Anahtar app.config.js'te EAS ortam değişkeninden eklenir ve uygulamaya
   yalnız var/yok bilgisi (extra.haritaAndroid) geçer. Expo Go kendi
   anahtarını taşıdığı için orada harita her zaman açılır
   (appOwnership "expo" yalnız Expo Go'da; development build'de null). */
export function haritaDurumu({ os = Platform.OS, sahiplik = Constants.appOwnership, extra = Constants.expoConfig?.extra } = {}) {
  if (os !== "android") return true;
  if (sahiplik === "expo") return true;
  return !!(extra && extra.haritaAndroid);
}

// Harita bu süre içinde hazır olmazsa (ağ yok, anahtar reddedildi) liste görünümüne düşülür.
export const HARITA_ZAMAN_ASIMI_MS = 10000;
