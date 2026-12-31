// Maç düzenleme: "Neler değişti" özeti ve "Değişti" rozeti (saf mantık; bağımlılık yok → node testleri)
// Sunucu (duzenleme-bildirim.sql) farkı kendisi hesaplar ve bildirimi yalnız ÖNEMLİ alanlar değiştiyse gönderir:
// tarih/saat, saha, ilçe, ücret, kadro (kapasite), seviye. Buradaki "onemli" bayrağı aynı listeyi izler.

const gunAy = (iso) => { const [, m, d] = String(iso || "").split("-"); return d && m ? `${d}.${m}` : String(iso || ""); };
const tl = (v) => { const n = Number(v) || 0; return n === 0 ? "Ücretsiz" : `${n}₺`; };

// initial: düzenlenen maç (mapEvent biçimi); f: CreateScreen formu (onCreate'e giden nesne)
export function formFarki(initial, f) {
  if (!initial || !f) return [];
  const satir = [];
  const ekle = (alan, etiket, eski, yeni, onemli) => {
    if (String(eski ?? "") !== String(yeni ?? "")) satir.push({ alan, etiket, eski: String(eski ?? ""), yeni: String(yeni ?? ""), onemli });
  };
  if (initial.dateISO !== f.dateISO) {
    satir.push({ alan: "tarih", etiket: "Tarih", eski: `${gunAy(initial.dateISO)} ${initial.time}`, yeni: `${gunAy(f.dateISO)} ${f.time}`, onemli: true });
  } else {
    ekle("saat", "Saat", initial.time, f.time, true);
  }
  ekle("saha", "Saha", (initial.venue || "").trim(), (f.venue || "").trim(), true);
  ekle("ilce", "İlçe", initial.district || "", f.district || "", true);
  if (Number(initial.price || 0) !== Number(f.price || 0)) satir.push({ alan: "ucret", etiket: "Ücret", eski: tl(initial.price), yeni: tl(f.price), onemli: true });
  if (Number(initial.capacity) !== Number(f.capacity)) satir.push({ alan: "kadro", etiket: "Kadro", eski: `${initial.capacity} kişi`, yeni: `${f.capacity} kişi`, onemli: true });
  ekle("seviye", "Seviye", initial.level || "Farketmez", f.level || "Farketmez", true);
  if (Number(initial.needed) !== Number(f.needed)) satir.push({ alan: "eksik", etiket: "Eksik", eski: String(initial.needed), yeni: String(f.needed), onemli: false });
  ekle("baslik", "Başlık", (initial.title || "").trim(), (f.title || "").trim(), false);
  const desc0 = initial.desc === "Detaylar için mesaj atabilirsin." ? "" : (initial.desc || "");
  if ((desc0 || "").trim() !== (f.desc || "").trim()) satir.push({ alan: "aciklama", etiket: "Açıklama", eski: "", yeni: "güncellendi", onemli: false });
  // Bildirim gerektirmeyen ama kaydedilen diğer alanlar: fark sayılır (Kaydet açık kalır), sessiz kayıt
  const acik = (v) => (v ? "açık" : "kapalı");
  const mevki = (o) => JSON.stringify(Object.entries(o || {}).filter(([, n]) => Number(n) > 0).map(([k, n]) => [k, Number(n)]).sort());
  if (initial.cat != null && f.cat != null && Number(initial.cat) !== Number(f.cat)) satir.push({ alan: "spor", etiket: "Spor", eski: "", yeni: "güncellendi", onemli: false });
  if (initial.city && f.city && initial.city !== f.city) satir.push({ alan: "il", etiket: "İl", eski: initial.city, yeni: f.city, onemli: false });
  if (mevki(initial.needs) !== mevki(f.needs)) satir.push({ alan: "mevki", etiket: "Mevkiler", eski: "", yeni: "güncellendi", onemli: false });
  if (initial.format && f.format && initial.format !== f.format) satir.push({ alan: "format", etiket: "Format", eski: initial.format, yeni: f.format, onemli: false });
  if ((initial.kind || "oyuncu") === "rakip") {
    ekle("takim", "Takım", initial.teamName || "", f.teamName || "", false);
    ekle("sahaSecimi", "Saha", initial.venueMode || "bizde", f.venueMode || "bizde", false);
    ekle("ucretModu", "Ücret", initial.costMode || "yari_yariya", f.costMode || "yari_yariya", false);
  }
  if (Number(initial.offlineRegulars || 0) !== Number(f.offlineRegulars || 0)) satir.push({ alan: "duzenli", etiket: "Düzenli", eski: String(initial.offlineRegulars || 0), yeni: String(f.offlineRegulars || 0), onemli: false });
  if (Number(initial.totalCost || 0) !== Number(f.totalCost || 0)) satir.push({ alan: "toplam", etiket: "Saha ücreti", eski: tl(initial.totalCost), yeni: tl(f.totalCost), onemli: false });
  const g = initial.gorev || {};
  if (f.gorevHakem != null && !!g.hakem !== !!f.gorevHakem) satir.push({ alan: "hakem", etiket: "Hakem", eski: acik(g.hakem), yeni: acik(f.gorevHakem), onemli: false });
  if (f.gorevMedya != null && !!g.medya !== !!f.gorevMedya) satir.push({ alan: "medya", etiket: "Kameraman", eski: acik(g.medya), yeni: acik(f.gorevMedya), onemli: false });
  if (f.hizli != null && (initial.kind || "oyuncu") !== "rakip" && !!initial.hizli !== !!f.hizli) satir.push({ alan: "hizli", etiket: "Hızlı katılım", eski: acik(initial.hizli), yeni: acik(f.hizli), onemli: false });
  return satir;
}

