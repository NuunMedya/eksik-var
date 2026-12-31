// Talep taslağının cihazdaki deposu (AsyncStorage). Mantık: src/taslak.js
import AsyncStorage from "@react-native-async-storage/async-storage";
import { TASLAK_ANAHTAR, taslakAc, taslakPaketle } from "./taslak";

export async function taslakOku() {
  try {
    const ham = await AsyncStorage.getItem(TASLAK_ANAHTAR);
    if (!ham) return null;
    const t = taslakAc(ham);
    if (!t) await AsyncStorage.removeItem(TASLAK_ANAHTAR);   // bozuk ya da 7 günden eski
    return t;
  } catch { return null; }
}
export async function taslakKaydet(f, adim, preset) {
  try { await AsyncStorage.setItem(TASLAK_ANAHTAR, JSON.stringify(taslakPaketle(f, adim, preset))); return true; } catch { return false; }
}
export async function taslakSil() {
  try { await AsyncStorage.removeItem(TASLAK_ANAHTAR); } catch { /* sessiz */ }
}
