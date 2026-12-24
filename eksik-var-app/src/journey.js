// Maç yolculuğu: maç detayındaki adım şeridi, "Sıradaki adım" kartı ve faza göre tek ana düğme.
// Saf mantık — react-native içe aktarmaz; Node testleri (test/run.mjs) doğrudan çalıştırır.
// `phase` değeri data.js'deki eventPhase(ev) çıktısıdır: acik | dolu | bugun | oynandi | tamamlandi | iptal

export const JOURNEY = [
  { id: "ilan", label: "İlan açıldı" },
  { id: "kadro", label: "Kadro" },
  { id: "gun", label: "Maç günü" },
  { id: "yoklama", label: "Yoklama\nödeme" },
  { id: "puan", label: "Puanlama" },
];
// Rakip ilanı kısa şerit: Teklif → Anlaşma → Maç
export const RAKIP_JOURNEY = [
  { id: "teklif", label: "Teklif" },
  { id: "anlasma", label: "Anlaşma" },
  { id: "mac", label: "Maç" },
];

// Etkin adımın sırası; adım sayısına eşitse tüm adımlar tamam, -1 ise iptal.
export function activeStepIndex(phase, rakip = false) {
  if (phase === "iptal") return -1;
  if (rakip) return { acik: 0, dolu: 2, bugun: 2, oynandi: 3, tamamlandi: 3 }[phase] ?? 0;
  return { acik: 1, dolu: 2, bugun: 2, oynandi: 3, tamamlandi: 5 }[phase] ?? 1;
}

export function journeySteps(phase, rakip = false) {
  const steps = rakip ? RAKIP_JOURNEY : JOURNEY;
  const idx = activeStepIndex(phase, rakip);
  return steps.map((s, i) => ({ ...s, state: idx < 0 ? "iptal" : i < idx ? "done" : i === idx ? "active" : "todo" }));
}

const eksikSayisi = (ev) => Math.max(0, (ev.needed || 0) - (ev.filled || 0));
const saatli = (ev) => (ev.time ? " " + ev.time : "");

/**
 * Ekranın altındaki tek ana düğme. Dönen `kind` değerini ekran bir eyleme bağlar.
 * ctx: { phase, myApp, rated, hasRepeat, hizli } — hizli: oyuncu bu ilana onaysız girer (data.js hizliKatilim)
 * kind: share | code | attendance | rate | rated | repeat | chat | invite | applied | waitlisted | waitlist | apply | null
 */
export function primaryActionFor(ev, ctx = {}) {
  const { phase = "acik", myApp = null, rated = false, hasRepeat = false, hizli = false } = ctx;
  const rakip = ev.kind === "rakip";
  if (phase === "iptal") return null;

  if (ev.mine) {
    if (phase === "tamamlandi") {
      if (!rated) return { kind: "rate", label: "Takım arkadaşlarını puanla" };
      return hasRepeat ? { kind: "repeat", label: "Tekrar kur" } : { kind: "rated", label: "Puanladın ✓ Teşekkürler" };
    }
    if (phase === "oynandi") return { kind: "attendance", label: "Yoklama al ve maçı tamamla" };
    if (phase === "bugun") return { kind: "code", label: "Sahadayım kodunu göster" };
    if (rakip) return phase === "acik" ? { kind: "share", label: "İlanı paylaş" } : { kind: "chat", label: "Kaptanlar sohbetine git" };
    if (phase === "acik" && eksikSayisi(ev) > 0) return { kind: "share", label: "Eksikleri paylaş", count: eksikSayisi(ev) };
    return { kind: "chat", label: "Grup sohbetine git" };
  }

  // Oyuncu
  if (phase === "tamamlandi") {
    if (!ev.joined) return null;
    return rated ? { kind: "rated", label: "Puanladın ✓ Teşekkürler" } : { kind: "rate", label: "Takım arkadaşlarını puanla" };
  }
  if (ev.joined) return { kind: "chat", label: "Grup sohbetine git", canLeave: phase !== "oynandi" && !ev.ended };
  if (phase === "oynandi" || ev.ended) return null;              // oynanmış maça başvuru yok
  const pendingInvite = !!(myApp && myApp.invited && myApp.status === "orgBekliyor");
  if (pendingInvite) return { kind: "invite", label: myApp.fromWaitlist ? "Yerimi onayla" : "Daveti kabul et", offer: !!myApp.fromWaitlist };
  if (myApp) return { kind: "applied", label: "Başvurun iletildi · Sohbete git" };
  if (ev.myWaitlist) return { kind: "waitlisted", label: "Yedek listesindesin ⏳" + (ev.waitlistCount ? ` · ${ev.waitlistCount} yedek` : "") };
  if (ev.status === "doldu") return { kind: "waitlist", label: "Yedek ol" + (ev.waitlistCount ? ` · ${ev.waitlistCount} yedek bekliyor` : "") };
  if (!rakip && hizli) return { kind: "apply", label: "Katıl · yerim kesin", hizli: true };
  return { kind: "apply", label: rakip ? "Rakip ol · teklif gönder" : `Başvur${ev.price > 0 ? ` · ${ev.price}₺/kişi` : ""}` };
}

