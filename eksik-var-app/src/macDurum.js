// Bildirimden, push dokunuşundan ya da derin bağlantıdan açılan maç cihazdaki listede yoksa ne gösterileceği.
// Saf mantık (test/run.mjs): LiveApp tek maçı sunucudan çeker (api.getEvent), sonucu buraya verir.
//
// yukleme: { durum: "yukleniyor" | "hata" | "tamam", ev: eşlenmiş maç | null }
// Dönüş: { tip: "ac", hedef } → maçı o görünümde aç; aksi halde durum kartı:
//   "yukleniyor" | "hata" | "iptal" | "doldu" (puanlama kapandı) | "sehir" (başka şehir) | "yok" (ulaşılamıyor)
export const MAC_GORUNUMLERI = ["event", "attendance", "rate"];
const ACIK = ["acik", "doldu"];

export function macKarti({ hedef = "event", yukleme, sehir = null, tur = null, puanlanacakVar = true, puanladim = false, zorla = false } = {}) {
  if (!yukleme || yukleme.durum === "yukleniyor") return { tip: "yukleniyor" };
  if (yukleme.durum === "hata") return { tip: "hata" };
  const ev = yukleme.ev;
  if (!ev) return { tip: "yok" };
  if (ev.status === "iptal") return { tip: "iptal" };
  if (ev.status === "tamamlandi") {
    if (hedef === "rate") {
      if (puanladim) return { tip: "ac", hedef: "event" };        // zaten puanladı: maç özetini aç
      return puanlanacakVar ? { tip: "ac", hedef: "rate" } : { tip: "doldu" };
    }
    return { tip: "ac", hedef: "event" };
  }
  if (!ACIK.includes(ev.status)) return { tip: "yok" };
  // Açık maç: yoklama yalnız organizatörün biten maçında; puanlama tamamlanmadan açılmaz → maç detayı
  if (hedef === "attendance") return { tip: "ac", hedef: ev.mine && ev.ended ? "attendance" : "event" };
  // Başka şehirdeki yabancı maç: önce kısa açıklama (görevli hakem/medya doğrudan açar)
  const yabanci = !ev.mine && !ev.joined && tur !== "gorev";
  if (!zorla && yabanci && sehir && ev.city && ev.city !== sehir) return { tip: "sehir" };
  return { tip: "ac", hedef: "event" };
}

// Bildirim listesinde soluk "Kapandı" çipi: maç iptal edildi ya da artık bulunamıyor
export function bildirimKapali(evId, events = [], yuklemeler = {}) {
  if (!evId) return false;
  const e = events.find((x) => x.id === evId);
  if (e) return e.status === "iptal";
  const y = yuklemeler[evId];
  return !!(y && y.durum === "tamam" && (!y.ev || y.ev.status === "iptal"));
}

export function bildirimEvId(n) {
  const d = (n && n.data) || {};
  return d.event_id || d.eventId || null;
}
