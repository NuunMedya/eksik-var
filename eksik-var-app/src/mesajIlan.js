/* WhatsApp mesajından ilan: organizatörün gruba yazdığı serbest metni ilan formunun alanlarına çevirir.
   Ağ, yapay zekâ yok; telefonda anında çalışır. Anlaşılmayan alan boş kalır, form zaten eksikleri gösterir.
   Örnek: "Yarın 21:00 Çankaya Yıldız Halı Saha, 2 kişi eksik, 1 kaleci lazım, kişi başı 150 tl"
   mesajdanIlan(metin, { simdi, il, ilceler, iller }) → { alanlar: {...forma yazılacaklar}, bulunan: ["Tarih", ...] } */
import { addDays, toDateISO, GUNLER_UZUN, POSITIONS, SPORT_FORMATS, DEFAULT_FORMAT, matchDateISO } from "./data";

const kucuk = (s) => String(s || "").toLocaleLowerCase("tr-TR");
// Karşılaştırma için: Türkçe harfleri sadeleştir (Çankaya ~ cankaya, Keçiören ~ kecioren)
const sade = (s) => kucuk(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ç/g, "c").replace(/ö/g, "o").replace(/ü/g, "u");
const kacis = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const kelimeVar = (metinSade, ad) => new RegExp(`(^|[^a-z0-9])${kacis(sade(ad))}([^a-z0-9]|$)`).test(metinSade);

const SAYILAR = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, tek: 1 };
const sayiOku = (s) => (s == null ? null : /^\d+$/.test(s) ? Number(s) : SAYILAR[sade(s)] ?? null);
const SAYI = "(\\d{1,2}|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on|tek)";

const GUN_ADLARI = [["pazartesi", 1], ["sali", 2], ["carsamba", 3], ["persembe", 4], ["cumartesi", 6], ["cuma", 5], ["pazar", 0]];
const AY_ADLARI = ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"];

// Mevki eş anlamlıları (sade biçimde)
const MEVKI_ES = {
  kaleci: ["kaleci", "kaleciye", "kalecimiz", "kale"],
  defans: ["defans", "defansci", "stoper", "bek", "savunma"],
  orta: ["orta saha", "ortasaha", "orta sahaci", "ortasahaci", "ortaci"],
  forvet: ["forvet", "santrafor", "golcu", "hucumcu"],
  guard: ["guard", "oyun kurucu"], forvet_b: ["forvet"], pivot: ["pivot", "uzun"],
  pasor: ["pasor"], smacor: ["smacor"], orta_v: ["orta oyuncu", "orta oyuncusu"], libero: ["libero"],
};

function kategoriBul(m) {
  if (/basket/.test(m)) return 2;
  if (/voley/.test(m)) return 3;
  if (/(^|[^a-z])tenis/.test(m)) return 4;
  return 1;
}

// Gün: bugün/yarın/öbür gün, hafta günü (bugün dahil en yakın), 31.12 / 31/12 / 31 aralık
function gunBul(m, simdi) {
  const bugun = toDateISO(simdi);
  if (/(obur|ertesi) ?gun/.test(m)) return { gun: addDays(bugun, 2), etiket: "öbür gün" };
  if (/yarin/.test(m)) return { gun: addDays(bugun, 1), etiket: "yarın" };
  // Tarih: "31/12" her zaman tarih; "31.12" yalnız saat olamıyorsa (gün 24+ ya da yıl yazılmış) tarih — "20.30" saattir
  for (const x of m.matchAll(/(^|[^\d])(\d{1,2})([./])(\d{1,2})(?:[./](\d{2,4}))?(?![\d:])/g)) {
    const g = Number(x[2]), a = Number(x[4]);
    if (!(g >= 1 && g <= 31 && a >= 1 && a <= 12)) continue;
    if (x[3] === "." && !x[5] && g <= 23) continue;
    const d = isoGunAy(simdi, g, a); if (d) return { gun: d, etiket: "tarih" };
  }
  const ayli = m.match(new RegExp(`(^|[^\\d])(\\d{1,2}) (${AY_ADLARI.join("|")})`));
  if (ayli) { const d = isoGunAy(simdi, Number(ayli[2]), AY_ADLARI.indexOf(ayli[3]) + 1); if (d) return { gun: d, etiket: "tarih" }; }
  for (const [ad, wd] of GUN_ADLARI) {
    if (kelimeVar(m, ad) || new RegExp(`(^|[^a-z])${ad}(ya|ye|a|e|i|ı|günü|gunu|aksami|aksam)`).test(m)) {
      const fark = (wd - simdi.getDay() + 7) % 7;
      return { gun: addDays(bugun, fark), etiket: ad };
    }
  }
  if (/bugun|bu aksam|bu gece|aksama/.test(m)) return { gun: bugun, etiket: "bugün" };
  return null;
}
function isoGunAy(simdi, g, a) {
  let yil = simdi.getFullYear();
  const d = new Date(yil, a - 1, g, 12);
  if (d.getMonth() !== a - 1) return null;
  if (toDateISO(d) < toDateISO(simdi)) d.setFullYear(yil + 1);   // 2 Ocak, Aralık sonunda yazıldıysa → gelecek yıl
  return toDateISO(d);
}