/**
 * "Sıradaki adım" kartı: { title, next } ya da null (iptal / söylenecek adım yok).
 * ctx: { phase, myApp, rated, hizli }
 */
export function nextStepFor(ev, ctx = {}) {
  const { phase = "acik", myApp = null, rated = false, hizli = false } = ctx;
  const rakip = ev.kind === "rakip";
  const eksik = eksikSayisi(ev);
  if (phase === "iptal") return null;

  if (ev.mine) {
    if (phase === "acik") {
      if (rakip) return { title: "Rakip aranıyor", next: "ilanı paylaş, gelen teklifi onayla" };
      return eksik > 0 ? { title: `${eksik} kişi eksik`, next: "ilanı gruplarda paylaş" } : { title: "Kadro tamam", next: "maç günü Sahadayım kodunu göster" };
    }
    if (phase === "dolu") return { title: rakip ? "Rakip bulundu" : "Kadro tamam", next: rakip ? "saha ve ücreti sohbette netleştir" : "maç günü Sahadayım kodunu göster" };
    if (phase === "bugun") return { title: `Maç bugün${saatli(ev)}`, next: "sahada Sahadayım kodunu göster" };
    if (phase === "oynandi") return { title: "Maç bitti", next: "yoklama al ve maçı tamamla" };
    return rated ? { title: "Maç tamamlandı", next: "skoru ve gol/asistleri gir, özeti gruba at" } : { title: "Maç tamamlandı", next: "takım arkadaşlarını puanla" };
  }

  if (phase === "tamamlandi") {
    if (!ev.joined) return null;
    return rated ? { title: "Maç tamamlandı", next: "özeti gruba atabilirsin" } : { title: "Maç tamamlandı", next: "takım arkadaşlarını puanla" };
  }
  if (ev.joined) {
    if (phase === "oynandi") return { title: "Maç bitti", next: "organizatörün yoklaması bekleniyor" };
    if (phase === "bugun") return { title: `Maç bugün${saatli(ev)}`, next: "sahaya gelince \"Sahadayım\" de" };
    return { title: "Kadrodasın", next: "maç günü sahada \"Sahadayım\" de" };
  }
  if (phase === "oynandi" || ev.ended) return null;
  if (myApp && myApp.invited && myApp.status === "orgBekliyor") return { title: myApp.fromWaitlist ? "Yer açıldı" : "Davet edildin", next: "süresi içinde onayla ya da reddet" };
  if (myApp) return { title: "Başvurun iletildi", next: "organizatörün onayı bekleniyor" };
  if (ev.myWaitlist) return { title: "Yedektesin", next: "yer açılınca 2 saatlik onay teklifi gelir" };
  if (ev.status === "doldu") return { title: "Kadro dolu", next: "yedek listesine yazıl" };
  if (rakip) return { title: "Rakip aranıyor", next: "takımınla teklif gönder" };
  return { title: eksik > 0 ? `${eksik} kişi eksik` : "Yer var", next: hizli ? "katıl, yerin hemen kesinleşir ⚡" : "başvur, organizatör onaylasın" };
}
