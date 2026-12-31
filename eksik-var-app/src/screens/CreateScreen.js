import React, { useEffect, useRef, useState } from "react";
import {
  View, Text, TouchableOpacity, ScrollView,
  KeyboardAvoidingView, Platform, StyleSheet, Switch, Modal, TextInput, ActivityIndicator,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { mesajdanIlan } from "../mesajIlan";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { CATEGORIES, nextDates, GUNLER, GUNLER_UZUN, fmtEventDate, TIME_SLOTS, slotOfTime, isAfterMidnight, matchDateISO, pickerDayISO, isPastSlot, fmtLongDate, calendarWeeks, addDays, toDateISO, POSITIONS, VENUE_MODES, COST_MODES, PRICE_MODES, priceModeOf, priceMissing, sportFormats, formatPlayers, inferFormat, DEFAULT_FORMAT, onizlemeEv, erisimBilgi, erisimArtar, yonelme } from "../data";
import { ILLER, ilceleri } from "../trIlIlce";
import { Field, Input, Chip, PickerRow, PickerSheet, BACK_ICON, IconButton } from "../components";
import VenueSheet from "./VenueSheet";
import { EventCard, RakipCard } from "../components/AkisKart";
import { formFarki, onemliVar, alicilarMetni } from "../degisiklik";
import { formDegisti, baslikDurumu, taslakUyar, taslakOzeti, yayinHataMetni, BASLIK_EN_COK } from "../taslak";
import { taslakOku, taslakKaydet, taslakSil } from "../taslakDepo";
import { olay } from "../izleme";

export default function CreateScreen({ user, onBack, onCreate, initial = null, preset = null, repeat = false, onListVenues = null, onAddVenue = null, lastPrice = null, onAudience = null, onReach = null, offline = false, backRef = null }) {
  const days = nextDates(14);
  const editing = !!initial && !repeat;
  const [f, setF] = useState(() => initial ? {
    title: initial.title, cat: initial.cat, city: initial.city, district: initial.district || "", venue: initial.venue,
    dateISO: initial.dateISO || days[0].iso, weekday: initial.weekday != null ? initial.weekday : days[0].weekday, time: initial.time || "21:00",
    recurrence: initial.recurrence || "yok", weeks: 8, needs: initial.needs || {},
    capacity: String(initial.capacity), needed: String(initial.needed), price: Number(initial.price) > 0 ? String(initial.price) : "", totalCost: initial.totalCost ? String(initial.totalCost) : "", priceMode: priceModeOf(initial), level: initial.level, desc: initial.desc || "",
    kind: initial.kind || "oyuncu", teamName: initial.teamName || user.teamName || "", format: initial.format || inferFormat(initial.cat, initial.capacity), offlineRegulars: String(initial.offlineRegulars || 0), gorevHakem: !!(initial.gorev && initial.gorev.hakem), gorevMedya: !!(initial.gorev && initial.gorev.medya), hizli: !!initial.hizli,
    venueMode: initial.venueMode || "bizde", costMode: initial.costMode || "yari_yariya",
    venueLat: initial.venueLat ?? null, venueLng: initial.venueLng ?? null, venueId: initial.venueId || null,
  } : {
    title: "", cat: (user.favCats && user.favCats[0]) || 1, city: user.city || "Ankara", district: user.district || "", venue: "",
    // varsayılan "Bugün 21:00"; geçmişte kaldıysa saat boş gelir (kullanıcı seçer)
    dateISO: days[0].iso, weekday: days[0].weekday, time: isPastSlot(days[0].iso, "21:00") ? "" : "21:00",
    recurrence: "yok", weeks: 8, needs: {},
    // ücret bilinçli seçilir: boş başlar, "Ücretsiz · Kişi başı · Toplamı böl" seçilmeden ilerlenmez
    capacity: "14", needed: "2", price: "", totalCost: "", priceMode: null, level: "Farketmez", desc: "",
    kind: "oyuncu", teamName: user.teamName || "", format: DEFAULT_FORMAT[1], venueMode: "bizde", costMode: null, offlineRegulars: "0", gorevHakem: false, gorevMedya: false, hizli: false,
    ...(preset === "ekip" ? { title: "", recurrence: "haftalik", weeks: 0, needed: "2", offlineRegulars: "10" } : {}),
    ...(preset === "rakip" ? { kind: "rakip", capacity: "7", needed: "1" } : {}),
  });
  const ekip = preset === "ekip";
  // Geri basınca "Talebin henüz yayında değil" alt sayfası: form açılıştaki halinden farklıysa sorulur
  const ilkRef = useRef(f);
  const degisti = formDegisti(ilkRef.current, f);
  const formats = sportFormats(f.cat);
  const pickFormat = (id) => setF((s) => {
    const players = formatPlayers(s.cat, id) || Number(s.capacity);
    const cap = s.kind === "rakip" ? Math.max(1, Math.round(players / 2)) : players;
    const needed = Math.min(Number(s.needed) || 1, Math.max(1, cap - 1));
    return { ...s, format: id, capacity: String(cap), needed: String(needed), needs: {} };
  });
  const rakip = f.kind === "rakip";
  const [step, setStep] = useState(1);
  // "Ne zaman?": f.dateISO her zaman maçın GERÇEK tarihidir; takvimde işaretli gün 00–02 seanslarında bir gün öncesidir
  const day = pickerDayISO(f.dateISO, f.time);
  const weekdayOf = (iso) => new Date(iso + "T12:00:00").getDay();
  const pickDay = (iso) => setF((s) => { const d = matchDateISO(iso, s.time); return { ...s, dateISO: d, weekday: weekdayOf(d) }; });
  const pickTime = (tm) => setF((s) => { const d = matchDateISO(pickerDayISO(s.dateISO, s.time), tm); return { ...s, time: tm, dateISO: d, weekday: weekdayOf(d) }; });
  const [seg, setSeg] = useState(() => (f.time ? slotOfTime(f.time) : "gece"));
  // Yarım kalan talep (cihazda tek taslak, 7 gün): yeni talepte 1. adımın üstünde "Devam et / Sil" kartı
  const [taslak, setTaslak] = useState(null);
  useEffect(() => {
    if (initial) return undefined;
    let iptal = false;
    taslakOku().then((x) => { if (!iptal && taslakUyar(x, preset)) setTaslak(x); });
    return () => { iptal = true; };
  }, []);
  const taslakDevam = () => {
    if (!taslak) return;
    const tf = { ...f, ...taslak.f };
    ilkRef.current = tf; setF(tf);
    if (tf.time) setSeg(slotOfTime(tf.time));
    setStep(taslak.adim || 1); setTaslak(null);
    olay("talep_taslak_devam", { adim: taslak.adim || 1 });
  };
  const taslakAt = () => { taslakSil(); setTaslak(null); };
  const weeks = calendarWeeks(14, day);
  const past = isPastSlot(day, f.time);
  const whenOk = !!f.time && !past;
  // 1. adımda eksik alanlar, ekrandaki sırayla: [anahtar, etiket]
  const venueNeeded = rakip ? f.venueMode === "bizde" : true;
  const baslik = baslikDurumu(f.title);
  const missing = [
    rakip ? (!f.teamName.trim() && ["teamName", "Takımınızın adı"]) : (baslik.kisa && ["title", "Başlık (en az 3 harf)"]),
    rakip && venueNeeded && !f.venue.trim() && ["venue", "Saha"],
    !f.district && ["district", "İlçe"],
    !rakip && !f.venue.trim() && ["venue", "Saha / mekan"],
    !whenOk && ["when", f.time ? "Geçmiş saat" : "Saat"],
    rakip && !f.costMode && ["cost", "Ücret"],
  ].filter(Boolean);
  // 2. adımda eksik: ücret biçimi/tutarı (oyuncu ilanı)
  const priceMiss = !rakip && priceMissing(f);
  const missing2 = priceMiss ? [["price", !f.priceMode ? "Ücret" : f.priceMode === "bol" ? "Saha toplam ücreti" : "Kişi başı ücret"]] : [];
  const isMissing = (k) => missing.some(([m]) => m === k);
  const step1Ok = missing.length === 0;
  const [showMissing, setShowMissing] = useState(false);
  const scrollRef = useRef(null);
  const layoutY = useRef({});
  const track = (k) => (e) => { layoutY.current[k] = e.nativeEvent.layout.y; };
  const revealMissing = () => {
    setStep(1); setShowMissing(true);
    const first = (missing[0] && missing[0][0]) || "when";
    const y = (layoutY.current.step1 || 0) + (layoutY.current[first] || 0);
    if (first != null && scrollRef.current) setTimeout(() => scrollRef.current && scrollRef.current.scrollTo({ y: Math.max(0, y - 12), animated: true }), 50);
  };
  const err = (k) => showMissing && isMissing(k);
  const STEPS = ["Ne · nerede · ne zaman", "Kadro ve detaylar", "Önizle ve yayınla"];
  const posList = POSITIONS[Number(f.cat)] || [];
  const specified = Object.values(f.needs).reduce((a, b) => a + b, 0);
  const freeSlots = Math.max(0, Number(f.needed) - specified);
  const bump = (id, d) => setF((s) => {
    const cur = s.needs[id] || 0; const next = Math.max(0, cur + d);
    const total = Object.entries(s.needs).reduce((a, [k, v]) => a + (k === id ? 0 : v), 0) + next;
    if (total > Number(s.needed)) return s;
    const needs = { ...s.needs }; if (next === 0) delete needs[id]; else needs[id] = next;
    return { ...s, needs };
  });
  const [picker, setPicker] = useState(null);
  const [venueSheet, setVenueSheet] = useState(false);
  const pickVenue = (v) => setF((x) => ({ ...x, venue: v.name, venueLat: v.lat ?? null, venueLng: v.lng ?? null, venueId: v.venueId || null }));
  const VenueRow = () => (
    <TouchableOpacity onPress={() => (onListVenues ? setVenueSheet(true) : null)} activeOpacity={0.8}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.chalk, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 12 }}>
      <Ionicons name="location" size={16} color={f.venue ? C.pitch : C.faint} />
      <Text style={{ flex: 1, fontSize: 14, fontWeight: f.venue ? "800" : "400", color: f.venue ? C.ink : C.placeholder }} numberOfLines={1}>
        {f.venue || t("Sahayı seç")}
      </Text>
      {f.venueLat != null && <Ionicons name="pin" size={14} color={C.kit} />}
      <Ionicons name="chevron-down" size={15} color={C.faint} />
    </TouchableOpacity>
  );
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  // WhatsApp mesajından doldur: gruba yazılan metni forma çevirir (src/mesajIlan.js)
  const [mesaj, setMesaj] = useState({ acik: false, metin: "", sonuc: null });
  const panodanAl = async () => { try { const x = await Clipboard.getStringAsync(); if (x) setMesaj((m) => ({ ...m, metin: x })); } catch { /* izin yok: elle yapıştırılır */ } };
  const mesajUygula = () => {
    const { alanlar, bulunan } = mesajdanIlan(mesaj.metin, { il: f.city, ilceler: ilceleri(f.city), iller: ILLER, ilcelerOf: ilceleri });
    if (!bulunan.length && !alanlar.time) { setMesaj((m) => ({ ...m, sonuc: { bos: true } })); return; }
    setF((s) => {
      const cat = alanlar.cat || s.cat;
      const fid = alanlar.format || (cat !== s.cat ? DEFAULT_FORMAT[cat] : s.format);
      const cap = alanlar.capacity || (cat !== s.cat ? String(formatPlayers(cat, fid) || s.capacity) : s.capacity);
      return { ...s, ...alanlar, cat, format: fid, capacity: cap, title: s.title.trim() || alanlar.title || s.title, desc: s.desc.trim() || alanlar.desc || "",
        needs: alanlar.needs || (cat !== s.cat ? {} : s.needs), venueLat: alanlar.venue ? null : s.venueLat, venueLng: alanlar.venue ? null : s.venueLng, venueId: alanlar.venue ? null : s.venueId };
    });
    if (alanlar.time) setSeg(slotOfTime(alanlar.time));
    setMesaj({ acik: false, metin: "", sonuc: { bulunan } });
    setShowMissing(true);
  };
  const tooMany = Number(f.needed) > Number(f.capacity);
  const tooManyPos = specified > Number(f.needed);
  // Düzenlemede eksik, kadroya girmiş kişi sayısından az olamaz (sunucu: eksik-duzenle.sql → 'eksik_kadrodan_az')
  const kadroda = editing ? Number(initial.filled) || 0 : 0;
  const belowFilled = !rakip && kadroda > 0 && Number(f.needed) < kadroda;
  const validBase = rakip
    ? step1Ok && f.dateISO
    : step1Ok && f.dateISO && Number(f.needed) > 0 && !tooMany && !tooManyPos && !belowFilled;
  const valid = validBase && !priceMiss;
  const [showPrice, setShowPrice] = useState(false);
  const pickPriceMode = (m) => setF((s) => ({
    ...s, priceMode: m,
    price: m === "ucretsiz" ? "" : m === "bol" ? (Number(s.totalCost) > 0 ? s.price : "") : (s.priceMode === "bol" ? "" : s.price),
    totalCost: m === "bol" ? s.totalCost : "",
  }));
  // 3. adım: Eksik Alarmı erişim tahmini (yalnız yeni oyuncu ilanı; düzenlemede ve rakip ilanında gösterilmez)
  const [ayrinti, setAyrinti] = useState(false);
  const erisimGoster = step === 3 && !editing && !rakip && typeof onReach === "function";
  const erisimAnahtar = [f.city, f.district, f.cat, f.dateISO, f.time, JSON.stringify(f.needs || {})].join("|");
  const [erisim, setErisim] = useState({ durum: "bos" });
  useEffect(() => {
    if (!erisimGoster) return undefined;
    let iptal = false;
    setErisim({ durum: "yukleniyor" });
    Promise.resolve()
      .then(() => onReach(f))
      .then((r) => {
        if (iptal) return;
        const ilce = erisimBilgi(r && r.ilce), il = erisimBilgi(r && r.il);
        if (!ilce) { setErisim({ durum: "hata" }); return; }
        setErisim({ durum: "tamam", ilce, il });
        // tüm şehre açmak sayıyı artırmıyorsa seçim anlamsız: kaldır
        if (!il || !erisimArtar(ilce.kova, il.kova)) setF((x) => (x.alarmTumIl ? { ...x, alarmTumIl: false } : x));
      })
      .catch(() => { if (!iptal) setErisim({ durum: "hata" }); });
    return () => { iptal = true; };
  }, [erisimGoster, erisimAnahtar]);
  const payload = () => Object.assign(rakip
    ? { ...f, title: f.title.trim() || `${f.format} rakip · ${GUNLER_UZUN[f.weekday]} ${f.time}`, needed: "1", capacity: String(Math.max(1, Math.round((formatPlayers(f.cat, f.format) || 14) / 2))), needs: {}, recurrence: "yok" }
    : { ...f, price: f.priceMode === "ucretsiz" ? "0" : f.price, totalCost: f.priceMode === "bol" ? f.totalCost : "" }, { preset });
  // Düzenleme: kaydetmeden önce "Neler değişti" alt sayfası (fark + kaç kişiye bildirim gideceği)
  const [ozet, setOzet] = useState(null);          // { satirlar, alici: undefined (yükleniyor) | null | {kadro,bekleyen,yedek} }
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const ozetAc = () => {
    const satirlar = formFarki(initial, payload());
    setOzet({ satirlar, alici: onAudience && onemliVar(satirlar) ? undefined : null });
    if (onAudience && onemliVar(satirlar)) {
      Promise.resolve(onAudience(initial.id)).then((a) => setOzet((o) => (o ? { ...o, alici: a || null } : o)))
        .catch(() => setOzet((o) => (o ? { ...o, alici: null } : o)));
    }
  };
  const ozetKaydet = async () => {
    if (kaydediliyor) return;
    if (offline) { setOzet(null); yayinHata("", true); return; }   // kilit almadan önce: çevrimdışında kaydediliyor takılı kalmasın
    setKaydediliyor(true);
    try {
      const r = await onCreate(payload());
      if (r && r.ok === false) yayinHata(r.hata, !!r.cevrimdisi);   // hata olursa form ekranda kalır, kalıcı kart çıkar
    } finally { setKaydediliyor(false); setOzet(null); }
  };
  // Yayın durumu: bos | gonderiliyor | hata. Gönderilirken düğme ve Geri kilitli; hata kartı kalıcıdır, form korunur.
  const [yayin, setYayin] = useState({ durum: "bos", metin: "", uzun: false });
  const gonderiliyor = yayin.durum === "gonderiliyor" || kaydediliyor;
  const uzunRef = useRef(null);
  useEffect(() => () => { if (uzunRef.current) clearTimeout(uzunRef.current); }, []);
  const yayinHata = (metin, cevrimdisi = false) => {
    setYayin({ durum: "hata", metin: yayinHataMetni(metin, cevrimdisi), uzun: false });
    if (!editing) taslakKaydet(f, 3, preset);   // hata olunca taslak kendiliğinden saklanır
    olay("talep_yayin_hata", { cevrimdisi, duzenleme: editing, tur: f.kind || "oyuncu" });
  };
  const yayinla = async () => {
    if (gonderiliyor) return;
    if (offline) { yayinHata("", true); return; }
    setYayin({ durum: "gonderiliyor", metin: "", uzun: false });
    if (uzunRef.current) clearTimeout(uzunRef.current);
    uzunRef.current = setTimeout(() => setYayin((y) => (y.durum === "gonderiliyor" ? { ...y, uzun: true } : y)), 10000);
    let r;
    try { r = await onCreate(payload()); } catch (e) { r = { ok: false, hata: (e && e.message) || "" }; }
    if (uzunRef.current) clearTimeout(uzunRef.current);
    if (r && r.ok === false) { yayinHata(r.hata, !!r.cevrimdisi); return; }
    taslakSil();   // başarı: ekran maç detayına geçer, taslak silinir
    setYayin({ durum: "bos", metin: "", uzun: false });
  };
  const submit = () => (editing ? ozetAc() : yayinla());
  // Yayın düğmesi ve 'Tekrar dene' aynı denetimden geçer (eksik alan, geçmiş saat, ücret, kadro sınırları)
  const yayinDene = () => (!step1Ok || isPastSlot(pickerDayISO(f.dateISO, f.time), f.time) ? revealMissing() : !valid ? (setStep(2), setShowPrice(true)) : submit());
  // Geri (üst ok, alt "Geri" değil, Android geri tuşu): değişmiş formda alt sayfa
  const [cikis, setCikis] = useState(false);
  const geriBas = () => {
    if (gonderiliyor) return;
    if (cikis) { setCikis(false); return; }
    if (mesaj.acik) { setMesaj((m) => ({ ...m, acik: false })); return; }
    if (ozet) { setOzet(null); return; }
    if (degisti) { setCikis(true); return; }
    onBack();
  };
  useEffect(() => { if (backRef) backRef.current = geriBas; });
  useEffect(() => () => { if (backRef) backRef.current = null; }, []);
  const taslakSaklaCik = async () => {
    await taslakKaydet(f, step, preset);
    olay("talep_taslak_saklandi", { adim: step, tur: f.kind || "oyuncu" });
    setCikis(false); onBack();
  };
  const silCik = () => { if (!editing) taslakSil(); setCikis(false); onBack(); };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: C.chalk }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={st.header}>
        <IconButton icon={BACK_ICON} label={t("Geri")} onPress={geriBas} disabled={gonderiliyor} size={24} bleed style={{ marginRight: 8 }} testID="create-geri" />
        <View>
          <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>{editing ? "Etkinliği düzenle" : ekip ? "Ekibini getir" : rakip ? "Rakip ilanı aç" : "Eksik talebi aç"}</Text>
          <Text style={{ color: C.mist, fontSize: 11 }}>
            {editing ? "Kaydetmeden önce neyin değiştiğini ve kime duyurulacağını görürsün" : "30 saniyede yayında, grup sohbeti otomatik kurulur"}
          </Text>
        </View>
      </View>

      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 18, paddingBottom: (step === 1 ? showMissing && missing.length : showPrice && missing2.length) ? 170 : 120 }} keyboardShouldPersistTaps="handled">
        <View style={st.steps}>
          {STEPS.map((label, i) => (
            <TouchableOpacity key={label} disabled={i + 1 > step && !(i === 1 && step1Ok)} onPress={() => setStep(i + 1)} style={{ flex: 1, alignItems: "center" }}>
              <View style={[st.stepDot, step === i + 1 && st.stepOn, step > i + 1 && { backgroundColor: C.pitch }]}>
                <Text style={{ color: step >= i + 1 ? "#fff" : C.faint, fontWeight: "900", fontSize: 12 }}>{step > i + 1 ? "✓" : i + 1}</Text>
              </View>
              <Text style={{ fontSize: 10, color: step === i + 1 ? C.turfText : C.faint, fontWeight: "800", marginTop: 4, textAlign: "center" }}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {step === 1 && (<View onLayout={track("step1")}>
        {taslak && (() => {
          const oz = taslakOzeti(taslak.f, taslak.adim);
          return (
            <View style={st.taslakKart} testID="taslak-kart" accessibilityLiveRegion="polite">
              <Ionicons name="document-text-outline" size={20} color={C.turfText} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13.5, fontWeight: "900", color: C.ink }}>{t("Yarım kalan talebin var")}</Text>
                <Text style={{ fontSize: 12, color: C.faint, marginTop: 2 }} numberOfLines={1}>{oz.kisa || oz.baslik}</Text>
              </View>
              <TouchableOpacity onPress={taslakAt} testID="taslak-sil" accessibilityRole="button" accessibilityLabel={t("Taslağı sil")} hitSlop={8} style={st.taslakBtnIkincil}>
                <Text style={{ fontSize: 13, fontWeight: "800", color: C.dangerInk }}>{t("Sil")}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={taslakDevam} testID="taslak-devam" accessibilityRole="button" style={st.taslakBtn}>
                <Text style={{ fontSize: 13, fontWeight: "900", color: C.pitchBtnText }}>{t("Devam et")}</Text>
              </TouchableOpacity>
            </View>
          );
        })()}
        {!editing && !rakip && !ekip && (
          <TouchableOpacity onPress={() => setMesaj((m) => ({ ...m, acik: true }))} activeOpacity={0.85} style={st.mesajKart} testID="mesaj-kart"
            accessibilityRole="button" accessibilityLabel={t("WhatsApp mesajından doldur")}>
            <Ionicons name="logo-whatsapp" size={22} color={C.pitch} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: "900", color: C.ink }}>{t("WhatsApp mesajından doldur")}</Text>
              <Text style={{ fontSize: 11.5, color: C.faint, marginTop: 2 }}>{t("Gruba yazdığın mesajı yapıştır; gün, saat, saha, eksik ve ücret kendiliğinden gelsin")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={C.faint} />
          </TouchableOpacity>
        )}
        {mesaj.sonuc && !mesaj.sonuc.bos && (
          <View style={st.mesajSonuc}>
            <Ionicons name="checkmark-circle" size={16} color={C.pitch} />
            <Text style={{ flex: 1, fontSize: 12, color: C.ink, lineHeight: 17 }}>
              {t("Mesajdan dolduruldu: {p0}. Kontrol et; eksik kalanı aşağıda işaretli.", { p0: mesaj.sonuc.bulunan.join(", ") })}
            </Text>
          </View>
        )}
        {ekip && (
          <View style={st.ekipBox}>
            <Text style={{ fontWeight: "900", fontSize: 14, color: C.turfText }}>{t("Üç adımda ekip uygulamada")}</Text>
            <Text style={{ fontSize: 12, color: C.ink, marginTop: 4, lineHeight: 17 }}>
              1) Haftalık maçını aşağıda tanımla (gün, saat, saha). 2) Yayınlayınca WhatsApp grubuna atacağın davet mesajı hazır gelir.
              3) Gelenler seri grubuna katılır; "Var mısın?" ve eksik sayımı artık uygulamada. Henüz gelmeyenleri "uygulamada olmayan sabit oyuncu" olarak say.
            </Text>
          </View>
        )}
        <Field label={t("Kategori")}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
            {CATEGORIES.map((c) => (
              <Chip
                key={c.id}
                label={`${c.icon} ${t(c.name)}`}
                active={Number(f.cat) === c.id}
                onPress={() => setF((s) => { const fid = DEFAULT_FORMAT[c.id] || null; const players = formatPlayers(c.id, fid) || Number(s.capacity); const cap = s.kind === "rakip" ? Math.max(1, Math.round(players / 2)) : players; return { ...s, cat: c.id, needs: {}, format: fid, capacity: String(cap), needed: String(Math.min(Number(s.needed) || 1, Math.max(1, cap - 1))) }; })}
              />
            ))}
          </View>
        </Field>

        {rakip ? (
          <>
            <View onLayout={track("teamName")}>
            <Field label={t("Takımınızın adı")} error={err("teamName")}>
              <Input placeholder={t("Örn: Keçiören Kartalları")} value={f.teamName} onChangeText={set("teamName")} maxLength={28} style={err("teamName") ? { borderColor: C.danger } : null} />
            </Field>
            </View>
            <Field label={t("Format")}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
                {formats.map((fm) => <Chip key={fm.id} label={t(fm.label)} active={f.format === fm.id} onPress={() => pickFormat(fm.id)} />)}
              </View>
            </Field>
            <View onLayout={track("venue")}>
            <Field label={t("Saha")} error={err("venue")}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
                {VENUE_MODES.map(([id, label]) => <Chip key={id} label={t(label)} active={f.venueMode === id} onPress={() => setF((p) => ({ ...p, venueMode: id, ...(id !== "bizde" ? { venue: "", venueId: null, venueLat: null, venueLng: null } : {}) }))} />)}
              </View>
              {f.venueMode === "bizde" && (
                <View style={{ marginTop: 8 }}>
                  <VenueRow />
                </View>
              )}
            </Field>
            </View>
            <View onLayout={track("cost")}>
            <Field label={t("Ücret")} error={err("cost")}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
                {COST_MODES.map(([id, label]) => <Chip key={id} testID={`cost-${id}`} label={t(label)} active={f.costMode === id} onPress={() => set("costMode")(id)} />)}
              </View>
            </Field>
            </View>
          </>
        ) : (
          <View onLayout={track("title")}>
          <Field label={t("Etkinlik başlığı")} error={err("title")}>
            <Input testID="create-title" placeholder={t("Örn: Perşembe Halı Saha")} value={f.title} onChangeText={set("title")} maxLength={BASLIK_EN_COK} style={err("title") || (baslik.n > 0 && baslik.kisa) ? { borderColor: C.danger, borderWidth: 1.5 } : null} />
            <Text testID="create-title-sayac" style={{ fontSize: 11.5, marginTop: 4, fontWeight: baslik.kisa && (baslik.n > 0 || err("title")) ? "800" : "600", color: baslik.kisa && (baslik.n > 0 || err("title")) ? C.danger : C.faint }}>
              {t(baslik.metin)}
            </Text>
          </Field>
          </View>
        )}

        {!rakip && (
          <Field label={t("Format")}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
              {formats.map((fm) => <Chip key={fm.id} label={`${t(fm.label)} · ${fm.players}`} active={f.format === fm.id} onPress={() => pickFormat(fm.id)} />)}
            </View>
          </Field>
        )}

        <View onLayout={track("district")}>
        <Field label={t("Nerede?")} error={err("district")}>
          <View style={{ gap: 8 }}>
            <PickerRow label={t("İl")} value={f.city} onPress={() => setPicker("il")} />
            <PickerRow label={t("İlçe")} value={f.district} placeholder={t("İlçe seç")} onPress={() => setPicker("ilce")} />
          </View>
        </Field>
        </View>

        {!rakip && (
        <View onLayout={track("venue")}>
        <Field label={t("Saha / mekan")} error={err("venue")}>
          <VenueRow />
        </Field>
        </View>
        )}

        <View onLayout={track("when")}>
        <Field label={t("Ne zaman?")} error={err("when")}>
          <View style={st.whenCard}>
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: "900", color: past ? C.danger : C.ink }} testID="when-summary">
                {f.time ? fmtLongDate(f.dateISO, f.time) : `${fmtLongDate(day)} · ${t("saat seç")}`}
              </Text>
              {(() => {
                const today = toDateISO(new Date());
                const rel = f.dateISO === today ? "Bugün" : f.dateISO === addDays(today, 1) ? "Yarın" : null;
                return rel ? <View style={st.relBadge}><Text style={{ fontSize: 12, fontWeight: "800", color: C.pitch }}>{t(rel)}</Text></View> : null;
              })()}
            </View>
            <View style={{ flexDirection: "row" }}>
              {[1, 2, 3, 4, 5, 6, 0].map((w) => (
                <Text key={w} style={{ flex: 1, textAlign: "center", fontSize: 11, fontWeight: "700", color: C.faint, marginBottom: 4 }}>{GUNLER[w]}</Text>
              ))}
            </View>
            {weeks.map((wk) => (
              <View key={wk[0].iso} style={{ flexDirection: "row" }}>
                {wk.map((c) => {
                  const on = c.iso === day;
                  return (
                    <View key={c.iso} style={{ flex: 1, padding: 2 }}>
                      <TouchableOpacity disabled={!c.selectable} onPress={() => pickDay(c.iso)} testID={`day-${c.iso}`}
                        accessibilityRole="button" accessibilityLabel={fmtLongDate(c.iso)} accessibilityState={{ selected: on, disabled: !c.selectable }}
                        style={[st.dayCell, c.today && !on && st.dayToday, on && { backgroundColor: C.pitch }]}>
                        <Text style={{ fontSize: 15, fontWeight: "800", color: on ? "#fff" : c.selectable ? C.ink : C.faint, opacity: c.selectable || on ? 1 : 0.45 }}>{c.day}</Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            ))}
            <View style={st.segBar}>
              {TIME_SLOTS.map((sl) => {
                const on = seg === sl.id;
                return (
                  <TouchableOpacity key={sl.id} onPress={() => setSeg(sl.id)} testID={`seg-${sl.id}`} accessibilityRole="tab" accessibilityState={{ selected: on }}
                    style={[st.segBtn, on && { backgroundColor: C.turfText }]}>
                    <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "800", color: on ? (C.isDark ? C.turf : "#fff") : C.faint }}>{t(sl.label)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 }}>
              {(TIME_SLOTS.find((sl) => sl.id === seg) || TIME_SLOTS[2]).times.map((tm) => (
                <View key={tm} style={{ width: "25%", padding: 4 }}>
                  <Chip grid label={tm} active={f.time === tm} disabled={isPastSlot(day, tm)} onPress={() => pickTime(tm)} testID={`time-${tm}`} />
                </View>
              ))}
            </View>
            {seg === "geceyarisi" || isAfterMidnight(f.time) ? (
              <Text style={st.whenNote}>
                {`Maç ertesi güne yazılır: “${fmtLongDate(addDays(day, 1))} ${isAfterMidnight(f.time) ? f.time : "00:30"}”.`}
              </Text>
            ) : seg === "gece" ? (
              <Text style={st.whenNote}>{`00–02 seçilirse maç ertesi güne yazılır: “${fmtLongDate(addDays(day, 1))} 00:30”.`}</Text>
            ) : null}
            {past && <Text style={[st.whenNote, { color: C.danger, fontWeight: "800" }]}>{t("Bu saat geçti; başka bir saat ya da gün seç.")}</Text>}
          </View>
        </Field>
        </View>

        </View>)}
        {step === 2 && (<View>{!rakip && (
        <Field label={t("Tekrar")}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
            <Chip label={t("Tek seferlik")} active={f.recurrence === "yok"} onPress={() => set("recurrence")("yok")} />
            <Chip label={`Her ${GUNLER_UZUN[f.weekday]}`} active={f.recurrence === "haftalik"} onPress={() => set("recurrence")("haftalik")} />
          </View>
          {f.recurrence === "haftalik" && (
            <View style={{ marginTop: 10 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
                {[[4, "4 hafta"], [8, "8 hafta"], [12, "12 hafta"], [0, "Süresiz"]].map(([w, l]) => (
                  <Chip key={w} label={l} active={f.weeks === w} onPress={() => set("weeks")(w)} />
                ))}
              </View>
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 8, lineHeight: 17 }}>
                Her {GUNLER_UZUN[f.weekday]} {f.time}{f.weeks ? ` · ${f.weeks} hafta` : " · süresiz"}. Her maç bitince
                bir sonraki hafta otomatik açılır; ekip grubu aynı kalır, yalnızca o haftanın eksikleri için başvuru alınır.
                Maça 72 saat kala gruba "Var mısın?" sorulur, cevaplara göre eksik sayısı önerilir.
              </Text>
              <View style={{ marginTop: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: C.faint, marginBottom: 4 }}>{t("Uygulamada olmayan sabit oyuncu sayısı")}</Text>
                <Input keyboardType="number-pad" value={f.offlineRegulars} onChangeText={set("offlineRegulars")} placeholder="0" />
                <Text style={{ fontSize: 11, color: C.faint, marginTop: 4 }}>Henüz uygulamaya girmemiş ekip arkadaşların; eksik hesabında her hafta "var" sayılırlar.</Text>
              </View>
            </View>
          )}
        </Field>
        )}

        {!rakip && (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label={t("Toplam kadro")}>
              <View style={st.readonly}><Text style={{ fontSize: 15, fontWeight: "800", color: C.ink }}>{f.capacity} kişi</Text><Text style={{ fontSize: 11, color: C.faint }}>{t("formattan")}</Text></View>
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label={t("Eksik sayısı")} error={belowFilled}>
              <Input testID="duzenle-eksik" keyboardType="number-pad" value={f.needed} onChangeText={(v) => setF((s) => {
                // eksik sayısı küçülünce mevki kotaları toplamı onu aşmasın
                const top = Object.values(s.needs).reduce((a, b) => a + b, 0);
                return { ...s, needed: v, needs: top > Number(v) ? {} : s.needs };
              })} />
              {kadroda > 0 && !rakip && (
                <Text testID="duzenle-eksik-alt-sinir" style={{ fontSize: 11, marginTop: 4, color: belowFilled ? C.danger : C.faint }}>
                  {belowFilled ? t("Kadrodaki kişi sayısından az olamaz") : t("Kadroda {p0} kişi var, en az {p0}", { p0: kadroda })}
                </Text>
              )}
            </Field>
          </View>
        </View>
        )}
        {!rakip && (
          <Field label={t("Ücret")} error={showPrice && priceMiss}>
            <View style={st.priceSeg} accessibilityRole="radiogroup">
              {PRICE_MODES.map(([id, label]) => {
                const on = f.priceMode === id;
                return (
                  <TouchableOpacity key={id} testID={`price-${id}`} onPress={() => pickPriceMode(id)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    style={[st.priceSegBtn, on && { backgroundColor: C.chipOn }]}>
                    <Text style={{ fontSize: 13, fontWeight: "900", color: on ? C.chipOnText : C.ink }} numberOfLines={1}>{t(label)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {!f.priceMode && lastPrice > 0 ? (
              <View style={{ flexDirection: "row", marginTop: 10 }}>
                <TouchableOpacity testID="price-last" onPress={() => setF((s) => ({ ...s, priceMode: "kisi", price: String(lastPrice), totalCost: "" }))}
                  style={st.lastPriceChip} accessibilityRole="button">
                  <Ionicons name="time-outline" size={14} color={C.pitch} />
                  <Text style={{ fontSize: 12, fontWeight: "800", color: C.pitch }}>{t("Geçen sefer {p0}₺", { p0: lastPrice })}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {f.priceMode === "kisi" && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 }}>
                <Input testID="create-price" keyboardType="number-pad" placeholder={t("ör. 150")} value={f.price} style={[{ flex: 1 }, showPrice && priceMiss ? { borderColor: C.danger } : null]}
                  onChangeText={(v) => setF((s) => ({ ...s, price: v, totalCost: "" }))} />
                <Text style={{ fontSize: 13, fontWeight: "800", color: C.faint }}>{t("₺ / kişi")}</Text>
              </View>
            )}
            {f.priceMode === "bol" && (
              <View style={{ marginTop: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Input testID="create-total" keyboardType="number-pad" placeholder={t("Saha toplamı, ör. 2000")} value={f.totalCost} style={[{ flex: 1 }, showPrice && priceMiss ? { borderColor: C.danger } : null]}
                    onChangeText={(v) => { const toplam = Number(v) || 0; const kisi = Math.max(1, Number(f.capacity) || 1); setF((s) => ({ ...s, totalCost: v, price: toplam > 0 ? String(Math.ceil(toplam / kisi)) : "" })); }} />
                  {Number(f.totalCost) > 0 ? (
                    <View style={{ backgroundColor: C.pitchSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: C.pitch }}>÷ {f.capacity} = {f.price}₺</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ fontSize: 11, color: C.faint, marginTop: 4 }}>{t("Toplamı yazarsan kişi başını biz hesaplarız; maç günü gelenlere göre tek dokunuşla yeniden bölersin.")}</Text>
              </View>
            )}
            {f.priceMode === "ucretsiz" && (
              <Text style={{ fontSize: 11, color: C.faint, marginTop: 8 }}>{t("Oyunculardan ücret istenmez; ödeme adımı görünmez.")}</Text>
            )}
          </Field>
        )}

        {!rakip && posList.length > 0 && Number(f.needed) > 0 && (
          <Field label={t("Hangi mevkiler? (isteğe bağlı)")}>
            <View style={{ backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12 }}>
              {posList.map((pos) => {
                const n = f.needs[pos.id] || 0;
                return (
                  <View key={pos.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
                    <Text style={{ flex: 1, fontSize: 14, fontWeight: "700", color: C.ink }}>{pos.icon} {t(pos.label)}</Text>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Azalt")} onPress={() => bump(pos.id, -1)} style={[st.stepBtn, n === 0 && { opacity: 0.3 }]}><Ionicons name="remove" size={18} color={C.turfText} /></TouchableOpacity>
                    <Text style={{ width: 28, textAlign: "center", fontWeight: "900", fontSize: 15, color: n ? C.turfText : C.faint }}>{n}</Text>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Artır")} onPress={() => bump(pos.id, 1)} style={[st.stepBtn, freeSlots === 0 && { opacity: 0.3 }]}><Ionicons name="add" size={18} color={C.turfText} /></TouchableOpacity>
                  </View>
                );
              })}
              <Text style={{ fontSize: 12, color: C.faint, paddingVertical: 8 }}>
                {freeSlots > 0 ? `Kalan ${freeSlots} kişi: mevki farketmez` : "Tüm eksikler mevkiye bağlandı"}
              </Text>
            </View>
          </Field>
        )}

        <Field label={t("Maç günü destek (isteğe bağlı)")}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
            <Chip label={t("🟣 Hakem lazım")} active={f.gorevHakem} onPress={() => setF((s) => ({ ...s, gorevHakem: !s.gorevHakem }))} />
            <Chip label={t("🎥 Kameraman lazım")} active={f.gorevMedya} onPress={() => setF((s) => ({ ...s, gorevMedya: !s.gorevMedya }))} />
          </View>
          {(f.gorevHakem || f.gorevMedya) && (
            <Text style={{ fontSize: 11, color: C.faint, marginTop: 6 }}>{t("Şehrindeki onaylı hakem/medya hesaplarına bildirim gider; ilk kabul eden maça atanır ve grup sohbetine katılır.")}</Text>
          )}
        </Field>

        {!rakip && (
          <Field label={t("Katılım")}>
            <View testID="hizli-katilim-satir" style={st.hizliRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: C.ink }}>{t("⚡ Hızlı katılım")}</Text>
                <Text style={{ fontSize: 12, color: C.faint, marginTop: 2, lineHeight: 16 }}>
                  {t("Güvenilirliği %85 ve üzeri olanlar onay beklemeden kadroya girsin. Diğer başvuruları sen onaylarsın.")}
                </Text>
              </View>
              <Switch testID="hizli-katilim-anahtar" accessibilityLabel={t("Hızlı katılım")}
                value={!!f.hizli} onValueChange={(x) => setF((s) => ({ ...s, hizli: x }))}
                trackColor={{ true: C.pitch, false: C.line }} thumbColor="#fff" />
            </View>
          </Field>
        )}

        <Field label={t("Seviye")}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
            {["Farketmez", "Başlangıç", "Orta", "İleri"].map((l) => (
              <Chip key={l} label={l} active={f.level === l} onPress={() => set("level")(l)} />
            ))}
          </View>
        </Field>

        <Field label={t("Açıklama (isteğe bağlı)")}>
          <Input
            placeholder={t("Mevki, ödeme şekli, kurallar…")}
            value={f.desc}
            onChangeText={set("desc")}
            maxLength={500}
            multiline
            style={{ minHeight: 70, textAlignVertical: "top" }}
          />
        </Field>

        {tooMany && (
          <Text style={{ fontSize: 12, fontWeight: "800", color: C.kit }}>
            {t("Eksik sayısı toplam kadrodan büyük olamaz.")}
          </Text>
        )}
        {!rakip && tooManyPos && (
          <Text style={{ fontSize: 12, fontWeight: "800", color: C.kit }}>
            {t("Aranan mevkilerin toplamı eksik sayısını aşamaz.")}
          </Text>
        )}</View>)}
        {step === 3 && (() => {
          const satirlar = [
            [rakip ? "Takım" : "Başlık", rakip ? f.teamName : f.title, 1],
            ["Spor", `${(CATEGORIES.find((c) => c.id === Number(f.cat)) || {}).name || ""} · ${f.format || ""}`, 1],
            ["Yer", `${f.venue || (rakip ? (VENUE_MODES.find(([id]) => id === f.venueMode) || [null, ""])[1] : "")} · ${f.district}, ${f.city}`, 1],
            ["Zaman", `${fmtEventDate(f.dateISO, f.time)}${!rakip && f.recurrence === "haftalik" ? ` · her ${GUNLER_UZUN[f.weekday]}` : ""}`, 1, true],
            rakip ? ["Ücret", (COST_MODES.find(([id]) => id === f.costMode) || [null, ""])[1], 1, true] : ["Kadro", `${f.capacity} kişi · ${f.needed} eksik${Object.keys(f.needs || {}).length ? ` · ${Object.entries(f.needs).map(([k, v]) => `${v} ${k}`).join(", ")}` : ""}`, 2, true],
            !rakip ? ["Ücret", f.priceMode === "ucretsiz" || !(Number(f.price) > 0) ? "Ücretsiz" : `${f.price}₺/kişi${f.priceMode === "bol" && Number(f.totalCost) > 0 ? ` · toplam ${f.totalCost}₺ ÷ ${f.capacity}` : ""}`, 2, true] : null,
            ["Seviye", f.level, 2],
            !rakip && f.hizli ? ["Katılım", "⚡ Hızlı katılım · %85+ onaysız girer", 2] : null,
            f.gorevHakem || f.gorevMedya ? ["Destek", [f.gorevHakem && "Hakem", f.gorevMedya && "Kameraman"].filter(Boolean).join(" + ") + " aranıyor", 2] : null,
          ].filter(Boolean);
          const gorunen = ayrinti ? satirlar : satirlar.filter((r) => r[3]);
          const e = erisim.durum === "tamam" ? erisim : null;
          const tumIl = !!(f.alarmTumIl && e && e.il);
          const goster = e ? (tumIl ? e.il : e.ilce) : null;
          const az = !!(goster && goster.az);
          const tumIlOner = !!(e && e.il && erisimArtar(e.ilce.kova, e.il.kova));
          const saat = Number(String(f.time || "").split(":")[0]);
          return (
            <View>
              <Text style={st.bolum}>{t("OYUNCULAR BÖYLE GÖRECEK")}</Text>
              <View pointerEvents="none" testID="onizle-kart" accessibilityLabel={t("İlan önizlemesi")}>
                {rakip
                  ? <RakipCard ev={onizlemeEv(f, user)} onOpen={() => {}} />
                  : <EventCard ev={onizlemeEv(f, user)} onOpen={() => {}} me={null} testID="onizle-akis-kart" />}
              </View>

              {erisimGoster && (
                <View testID="onizle-erisim" accessibilityLiveRegion="polite"
                  style={[st.erisimKart, erisim.durum === "hata" && { backgroundColor: C.surface, borderColor: C.line }, az && { borderColor: C.danger, borderWidth: 1.5 }]}>
                  {erisim.durum === "hata" ? (
                    <Text style={{ fontSize: 13, fontWeight: "700", color: C.faint }}>{t("Erişim hesaplanamadı · yine de yayınlayabilirsin")}</Text>
                  ) : !e ? (
                    <View>
                      <View style={{ height: 26, width: "55%", borderRadius: 8, backgroundColor: C.isDark ? C.turfLight : C.line }} />
                      <Text style={{ fontSize: 12, color: C.faint, marginTop: 8 }}>{t("Hesaplanıyor…")}</Text>
                    </View>
                  ) : (
                    <View>
                      {goster.sifir ? (
                        <Text style={{ fontSize: 16, fontWeight: "900", color: C.ink }} testID="onizle-erisim-sayi">{t("Şu an bu filtreye uyan kimse yok")}</Text>
                      ) : (
                        <Text style={{ fontSize: 15, fontWeight: "800", color: C.ink }}>
                          <Text style={{ fontSize: 30, fontWeight: "900", color: C.turfText, letterSpacing: -0.5 }} testID="onizle-erisim-sayi">{goster.metin}</Text>
                          {"  "}{t("oyuncuya bildirim gidecek")}
                        </Text>
                      )}
                      <Text style={{ fontSize: 12.5, fontWeight: "600", color: C.faint, marginTop: 6, lineHeight: 18 }}>
                        {`${tumIl ? t("Tüm {p0}", { p0: f.city }) : f.district || f.city} · ${t("alarmı bu saate açık olanlar")}.`}
                        {saat < 17 && az ? ` ${t("Çoğu oyuncunun alarmı 17:00 sonrası için açık.")}` : ""}
                      </Text>
                      {az && !goster.sifir ? (
                        <Text style={{ fontSize: 13, fontWeight: "800", color: C.danger, marginTop: 10 }}>{t("⚠ Bu saatte az kişiye ulaşıyor")}</Text>
                      ) : null}
                      {(az || tumIl) && (
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                          {(tumIlOner || tumIl) && (
                            <TouchableOpacity testID="onizle-tum-sehir" accessibilityRole="switch" accessibilityState={{ checked: tumIl }}
                              onPress={() => setF((x) => ({ ...x, alarmTumIl: !x.alarmTumIl }))}
                              style={[st.erisimCip, { backgroundColor: C.pitchBtn, borderColor: C.pitchBtn }]}>
                              <Text style={{ fontSize: 13, fontWeight: "900", color: C.pitchBtnText }}>
                                {tumIl ? t("✓ Tüm {p0} açık · geri al", { p0: f.city }) : `${t("Tüm {p0} aç", { p0: yonelme(f.city) })} · ${e.il.metin}`}
                              </Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity testID="onizle-whatsapp" accessibilityRole="switch" accessibilityState={{ checked: !!f.paylas }}
                            onPress={() => setF((x) => ({ ...x, paylas: !x.paylas }))}
                            style={[st.erisimCip, f.paylas && { borderColor: C.pitch }]}>
                            <Text style={{ fontSize: 13, fontWeight: "900", color: f.paylas ? C.turfText : C.ink }}>{f.paylas ? t("✓ Yayınlayınca paylaş") : t("WhatsApp'a at")}</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                      {f.paylas && (az || tumIl) ? (
                        <Text style={{ fontSize: 11.5, color: C.faint, marginTop: 6 }}>{t("Yayınlanınca paylaşım menüsü açılır; ilan bağlantısını gruba at.")}</Text>
                      ) : null}
                    </View>
                  )}
                </View>
              )}

              <View style={st.summaryCard}>
                {gorunen.map(([k, v, adim]) => (
                  <View key={k} style={st.ozetSatir}>
                    <Text style={{ width: 70, fontSize: 12, fontWeight: "800", color: C.faint }}>{t(k)}</Text>
                    <Text testID={k === "Ücret" ? "summary-price" : undefined} style={[{ flex: 1, fontSize: 13, color: C.ink }, k === "Ücret" && { fontSize: 15, fontWeight: "900" }]}>{v}</Text>
                    <TouchableOpacity onPress={() => setStep(adim)} accessibilityRole="button" accessibilityLabel={t("{p0} düzenle", { p0: t(k) })} hitSlop={8}>
                      <Text style={{ fontSize: 12.5, fontWeight: "900", color: C.kit }}>{t("Düzenle")}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
                {ayrinti && f.desc ? <Text style={{ fontSize: 12, color: C.faint, marginTop: 8 }}>{f.desc}</Text> : null}
                <TouchableOpacity testID="onizle-ayrinti" onPress={() => setAyrinti((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: ayrinti }} style={{ alignItems: "center", paddingTop: 10 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: C.faint }}>{ayrinti ? t("Daha az ▴") : t("Tüm ayrıntılar ▾")}</Text>
                </TouchableOpacity>
                {!erisimGoster && !editing ? (
                  <Text style={{ fontSize: 12, color: C.faint, marginTop: 6, lineHeight: 17 }}>
                    {rakip ? t("Yayınlanınca şehrindeki takım kaptanlarına bildirim gider.") : t("Yayınlanınca ilçendeki uygun oyunculara bildirim gider; grup sohbeti kurulur.")}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })()}

      </ScrollView>

      <VenueSheet
        visible={venueSheet}
        onClose={() => setVenueSheet(false)}
        cityName={f.city}
        categoryName={(CATEGORIES.find((c) => c.id === Number(f.cat)) || {}).name || ""}
        onList={(q) => (onListVenues ? onListVenues(f.city, Number(f.cat), q) : Promise.resolve([]))}
        onAdd={(name, lat, lng) => (onAddVenue ? onAddVenue(f.city, Number(f.cat), name, lat, lng) : Promise.resolve({ name, lat, lng }))}
        onPick={pickVenue}
      />
      <PickerSheet
        visible={picker === "il"}
        title={t("İl seç")}
        items={ILLER}
        value={f.city}
        onSelect={(c) => { setF((s) => ({ ...s, city: c, district: "" })); setPicker(null); }}
        onClose={() => setPicker(null)}
        placeholder={t("İl ara…")}
      />
      <PickerSheet
        visible={picker === "ilce"}
        title={`${f.city} ilçeleri`}
        items={ilceleri(f.city)}
        value={f.district}
        onSelect={(d) => { set("district")(d); setPicker(null); }}
        onClose={() => setPicker(null)}
        placeholder={t("İlçe ara…")}
      />

      <View style={st.bottomBar}>
        {step === 2 && showPrice && missing2.length > 0 && (
          <View style={st.missingHint} testID="missing-hint-2" accessibilityLiveRegion="polite">
            <Text style={{ color: C.danger, fontWeight: "800", fontSize: 13 }}>
              {`Eksik: ${missing2.map(([, l]) => t(l)).join(" · ")} — seçince Devam açılır`}
            </Text>
          </View>
        )}
        {step === 1 && showMissing && missing.length > 0 && (
          <View style={st.missingHint} testID="missing-hint" accessibilityLiveRegion="polite">
            <Text style={{ color: C.danger, fontWeight: "800", fontSize: 13 }}>
              {`Eksik: ${missing.map(([, l]) => t(l)).join(" · ")} — doldurunca Devam açılır`}
            </Text>
          </View>
        )}
        {yayin.durum === "hata" && (
          <View style={st.hataKart} testID="yayin-hata" accessibilityLiveRegion="assertive">
            <Ionicons name={offline ? "cloud-offline-outline" : "alert-circle"} size={18} color={C.dangerInk} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: "900", color: C.dangerInk }}>{t(yayin.metin)}</Text>
              <Text style={{ fontSize: 11.5, color: C.dangerInk, marginTop: 2, opacity: 0.9 }}>{editing ? t("Değişiklikler ekranda duruyor") : t("Formun duruyor; taslak bu telefonda saklandı")}</Text>
            </View>
            <TouchableOpacity onPress={yayinDene} testID="yayin-tekrar" accessibilityRole="button" style={st.hataBtn}>
              <Text style={{ fontSize: 13, fontWeight: "900", color: C.dangerInk }}>{t("Tekrar dene")}</Text>
            </TouchableOpacity>
          </View>
        )}
        <View style={{ flexDirection: "row", gap: 8 }}>
        {step > 1 && (
          <TouchableOpacity disabled={gonderiliyor} onPress={() => setStep(step - 1)} style={[st.cta, { backgroundColor: C.chalk, flex: 1, opacity: gonderiliyor ? 0.5 : 1 }]}>
            <Text style={{ color: C.turfText, fontWeight: "900", fontSize: 14 }}>{t("Geri")}</Text>
          </TouchableOpacity>
        )}
        {step < 3 ? (
          <TouchableOpacity disabled={step === 1 ? false : step1Ok && !validBase} testID="create-next"
            onPress={() => (!step1Ok ? revealMissing() : step === 2 && priceMiss ? setShowPrice(true) : setStep(step + 1))}
            accessibilityState={{ disabled: step === 1 ? !step1Ok : !valid }}
            style={[st.cta, { flex: 2, opacity: (step === 1 ? step1Ok : valid) ? 1 : 0.45 }]}>
            <Text style={{ color: C.pitchBtnText, fontWeight: "900", fontSize: 14 }}>{step === 1 ? "Devam · kadro ve detaylar" : "Devam · önizle"}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity disabled={(step1Ok && !valid) || gonderiliyor} onPress={yayinDene}
            accessibilityRole="button" accessibilityState={{ disabled: !valid || gonderiliyor, busy: gonderiliyor }}
            style={[st.cta, { flex: 2, opacity: valid ? 1 : 0.45, flexDirection: "row", justifyContent: "center", gap: 8 }]} testID={editing ? "create-save" : "talep-yayinla"}>
            {gonderiliyor && <ActivityIndicator size="small" color={C.pitchBtnText} testID="yayin-spinner" />}
            <Text style={{ color: C.pitchBtnText, fontWeight: "900", fontSize: 14 }}>
              {gonderiliyor
                ? (yayin.uzun ? t("Hâlâ deniyoruz…") : editing ? t("Kaydediliyor…") : t("Yayınlanıyor…"))
                : editing ? "Değişiklikleri kaydet" : ekip ? "Seriyi aç ve daveti paylaş" : rakip ? "Rakip ilanını yayınla" : "Talebi yayınla"}
            </Text>
          </TouchableOpacity>
        )}
        </View>
      </View>
      <Modal visible={!!ozet} transparent animationType="slide" onRequestClose={() => !kaydediliyor && setOzet(null)}>
        <View style={st.backdrop}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => !kaydediliyor && setOzet(null)} accessibilityLabel={t("Kapat")} />
          {ozet && (
            <View style={st.sheet} testID="duzenle-neler-degisti">
              <Text style={{ fontSize: 17, fontWeight: "900", color: C.ink, marginBottom: 12 }}>{t("Neler değişti")}</Text>
              {ozet.satirlar.length === 0 ? (
                <Text style={{ fontSize: 14, color: C.faint, marginBottom: 6 }}>{t("Değişiklik yok")}</Text>
              ) : ozet.satirlar.map((r) => (
                <View key={r.alan} style={st.farkSatir}>
                  <Text style={{ width: 74, fontSize: 13, fontWeight: "800", color: C.faint }}>{t(r.etiket)}</Text>
                  <Text style={{ flex: 1, fontSize: 14, color: C.ink }}>
                    {r.eski ? <Text style={{ color: C.faint, textDecorationLine: "line-through" }}>{r.eski}</Text> : null}
                    {r.eski ? "  →  " : ""}
                    <Text style={{ fontWeight: "900", color: C.ink }}>{r.yeni}</Text>
                  </Text>
                </View>
              ))}
              {ozet.satirlar.length > 0 && (
                <View style={[st.aliciSerit, !onemliVar(ozet.satirlar) && { backgroundColor: C.chalk }]}>
                  <Ionicons name={onemliVar(ozet.satirlar) ? "notifications-outline" : "notifications-off-outline"} size={16} color={onemliVar(ozet.satirlar) ? C.kit : C.faint} />
                  {ozet.alici === undefined ? (
                    <Text style={{ fontSize: 13, color: C.faint, flex: 1 }}>{t("Alıcılar hesaplanıyor…")}</Text>
                  ) : (
                    <Text style={{ fontSize: 13, fontWeight: "800", color: onemliVar(ozet.satirlar) ? C.kit : C.faint, flex: 1 }} testID="duzenle-alicilar">
                      {t(alicilarMetni(ozet.alici, ozet.satirlar))}
                    </Text>
                  )}
                </View>
              )}
              <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
                <TouchableOpacity disabled={kaydediliyor} onPress={() => setOzet(null)} style={[st.cta, { backgroundColor: C.chalk, flex: 1 }]} accessibilityRole="button">
                  <Text style={{ color: C.turfText, fontWeight: "900", fontSize: 14 }}>{t("Vazgeç")}</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={kaydediliyor || ozet.satirlar.length === 0} onPress={ozetKaydet} testID="duzenle-kaydet"
                  accessibilityRole="button" accessibilityState={{ disabled: kaydediliyor || ozet.satirlar.length === 0, busy: kaydediliyor }}
                  style={[st.cta, { flex: 2, backgroundColor: C.pitchBtn, opacity: ozet.satirlar.length === 0 ? 0.45 : 1, flexDirection: "row", justifyContent: "center", gap: 8 }]}>
                  {kaydediliyor && <ActivityIndicator size="small" color={C.pitchBtnText} />}
                  <Text style={{ color: C.pitchBtnText, fontWeight: "900", fontSize: 14 }}>{kaydediliyor ? t("Kaydediliyor…") : t("Kaydet")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </Modal>
      <Modal visible={cikis} transparent animationType="slide" onRequestClose={() => setCikis(false)}>
        <View style={st.backdrop}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setCikis(false)} accessibilityLabel={t("Kapat")} />
          {cikis && (() => {
            const oz = taslakOzeti(f, step);
            return (
              <View style={st.sheet} testID="taslak-sayfa">
                <View style={st.tutamac} />
                <View style={st.taslakSimge}><Text style={{ fontSize: 26 }}>📝</Text></View>
                <Text style={{ fontSize: 21, fontWeight: "900", color: C.ink, marginTop: 12, letterSpacing: -0.3 }}>
                  {editing ? t("Değişiklikler kaydedilmedi") : t("Talebin henüz yayında değil")}
                </Text>
                <Text style={{ fontSize: 14, color: C.faint, marginTop: 6, lineHeight: 20 }}>
                  {editing ? t("Çıkarsan bu ekranda yaptığın değişiklikler kaybolur; maç eski haliyle kalır.") : t("Çıkarsan yazdıkların kaybolmasın: taslak bu telefonda saklanır, bir sonraki açılışta kaldığın yerden devam edersin.")}
                </Text>
                <View style={st.miniOzet}>
                  <View style={st.saatBlok}>
                    <Text style={{ fontSize: 15, fontWeight: "900", color: "#fff" }}>{oz.saat}</Text>
                    {oz.gun ? <Text style={{ fontSize: 10.5, fontWeight: "900", color: C.isDark ? C.pitch : "#5FD39A", marginTop: 1 }}>{oz.gun}</Text> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14.5, fontWeight: "900", color: C.ink }} numberOfLines={1}>{oz.baslik}</Text>
                    <Text style={{ fontSize: 13, color: C.faint, marginTop: 2 }} numberOfLines={1}>{oz.alt}</Text>
                  </View>
                </View>
                {!editing && (
                  <TouchableOpacity onPress={taslakSaklaCik} testID="taslak-sakla" accessibilityRole="button" style={[st.cta, { marginTop: 14, paddingVertical: 16 }]}>
                    <Text style={{ color: C.pitchBtnText, fontWeight: "900", fontSize: 15 }}>{t("Taslak olarak sakla ve çık")}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => setCikis(false)} testID="taslak-duzenle" accessibilityRole="button" style={[st.cta, { marginTop: 10, paddingVertical: 16, backgroundColor: C.chalk }]}>
                  <Text style={{ color: C.ink, fontWeight: "900", fontSize: 15 }}>{t("Düzenlemeye dön")}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={silCik} testID="taslak-sil-cik" accessibilityRole="button" style={[st.cta, { marginTop: 10, paddingVertical: 15, backgroundColor: C.surface, borderWidth: 1, borderColor: C.dangerSoft }]}>
                  <Text style={{ color: C.dangerInk, fontWeight: "900", fontSize: 15 }}>{editing ? t("Değişiklikleri at ve çık") : t("Sil ve çık")}</Text>
                </TouchableOpacity>
              </View>
            );
          })()}
        </View>
      </Modal>
      <Modal visible={mesaj.acik} transparent animationType="slide" onRequestClose={() => setMesaj((m) => ({ ...m, acik: false }))}>
        <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} activeOpacity={1} onPress={() => setMesaj((m) => ({ ...m, acik: false }))} />
        <View style={st.mesajSayfa}>
          <Text style={{ fontSize: 18, fontWeight: "900", color: C.ink }}>{t("WhatsApp mesajından doldur")}</Text>
          <Text style={{ fontSize: 12.5, color: C.faint, marginTop: 4, lineHeight: 18 }}>{t("Örnek: \"Yarın 21:00 Çankaya Yıldız Halı Saha, 2 kişi eksik, 1 kaleci lazım, kişi başı 150 TL\"")}</Text>
          <TextInput value={mesaj.metin} onChangeText={(x) => setMesaj((m) => ({ ...m, metin: x, sonuc: null }))} multiline autoFocus
            placeholder={t("Mesajı buraya yapıştır")} placeholderTextColor={C.placeholder}
            style={st.mesajKutu} textAlignVertical="top" testID="mesaj-kutu" />
          {mesaj.sonuc && mesaj.sonuc.bos && (
            <Text style={{ fontSize: 12, color: C.danger, marginTop: 6 }}>{t("Bu mesajdan ilan bilgisi çıkaramadım. Gün, saat ya da kaç kişi eksik olduğu yazıyor mu?")}</Text>
          )}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <TouchableOpacity onPress={panodanAl} style={[st.mesajBtn, { backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line }]}>
              <Ionicons name="clipboard-outline" size={16} color={C.ink} />
              <Text style={{ fontWeight: "800", color: C.ink, fontSize: 13.5 }}>{t("Panodan yapıştır")}</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="mesaj-doldur" onPress={mesajUygula} disabled={!mesaj.metin.trim()} style={[st.mesajBtn, { backgroundColor: C.pitch, flex: 1.3, opacity: mesaj.metin.trim() ? 1 : 0.5 }]}>
              <Ionicons name="flash" size={16} color="#fff" />
              <Text style={{ fontWeight: "900", color: "#fff", fontSize: 13.5 }}>{t("Formu doldur")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const mkSt = () => StyleSheet.create({
  mesajKart: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 14, marginBottom: 14 },
  mesajSonuc: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: C.pitchSoft, borderRadius: 12, padding: 10, marginBottom: 14 },
  mesajSayfa: { backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: Platform.OS === "ios" ? 34 : 22 },
  mesajKutu: { minHeight: 120, maxHeight: 220, marginTop: 12, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, fontSize: 14.5, color: C.ink, backgroundColor: C.chalk },
  mesajBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 13 },
  header: {
    backgroundColor: C.turf, flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 12,
  },
  bottomBar: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line, padding: 14,
  },
  cta: { backgroundColor: C.pitchBtn, borderRadius: 14, alignItems: "center", paddingVertical: 14 },
  ekipBox: { backgroundColor: C.pitchSoft, borderRadius: 14, padding: 12, marginBottom: 14 },
  steps: { flexDirection: "row", marginBottom: 16, backgroundColor: C.surface, borderRadius: 14, padding: 10, borderWidth: 1, borderColor: C.line },
  stepDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.line, alignItems: "center", justifyContent: "center" },
  stepOn: { backgroundColor: C.turf },
  summaryCard: { backgroundColor: C.surface, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.line },
  ozetSatir: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  bolum: { fontSize: 11.5, fontWeight: "900", letterSpacing: 0.8, color: C.turfText, marginBottom: 8 },
  erisimKart: { backgroundColor: C.pitchSoft, borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: C.pitchSoft },
  erisimCip: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, minHeight: 44, justifyContent: "center", backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  hizliRow: { flexDirection: "row", alignItems: "center", backgroundColor: C.surface, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.line },
  readonly: { backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kindRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  kindBtn: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  kindOn: { backgroundColor: C.turf, borderColor: C.turf },
  whenCard: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14 },
  relBadge: { backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  dayCell: { height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "transparent" },
  dayToday: { borderColor: C.pitch },
  segBar: { flexDirection: "row", backgroundColor: C.chalk, borderRadius: 999, padding: 4, marginTop: 12, marginBottom: 10 },
  segBtn: { flexGrow: 1, alignItems: "center", paddingVertical: 8, paddingHorizontal: 6, borderRadius: 999 },
  whenNote: { fontSize: 12, color: C.faint, marginTop: 8, lineHeight: 17 },
  missingHint: { backgroundColor: C.dangerSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  priceSeg: { flexDirection: "row", backgroundColor: C.surface, borderRadius: 999, borderWidth: 1, borderColor: C.line, padding: 4, gap: 4 },
  priceSegBtn: { flex: 1, alignItems: "center", paddingVertical: 9, paddingHorizontal: 4, borderRadius: 999 },
  lastPriceChip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  stepBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.pitchSoft, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(11,26,20,0.55)", justifyContent: "flex-end" },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 28 },
  farkSatir: { flexDirection: "row", alignItems: "center", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line },
  taslakKart: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.pitchSoft, borderRadius: 16, padding: 12, marginBottom: 14 },
  taslakBtn: { backgroundColor: C.pitchBtn, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, minHeight: 40, justifyContent: "center" },
  taslakBtnIkincil: { paddingHorizontal: 8, paddingVertical: 9, minHeight: 40, justifyContent: "center" },
  hataKart: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.dangerSoft, borderRadius: 12, padding: 12, marginBottom: 10 },
  hataBtn: { borderRadius: 10, borderWidth: 1.5, borderColor: C.dangerInk, paddingHorizontal: 12, paddingVertical: 9, minHeight: 40, justifyContent: "center" },
  tutamac: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, marginBottom: 14 },
  taslakSimge: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.warnSoft, alignItems: "center", justifyContent: "center" },
  miniOzet: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.chalk, borderRadius: 14, padding: 12, marginTop: 16 },
  saatBlok: { backgroundColor: C.isDark ? C.turfLight : C.turf, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6, alignItems: "center", minWidth: 58 },
  aliciSerit: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.kitSoft, borderRadius: 12, padding: 12, marginTop: 12 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