// Saat: 21:00, 21.30, saat 21, 21'de, akşam 9, gece 12, 00:30
function saatBul(m) {
  let sa = null, dk = 0;
  const tam = m.match(/(^|[^\d])([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)/);
  if (tam) { sa = Number(tam[2]); dk = Number(tam[3]); }
  if (sa == null) {
    const k1 = m.match(/saat ([01]?\d|2[0-4])(?!\d)/);
    const k2 = m.match(/(^|[^\d])([01]?\d|2[0-4]) ?['’]?(de|da|te|ta|deki|daki)(?![a-z])/);
    if (k1) sa = Number(k1[1]); else if (k2) sa = Number(k2[2]);
  }
  if (sa == null) {
    const kelime = m.match(/(aksam|gece|sabah|ogle(den sonra)?) (saat )?([01]?\d|2[0-4])(?!\d)/);
    if (kelime) sa = Number(kelime[4]);
  }
  if (sa == null) return null;
  if (sa === 24) sa = 0;
  // "akşam 9" → 21, "gece 12" → 00, "gece 1" → 01; sabah açıkça yazılmadıysa 1–7 arası akşamdır
  if (/aksam|ogleden sonra/.test(m) && sa >= 1 && sa <= 11) sa += 12;
  else if (/gece/.test(m) && sa === 12) sa = 0;
  else if (/gece/.test(m) && sa >= 8 && sa <= 11) sa += 12;
  else if (!/sabah|gece/.test(m) && sa >= 1 && sa <= 7) sa += 12;
  return `${String(sa).padStart(2, "0")}:${String(dk).padStart(2, "0")}`;
}

// Kaç kişi eksik ve hangi mevkiler
function kadroBul(m, cat) {
  const needs = {};
  for (const p of POSITIONS[cat] || []) {
    for (const es of MEVKI_ES[p.id] || []) {
      if (p.id === "kaleci" && es === "kale" && !/kale lazim|kaleye/.test(m)) continue;
      const r = new RegExp(`(?:(?:^|[^a-z0-9])${SAYI} ?(?:tane |adet )?)?${kacis(es)}(?:ler|lar)?(?![a-z])`);
      const x = m.match(r);
      if (x) { needs[p.id] = Math.max(needs[p.id] || 0, sayiOku(x[1]) || 1); break; }
    }
  }
  let needed = null;
  const k = m.match(new RegExp(`(?:^|[^a-z0-9])${SAYI} ?(?:kisi|kisilik|oyuncu|adam|arkadas)?(?: daha)? ?(?:eksik|eksigiz|lazim|araniyor|ariyoruz|gerek)`))
    || m.match(new RegExp(`eksik(?:imiz)?(?: var)?[: ]+${SAYI}(?![\\d:.])`))
    || m.match(new RegExp(`(?:^|[^a-z0-9])${SAYI} (?:kisi|oyuncu|adam)(?![a-z])`));
  if (k) needed = sayiOku(k[1]);
  const toplam = Object.values(needs).reduce((a, b) => a + b, 0);
  if (needed == null && toplam > 0) needed = toplam;
  if (needed != null && toplam > needed) needed = toplam;
  return { needed, needs };
}

// Ücret: kişi başı 150 / 150 tl / 150₺ / saha 2000 / toplam 2000 / ücretsiz
function ucretBul(m) {
  if (/ucretsiz|bedava|para yok|parasiz|ucret yok/.test(m)) return { priceMode: "ucretsiz", price: "", totalCost: "" };
  for (const x of m.matchAll(/(saha ucreti|saha parasi|toplam|tamami|saha)[: ]*(\d{3,5})(?!\d)/g)) {
    if (x[1] === "saha" && (/hali ?$/.test(m.slice(0, x.index)) || Number(x[2]) < 500)) continue;   // "halı saha 150 tl" kişi başıdır
    return { priceMode: "bol", totalCost: x[2], price: "" };
  }
  const kisi = m.match(/(?:kisi ?basi|kisi basina|kisi|adam basi|adambasi)[: ]*(\d{2,4})/) || m.match(/(\d{2,4}) ?(?:tl|₺|lira)(?: kisi ?basi)?/);
  if (kisi) return { priceMode: "kisi", price: kisi[1], totalCost: "" };
  return null;
}

// Format: 7v7, 7'ye 7, 7-7, 6+1 (= 7v7)
function formatBul(m, cat) {
  let n = null;
  const a = m.match(/(\d{1,2}) ?(?:v|vs|x|-|'?(?:ye|ya|e|a)|’?(?:ye|ya|e|a)) ?(\d{1,2})(?!\d)/);
  if (a && a[1] === a[2]) n = Number(a[1]);
  const b = m.match(/(\d{1,2}) ?\+ ?1(?!\d)/);
  if (!n && b) n = Number(b[1]) + 1;
  if (!n) return null;
  const f = (SPORT_FORMATS[cat] || []).find((x) => x.id === `${n}v${n}` || x.id === `${n}x${n}`);
  return f ? { format: f.id, capacity: String(f.players) } : null;
}

function seviyeBul(m) {
  if (/baslangic|acemi|yeni baslayan/.test(m)) return "Başlangıç";
  if (/iyi seviye|ileri|profesyonel|lisansli|sert maç|sert mac/.test(m)) return "İleri";
  if (/orta seviye|orta duzey/.test(m)) return "Orta";
  return null;
}

// Saha adı: 1–3 kelime + "Halı Saha / Spor Tesisi / Arena / Spor Kompleksi / Park"
// Baştaki ilçe/şehir adı, gün/saat kelimeleri ve "23'te" gibi parçalar atılır; küçük harfle yazıldıysa baş harfler büyütülür.
const SAHA_EK = "(hali ?saha(?:si)?|spor tesis(?:i|leri)|arena|spor kompleksi|spor merkezi|park)";
const DURAK = new Set(["bugun", "yarin", "bu", "aksam", "gece", "sabah", "saat", "mac", "var", "da", "de", "ve", "selam", "arkadaslar", "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar"]);
const buyukHarf = (w) => w.charAt(0).toLocaleUpperCase("tr-TR") + w.slice(1);
function sahaBul(metin, yerAdlari) {
  const kelimeler = metin.replace(/[,;!?()]/g, " ").split(/\s+/).filter(Boolean);
  const sadeK = kelimeler.map((w) => sade(w).replace(/['’].*$/, ""));
  for (let i = 0; i < kelimeler.length; i++) {
    // ek 1 ya da 2 kelime olabilir ("halı saha", "spor tesisi"); eşleşen ilk yeri bul
    let ekUzunluk = 0;
    for (const n of [2, 1]) {
      const parca = sadeK.slice(i, i + n).join(" ");
      if (new RegExp(`^${SAHA_EK}$`).test(parca)) { ekUzunluk = n; break; }
    }
    if (!ekUzunluk) continue;
    let bas = i;
    while (bas > 0 && i - bas < 3) {
      const w = kelimeler[bas - 1], ws = sadeK[bas - 1];
      if (/^\d/.test(w) || /['’]/.test(w) || DURAK.has(ws) || yerAdlari.has(ws) || ws.length < 2) break;
      bas--;
    }
    // "Keçiören Arena": önünde yalnız yer adı varsa o da adın parçasıdır
    if (bas === i && i > 0 && yerAdlari.has(sadeK[i - 1]) && !/^\d/.test(kelimeler[i - 1])) bas = i - 1;
    if (bas === i) continue;   // adı olmayan "halı saha" (ör. "yarın halı saha var") saha adı sayılmaz
    // "Gol Park Halı Saha": arkasından ikinci bir ek geliyorsa onu da al
    let son = i + ekUzunluk;
    for (const n of [2, 1]) { if (new RegExp(`^${SAHA_EK}$`).test(sadeK.slice(son, son + n).join(" "))) { son += n; break; } }
    const ad = [...kelimeler.slice(bas, i), ...kelimeler.slice(i, son).map((w) => w.replace(/['’].*$/, ""))]
      .map((w) => (w === w.toLocaleLowerCase("tr-TR") ? buyukHarf(w) : w)).join(" ");
    return ad.slice(0, 60);
  }
  return null;
}

export function mesajdanIlan(metin, { simdi = new Date(), il = "", ilceler = [], iller = [], ilcelerOf = null } = {}) {
  const ham = String(metin || "").trim();
  if (!ham) return { alanlar: {}, bulunan: [] };
  const m = sade(ham).replace(/\s+/g, " ");
  const alanlar = {}; const bulunan = [];

  const cat = kategoriBul(m);
  alanlar.cat = cat;
  if (cat !== 1) bulunan.push("Spor");

  // Şehir başka yazılmışsa (ör. "İzmir Bornova") onu al
  let sehir = il, sehirIlceleri = ilceler;
  for (const ad of iller) {
    if (ad !== il && kelimeVar(m, ad)) { sehir = ad; sehirIlceleri = ilcelerOf ? ilcelerOf(ad) : []; alanlar.city = ad; bulunan.push("Şehir"); break; }
  }
  const ilce = [...sehirIlceleri].sort((a, b) => b.length - a.length).find((ad) => kelimeVar(m, ad));
  if (ilce) { alanlar.district = ilce; bulunan.push("İlçe"); }

  const g = gunBul(m, simdi);
  const saat = saatBul(m);
  const gun = g ? g.gun : toDateISO(simdi);
  if (saat) {
    alanlar.time = saat;
    alanlar.dateISO = matchDateISO(gun, saat);
    bulunan.push("Saat");
  } else if (g) alanlar.dateISO = gun;
  if (alanlar.dateISO) { alanlar.weekday = new Date(alanlar.dateISO + "T12:00:00").getDay(); if (g) bulunan.push("Gün"); }

  const yerAdlari = new Set([...sehirIlceleri, ...iller, il].filter(Boolean).map((x) => sade(x)));
  const saha = sahaBul(ham, yerAdlari);
  if (saha) { alanlar.venue = saha; bulunan.push("Saha"); }

  const fm = formatBul(m, cat);
  if (fm) { Object.assign(alanlar, fm); bulunan.push("Format"); }
  else if (cat !== 1) { const f = (SPORT_FORMATS[cat] || []).find((x) => x.id === DEFAULT_FORMAT[cat]); if (f) Object.assign(alanlar, { format: f.id, capacity: String(f.players) }); }

  const kd = kadroBul(m, cat);
  if (kd.needed != null) {
    const kap = Number(alanlar.capacity || (cat === 1 ? 14 : 10));
    alanlar.needed = String(Math.min(kd.needed, Math.max(1, kap - 1)));
    bulunan.push(`${alanlar.needed} eksik`);
  }
  if (Object.keys(kd.needs).length) { alanlar.needs = kd.needs; bulunan.push("Mevki"); }

  const uc = ucretBul(m);
  if (uc) { Object.assign(alanlar, uc); bulunan.push("Ücret"); }

  const sv = seviyeBul(m);
  if (sv) { alanlar.level = sv; bulunan.push("Seviye"); }

  // Başlık: "Cuma 21:00 · Yıldız Halı Saha" (organizatör değiştirebilir)
  if (alanlar.dateISO || saat) {
    // gece yarısından sonraki seans önceki günün gecesidir: "Pazar gecesi 00:30 maçı"
    const wd = new Date(gun + "T12:00:00").getDay();
    const gece = saat && Number(saat.slice(0, 2)) < 6;
    alanlar.title = `${GUNLER_UZUN[wd]}${gece ? " gecesi" : ""}${saat ? " " + saat : ""} maçı`.slice(0, 60);
  }
  alanlar.desc = ham.slice(0, 500);
  return { alanlar, bulunan, sehir };
}
