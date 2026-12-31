// "Son çağrı" ve hafta sonu alarm penceresi — saf mantık; test/run.mjs içinden sınanır.
// Sunucu: supabase/alarm-hafta-sonu.sql (alarm_son_cagri, son_cagri_tara, alarm_pencerede).

export const SON_CAGRI_HAK = 2;           // maç başına (otomatik + elle toplam)
export const SERIT_SAAT = 12;             // organizatör şeridi maça bu kadar saat kala görünür (sunucuyla aynı)
export const BEKLEME_DK = 30;             // iki elle duyuru arası (sunucuyla aynı)

// Ayarlar → Maç alarmı seçenekleri: [başlangıç, bitiş, etiket]
export const HAFTA_ICI_SAAT = [[0, 24, "Her saat"], [17, 24, "Akşam (17–24)"], [9, 17, "Gündüz (9–17)"], [20, 24, "Geç (20–24)"]];
export const HAFTA_SONU_SAAT = [[0, 24, "Her saat"], [8, 24, "Sabahtan (08–24)"], [9, 17, "Gündüz (9–17)"], [17, 24, "Akşam (17–24)"]];
export const HAFTA_SONU_VARSAYILAN = { bas: 8, bit: 24 };

const macZamani = (ev) => {
  if (!ev) return null;
  if (ev.startsAt) { const d = new Date(ev.startsAt); return isNaN(d) ? null : d.getTime(); }
  if (!ev.dateISO || !ev.time) return null;
  const d = new Date(ev.dateISO + "T" + ev.time + ":00");
  return isNaN(d) ? null : d.getTime();
};

// "3 sa", "45 dk", "1 sa 20 dk"
export function sureMetni(ms) {
  const dk = Math.max(0, Math.round(ms / 60000));
  if (dk < 60) return `${dk} dk`;
  const sa = Math.floor(dk / 60), kalan = dk % 60;
  return kalan >= 5 ? `${sa} sa ${kalan} dk` : `${sa} sa`;
}

const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// Organizatörün maç detayındaki "hâlâ N eksik" şeridi. null → gösterilmez.
// sonuc: { eksik, kalan (ms), sureMetni, hakKalan, sonDuyuru ("14:10" | null), bekle (ms; 0 = hemen duyurulabilir), duyurulabilir }
export function sonCagriSeridi(ev, now = Date.now()) {
  if (!ev || !ev.mine || !ev.sonCagriDestek) return null;
  if (ev.status !== "acik" || (ev.kind && ev.kind !== "oyuncu")) return null;
  const eksik = Number(ev.needed || 0) - Number(ev.filled || 0);
  if (eksik <= 0) return null;                                   // kadro dolunca şerit kaybolur
  const t = macZamani(ev);
  if (t == null || t <= now || t - now > SERIT_SAAT * 3600000) return null;
  const sc = ev.sonCagri || { sayisi: 0, at: null };
  const hakKalan = Math.max(0, SON_CAGRI_HAK - Number(sc.sayisi || 0));
  const sonAt = sc.at ? new Date(sc.at) : null;
  const bekle = sonAt && !isNaN(sonAt) ? Math.max(0, sonAt.getTime() + BEKLEME_DK * 60000 - now) : 0;
  return {
    eksik, kalan: t - now, sureMetni: sureMetni(t - now), hakKalan,
    sonDuyuru: sonAt && !isNaN(sonAt) ? hhmm(sonAt) : null,
    bekle, duyurulabilir: hakKalan > 0 && bekle === 0,
  };
}

// Ayarlar ekranındaki pencere: sunucu hafta sonu sütununu vermiyorsa (göç yok) null → tek satır gösterilir
export function haftaSonuPenceresi(alarm) {
  const hs = alarm && alarm.hs;
  if (!hs || !Number.isInteger(hs.bas) || !Number.isInteger(hs.bit)) return null;
  return hs;
}
