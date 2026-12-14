// Arama ekranının saf mantığı: süzgeçler, boş durum ayrımı, ilçe önerileri.
// react-native içe aktarmaz; Node testlerinde (test/run.mjs) doğrudan çalışır.

export const KATEGORI_ADI = { 1: "Futbol", 2: "Basketbol", 3: "Voleybol", 4: "Tenis" };

const trKucuk = (s) => String(s || "").replace(/I/g, "ı").replace(/İ/g, "i").toLocaleLowerCase("tr");

// Etkin süzgeçler: { id, label, test(e) } — test true ise etkinlik süzgeçten geçer.
export function aktifSuzgecler({ cat = 0, free = false, level = null } = {}) {
  const out = [];
  if (cat) out.push({ id: "cat", label: KATEGORI_ADI[cat] || "Branş", test: (e) => e.cat === cat });
  if (free) out.push({ id: "free", label: "Ücretsiz", test: (e) => e.price === 0 });
  if (level) out.push({ id: "level", label: level, test: (e) => e.level === level });
  return out;
}

export const suzgecUygula = (list, suzgecler) => (list || []).filter((e) => suzgecler.every((s) => s.test(e)));

// Ekranda hangi durum gösterilecek?
// "yukleniyor" | "hata" | "suzgec" (sonuç geldi, süzgeçler eledi) | "bos" (gerçekten yok) | "liste"
export function aramaDurumu({ loading, hata, ham = [], gorunen = [] }) {
  if (gorunen.length > 0) return "liste";
  if (loading) return "yukleniyor";
  if (hata) return "hata";
  if (ham.length > 0) return "suzgec";
  return "bos";
}

// Süzgeç boşluğu özeti: kaç sonuç takıldı, en çok eleyen süzgeç hangisi.
export function suzgecAnalizi(ham, suzgecler) {
  const toplam = (ham || []).length;
  let enCok = null;
  suzgecler.forEach((s) => {
    const elenen = ham.filter((e) => !s.test(e)).length;
    if (!enCok || elenen > enCok.elenen) enCok = { id: s.id, label: s.label, elenen };
  });
  return { toplam, enCok };
}

// Türkçe belirtme hâli eki: "Ücretsiz" → i, "Orta" → yı, "Futbol" → u, "İleri" → yi.
export function belirtmeEki(kelime) {
  const k = trKucuk(kelime).replace(/[^a-zçğıöşü]/g, "");
  const unluler = k.match(/[aeıioöuü]/g);
  if (!unluler) return "'i";
  const son = unluler[unluler.length - 1];
  const ek = { a: "ı", ı: "ı", e: "i", i: "i", o: "u", u: "u", ö: "ü", ü: "ü" }[son];
  return /[aeıioöuü]$/.test(k) ? "y" + ek : ek;
}

// Gerçekten sonuç yokken önerilecek ilçeler (il içi; komşuluk verisi yok):
// aranan metindeki ilçe hariç, önce kullanıcının ilçesi, sonra paylaşım yoğunluğu, sonra listedeki sıra.
export function ilceOnerileri({ ilceler = [], term = "", kendiIlcem = "", yogunluk = {}, adet = 3 }) {
  const t = trKucuk(term);
  const arananda = (d) => t.includes(trKucuk(d));
  const aday = ilceler.filter((d) => !arananda(d));
  const sirali = [...aday].sort((a, b) =>
    (b === kendiIlcem) - (a === kendiIlcem) || (yogunluk[b] || 0) - (yogunluk[a] || 0) || aday.indexOf(a) - aday.indexOf(b));
  return sirali.slice(0, adet);
}

// İlçe önerisine dokununca yeni arama metni: metindeki ilçeyi değiştir, yoksa yalnız ilçeyi ara.
export function ilceyleAra(term, ilceler, yeni) {
  const t = trKucuk(term);
  const eski = (ilceler || []).find((d) => t.includes(trKucuk(d)));
  if (!eski) return yeni;
  const i = t.indexOf(trKucuk(eski));
  return term.slice(0, i) + yeni + term.slice(i + eski.length);
}