export const onemliVar = (satirlar) => satirlar.some((s) => s.onemli);

// a: event_update_audience yanıtı {kadro, bekleyen, yedek} ya da null (sunucuda RPC yok / hata)
export function alicilarMetni(a, satirlar) {
  if (!satirlar.length) return "Değişiklik yok";
  if (!onemliVar(satirlar)) return "Bildirim gönderilmez · sessiz kayıt";
  if (!a) return "Kadroya, bekleyenlere ve yedeklere bildirim gidecek";
  const parca = [];
  if (a.kadro) parca.push(`${a.kadro} kadro`);
  if (a.bekleyen) parca.push(`${a.bekleyen} bekleyen`);
  if (a.yedek) parca.push(`${a.yedek} yedek`);
  if (!parca.length) return "Şu an bildirim gidecek kimse yok";
  return `Bildirim gidecek: ${parca.join(" + ")}`;
}

// Kaydetme sonucu → toast. n: bildirim giden kişi sayısı; null: eski sunucu (sayı dönmüyor); hata: bildirim RPC'si başarısız
export function kayitSonucu({ n, hata }) {
  if (hata) return { metin: "Kaydedildi ama bildirim gönderilemedi", tekrar: true };
  if (n == null) return { metin: "Değişiklikler kaydedildi · kadroya duyuruldu", tekrar: false };
  if (n === 0) return { metin: "Kaydedildi · bildirim gönderilmedi", tekrar: false };
  return { metin: `Kaydedildi · ${n} kişiye duyuruldu`, tekrar: false };
}

// Bildirimlerden son 24 saatte saati ya da sahası değişen maçlar → { [eventId]: true }
export function degisenMaclar(bildirimler, simdi = Date.now()) {
  const m = {};
  for (const n of bildirimler || []) {
    const d = n && n.data;
    if (!d || d.kind !== "degisiklik" || !d.eventId || !d.degisiklik) continue;
    const at = n.at ? new Date(n.at).getTime() : NaN;
    if (!(simdi - at < 24 * 3600000)) continue;
    if (d.degisiklik.event_date || d.degisiklik.venue_name || d.degisiklik.district_id) m[d.eventId] = true;
  }
  return m;
}
