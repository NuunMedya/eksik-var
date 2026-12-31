// Başvuru alt sayfası (ApplySheet) için saf yardımcılar — react-native içermez, node test/run.mjs ile sınanır.
import { saatBlogu } from "./zaman.js";

export const NOT_SINIRI = 200;

// Maç özeti şeridi: saat bloğu + saha/ilçe + ücret/format/seviye + "N eksik".
// formatLabel / costModeLabel dışarıdan verilir (data.js i18n/tema içe aktarır; testte yalın kimlik yeter).
// Rakip ilanında kişi başı ücret girilmez (CreateScreen costMode toplar, price varsayılanda kalır) → ücret paylaşımı gösterilir.
export function basvuruOzeti(ev, { formatLabel = (_c, f) => f || "", costModeLabel = (m) => m || "Ücret konuşulur", now = new Date() } = {}) {
  if (!ev) return null;
  const b = saatBlogu(ev, now);
  const yer = [ev.venue || ev.title || "", ev.district || ev.city || ""].filter(Boolean).join(" · ");
  const fiyat = ev.kind === "rakip" ? costModeLabel(ev.costMode) : ev.price > 0 ? `${ev.price}₺/kişi` : "Ücretsiz";
  const format = ev.format ? formatLabel(ev.cat, ev.format) : "";
  const seviye = ev.level ? (/seviye/i.test(ev.level) ? ev.level : `${ev.level} seviye`) : "";
  const eksik = Math.max(0, Number(ev.needed || 0) - Number(ev.filled || 0));
  return {
    saat: b.saat, gun: (b.ust || "").toLocaleUpperCase("tr-TR"), yaklasan: !!b.yaklasan,
    yer, detay: [fiyat, format, seviye].filter(Boolean).join(" · "), eksik,
  };
}

// Organizatörün ilk adı: "Ahmet Yılmaz" → "Ahmet"; yoksa "Organizatör".
export const orgIlkAd = (ev) => (((ev && ev.org && ev.org.name) || "").trim().split(/\s+/)[0]) || "Organizatör";

// Hazır cümleler: kaleci seçiliyse ilk cümle kaleciye göre.
export const hazirCumleler = (mevki) => [
  mevki === "kaleci" ? "Kaleye geçerim, eldiven bende 🧤" : "Ben varım, saatinde oradayım 👍",
  "İlk kez geliyorum, tempoya ayak uydururum",
  "Arabam var, yol üstünden alabilirim",
];

// onSend sonucu → sayfanın ne yapacağı. Eski çağıranlar (DemoApp, yedek) undefined döner = başarı.
// "ok" → not temizlenir (sayfayı üst bileşen kapatır); "ag" / "hata" / "dolu" → sayfa açık, not ve mevki korunur.
export function gonderimSonucu(r) {
  if (r === undefined || r === null || r === "ok") return { temizle: true, hata: null };
  if (r === "mesgul") return { temizle: false, hata: null };   // ikinci dokunuş: sessizce yok say
  if (r === "ag") return { temizle: false, hata: "Bağlantı koptu — notun duruyor, tekrar dene" };
  if (r === "dolu") return { temizle: false, hata: "Kadro az önce doldu — notun duruyor", dolu: true };
  return { temizle: false, hata: "Gönderilemedi — notun duruyor, tekrar dene" };
}
