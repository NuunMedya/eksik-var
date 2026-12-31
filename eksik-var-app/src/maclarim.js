// Maçlarım "eylem kutusu": maçları ve başvuruları bölümlere ayırır, satır başına durum çipi ve bir sonraki adımı üretir.
// Saf mantık — react-native içe aktarmaz; Node testleri (test/run.mjs) doğrudan çalıştırır.
import { nextStepFor } from "./journey.js";
import { toDateISO } from "./zaman.js";

export const FILTRELER = [
  { id: "hepsi", label: "Hepsi" },
  { id: "oyuncu", label: "Oyuncuyum" },
  { id: "organizator", label: "Organizatörüm" },
];

// data.js eventPhase ile aynı (data.js tema içe aktardığı için burada bağımsız)
export function macFazi(ev, now = new Date()) {
  if (ev.status === "iptal") return "iptal";
  if (ev.status === "tamamlandi") return "tamamlandi";
  if (ev.ended) return "oynandi";
  if (ev.dateISO && ev.dateISO === toDateISO(now)) return "bugun";
  return ev.status === "doldu" ? "dolu" : "acik";
}

const eksikSayisi = (ev) => Math.max(0, (ev.needed || 0) - (ev.filled || 0));
const kadroDolu = (ev) => ev.status === "doldu" || (typeof ev.needed === "number" && eksikSayisi(ev) === 0);
const ilkAd = (ev) => (ev.org && ev.org.name ? ev.org.name.split(" ")[0] : "Organizatör");

// Bir maç için benim geçerli başvurum (geri çekilmiş olanlar yok sayılır)
export function benimBasvurum(apps, evId) {
  return (apps || []).find((a) => a && a.eventId === evId && a.who === "me" && a.status !== "iptal") || null;
}

// Yedek teklifinin kalan süresi: "1 sa 40 dk" | "25 dk" | "doldu" | null (süre bilinmiyor)
export function kalanSure(iso, now = new Date()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const dk = Math.ceil((t - now.getTime()) / 60000);
  if (dk <= 0) return "doldu";
  const sa = Math.floor(dk / 60), kalanDk = dk % 60;
  if (!sa) return `${kalanDk} dk`;
  return kalanDk ? `${sa} sa ${kalanDk} dk` : `${sa} sa`;
}

// tone: kit (mavi) | warn (sarı) | danger (kırmızı) | pitch (yeşil) | faint (gri)
function satirYap(ev, app, bolum, now, rated) {
  const phase = macFazi(ev, now);
  const sat = { ev, app, bolum, phase, chip: null, next: null, actions: null };
  if (bolum === "bekliyor") {
    if (app.invited && app.fromWaitlist) {
      sat.chip = { text: "Yedek teklifi", tone: "warn" };
      const kalan = kalanSure(app.offerExpiresIso, now);
      sat.alt = kalan === "doldu" ? "Teklifin süresi doldu · sıradakine geçiyor"
        : kalan ? `Yedek sırası açıldı · ${kalan} içinde onayla`
        : app.offerExpiresAt ? `Yedek sırası açıldı · ${app.offerExpiresAt}'ye kadar` : "Yedek sırası açıldı";
      sat.actions = { accept: "Yeri al", decline: "Geç" };
    } else if (app.invited) {
      sat.chip = { text: "Davet", tone: "kit" };
      sat.alt = `${ilkAd(ev)} davet etti`;
      sat.actions = { accept: "Varım", decline: "Yokum" };
    } else {
      sat.chip = { text: "Son onay", tone: "kit" };
      sat.alt = `${ilkAd(ev)} seni onayladı`;
      sat.actions = { accept: "Onayla", decline: null };   // vazgeçmek maç detayında (onay sorusuyla)
    }
    return sat;
  }
  if (bolum === "basvuru") {
    if (app.status === "reddedildi") {
      sat.chip = { text: "Alınmadın", tone: "faint" };
      sat.next = { text: "Bu kadroya alınmadın · benzer maçlara bak", tone: "faint" };
    } else if (app.status === "orgBekliyor") {   // onaylanmıştı ama kadro doldu
      sat.chip = { text: "Yer doldu", tone: "warn" };
      sat.next = { text: "Yer doldu · yedek listesine yazıl", tone: "warn" };
    } else {
      sat.chip = { text: "Başvurdun", tone: "kit" };
      sat.next = { text: "Organizatör bakıyor ⏳", tone: "kit" };
    }
    return sat;
  }
  // yaklaşan / geçmiş
  if (ev.mine) {
    const eksik = eksikSayisi(ev);
    if (bolum === "yaklasan") sat.chip = eksik > 0 && ev.kind !== "rakip" ? { text: `${eksik} eksik`, tone: "danger" } : { text: "Kadro tamam", tone: "pitch" };
  } else if (bolum === "yaklasan") {
    sat.chip = { text: "Kadroda ✓", tone: "pitch" };
  }
  if (bolum === "gecmis") {
    if (phase === "tamamlandi" && !rated) sat.chip = { text: "Puanla", tone: "kit" };
    else if (phase === "iptal") sat.chip = { text: "İptal", tone: "faint" };
  }
  const adim = nextStepFor(ev, { phase, myApp: app, rated });
  if (adim) {
    const tone = ev.mine && phase === "acik" && eksikSayisi(ev) > 0 && ev.kind !== "rakip" ? "danger" : bolum === "gecmis" ? "kit" : "pitch";
    sat.next = { text: `${adim.title} · ${adim.next}`, tone };
  }
  return sat;
}

