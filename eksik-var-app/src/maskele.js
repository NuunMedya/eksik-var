// Hata izleme (Sentry) olaylarından kişisel veriyi ayıklar. Saf: içe aktarım yok, test/run.mjs'te sınanır.
// Giriş telefonla yapıldığı için (+90 5xx…) telefon ve e-posta biçimleri mesaj, breadcrumb, URL ve
// ek veri içinde maskelenir. Kullanıcı yalnız anonim uuid ile (kimlik()) tanınır.
const EPOSTA = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// +90 532 123 45 67, 0532-123-4567, 905321234567, 5321234567 ve benzeri 10+ haneli diziler
const TELEFON = /(?:\+|%2B|\b)(?:90[\s.-]?)?0?[\s.(-]?5\d{2}[\s.)-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g;
const IBAN = /\bTR\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/gi;
const GIZLI_ANAHTAR = /^(phone|telefon|tel|email|e-?posta|iban|password|sifre|şifre|token|access_token|refresh_token|authorization)$/i;

export function maskeleMetin(s) {
  if (typeof s !== "string") return s;
  return s.replace(EPOSTA, "[eposta]").replace(IBAN, "[iban]").replace(TELEFON, "[telefon]");
}

export function maskeleDeger(v, derinlik = 0) {
  if (derinlik > 6 || v == null) return v;
  if (typeof v === "string") return maskeleMetin(v);
  if (Array.isArray(v)) return v.map((x) => maskeleDeger(x, derinlik + 1));
  if (typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = GIZLI_ANAHTAR.test(k) ? "[gizli]" : maskeleDeger(x, derinlik + 1);
    return o;
  }
  return v;
}

// Sentry beforeSend: olayın tamamı (mesaj, istisna değerleri, istek, ek veri, breadcrumb) maskelenir.
// Kullanıcı nesnesinde yalnız id kalır.
export function maskeleOlay(olay) {
  if (!olay || typeof olay !== "object") return olay;
  const m = maskeleDeger(olay);
  if (m.user) m.user = m.user.id ? { id: olay.user.id } : undefined;
  return m;
}

export const maskeleBreadcrumb = (b) => (b && typeof b === "object" ? maskeleDeger(b) : b);
