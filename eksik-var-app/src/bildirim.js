// Bildirim ekranının saf mantığı: gün grupları ve satır içi "Varım / Yokum" durumu.
// Bağımlılığı yok; test/run.mjs içinden doğrudan sınanır.

const GUN_KISA = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
export const GRUP_SIRASI = ["bugun", "dun", "hafta", "eski"];
export const GRUP_BASLIK = { bugun: "BUGÜN", dun: "DÜN", hafta: "BU HAFTA", eski: "DAHA ESKİ" };

const gunBasi = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// Bildirimin hangi gün grubuna düştüğü. Canlı veride `at` (created_at ISO) vardır;
// örnek veride yalnız ekrandaki `time` etiketi ("14:05", "Dün", "Cum", "3.12") bulunur.
export function gunGrubu(n, now = new Date()) {
  if (n && n.at) {
    const d = new Date(n.at);
    if (!isNaN(d)) {
      const fark = Math.round((gunBasi(now) - gunBasi(d)) / 86400000);
      if (fark <= 0) return "bugun";
      if (fark === 1) return "dun";
      if (fark < 7) return "hafta";
      return "eski";
    }
  }
  const t = String((n && n.time) || "").trim();
  if (/^\d{1,2}:\d{2}$/.test(t)) return "bugun";
  if (t === "Dün") return "dun";
  if (GUN_KISA.includes(t)) return "hafta";
  return "eski";
}

// SectionList bölümleri: [{ key, data }] — boş gruplar atlanır, sıra korunur.
export function bildirimBolumleri(notifs, now = new Date()) {
  const kova = { bugun: [], dun: [], hafta: [], eski: [] };
  (notifs || []).forEach((n) => kova[gunGrubu(n, now)].push(n));
  return GRUP_SIRASI.filter((k) => kova[k].length > 0).map((k) => ({ key: k, data: kova[k] }));
}

// Satırdan yanıt verilebilen bildirim türleri
// Maç günü hatırlatması (supabase/mac-gunu.sql: data.kategori = "mac_gunu") → "Geliyorum / Gelemiyorum"
export const macGunuHatirlatma = (n) => !!n && n.type === "hatirlatma" && !!n.data && n.data.kategori === "mac_gunu";
export const yanitlanabilir = (n) => !!n && (n.type === "varmisin" || n.type === "davet" || macGunuHatirlatma(n));

const olayId = (n) => { const d = (n && n.data) || {}; return d.event_id || d.eventId || null; };
export const bildirimOlayi = olayId;

// Satırın canlı durumu — bildirime değil maçın ve başvurunun bugünkü hâline göre çizilir.
//   null                      → satırda hap gösterilmez (yalnız dokunup açılır)
//   { durum: "bekliyor" }     → Varım / Yokum hapları
//   { durum: "varim"|"yokum" } → "Varım ✓ · Organizatöre iletildi"
//   { durum: "kapali", neden } → hap yok, neden yazılır (iptal, doldu, oynandı)
// ev: maç; myAnswer: var mısın anketindeki oyum; pollClosed: anket kapandı mı; app: bana gelen davet başvurusu.
// İptal her şeyden önce gelir: önceden "Varım" demiş olsan da satır iptali gösterir.
export function yanitDurumu(n, { ev = null, myAnswer = null, pollClosed = false, app = null } = {}) {
  if (!yanitlanabilir(n) || !ev) return null;
  if (n.type === "davet" && !app) return null;
  if (ev.status === "iptal") return { durum: "kapali", neden: "Maç iptal edildi" };
  if (macGunuHatirlatma(n)) {
    // ev.myGunDurumu: { durum: "geliyor"|"gec"|"gelemiyor" } (yalnız kadrodaysam); geç kalan da "geliyor" sayılır
    if (!ev.joined || ev.mine) return null;
    const dm = ev.myGunDurumu && ev.myGunDurumu.durum;
    if (dm === "geliyor" || dm === "gec") return { durum: "varim" };
    if (dm === "gelemiyor") return { durum: "yokum" };
    if (ev.ended || ev.status === "tamamlandi") return { durum: "kapali", neden: "Maç oynandı" };
    return { durum: "bekliyor" };
  }
  if (n.type === "davet") {
    if (app.status === "onaylandi") return { durum: "varim" };
    if (app.status === "reddedildi" || app.status === "iptal") return { durum: "yokum" };
  } else if (myAnswer === "varim" || myAnswer === "yokum") {
    return { durum: myAnswer };
  }
  if (ev.ended || ev.status === "tamamlandi") return { durum: "kapali", neden: "Maç oynandı" };
  if (n.type === "varmisin" && pollClosed) return { durum: "kapali", neden: "Anket kapandı" };
  if (n.type === "davet" && (ev.status === "doldu" || (typeof ev.needed === "number" && ev.filled >= ev.needed))) {
    return { durum: "kapali", neden: "Kadro doldu" };
  }
  return { durum: "bekliyor" };
}