/**
 * events: uygulamadaki maç listesi; apps: başvurular (who === "me" olanlar benim).
 * filtre: hepsi | oyuncu | organizator; ratedIds: puanladığım maçlar.
 * Dönüş: { bekliyor, basvuru, yaklasan, gecmis, bekleyenSayi } — bekleyenSayi süzgeçten bağımsızdır (başlık rozeti).
 */
export function maclarimBolumleri(events = [], apps = [], { filtre = "hepsi", ratedIds = [], now = new Date() } = {}) {
  const sonuc = { bekliyor: [], basvuru: [], yaklasan: [], gecmis: [], bekleyenSayi: 0 };
  const uygun = (ev) => filtre === "hepsi" || (filtre === "organizator" ? !!ev.mine : !ev.mine);
  for (const ev of events) {
    if (!ev || ev.id == null) continue;
    const app = benimBasvurum(apps, ev.id);
    const benim = ev.joined || ev.mine;
    let bolum = null;
    if (benim) {
      bolum = ev.ended || ev.status === "tamamlandi" || ev.status === "iptal" ? "gecmis" : "yaklasan";
    } else if (app && !ev.ended && ev.status !== "iptal" && ev.status !== "tamamlandi") {
      if (app.status === "orgBekliyor" && (app.invited || !kadroDolu(ev))) bolum = "bekliyor";
      else if (app.status === "beklemede" || app.status === "orgBekliyor") bolum = "basvuru";
      else if (app.status === "reddedildi" && !app.invited) bolum = "basvuru";   // reddettiğim davetler gösterilmez
    }
    if (!bolum) continue;
    if (bolum === "bekliyor") sonuc.bekleyenSayi++;
    if (!uygun(ev)) continue;
    sonuc[bolum].push(satirYap(ev, app, bolum, now, ratedIds.includes(ev.id)));
  }
  const zaman = (s) => `${s.ev.dateISO || "9999-12-31"}T${(s.ev.time || "23:59").padStart(5, "0")}`;
  for (const k of ["bekliyor", "basvuru", "yaklasan"]) sonuc[k].sort((a, b) => zaman(a).localeCompare(zaman(b)));
  sonuc.gecmis.sort((a, b) => zaman(b).localeCompare(zaman(a)));
  sonuc.gecmis = sonuc.gecmis.slice(0, 20);
  return sonuc;
}
