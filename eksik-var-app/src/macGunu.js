// Maç günü durumu ("Geliyorum / +10 dk geç / Gelemiyorum") — saf mantık; test/run.mjs içinden sınanır.
// Sunucu: supabase/mac-gunu.sql (set_match_day_status, yerine_birini_bul, send_event_reminders).

export const GUN_DURUMLARI = ["geliyor", "gec", "gelemiyor"];
export const GECIKME_DK = 10;
export const PENCERE_SAAT = 6;   // sunucuyla aynı: maçtan 6 saat önce → maç saati

// Bildirim kategorisi (send-push categoryId, push.js setNotificationCategoryAsync) ve düğme kimlikleri
export const KATEGORI = "mac_gunu";
export const EYLEM = { geliyorum: "geliyor", gelemiyorum: "gelemiyor" };

const macZamani = (ev) => {
  if (!ev) return null;
  if (ev.startsAt) { const d = new Date(ev.startsAt); return isNaN(d) ? null : d.getTime(); }
  if (!ev.dateISO || !ev.time) return null;
  const d = new Date(ev.dateISO + "T" + ev.time + ":00");
  return isNaN(d) ? null : d.getTime();
};

// Oyuncuya çip satırı gösterilsin mi? Kadrodaki (organizatör değil), iptal/oynanmamış, pencere içindeki maç.
export function gunDurumuAcik(ev, now = Date.now()) {
  if (!ev || ev.mine || !ev.joined) return false;
  if (ev.status !== "acik" && ev.status !== "doldu") return false;
  if (ev.ended || ev.checkedIn) return false;
  const t = macZamani(ev);
  if (t == null) return false;
  return now >= t - PENCERE_SAAT * 3600000 && now <= t;
}

// Organizatöre "Maç günü durumu" kartı: kendi maçı, açık/dolu, oynanmamış, pencere içinde
export function orgGunKartiAcik(ev, now = Date.now()) {
  if (!ev || !ev.mine) return false;
  if (ev.status !== "acik" && ev.status !== "doldu") return false;
  if (ev.ended) return false;
  const t = macZamani(ev);
  return t != null && now >= t - PENCERE_SAAT * 3600000 && now <= t;
}

// Çip etiketi
export function durumEtiketi(durum, gecikme = null) {
  if (durum === "geliyor") return "Geliyorum";
  if (durum === "gec") return gecikme ? `+${gecikme} dk geç` : "Geç kalacağım";
  if (durum === "gelemiyor") return "Gelemiyorum";
  return "";
}

// Organizatör kartı: kadro satırları (isim + durum), önce gelemiyor, sonra geç, sonra geliyor, sonra bildirmeyen
const SIRA = { gelemiyor: 0, gec: 1, geliyor: 2 };
export function kadroDurumlari(members = [], durumlar = {}) {
  const satirlar = (members || [])
    .filter((m) => m && m.id && !String(m.id).startsWith("g:"))
    .map((m) => {
      const d = durumlar[m.id] || null;
      return { id: m.id, name: m.name || "Oyuncu", durum: d ? d.durum : null, gecikme: d ? d.gecikme : null, yerineAcildi: !!(d && d.yerineAcildi) };
    });
  satirlar.sort((a, b) => (a.durum ? SIRA[a.durum] : 3) - (b.durum ? SIRA[b.durum] : 3));
  const say = (k) => satirlar.filter((s) => s.durum === k).length;
  return { satirlar, geliyor: say("geliyor"), gec: say("gec"), gelemiyor: say("gelemiyor"), bildirmeyen: satirlar.filter((s) => !s.durum).length };
}

// Push düğmesi → durum (bilinmeyen eylem ve bildirime dokunma: null)
export function eylemDurumu(actionIdentifier) {
  return Object.prototype.hasOwnProperty.call(EYLEM, actionIdentifier) ? EYLEM[actionIdentifier] : null;
}

// Bildirim listesi: maç günü hatırlatması mı?
export const macGunuBildirimi = (n) => !!n && n.type === "hatirlatma" && !!n.data && n.data.kategori === KATEGORI;
