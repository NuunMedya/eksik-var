// Talep taslağı (CreateScreen): yarım kalan formu cihazda saklamanın saf mantığı.
// Saklama yeri src/taslakDepo.js (AsyncStorage). Tek taslak tutulur; 7 günden eskisi açılmaz ve silinir.
// Taslak yalnız cihazda kalır, sunucuya gitmez.

export const TASLAK_ANAHTAR = "ev_talep_taslak";
export const TASLAK_OMUR_MS = 7 * 24 * 60 * 60 * 1000;
export const BASLIK_EN_AZ = 3;
export const BASLIK_EN_COK = 60;
const GUN_KISA = ["PAZ", "PZT", "SAL", "ÇAR", "PERŞ", "CUM", "CMT"];

// Karşılaştırma için formu sadeleştir: boş/yanlış değerler "yok" sayılır (ör. paylas açılıp kapatıldıysa değişmemiş sayılır)
const sade = (f) => {
  const o = {};
  Object.keys(f || {}).sort().forEach((k) => {
    const v = f[k];
    if (v === undefined || v === null || v === false || v === "") return;
    if (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) return;
    o[k] = v;
  });
  return JSON.stringify(o);
};

export function formDegisti(ilk, simdi) { return sade(ilk) !== sade(simdi); }

export function baslikDurumu(title) {
  const n = String(title || "").trim().length;
  return { n, kisa: n < BASLIK_EN_AZ, ok: n >= BASLIK_EN_AZ && n <= BASLIK_EN_COK, metin: `En az ${BASLIK_EN_AZ} harf · ${n}/${BASLIK_EN_COK}` };
}

export function taslakPaketle(f, adim, preset = null, simdi = Date.now()) {
  return { v: 1, f, adim: Math.min(3, Math.max(1, Number(adim) || 1)), preset: preset || null, kaydedildi: simdi };
}

// Ham değer (JSON metni ya da nesne) → geçerli taslak | null. Süresi geçmişse null.
export function taslakAc(ham, simdi = Date.now()) {
  let t = ham;
  if (typeof ham === "string") { try { t = JSON.parse(ham); } catch { return null; } }
  if (!t || typeof t !== "object" || t.v !== 1 || !t.f || typeof t.f !== "object") return null;
  const yas = simdi - Number(t.kaydedildi || 0);
  if (!(yas >= 0) || yas > TASLAK_OMUR_MS) return null;
  return t;
}

// Taslak hangi "Talep aç" ekranına ait: oyuncu ilanı (null), ekip, rakip
export const taslakUyar = (t, preset) => !!t && (t.preset || null) === (preset || null);

// Alt sayfa ve "Yarım kalan talebin var" kartındaki mini özet
export function taslakOzeti(f, adim = 1) {
  const rakip = f.kind === "rakip";
  const gun = f.dateISO ? GUN_KISA[new Date(f.dateISO + "T12:00:00").getDay()] : "";
  const baslik = (rakip ? (f.teamName || "").trim() : (f.title || "").trim()) || (rakip ? "Rakip ilanı" : "Başlıksız talep");
  const alt = [(f.venue || "").trim() || null, !rakip && Number(f.needed) > 0 ? `${Number(f.needed)} eksik` : null, `${adim}. adımdasın`].filter(Boolean).join(" · ");
  const kisa = [gun ? gun.charAt(0) + gun.slice(1).toLocaleLowerCase("tr") : null, f.time || null, (f.venue || "").trim() || null].filter(Boolean).join(" ");
  return { saat: f.time || "--:--", gun, baslik, alt, kisa };
}

// Yayın hatası → kartta görünen kısa neden
export function yayinHataMetni(mesaj, cevrimdisi = false) {
  if (cevrimdisi) return "Bağlantı yok — taslağın saklandı";
  const m = String(mesaj || "");
  if (/network|fetch|internet|timeout|zaman aşımı|bağlantı/i.test(m)) return "Yayınlanamadı · İnternet bağlantısı yok";
  return m ? `Yayınlanamadı · ${m}` : "Yayınlanamadı · Bir sorun oldu";
}
