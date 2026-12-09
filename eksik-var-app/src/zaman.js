// Akış için zaman mantığı: saat bloğu, Bugün/Yarın/Hafta sonu süzgeci, "Bu akşam / Gece yarısı sonrası" grupları.
// Saf fonksiyonlar (node testleri: test/run.mjs). Tarihler cihazın yerel saatiyle karşılaştırılır;
// etkinlikteki dateISO + time da api.js'te aynı yerel saatle üretilir (toDateISO), yani tutarlıdır.
// Halı saha alışkanlığı: 00:00–03:59 başlayan maç bir önceki günün gecesine sayılır ("oyun günü").
// data.js'teki toDateISO/addDays ile aynı (bağımlılıksız kalsın diye burada; node testleri doğrudan içe aktarır)
const pad = (n) => String(n).padStart(2, "0");
export const toDateISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return toDateISO(d); };
const GUNLER = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

export const GECE_SINIRI = 4;             // 04:00'ten önce başlayan maç önceki günün gecesidir
export const YAKLASAN_DK = 120;           // başlamasına <2 saat kalan maç "yaklaşan"
const AKSAM_SAATI = 17;
const GUN_KISA = ["Paz.", "Pzt.", "Sal.", "Çar.", "Perş.", "Cuma", "Cmt."];
const GUN_UZUN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const AY = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

// Maçın başlangıcı (Date) — tarih bilinmiyorsa null
export function macBaslangic(ev) {
  if (!ev || !ev.dateISO || !/^\d{1,2}:\d{2}$/.test(ev.time || "")) return null;
  const d = new Date(`${ev.dateISO}T${ev.time.padStart(5, "0")}:00`);
  return isNaN(d) ? null : d;
}
const saatOf = (ev) => Number(String(ev.time || "").split(":")[0]);

// Oyun günü: gece yarısından sonraki (00:00–03:59) maçlar önceki güne sayılır
export function oyunGunu(ev) {
  if (!ev || !ev.dateISO) return null;
  return ev.time && saatOf(ev) < GECE_SINIRI ? addDays(ev.dateISO, -1) : ev.dateISO;
}
export const geceMi = (ev) => !!(ev && ev.dateISO && ev.time && saatOf(ev) < GECE_SINIRI);

// Bu haftanın (ya da bugün hafta sonuysa bugünün) Cumartesi–Pazar oyun günleri
function haftaSonu(now) {
  const bugun = toDateISO(now);
  const g = now.getDay();
  if (g === 0) return [bugun];                       // Pazar: yalnız bugün
  const cmt = addDays(bugun, 6 - g);
  return [cmt, addDays(cmt, 1)];
}

export const SEGMENTLER = ["bugun", "yarin", "hsonu", "tumu"];

// Maçın düştüğü segmentler (bir maç hem "bugün" hem "hafta sonu" olabilir)
export function segmentleri(ev, now = new Date()) {
  const g = oyunGunu(ev);
  if (!g) return [];
  const bugun = toDateISO(now), yarin = addDays(bugun, 1);
  const out = [];
  if (g === bugun) out.push("bugun");
  if (g === yarin) out.push("yarin");
  if (haftaSonu(now).includes(g)) out.push("hsonu");
  return out;
}
export const segmenteUyar = (ev, seg, now = new Date()) => seg === "tumu" || segmentleri(ev, now).includes(seg);

export function segmentSayilari(list, now = new Date()) {
  const say = { bugun: 0, yarin: 0, hsonu: 0, tumu: list.length };
  list.forEach((ev) => segmentleri(ev, now).forEach((s) => { say[s] += 1; }));
  return say;
}

// Açılış segmenti: bugün maç varsa "Bugün", yoksa "Tümü"
export const varsayilanSegment = (say) => (say.bugun > 0 ? "bugun" : "tumu");

// Boş segmentte "Yarın 2 maç var →" kısayolu için sıradaki dolu segment
export function sonrakiDoluSegment(seg, say) {
  const sira = ["bugun", "yarin", "hsonu"];
  for (const s of sira.slice(sira.indexOf(seg) + 1)) if (say[s] > 0) return s;
  return seg !== "tumu" && say.tumu > 0 ? "tumu" : null;
}

// Bölüm başlığı: "Bu akşam", "Gece yarısı sonrası", "Bugün", "Yarın", "Yarın gece", "Cumartesi 13 Ara"…
export function bolumAdi(ev, now = new Date()) {
  const g = oyunGunu(ev);
  if (!g) return "Diğer";
  const bugun = toDateISO(now), yarin = addDays(bugun, 1);
  const gece = geceMi(ev), aksam = saatOf(ev) >= AKSAM_SAATI;
  if (g === bugun) return gece ? "Gece yarısı sonrası" : aksam ? "Bu akşam" : "Bugün";
  if (g === yarin) return gece ? "Yarın gece" : "Yarın";
  const d = new Date(g + "T12:00:00");
  return `${GUN_UZUN[d.getDay()]} ${d.getDate()} ${AY[d.getMonth()]}${gece ? " · gece" : ""}`;
}

// Başlangıca göre sırala, bölüm başlıklarını araya koy: [{ kind:"baslik", id, baslik }, ev, ev, …]
export function gruplaBasliklarla(list, now = new Date()) {
  const zamanli = list.filter((e) => macBaslangic(e));
  const zamansiz = list.filter((e) => !macBaslangic(e));
  zamanli.sort((a, b) => macBaslangic(a) - macBaslangic(b));
  const out = []; let son = null;
  zamanli.forEach((e) => {
    const b = bolumAdi(e, now);
    if (b !== son) { out.push({ kind: "baslik", id: "baslik-" + b, baslik: b }); son = b; }
    out.push(e);
  });
  return zamansiz.length ? [...out, ...zamansiz] : out;
}

// Sol saat bloğu: { ust, saat, alt, yaklasan }
//  yaklaşan (<2 sa): "45 dk sonra" / 20:00 / "Bugün" (yeşil)
//  bugün: "Bugün" / 21:00 / "Perş."   ·   gece: "Cuma" / 00:30 / "gece"
//  diğer: "Yarın" | "Cmt" / 18:00 / "13 Ara"
export function saatBlogu(ev, now = new Date()) {
  const bas = macBaslangic(ev);
  const saat = ev && ev.time ? ev.time : ((ev && ev.date) || "").split("·").pop().trim();
  if (!bas) {
    const ust = ((ev && ev.date) || "").split("·")[0].trim();
    return { ust: ust || "", saat: saat || "–", alt: "", yaklasan: false };
  }
  const dk = Math.round((bas - now) / 60000);
  const bugun = toDateISO(now), yarin = addDays(bugun, 1);
  const takvimGunu = new Date(ev.dateISO + "T12:00:00");
  const gunAdi = ev.dateISO === bugun ? "Bugün" : ev.dateISO === yarin ? "Yarın" : GUN_UZUN[takvimGunu.getDay()];
  if (dk > 0 && dk < YAKLASAN_DK) {
    const ust = dk < 60 ? `${dk} dk sonra` : `${Math.floor(dk / 60)} sa ${dk % 60 ? (dk % 60) + " dk " : ""}sonra`;
    return { ust, saat: ev.time, alt: gunAdi, yaklasan: true };
  }
  // gece maçında takvim günü açıkça yazılır ("Cuma 00:30 · gece") ki hangi gece olduğu karışmasın
  if (geceMi(ev)) return { ust: GUN_UZUN[takvimGunu.getDay()], saat: ev.time, alt: "gece", yaklasan: false };
  if (ev.dateISO === bugun || ev.dateISO === yarin) return { ust: gunAdi, saat: ev.time, alt: GUN_KISA[takvimGunu.getDay()], yaklasan: false };
  return { ust: GUNLER[takvimGunu.getDay()], saat: ev.time, alt: `${takvimGunu.getDate()} ${AY[takvimGunu.getMonth()]}`, yaklasan: false };
}
