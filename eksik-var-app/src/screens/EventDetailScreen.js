import React, { useRef } from "react";
import { View, Text, TouchableOpacity, ScrollView, TextInput, Modal, StyleSheet, Alert, Share, Platform, Keyboard, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { CATEGORIES, POSITIONS, GUNLER_UZUN, positionSlots, posLabel, posIcon, venueModeLabel, costModeLabel, teamLabel, VARMISIN_OPTIONS, PAYMENT_LABEL, paymentSummary, formatLabel, relInfo, eventPhase, macSonuKarti, basvuruGuven, seviyeUyumu, kalanYer, basvuruGruplari, onerilenBasvurular, timeAgo, bilgiSeridi, guestPositionOptions, hizliKatilim } from "../data";
import { parseRoster } from "../roster";
import { journeySteps, primaryActionFor, nextStepFor, applicationCardFor, yonelmeEki } from "../journey";
import { Avatar, Stars, SquadDots, EksikBadge, BACK_ICON } from "../components";
import { usePrompt } from "../components/TextPromptModal";
import PositionChips from "../components/PositionChips";
import { gunDurumuAcik, orgGunKartiAcik, kadroDurumlari, durumEtiketi, GECIKME_DK } from "../macGunu";
import SahaKart from "../components/SahaKart";
import { sonCagriSeridi } from "../sonCagri";
import WebVarimKart from "../components/WebVarimKart";
import MacSonuKart from "../components/MacSonuKart";

// Başlıktaki konum: saha adı zaten ilçeyi içeriyorsa ("Yıldız Halı Saha, Çankaya") ilçe tekrar yazılmaz
export function konumSatiri(ev) {
  const saha = (ev.venue || "").trim();
  const ilce = ev.district && !saha.toLocaleLowerCase("tr-TR").includes(ev.district.toLocaleLowerCase("tr-TR")) ? ev.district : null;
  return [saha, [ilce, ev.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
}

export default function EventDetailScreen({ onPinVenue = null, onUpdateDesc = null, onUpdateNeeds = null, onStopSeries = null, paymentDetails = null, onSaveIban = null,
  ev, apps, myApp, roster, onBack, onApply, onApprove, onApproveMany = null, onReject, onGoChat, onAttendance, onDispute, onShare,
  onEdit = () => {}, onRepeat = null, onCancel = () => {}, onLeave = () => {}, onRate = () => {}, rated = false, onOrganizer = () => {},
  onAcceptInvite = () => {}, onDeclineInvite = () => {}, onJoinWaitlist = () => {}, onLeaveWaitlist = () => {},
  availability = null, onAskAvailability = () => {}, onApplySuggested = () => {}, onAnswer = () => {},
  onRecordScore = () => {}, myMvpVote = null,
  onClaimPayment = () => {}, onConfirmPayment = () => {}, onSendIban = () => {}, onRemindPayments = () => {}, onCopyIban = () => {}, onPay = null, onOpenProof = () => {}, onRebalance = null,
  onCalendar = () => {}, onDirections = () => {}, onAddGuest = () => {}, onAddGuests = null, onRemoveGuest = () => {}, onToggleGuest = () => {},
  onCheckIn = () => {}, disputes = [], onFixAttendance = () => {}, onConfirmAllPayments = () => {},
  statRoster = [], onSetStat = () => {}, onShareSummary = () => {}, checkinCode = null, onOpenCode = () => {}, onCheckInWithCode = () => {},
  me = null, onGorevAl = () => {}, onGorevBirak = () => {}, onOpenUser = () => {},
  onConfirmJoin = null, onWithdraw = () => {}, onSwapToWaitlist = () => {}, similarEvents = [], onSimilar = () => {},
  onSetGunDurumu = null, onYerineBul = null, onSonCagri = null,
  onWebVarimListe = null, onWebVarimKarar = null,
}) {
  const kadroRef = useRef(null);
  const macSonuRef = useRef(null);   // maç sonu paylaşım kartı (ekran dışında çizilir)
  // Maç günü durumu: seçim sunucu yanıtına kadar iyimser; hata satırı "Tekrar dene" ile aynı cevabı yeniden yollar
  const [gunSecim, setGunSecim] = React.useState(null);
  const [gunGonderilen, setGunGonderilen] = React.useState(null);
  const [gunHata, setGunHata] = React.useState(null);
  const [yerineAcilan, setYerineAcilan] = React.useState(null);
  React.useEffect(() => { setGunSecim(null); setGunHata(null); }, [ev.id, ev.myGunDurumu && ev.myGunDurumu.durum]);
  const gunGonder = async (durum) => {
    if (!onSetGunDurumu || gunGonderilen) return;
    setGunGonderilen(durum); setGunHata(null);
    try { await onSetGunDurumu(ev.id, durum, durum === "gec" ? GECIKME_DK : null); setGunSecim(durum); }
    catch { setGunHata(durum); }
    finally { setGunGonderilen(null); }
  };
  const yerineBul = async (kisi) => {
    if (!onYerineBul || yerineAcilan) return;
    setYerineAcilan(kisi.id);
    try { await onYerineBul(ev.id, kisi); } catch { /* hata toast'u LiveApp'te */ } finally { setYerineAcilan(null); }
  };
  // Son çağrı ("Tüm şehre duyur"): gönderilirken düğme içi gösterge, hata şeritte
  const [duyuruluyor, setDuyuruluyor] = React.useState(false);
  const [duyuruHata, setDuyuruHata] = React.useState(false);
  const [sonCagriSaat, setSonCagriSaat] = React.useState(Date.now());
  React.useEffect(() => { setDuyuruHata(false); }, [ev.id]);
  React.useEffect(() => {   // kalan süre metni dakikada bir tazelenir (yalnız organizatörün kendi maçında)
    if (!ev.mine || !ev.sonCagriDestek) return undefined;
    const id = setInterval(() => setSonCagriSaat(Date.now()), 60000);
    return () => clearInterval(id);
  }, [ev.mine, ev.sonCagriDestek]);
  const sonCagri = onSonCagri ? sonCagriSeridi(ev, sonCagriSaat) : null;
  const duyur = async () => {
    if (!onSonCagri || duyuruluyor || !sonCagri || !sonCagri.duyurulabilir) return;
    setDuyuruluyor(true); setDuyuruHata(false);
    try { await onSonCagri(ev.id); } catch { setDuyuruHata(true); } finally { setDuyuruluyor(false); setSonCagriSaat(Date.now()); }
  };
  const scrollRef = useRef(null);
  const codeY = useRef(null);
  const [codeInput, setCodeInput] = React.useState("");
  const [onaylanan, setOnaylanan] = React.useState(null);   // "Kadroya al" dönen gösterge + çift dokunuş engeli
  const [codeErr, setCodeErr] = React.useState(null);        // alan altı hata: "Kod hatalı (kalan deneme 3)"
  const [kilitBitis, setKilitBitis] = React.useState(null);  // çok hatalı denemede sunucu kilidi (ms)
  const [kodGonderiliyor, setKodGonderiliyor] = React.useState(false);
  const [simdi, setSimdi] = React.useState(Date.now());
  // Başvuru kartı (organizatör): sekme, satır içi onay hatası, 5 sn geri alınabilir ret, toplu onay
  const [sekme, setSekme] = React.useState("bekleyen");
  const [hataIds, setHataIds] = React.useState([]);
  const [redBekleyen, setRedBekleyen] = React.useState(null);   // { id, ad, sebep }
  const [topluBusy, setTopluBusy] = React.useState(false);
  const redRef = useRef(null);
  const onRejectRef = useRef(onReject);
  onRejectRef.current = onReject;
  const redGonder = () => {
    const r = redRef.current; if (!r) return;
    clearTimeout(r.timer); redRef.current = null; setRedBekleyen(null);
    onRejectRef.current(r.id, r.sebep);
  };
  const redZamanla = (r) => { clearTimeout(r.timer); r.timer = setTimeout(redGonder, 5000); redRef.current = r; setRedBekleyen({ id: r.id, ad: r.ad, sebep: r.sebep }); };
  const redBaslat = (a) => { redGonder(); redZamanla({ id: a.id, ad: ((a.who && a.who.name) || "").split(" ")[0], sebep: null }); };
  const redSebep = (sebep) => { const r = redRef.current; if (!r) return; r.sebep = r.sebep === sebep ? null : sebep; redZamanla(r); };
  const redGeriAl = () => { const r = redRef.current; if (!r) return; clearTimeout(r.timer); redRef.current = null; setRedBekleyen(null); };
  // Ekrandan çıkılırsa bekleyen ret hemen gönderilir (geri alma süresi yalnız ekrandayken)
  React.useEffect(() => () => { const r = redRef.current; if (r) { clearTimeout(r.timer); redRef.current = null; onRejectRef.current(r.id, r.sebep); } }, []);
  React.useEffect(() => {
    if (!kilitBitis) return undefined;
    const id = setInterval(() => { const n = Date.now(); setSimdi(n); if (n >= kilitBitis) { setKilitBitis(null); setCodeErr(null); } }, 1000);
    return () => clearInterval(id);
  }, [kilitBitis]);
  const kilitKalan = kilitBitis ? Math.max(0, Math.ceil((kilitBitis - simdi) / 1000)) : 0;
  const kilitMetni = kilitKalan ? `${Math.floor(kilitKalan / 60)}:${String(kilitKalan % 60).padStart(2, "0")}` : "";
  const kodlaGonder = async () => {
    if (kodGonderiliyor || kilitBitis) return;
    if (codeInput.length !== 4) { setCodeErr(t("Sahadaki 4 haneli kodu gir")); return; }
    setKodGonderiliyor(true);
    try {
      const r = (await onCheckInWithCode(ev.id, codeInput)) || { ok: true };
      if (r.ok) { setCodeErr(null); setCodeInput(""); }
      else if (r.sebep === "kilitli") { setKilitBitis(r.kilitBitis ? new Date(r.kilitBitis).getTime() : Date.now() + 600000); setSimdi(Date.now()); setCodeErr("kilit"); setCodeInput(""); }
      else if (r.sebep === "kod_hatali") setCodeErr(t("Kod hatalı (kalan deneme {p0})", { p0: r.kalan != null ? r.kalan : "?" }));
    } finally { setKodGonderiliyor(false); }
  };
  const yeniKodSor = () => Alert.alert(t("Yeni kod üretilsin mi?"), t("Eski kod hemen geçersiz olur; kodu henüz girmeyenlere yenisini söylemen gerekir."), [
    { text: t("Vazgeç"), style: "cancel" },
    { text: t("Yeni kod üret"), style: "destructive", onPress: () => onOpenCode(ev.id, true) },
  ]);
  const [openStats, setOpenStats] = React.useState(false);
  const stats = ev.stats || [];
  const statOf = (id) => stats.find((x) => x.id === id) || { goals: 0, assists: 0 };
  const phase = eventPhase(ev);
  const upcoming = phase === "acik" || phase === "dolu" || phase === "bugun";
  const [openDesc, setOpenDesc] = React.useState(upcoming);
  const [openPay, setOpenPay] = React.useState(phase === "tamamlandi" || phase === "oynandi");
  const [openApps, setOpenApps] = React.useState(upcoming);
  const [guestName, setGuestName] = React.useState("");
  const [guestPos, setGuestPos] = React.useState(null);
  const [guestBusy, setGuestBusy] = React.useState(false);
  const [guestErr, setGuestErr] = React.useState(false);
  const [ihEdit, setIhEdit] = React.useState(false);
  const [ihtiyac, setIhtiyac] = React.useState(null);
  const [rosterOpen, setRosterOpen] = React.useState(false);
  const [rosterText, setRosterText] = React.useState("");
  const rosterParsed = React.useMemo(() => parseRoster(rosterText), [rosterText]);
  const rosterConfirm = () => {
    if (!rosterParsed.length) return;
    if (onAddGuests) onAddGuests(ev.id, rosterParsed);
    else rosterParsed.forEach((p) => onAddGuest(ev.id, p.name, p.gk));
    setRosterOpen(false); setRosterText("");
  };
  const guests = ev.guests || [];
  const guestPosOpts = guestPositionOptions(ev);
  const kadroTamam = ev.needed > 0 && ev.filled >= ev.needed;
  const guestCanAdd = guestName.trim().length >= 2 && !guestBusy;
  // onAddGuest canlı modda Promise döner; `false` dönerse ya da hata fırlatırsa satır içi hata gösterilir, alanlar korunur.
  const addGuestNow = async () => {
    if (!guestCanAdd) return;
    setGuestBusy(true); setGuestErr(false);
    let ok = true;
    try { ok = (await onAddGuest(ev.id, guestName.trim(), kadroTamam ? null : guestPos)) !== false; } catch { ok = false; }
    setGuestBusy(false);
    if (ok) { setGuestName(""); setGuestPos(null); } else setGuestErr(true);
  };
  const payList = ev.payments || [];
  const showPay = ev.price > 0 && ev.status !== "iptal" && (ev.mine || !!ev.myPayment);
  const [sh, setSh] = React.useState(""); const [sa, setSa] = React.useState("");
  const av = availability;
  const showAv = !!av && ev.status !== "iptal" && ev.status !== "tamamlandi" && !ev.ended && ev.kind !== "rakip";
  const showPositions = ev.status !== "tamamlandi" && !ev.ended && ev.status !== "iptal";
  const rakip = ev.kind === "rakip";
  const manageable = ev.mine && !ev.ended && ev.status !== "iptal" && ev.status !== "tamamlandi";
  const marks = ev.attendance || {};
  const noShows = (roster || []).filter((m) => marks[m.id] === "gelmedi");
  const attended = (roster || []).filter((m) => marks[m.id] === "katildi");
  const cat = CATEGORIES.find((c) => c.id === ev.cat);
  const remaining = ev.needed - ev.filled;
  const eventApps = apps.filter((a) => a.eventId === ev.id && a.who !== "me");
  const kalan = kalanYer(ev);
  const gruplar = basvuruGruplari(eventApps.filter((a) => !(redBekleyen && a.id === redBekleyen.id)));
  const onerilen = ev.mine && !rakip && manageable && onApproveMany && phase === "acik" ? onerilenBasvurular(gruplar.bekleyen, kalan) : [];
  const dikkatliVar = gruplar.bekleyen.some((a) => a.who && typeof a.who === "object" && basvuruGuven(a.who).dikkat);
  const topluAl = async () => {
    if (topluBusy || !onerilen.length) return;
    setTopluBusy(true); setHataIds([]);
    try { const bas = await onApproveMany(onerilen.map((a) => a.id)); setHataIds(Array.isArray(bas) ? bas : []); }
    finally { setTopluBusy(false); }
  };

  // Maç yolculuğu: şerit, sıradaki adım, faza göre tek ana düğme (src/journey.js)
  const steps = journeySteps(phase, rakip);
  const hizli = !ev.mine && hizliKatilim(ev, me);    // güvenilir oyuncu onay beklemeden girer (supabase/hizli-katilim.sql)
  const action = primaryActionFor(ev, { phase, myApp, rated, hasRepeat: !!onRepeat, hizli });
  const nextStep = nextStepFor(ev, { phase, myApp, rated, hizli });
  // "Başvuru durumu" kartı (oyuncu, davetsiz başvuru): bekliyor | onaylandi | dolu | alinmadin
  // İptal edilen maçta sunucu bekleyen başvuruyu 'iptal' yapar; kart bu durumda da çıksın diye ham başvuru da verilir
  const sonBasvurum = myApp || apps.find((a) => a.eventId === ev.id && a.who === "me") || null;
  const appCard = applicationCardFor(ev, { phase, myApp: phase === "iptal" ? sonBasvurum : myApp, similarCount: similarEvents.length });
  const [onaylaniyor, setOnaylaniyor] = React.useState(false);
  const [onayHata, setOnayHata] = React.useState(false);
  const orgAd = ev.org && ev.org.name ? ev.org.name.split(" ")[0] : t("Organizatör");
  const sonOnay = async () => {
    if (onaylaniyor || !myApp) return;
    setOnayHata(false); setOnaylaniyor(true);
    try {
      const r = onConfirmJoin ? await onConfirmJoin(myApp.id) : await onAcceptInvite(myApp.id);
      if (r === "ag") setOnayHata(true);
    } finally { setOnaylaniyor(false); }
  };
  const [barH, setBarH] = React.useState(0);
  const [kbOpen, setKbOpen] = React.useState(false);
  React.useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => setKbOpen(true));
    const b = Keyboard.addListener("keyboardDidHide", () => setKbOpen(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  // Faza ilgisiz kartlar "Diğer ayrıntılar" altında katlanır
  const payRelevant = phase === "oynandi" || phase === "tamamlandi";
  const posSlots = showPositions ? positionSlots(ev) : [];
  const showPosRow = posSlots.some((sl) => sl.id !== "farketmez");
  const showPayRow = showPay && !payRelevant;
  const [detay, setDetay] = React.useState({ pos: false, pay: false });
  const posOzet = (() => {
    const acikSlot = posSlots.find((sl) => sl.id !== "farketmez" && sl.filled < sl.quota);
    return acikSlot ? `${acikSlot.label} ${t("aranıyor")}` : t("Tamam ✓");
  })();
  const payOzet = !showPay ? "" : ev.mine ? (() => { const sm = paymentSummary(payList); return `${sm.paid}/${sm.total} ${t("ödendi")}`; })()
    : ev.myPayment ? t(PAYMENT_LABEL[ev.myPayment.status]) : "";
  const paylasSec = () => Alert.alert(t("Nasıl paylaşalım?"), t("Gruba giden davetin biçimini seç"), [
    { text: "🖼 " + t("Görsel kart"), onPress: async () => {
      try {
        const vs = require("react-native-view-shot");
        const uri = await vs.captureRef(kadroRef, { format: "png", quality: 0.95 });
        await Share.share(Platform.OS === "ios" ? { url: uri } : { message: uri });
      } catch {
        onShare(ev); // görsel yakalanamazsa sessizce metin davetine düş
      }
    } },
    { text: "📝 " + t("Metin"), onPress: () => onShare(ev) },
    { text: t("Vazgeç"), style: "cancel" },
  ]);
  // Maç sonu: görsel kart (skor, MVP, goller, kadro) ya da metin özet
  const ozetPaylas = () => Alert.alert(t("Maç özetini paylaş"), t("Gruba nasıl gitsin?"), [
    { text: "🖼 " + t("Görsel kart"), onPress: async () => {
      try {
        const vs = require("react-native-view-shot");
        const uri = await vs.captureRef(macSonuRef, { format: "png", quality: 1, width: 1080, height: 1350 });
        await Share.share(Platform.OS === "ios" ? { url: uri } : { message: uri });
      } catch {
        onShareSummary(ev);   // görsel yakalanamazsa metin özetine düş
      }
    } },
    { text: "📝 " + t("Metin"), onPress: () => onShareSummary(ev) },
    { text: t("Vazgeç"), style: "cancel" },
  ]);
  // Başvuran: başvurunun birebir sohbeti (organizatörle); kadrodaysa grup
  const chatId = myApp && !ev.joined && !ev.mine ? (myApp.conversationId || "dm-" + ev.id) : "g-" + ev.id;
  const doAction = () => {
    if (!action) return;
    switch (action.kind) {
      case "share": return rakip ? onShare(ev) : paylasSec();
      case "code": // sunucu geçerli kodu aynen döndürür; yeni kod yalnız onaylı "Yeni kod üret" ile
        if (!checkinCode) onOpenCode(ev.id);
        if (codeY.current != null && scrollRef.current) scrollRef.current.scrollTo({ y: Math.max(0, codeY.current - 16), animated: true });
        return undefined;
      case "attendance": return onAttendance(ev.id);
      case "rate": return onRate(ev.id);
      case "repeat": return onRepeat && onRepeat(ev);
      case "chat": case "applied": return onGoChat(chatId);
      case "confirm": return sonOnay();
      case "swapWaitlist": return onSwapToWaitlist(ev);
      case "similar": return onSimilar(ev);
      case "invite": return onAcceptInvite(myApp.id);
      case "waitlist": return onJoinWaitlist(ev.id);
      case "apply": return onApply();
      default: return undefined;
    }
  };
  const actionColor = !action ? C.pitch : { attendance: C.kit, waitlist: C.kit, swapWaitlist: C.kit, chat: C.turf, rate: C.turf, repeat: C.turf }[action.kind] || C.pitch;
  // Koyu temada pitch zemin açık yeşil: üstündeki yazı koyu (chipOnText), açıkta beyaz
  const ctaYazi = C.chipOn === C.pitch ? C.chipOnText : "#fff";
  const passiveAction = action && (action.kind === "rated" || action.kind === "waitlisted");
  const [promptEl, openPrompt] = usePrompt();

  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }}>
      {(phase === "oynandi" || phase === "tamamlandi") && (
        <View pointerEvents="none" style={{ position: "absolute", left: -3000, top: 0 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <MacSonuKart ref={macSonuRef} k={macSonuKarti(ev, { stats, roster: statRoster })} />
        </View>
      )}
      <View style={st.header}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <TouchableOpacity onPress={onBack} style={st.back} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("Geri")}>
            <Ionicons name={BACK_ICON} size={18} color={C.mist} />
            <Text style={{ color: C.mist, fontWeight: "700", fontSize: 13 }}>{t("Geri")}</Text>
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 26 }}>{cat?.icon}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={[st.title, { flexShrink: 1 }]} numberOfLines={1}>{ev.title}</Text>
              <EksikBadge ev={ev} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 }}>
              <Ionicons name="location-outline" size={12} color={C.mist} />
              <Text style={{ color: C.mist, fontSize: 12.5, flexShrink: 1 }} numberOfLines={1}>
                {konumSatiri(ev)}
              </Text>
            </View>
          </View>
        </View>
        <View testID="event-stepper" accessibilityRole="progressbar" accessibilityLabel={phase === "iptal" ? t("Maç iptal edildi") : steps.filter((x) => x.state === "active").map((x) => t(x.label).replace("\n", " ")).join("") || t("Tüm adımlar tamamlandı")}
          style={{ flexDirection: "row", marginTop: 16 }}>
          {steps.map((s, i) => {
            const done = s.state === "done"; const act = s.state === "active"; const iptal = s.state === "iptal";
            const lineDone = i > 0 && (done || act);
            return (
              <View key={s.id} style={{ flex: 1, alignItems: "center" }}>
                {i > 0 && <View style={[st.stepLine, { backgroundColor: lineDone ? C.pitch : C.turfLight }]} />}
                {i < steps.length - 1 && <View style={[st.stepLine, { left: "50%", right: 0, backgroundColor: steps[i + 1].state === "done" || steps[i + 1].state === "active" ? C.pitch : C.turfLight }]} />}
                <View style={[st.stepDot, done && { backgroundColor: C.pitch }, act && { backgroundColor: "#fff", borderWidth: 3, borderColor: C.pitch }, iptal && { backgroundColor: C.gray, opacity: 0.6 }]}>
                  {done ? <Ionicons name="checkmark" size={15} color="#fff" />
                    : <Text style={{ fontSize: 12.5, fontWeight: "900", color: act ? "#1B2838" : "#fff" }}>{i + 1}</Text>}
                </View>
                <Text numberOfLines={2} style={[st.stepLabel, act && { color: "#fff", fontWeight: "900" }, iptal && { textDecorationLine: "line-through", color: C.gray }]}>{t(s.label)}</Text>
              </View>
            );
          })}
        </View>
        {phase === "iptal" && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, backgroundColor: "rgba(255,255,255,0.10)", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }}>
            <Ionicons name="close-circle" size={15} color={C.mist} />
            <Text style={{ color: C.mist, fontSize: 12.5, fontWeight: "800" }}>{t("Maç iptal edildi")}</Text>
          </View>
        )}
      </View>

      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: ((action || onerilen.length > 0) && !kbOpen ? barH : 0) + 32 }}>
        {sonCagri && (
          <View style={st.sonCagri} testID="son-cagri-serit">
            <Text style={{ fontSize: 14, fontWeight: "900", color: C.ink }} accessibilityRole="header">
              {t("⏱ Maça {p0} var · hâlâ {p1} eksik", { p0: sonCagri.sureMetni, p1: sonCagri.eksik })}
            </Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              <TouchableOpacity onPress={duyur} disabled={!sonCagri.duyurulabilir || duyuruluyor} testID="son-cagri-duyur"
                accessibilityRole="button" accessibilityState={{ disabled: !sonCagri.duyurulabilir || duyuruluyor, busy: duyuruluyor }}
                accessibilityLabel={t("Tüm şehre duyur")}
                style={[st.sonCagriBtn, { backgroundColor: C.pitchBtn }, (!sonCagri.duyurulabilir || duyuruluyor) && { opacity: 0.45 }]}>
                {duyuruluyor ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <ActivityIndicator size="small" color={C.pitchBtnText} />
                    <Text style={{ color: C.pitchBtnText, fontSize: 13, fontWeight: "900" }}>{t("Duyuruluyor…")}</Text>
                  </View>
                ) : (
                  <Text style={{ color: C.pitchBtnText, fontSize: 13, fontWeight: "900" }}>{t("📣 Tüm şehre duyur")}</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onShare(ev)} testID="son-cagri-whatsapp" accessibilityRole="button" accessibilityLabel={t("WhatsApp'a at")}
                style={[st.sonCagriBtn, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, flexDirection: "row", gap: 6 }]}>
                <Ionicons name="logo-whatsapp" size={16} color={C.turfText} />
                <Text style={{ color: C.ink, fontSize: 13, fontWeight: "900" }}>{t("WhatsApp'a at")}</Text>
              </TouchableOpacity>
            </View>
            {duyuruHata ? (
              <Text style={{ fontSize: 12, fontWeight: "800", color: C.danger, marginTop: 8 }} testID="son-cagri-hata">{t("Duyurulamadı · Tekrar dene")}</Text>
            ) : sonCagri.hakKalan === 0 ? (
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 8 }}>{t("Bu maç için duyuru hakkın bitti (2/2)")}</Text>
            ) : (
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 8 }}>
                {[sonCagri.sonDuyuru ? t("Son duyuru: {p0}", { p0: sonCagri.sonDuyuru }) : t("Şehrindeki uygun oyunculara bildirim gider"),
                  t("{p0} hak kaldı", { p0: sonCagri.hakKalan })].join(" · ")}
              </Text>
            )}
          </View>
        )}
        <View style={{ flexDirection: "row", backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line, paddingVertical: 12, alignItems: "stretch" }}>
          {bilgiSeridi(ev).map(([icon, label, text], i) => (
            <View key={label} testID={"serit-" + label} style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: C.line }}>
              <Text style={{ fontSize: 9.5, fontWeight: "900", letterSpacing: 1, color: C.faint }}>{t(label)}</Text>
              <Text style={{ fontSize: 12.5, fontWeight: "900", color: C.ink, marginTop: 3, textAlign: "center" }} numberOfLines={2}>
                {text}
              </Text>
            </View>
          ))}
        </View>

        <SahaKart ev={ev} onDirections={onDirections} onPinVenue={onPinVenue} onAddVenue={onEdit} odemeOzet={payList.length || ev.myPayment ? payOzet : ""} />

        {appCard && (
          <View testID="basvuru-durumu" style={[st.card, appCard.state === "onaylandi" && { borderColor: C.pitch }]}>
            <Text style={st.cardTitle}>{t("BAŞVURU DURUMU")}</Text>
            <View testID={"basvuru-durum-" + appCard.state} accessibilityRole="summary" style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 12 }}>
              <View style={[st.durumDaire, appCard.state === "onaylandi" ? { backgroundColor: C.pitch }
                : appCard.state === "alinmadin" || appCard.state === "iptal" ? { backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line } : { backgroundColor: C.kitSoft }]}>
                <Ionicons name={appCard.icon === "checkmark" ? "checkmark" : appCard.icon === "close" ? "close" : "hourglass-outline"} size={appCard.icon === "checkmark" ? 26 : 22}
                  color={appCard.state === "onaylandi" ? "#fff" : appCard.state === "alinmadin" || appCard.state === "iptal" ? C.faint : C.kit} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: "900", color: C.ink }}>{t(appCard.title)}</Text>
                <Text style={{ fontSize: 13, color: C.faint, marginTop: 2, lineHeight: 18 }}>{t(appCard.sub)}</Text>
              </View>
            </View>
            {appCard.state !== "alinmadin" && appCard.state !== "iptal" && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
                {[myApp && myApp.position ? `${posIcon(myApp.position)} ${posLabel(myApp.position)}` : null, ev.date, ev.price > 0 ? `${ev.price}₺/${t("kişi")}` : t("Ücretsiz")]
                  .filter(Boolean).map((x) => (
                    <View key={x} style={st.durumHap}><Text style={{ fontSize: 13, fontWeight: "800", color: C.ink }}>{x}</Text></View>
                  ))}
              </View>
            )}
            {appCard.warn && (
              <View style={{ backgroundColor: C.kitSoft, borderRadius: 12, padding: 12, marginTop: 12 }}>
                <Text style={{ fontSize: 13.5, fontWeight: "800", color: C.kit, lineHeight: 19 }}>{t(appCard.warn)}</Text>
              </View>
            )}
            {onayHata && (
              <Text testID="basvuru-hata" accessibilityLiveRegion="polite" style={{ fontSize: 13, fontWeight: "800", color: C.danger, marginTop: 10 }}>{t("Bağlantı koptu, tekrar dene")}</Text>
            )}
            {appCard.action === "similar" && (
              <TouchableOpacity testID="basvuru-benzer" onPress={() => onSimilar(ev)} hitSlop={8} accessibilityRole="button"
                style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, alignSelf: "flex-start" }}>
                <Ionicons name="search" size={17} color={C.ink} />
                <Text style={{ fontSize: 14, fontWeight: "900", color: C.ink }}>{t("Benzer maçlara bak")}</Text>
              </TouchableOpacity>
            )}
            {appCard.state !== "alinmadin" && appCard.state !== "iptal" && (
              <TouchableOpacity testID="basvuru-sohbet" onPress={() => onGoChat(chatId)} hitSlop={8} accessibilityRole="button"
                style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, alignSelf: "flex-start" }}>
                <Ionicons name="chatbubble-ellipses-outline" size={17} color={C.ink} />
                <Text style={{ fontSize: 14, fontWeight: "900", color: C.ink }}>{yonelmeEki(orgAd)} {t("yaz")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {!appCard && nextStep && (
          <View testID="event-next-step" style={st.nextCard}>
            <View style={[st.nextIcon, phase === "oynandi" && ev.mine && { backgroundColor: C.kit }]}>
              <Ionicons name={phase === "tamamlandi" ? "star" : phase === "oynandi" ? "clipboard-outline" : phase === "bugun" ? "location" : "arrow-forward"} size={20} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: "900", color: C.ink }}>{t(nextStep.title)}</Text>
              <Text style={{ fontSize: 13, fontWeight: "800", color: C.pitch, marginTop: 2 }}>{t("Sıradaki adım")}: {t(nextStep.next)}</Text>
            </View>
          </View>
        )}

        {(() => {
          const g = ev.gorev || {}; const roller = [["hakem", "🟣", "Hakem", "Ben yönetirim", ev.hakem, g.hakem], ["medya", "🎥", "Kameraman", "Ben çekerim", ev.medya, g.medya]].filter(([, , , , kisi, aranan]) => kisi || aranan);
          if (!roller.length) return null;
          const benimRol = me && me.roleStatus === "onayli" ? me.role : null;
          const aktif = ev.status !== "iptal" && ev.status !== "tamamlandi" && !ev.ended;
          return (
            <View style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.role }]}>
              <Text style={st.cardTitle}>{t("MAÇ GÜNÜ EKİBİ")}</Text>
              {roller.map(([rol, ikon, ad, cta, kisi]) => (
                <View key={rol} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 }}>
                  <Text style={{ fontSize: 20 }}>{ikon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "900", color: C.ink }}>{t(ad)}</Text>
                    {kisi ? (
                      <TouchableOpacity onPress={() => onOpenUser(kisi)}><Text style={{ fontSize: 12.5, color: C.pitch, fontWeight: "800", marginTop: 1 }}>{kisi.name} · @{kisi.username}</Text></TouchableOpacity>
                    ) : (
                      <Text style={{ fontSize: 12.5, color: C.kit, fontWeight: "800", marginTop: 1 }}>{t("Aranıyor · ilk kabul eden alır")}</Text>
                    )}
                  </View>
                  {aktif && !kisi && !ev.mine && benimRol === rol && (
                    <TouchableOpacity onPress={() => onGorevAl(ev.id, rol)} style={{ backgroundColor: C.role, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
                      <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12.5 }}>{t(cta)}</Text>
                    </TouchableOpacity>
                  )}
                  {aktif && kisi && me && (kisi.id === me.id || ev.mine) && (
                    <TouchableOpacity onPress={() => onGorevBirak(ev.id, rol)} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }}>
                      <Text style={{ color: C.faint, fontWeight: "800", fontSize: 12 }}>{t(kisi.id === me.id ? "Bırak" : "Kaldır")}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {!ev.mine && roller.some(([, , , , kisi]) => !kisi) && !benimRol && (
                <Text style={{ fontSize: 11, color: C.faint, marginTop: 10 }}>{t("Hakem ya da medya hesabınla kayıt olup onay aldıysan burada görevi alabilirsin.")}</Text>
              )}
            </View>
          );
        })()}

        {rakip && (
          <View style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.kit }]}>
            <Text style={st.cardTitle}>{t("RAKİP ARAYAN TAKIM")}</Text>
            <Text style={{ fontSize: 18, fontWeight: "900", color: C.ink, marginTop: 6 }}>{ev.teamName}</Text>
            <Text style={{ fontSize: 13, color: C.faint, marginTop: 2 }}>
              {formatLabel(ev.cat, ev.format)} · {ev.level} · {venueModeLabel(ev.venueMode)}{ev.venue ? ` (${ev.venue})` : ""} · {costModeLabel(ev.costMode)}
            </Text>
            {ev.filled >= ev.needed && (
              <Text style={{ fontSize: 13, fontWeight: "800", color: C.pitch, marginTop: 8 }}>
                {t("🆚 Maç ayarlandı · saha ve ücret detaylarını kaptanlar sohbetinde netleştirin")}
              </Text>
            )}
          </View>
        )}

        {!rakip && <View ref={kadroRef} collapsable={false} style={st.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={st.cardTitle}>{t("KADRO DURUMU")}</Text>
            <Text style={{ fontSize: 12, fontWeight: "800", color: C.faint }}>
              {ev.capacity - remaining}/{ev.capacity}
            </Text>
          </View>
          <View style={{ marginTop: 10 }}>
            <SquadDots capacity={ev.capacity} needed={ev.needed} filled={ev.filled} size={13} />
            <View style={{ height: 6, backgroundColor: C.chalk, borderRadius: 3, marginTop: 10, overflow: "hidden" }}>
              <View style={{ height: 6, width: `${Math.min(100, Math.max(0, Math.round(((ev.capacity - remaining) / Math.max(1, ev.capacity)) * 100)))}%`, backgroundColor: (ev.capacity - remaining) / Math.max(1, ev.capacity) >= 0.85 ? C.pitch : C.kit, borderRadius: 3 }} />
            </View>
            {ev.mine && onUpdateNeeds && (POSITIONS[ev.cat] || []).length > 0 && (
              <View style={{ marginTop: 10 }}>
                {!ihEdit ? (
                  <TouchableOpacity onPress={() => { setIhtiyac({ ...(ev.needs || {}) }); setIhEdit(true); }}
                    style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Ionicons name="options-outline" size={14} color={C.turfText} />
                    <Text style={{ fontSize: 12, fontWeight: "900", color: C.turfText }}>{t("Mevki ihtiyacını düzenle")}</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={{ backgroundColor: C.chalk, borderRadius: 12, padding: 10 }}>
                    {(POSITIONS[ev.cat] || []).map((p) => {
                      const n = (ihtiyac || {})[p.id] || 0;
                      const toplam = Object.values(ihtiyac || {}).reduce((x, y) => x + y, 0);
                      return (
                        <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
                          <Text style={{ flex: 1, fontSize: 13, fontWeight: "800", color: C.ink }}>{p.icon} {t(p.label)}</Text>
                          <TouchableOpacity disabled={n <= 0} onPress={() => setIhtiyac((h) => ({ ...h, [p.id]: n - 1 }))}
                            style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.surface, alignItems: "center", justifyContent: "center", opacity: n <= 0 ? 0.35 : 1 }}>
                            <Text style={{ fontSize: 16, fontWeight: "900", color: C.ink }}>−</Text>
                          </TouchableOpacity>
                          <Text style={{ width: 20, textAlign: "center", fontSize: 14, fontWeight: "900", color: C.ink }}>{n}</Text>
                          <TouchableOpacity disabled={toplam >= ev.needed} onPress={() => setIhtiyac((h) => ({ ...h, [p.id]: n + 1 }))}
                            style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.surface, alignItems: "center", justifyContent: "center", opacity: toplam >= ev.needed ? 0.35 : 1 }}>
                            <Text style={{ fontSize: 16, fontWeight: "900", color: C.ink }}>+</Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                    <Text style={{ fontSize: 11, color: C.faint, marginBottom: 8 }}>
                      {t("Serbest kontenjan")}: {Math.max(0, ev.needed - Object.values(ihtiyac || {}).reduce((x, y) => x + y, 0))} / {ev.needed}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TouchableOpacity onPress={() => setIhEdit(false)} style={{ flex: 1, backgroundColor: C.surface, borderRadius: 10, paddingVertical: 9, alignItems: "center" }}>
                        <Text style={{ fontSize: 12.5, fontWeight: "800", color: C.faint }}>{t("Vazgeç")}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => { const temiz = Object.fromEntries(Object.entries(ihtiyac || {}).filter(([, v]) => v > 0)); onUpdateNeeds(ev.id, temiz); setIhEdit(false); }}
                        style={{ flex: 1, backgroundColor: C.turf, borderRadius: 10, paddingVertical: 9, alignItems: "center" }}>
                        <Text style={{ fontSize: 12.5, fontWeight: "900", color: "#fff" }}>{t("Kaydet")}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
            <View style={st.legend}>
              <View style={[st.dot, { backgroundColor: C.turf }]} />
              <Text style={st.legendText}>{t("Mevcut ekip")}</Text>
            </View>
            <View style={st.legend}>
              <View style={[st.dot, { backgroundColor: C.pitch }]} />
              <Text style={st.legendText}>Uygulamadan ({ev.filled}/{ev.needed})</Text>
            </View>
            <View style={st.legend}>
              <View style={[st.dot, { borderWidth: 1.5, borderStyle: "dashed", borderColor: C.kit }]} />
              <Text style={st.legendText}>{t("Eksik")}</Text>
            </View>
          </View>
        </View>}

        {!rakip && (ev.mine || guests.length > 0) && phase !== "iptal" && (
          <View style={st.card}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={st.cardTitle}>UYGULAMASIZ OYUNCULAR ({guests.length})</Text>
              {ev.mine && phase !== "iptal" && (
                <TouchableOpacity onPress={() => setRosterOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginLeft: "auto" }}>
                  <Ionicons name="clipboard-outline" size={13} color={C.turfText} />
                  <Text style={{ fontSize: 11, fontWeight: "900", color: C.turfText }}>{t("Listeyi yapıştır")}</Text>
                </TouchableOpacity>
              )}
            </View>
            {guests.length === 0 && ev.mine && (
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 6, lineHeight: 17 }}>
                Uygulamasız arkadaşını adıyla ekle — yoklamada, ödemede ve kurada yerini alır.
              </Text>
            )}
            {guests.map((g) => (
              <View key={g.id} style={st.guestRow}>
                <Avatar name={g.name} size={30} />
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={{ fontWeight: "800", fontSize: 13, color: g.available === false ? C.faint : C.ink }}>{g.name}{g.position ? "  " + posIcon(g.position) + " " + posLabel(g.position) : ""}</Text>
                  <Text style={{ fontSize: 11, color: C.faint }}>uygulamada değil{g.available === false ? " · bu hafta yok" : ""}</Text>
                </View>
                {ev.mine && upcoming && (
                  <TouchableOpacity onPress={() => onToggleGuest(ev.id, g.id, g.available === false)} style={[st.payBtn, { backgroundColor: g.available === false ? C.chalk : C.pitchSoft }]}>
                    <Text style={{ fontSize: 11, fontWeight: "800", color: g.available === false ? C.faint : C.turfText }}>{g.available === false ? "Yok" : "Var"}</Text>
                  </TouchableOpacity>
                )}
                {ev.mine && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Misafiri çıkar")} onPress={() => onRemoveGuest(ev.id, g.id)} style={{ marginLeft: 6, padding: 4 }}><Ionicons name="close-circle-outline" size={18} color={C.faint} /></TouchableOpacity>
                )}
              </View>
            ))}
            {ev.mine && phase !== "tamamlandi" && (
              <>
              <View style={{ marginTop: 8, gap: 10 }}>
                <TextInput testID="guest-name" value={guestName} onChangeText={(v) => { setGuestName(v); setGuestErr(false); }} placeholder={t("Ad Soyad")}
                  placeholderTextColor={C.placeholder} style={st.input} returnKeyType="done" />
                {guestPosOpts.length > 0 && (
                  <>
                    <PositionChips options={guestPosOpts} value={guestPos} onChange={setGuestPos} disabled={kadroTamam} />
                    <Text style={{ fontSize: 11.5, color: C.faint, lineHeight: 16 }}>
                      {kadroTamam ? t("Kadro tamam") : guestPosOpts.some((o) => o.missing > 0) ? t("Sarı rozet: o mevkide eksik var. Dolu mevkiler soluk görünür.") : t("Mevki seçmek isteğe bağlı.")}
                    </Text>
                  </>
                )}
                {guestErr && <Text testID="guest-add-error" style={{ fontSize: 12, fontWeight: "700", color: C.danger }}>{t("Eklenemedi, tekrar dene")}</Text>}
                <TouchableOpacity testID="guest-add" disabled={!guestCanAdd} onPress={addGuestNow}
                  accessibilityRole="button" accessibilityState={{ disabled: !guestCanAdd, busy: guestBusy }}
                  style={[st.btn, { flex: 0, minHeight: 46, backgroundColor: C.pitch, paddingVertical: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }, !guestCanAdd && { opacity: 0.4 }]}>
                  {guestBusy && <ActivityIndicator size="small" color={C.pitchDark} />}
                  <Text style={[st.btnText, { color: C.pitchDark }]}>
                    {guestPos ? t("{p0} olarak ekle", { p0: posIcon(guestPos) + " " + posLabel(guestPos) }) : t("Ekle")}
                  </Text>
                </TouchableOpacity>
              </View>
              </>
            )}
          </View>
        )}

        {(showPosRow || showPayRow) && (
          <View style={st.card}>
            <Text style={st.cardTitle}>{t("DİĞER AYRINTILAR")}</Text>
            {[showPosRow && ["pos", "Mevkiler", posOzet], showPayRow && ["pay", "Ödeme", payOzet]].filter(Boolean).map(([k, ad, ozet]) => (
              <TouchableOpacity key={k} testID={"event-detail-" + k} onPress={() => setDetay((d) => ({ ...d, [k]: !d[k] }))} style={st.detayRow}>
                <Text style={{ flex: 1, fontSize: 14.5, fontWeight: "900", color: C.ink }}>{t(ad)}</Text>
                <Text style={{ fontSize: 13.5, fontWeight: "700", color: C.faint }} numberOfLines={1}>{ozet}</Text>
                <Ionicons name={detay[k] ? "chevron-up" : "chevron-forward"} size={15} color={C.faint} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ))}
          </View>
        )}
        {showPosRow && detay.pos && (
          <View style={st.card}>
            <Text style={st.cardTitle}>{t("ARANAN MEVKİLER")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {posSlots.map((sl) => {
                const done = sl.filled >= sl.quota;
                return (
                  <View key={sl.id} style={[st.posChip, done && { backgroundColor: C.pitchSoft, borderColor: C.pitchSoft }]}>
                    <Text style={{ fontSize: 13, fontWeight: "800", color: done ? C.pitch : C.ink }}>
                      {sl.icon} {sl.label} {sl.filled}/{sl.quota}{done ? " ✓" : ""}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {onSetGunDurumu && ev.gunDestek && gunDurumuAcik(ev) && (() => {
          const secili = gunSecim || (ev.myGunDurumu && ev.myGunDurumu.durum) || null;
          const secenek = [["geliyor", t("Geliyorum"), "checkmark"], ["gec", t("+{p0} dk geç", { p0: GECIKME_DK }), "time-outline"], ["gelemiyor", t("Gelemiyorum"), "close"]];
          return (
            <View style={[st.card, { marginTop: 10 }]} testID="mac-gunu-kart">
              <Text style={st.cardTitle}>{t("MAÇ GÜNÜ · GELİYOR MUSUN?")}</Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                {secenek.map(([k, etiket, ikon]) => {
                  const on = secili === k; const yukleniyor = gunGonderilen === k;
                  return (
                    <TouchableOpacity key={k} testID={"gun-" + k} onPress={() => gunGonder(k)} disabled={!!gunGonderilen}
                      accessibilityRole="button" accessibilityLabel={etiket} accessibilityState={{ selected: on, disabled: !!gunGonderilen }}
                      style={[st.gunChip, on && st.gunChipOn]}>
                      {yukleniyor ? <ActivityIndicator size="small" color={on ? C.chipOnText : C.ink} /> : (
                        <>
                          <Ionicons name={ikon} size={15} color={on ? C.chipOnText : C.faint} />
                          <Text style={[st.gunChipText, on && { color: C.chipOnText }]} numberOfLines={1}>{etiket}</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
              {gunHata ? (
                <TouchableOpacity onPress={() => gunGonder(gunHata)} hitSlop={8} testID="gun-tekrar" accessibilityRole="button">
                  <Text accessibilityLiveRegion="polite" style={{ fontSize: 12.5, fontWeight: "800", color: C.danger, marginTop: 8 }}>{t("Gönderilemedi · Tekrar dene")}</Text>
                </TouchableOpacity>
              ) : (
                <Text style={{ fontSize: 12, color: C.faint, marginTop: 8 }}>
                  {secili ? t("Organizatöre iletildi · istersen değiştirebilirsin") : t("Organizatör kimin geleceğini maçtan önce görsün")}
                </Text>
              )}
            </View>
          );
        })()}
        {ev.gunDestek && orgGunKartiAcik(ev) && Array.isArray(ev.gunKadro) && (() => {
          const k = kadroDurumlari(ev.gunKadro, Object.fromEntries(ev.gunKadro.map((m) => [m.id, m.durum ? { durum: m.durum, gecikme: m.gecikme, yerineAcildi: m.yerineAcildi } : null]).filter(([, v]) => v)));
          if (!k.satirlar.length) return null;
          const ozet = [k.geliyor && t("{p0} geliyor", { p0: k.geliyor }), k.gec && t("{p0} geç", { p0: k.gec }), k.gelemiyor && t("{p0} gelemiyor", { p0: k.gelemiyor })].filter(Boolean).join(" · ");
          return (
            <View style={[st.card, { marginTop: 10 }, k.gelemiyor > 0 && { borderWidth: 1.5, borderColor: C.kit }]} testID="mac-gunu-org">
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={st.cardTitle}>{t("MAÇ GÜNÜ DURUMU")}</Text>
                {ozet ? <Text style={{ fontSize: 12, fontWeight: "800", color: C.faint }}>{ozet}</Text> : null}
              </View>
              {k.bildirmeyen === k.satirlar.length ? (
                <Text style={{ fontSize: 12.5, color: C.faint, marginTop: 8 }}>{t("Henüz kimse durum bildirmedi")}</Text>
              ) : null}
              {k.satirlar.filter((m) => m.durum).map((m) => (
                <View key={m.id} style={st.gunSatir} testID={"gun-satir-" + m.id}>
                  <Ionicons name={m.durum === "geliyor" ? "checkmark-circle" : m.durum === "gec" ? "time" : "close-circle"} size={18}
                    color={m.durum === "geliyor" ? C.pitch : m.durum === "gec" ? C.faint : C.kit} />
                  <Text style={{ flex: 1, fontSize: 13.5, fontWeight: "800", color: C.ink }} numberOfLines={1}>{m.name}</Text>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: C.faint }}>{t(durumEtiketi(m.durum, m.gecikme))}</Text>
                  {m.durum === "gelemiyor" && onYerineBul && (
                    m.yerineAcildi ? (
                      <Text style={{ fontSize: 12, fontWeight: "800", color: C.pitch, marginLeft: 8 }}>{t("İlan açıldı ✓")}</Text>
                    ) : (
                      <TouchableOpacity onPress={() => yerineBul(m)} disabled={!!yerineAcilan} testID={"yerine-bul-" + m.id}
                        accessibilityRole="button" accessibilityLabel={t("{p0} yerine birini bul", { p0: m.name })}
                        style={[st.yerineBtn, yerineAcilan && { opacity: 0.5 }]}>
                        {yerineAcilan === m.id ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: "#fff", fontSize: 12, fontWeight: "900" }}>{t("Yerine birini bul")}</Text>}
                      </TouchableOpacity>
                    )
                  )}
                </View>
              ))}
            </View>
          );
        })()}
        {ev.joined && !ev.mine && (phase === "bugun" || phase === "oynandi") && ev.status !== "tamamlandi" && (
          ev.checkedIn ? (
            <View style={[st.cta, { backgroundColor: C.pitchSoft, marginTop: 10, flexDirection: "row", justifyContent: "center", gap: 8 }]}>
              <Ionicons name="checkmark-circle" size={18} color={C.turfText} /><Text style={[st.ctaText, { color: C.turfText }]}>{t("Sahadayım dedin ✓ · organizatör yoklamada görür")}</Text>
            </View>
          ) : (
            <View style={{ marginTop: 10 }}>
              {ev.kodAcik && <Text style={{ fontSize: 12, fontWeight: "700", color: C.faint, marginBottom: 6 }}>{t("Organizatör yoklama kodu açtı · sahada söylenen kodu gir")}</Text>}
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput testID="sahadayim-kod" value={codeInput} editable={!kilitBitis}
                  onChangeText={(x) => { setCodeInput(x.replace(/\D/g, "").slice(0, 4)); if (codeErr && codeErr !== "kilit") setCodeErr(null); }}
                  keyboardType="number-pad" placeholder={t("Kod")} placeholderTextColor={C.placeholder} maxLength={4}
                  accessibilityLabel={t("Yoklama kodu")}
                  style={[st.scoreInput, { width: 84 }, codeErr && { borderColor: C.danger, borderWidth: 1.5 }]} />
                {(() => {
                  const kodla = ev.kodAcik || codeInput.length > 0;      // kod açıksa kodsuz yol yok
                  const pasif = !!kilitBitis || kodGonderiliyor || (ev.kodAcik && codeInput.length !== 4);
                  return (
                    <TouchableOpacity testID="sahadayim-gonder" disabled={pasif} accessibilityState={{ disabled: pasif }}
                      onPress={() => (kodla ? kodlaGonder() : onCheckIn(ev.id))}
                      style={[st.cta, { backgroundColor: C.pitch, flex: 1, flexDirection: "row", justifyContent: "center", gap: 8 }, pasif && { opacity: 0.45 }]}>
                      <Ionicons name="location" size={18} color="#fff" /><Text style={st.ctaText}>{kodla ? t("Kodla sahadayım") : t("Sahadayım")}</Text>
                    </TouchableOpacity>
                  );
                })()}
              </View>
              {codeErr ? (
                <Text testID="sahadayim-hata" accessibilityLiveRegion="polite" style={{ fontSize: 12.5, fontWeight: "700", color: C.danger, marginTop: 6 }}>
                  {codeErr === "kilit" ? t("Çok fazla hatalı deneme · {p0} sonra tekrar dene", { p0: kilitMetni }) : codeErr}
                </Text>
              ) : null}
            </View>
          )
        )}
        {ev.mine && (phase === "bugun" || phase === "oynandi") && ev.status !== "tamamlandi" && (
          <TouchableOpacity onLayout={(e) => { codeY.current = e.nativeEvent.layout.y; }} onPress={() => onOpenCode(ev.id)} style={[st.card, { alignItems: "center", marginTop: 10, borderWidth: 1.5, borderColor: C.pitchSoft }]}>
            <Text style={st.cardTitle}>{t("YOKLAMA KODU")}</Text>
            {checkinCode ? (
              <>
                <Text style={{ fontSize: 44, fontWeight: "900", color: C.turfText, letterSpacing: 8, marginTop: 6 }}>{checkinCode}</Text>
                <Text style={{ fontSize: 12, color: C.faint, textAlign: "center" }}>Gelenler bu kodu "Sahadayım" kutusuna girer; yoklamada "kodla sahadayım dedi" olarak görünürler. Kod 6 saat geçerli; karta yeniden basınca aynı kod görünür.</Text>
                <TouchableOpacity testID="yeni-kod" onPress={yeniKodSor} hitSlop={8} style={{ marginTop: 8 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: C.pitch }}>{t("↻ Yeni kod üret")}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <Text style={{ fontSize: 13, fontWeight: "800", color: C.pitch, marginTop: 6 }}>{t("Kodu göster · sahada söyle, herkes girsin")}</Text>
            )}
          </TouchableOpacity>
        )}
        {upcoming && (ev.joined || ev.mine) && (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <TouchableOpacity onPress={() => onCalendar(ev)} style={[st.btn, st.btnGhost, { flex: 1, flexDirection: "row", gap: 6, paddingVertical: 10 }]}>
              <Ionicons name="calendar-outline" size={16} color={C.turfText} /><Text style={[st.btnText, { color: C.turfText }]}>{t("event.calendar")}</Text>
            </TouchableOpacity>
          </View>
        )}

        {ev.status === "iptal" && (
          <View style={[st.card, { borderWidth: 1.5, borderColor: C.line }]}>
            <Text style={st.cardTitle}>{t("İPTAL EDİLDİ")}</Text>
            <Text style={{ fontSize: 13, color: C.ink, marginTop: 6, lineHeight: 19 }}>
              {ev.cancelReason ? `Sebep: ${ev.cancelReason}` : "Organizatör etkinliği iptal etti."} Kadrodakilere bildirildi.
            </Text>
          </View>
        )}

        {ev.ended && ev.status !== "iptal" && (
          <View style={[st.card, ev.status !== "tamamlandi" && ev.mine && { borderWidth: 1.5, borderColor: C.kit }]}>
            <Text style={st.cardTitle}>{t("YOKLAMA")}</Text>
            {ev.mine && ev.status !== "tamamlandi" && (
              <Text style={{ fontSize: 13, color: C.ink, marginTop: 6, lineHeight: 19 }}>
                Maç oynandı, yoklama bekleniyor. Gelmeyenleri işaretleyip maçı tamamla; 48 saat içinde
                alınmazsa herkes katıldı sayılır.
              </Text>
            )}
            {ev.mine && ev.status === "tamamlandi" && (
              <View style={{ marginTop: 6 }}>
                <Text style={{ fontSize: 13, color: C.ink }}>
                  <Text style={{ fontWeight: "900", color: C.pitch }}>{attended.length} katıldı</Text>
                  {"  ·  "}
                  <Text style={{ fontWeight: "900", color: noShows.length ? C.kit : C.faint }}>{noShows.length} gelmedi</Text>
                </Text>
                {noShows.length > 0 && (
                  <Text style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>
                    Gelmeyenler: {noShows.map((m) => m.name).join(", ")}
                  </Text>
                )}
              </View>
            )}
            {!ev.mine && ev.joined && (
              <View style={{ marginTop: 6 }}>
                {ev.myAttendance === "katildi" && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Ionicons name="checkmark-circle" size={18} color={C.pitch} />
                    <Text style={{ fontSize: 13, fontWeight: "800", color: C.pitch }}>{t("Katıldın · güvenilirliğin korundu")}</Text>
                  </View>
                )}
                {ev.myAttendance === "gelmedi" && (
                  <View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Ionicons name="close-circle" size={18} color={C.kit} />
                      <Text style={{ fontSize: 13, fontWeight: "800", color: C.kit }}>{t("Gelmedi olarak işaretlendin")}</Text>
                    </View>
                    {ev.disputed ? (
                      <Text style={{ fontSize: 12, color: C.faint, marginTop: 6 }}>{t("İtirazın iletildi, inceleniyor.")}</Text>
                    ) : (
                      <TouchableOpacity onPress={() => onDispute(ev.id)} style={st.disputeBtn}>
                        <Text style={{ fontSize: 12, fontWeight: "800", color: C.turfText }}>{t("Hatalı mı? İtiraz et")}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
                {!ev.myAttendance && (
                  <Text style={{ fontSize: 13, color: C.faint }}>{t("Organizatör henüz yoklama almadı.")}</Text>
                )}
              </View>
            )}
          </View>
        )}

        {showPay && (payRelevant || detay.pay) && (
          <View style={st.card}>
            <TouchableOpacity onPress={() => setOpenPay((o) => !o)} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={st.cardTitle}>ÖDEMELER · {ev.price}₺/KİŞİ {openPay ? "▴" : "▾"}</Text>
              {ev.mine && (() => { const sm = paymentSummary(payList); return (
                <Text style={{ fontSize: 12, fontWeight: "800", color: sm.pending ? C.kit : C.pitch }}>{sm.paid}/{sm.total} ödendi{sm.pending ? ` · ${sm.pending}₺ bekliyor` : ""}</Text>
              ); })()}
            </TouchableOpacity>
            {!openPay ? null : ev.mine ? (
              <View style={{ marginTop: 8 }}>
                {onSaveIban && (
                  <TouchableOpacity onPress={() => {
                    openPrompt({
                      title: "💳 " + t("Ödeme bilgilerin"), message: t("Oyuncular payını bu hesaba gönderecek."),
                      fields: [
                        { key: "holder", label: t("Alıcı adı"), placeholder: t("Dekontta görünecek ad soyad"), initial: (paymentDetails && paymentDetails.holder) || "", autoCapitalize: "words" },
                        { key: "iban", label: t("IBAN"), kind: "iban", required: true, initial: (paymentDetails && paymentDetails.iban) || "" },
                      ],
                      onSubmit: ({ holder, iban }) => onSaveIban({ iban, holder: holder || null }),
                    });
                  }} style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.chalk, borderRadius: 12, padding: 10, marginBottom: 10 }}>
                    <Text style={{ fontSize: 15 }}>💳</Text>
                    {paymentDetails && paymentDetails.iban ? (
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 12.5, fontWeight: "800", color: C.ink }} numberOfLines={1}>{paymentDetails.holder || t("Alıcı adı yok")}</Text>
                        <Text style={{ fontSize: 11.5, color: C.faint }} numberOfLines={1}>{paymentDetails.iban}</Text>
                      </View>
                    ) : (
                      <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "800", color: C.kit }}>{t("IBAN kayıtlı değil — ekle ki gruba gönderebilesin")}</Text>
                    )}
                    <Ionicons name="create-outline" size={16} color={C.turfText} />
                  </TouchableOpacity>
                )}
                {(() => {
                  const sm = paymentSummary(payList);
                  const toplanan = payList.filter((p) => p.status === "odendi").reduce((a, p) => a + Number(p.amount), 0);
                  const bekleyen = payList.filter((p) => p.status === "bekliyor").length;
                  const onayBekleyen = payList.filter((p) => p.status === "odedim").length;
                  const oran = sm.total ? sm.paid / sm.total : 0;
                  return (
                    <View style={{ backgroundColor: C.chalk, borderRadius: 14, padding: 12, marginBottom: 10 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
                        <View>
                          <Text style={{ fontSize: 11, fontWeight: "700", color: C.faint, textTransform: "uppercase", letterSpacing: 0.4 }}>{t("Toplanan")}</Text>
                          <Text style={{ fontSize: 22, fontWeight: "900", color: C.pitch }}>{toplanan}₺</Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={{ fontSize: 11, fontWeight: "700", color: C.faint, textTransform: "uppercase", letterSpacing: 0.4 }}>{t("Bekleyen")}</Text>
                          <Text style={{ fontSize: 16, fontWeight: "900", color: sm.pending ? C.kit : C.faint }}>{sm.pending}₺{bekleyen ? ` · ${bekleyen} kişi` : ""}</Text>
                        </View>
                      </View>
                      <View style={{ height: 6, backgroundColor: C.line, borderRadius: 3, marginTop: 10, overflow: "hidden" }}>
                        <View style={{ width: `${Math.round(oran * 100)}%`, height: 6, backgroundColor: C.pitch }} />
                      </View>
                      <Text style={{ fontSize: 11, color: C.faint, marginTop: 6 }}>
                        {sm.paid}/{sm.total} {t("ödendi")}{onayBekleyen ? ` · ${onayBekleyen} ${t("onay bekliyor")}` : ""}
                        {ev.totalCost ? ` · ${t("saha")} ${ev.totalCost}₺ ÷ ${Math.max(1, Math.round(ev.totalCost / Math.max(1, ev.price)))} = ${ev.price}₺` : ""}
                      </Text>
                      {ev.totalCost && onRebalance ? (
                        <TouchableOpacity onPress={() => onRebalance(ev.id)} style={{ marginTop: 8, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}>
                          <Ionicons name="calculator-outline" size={13} color={C.turfText} /><Text style={{ fontSize: 11.5, fontWeight: "800", color: C.turfText }}>{t("Gelenlere göre yeniden böl")}</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  );
                })()}
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
                  <TouchableOpacity onPress={() => onSendIban(ev.id)} style={[st.btn, st.btnGhost, { flex: 1, paddingVertical: 10, flexDirection: "row", gap: 6 }]}>
                    <Ionicons name="card-outline" size={16} color={C.turfText} /><Text style={[st.btnText, { color: C.turfText }]}>{t("IBAN'ı gruba gönder")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onRemindPayments(ev.id)} style={[st.btn, { flex: 1, backgroundColor: C.kitSoft, paddingVertical: 10, flexDirection: "row", gap: 6 }]}>
                    <Ionicons name="notifications-outline" size={16} color={C.kit} /><Text style={[st.btnText, { color: C.kit }]}>{t("Hatırlat")}</Text>
                  </TouchableOpacity>
                </View>
                {payList.some((p) => p.status === "bekliyor" || p.status === "odedim") && (
                  <TouchableOpacity onPress={() => onConfirmAllPayments(ev.id)} style={[st.btn, { backgroundColor: C.pitchSoft, paddingVertical: 10, marginBottom: 8 }]}>
                    <Text style={[st.btnText, { color: C.turfText }]}>{t("Herkes ödedi · hepsini işaretle")}</Text>
                  </TouchableOpacity>
                )}
                {payList.length === 0 && (
                  <Text style={{ fontSize: 12, color: C.faint }}>{t("Katılımcı geldikçe ödeme listesi burada dolar.")}</Text>
                )}
                {[...payList].sort((a, b) => ({ odedim: 0, bekliyor: 1, odendi: 2, muaf: 3 }[a.status] ?? 9) - ({ odedim: 0, bekliyor: 1, odendi: 2, muaf: 3 }[b.status] ?? 9)).map((p) => (
                  <View key={p.id} style={st.payRow}>
                    <Avatar name={p.name} uri={p.avatar} size={30} />
                    <View style={{ flex: 1, marginLeft: 8 }}>
                      <Text style={{ fontWeight: "800", fontSize: 13, color: C.ink }}>{p.name}</Text>
                      <Text style={{ fontSize: 11, color: p.status === "odedim" ? C.kit : C.faint }}>{p.amount}₺ · {t(PAYMENT_LABEL[p.status])}</Text>
                    </View>
                    {p.proof ? (
                      <TouchableOpacity onPress={() => onOpenProof(p.proof)} style={{ marginRight: 6, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }}>
                        <Ionicons name="receipt-outline" size={12} color={C.pitch} /><Text style={{ fontSize: 10.5, fontWeight: "800", color: C.pitch }}>{t("Dekont")}</Text>
                      </TouchableOpacity>
                    ) : null}
                    {p.status === "odendi" || p.status === "muaf" ? (
                      <TouchableOpacity onPress={() => onConfirmPayment(ev.id, p.id, "bekliyor")} style={[st.payBtn, { backgroundColor: C.pitchSoft }]}>
                        <Text style={{ fontSize: 11, fontWeight: "800", color: C.turfText }}>{p.status === "muaf" ? "Muaf" : "✓ Ödendi"}</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={{ flexDirection: "row", gap: 4 }}>
                        <TouchableOpacity onPress={() => onConfirmPayment(ev.id, p.id, "odendi")} style={[st.payBtn, { backgroundColor: p.status === "odedim" ? C.pitch : C.chalk }]}>
                          <Text style={{ fontSize: 11, fontWeight: "800", color: p.status === "odedim" ? "#fff" : C.turfText }}>{p.status === "odedim" ? "Onayla" : "Ödendi"}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => onConfirmPayment(ev.id, p.id, "muaf")} style={[st.payBtn, { backgroundColor: C.chalk }]}>
                          <Text style={{ fontSize: 11, fontWeight: "800", color: C.faint }}>{t("Muaf")}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            ) : (
              <View style={{ marginTop: 8 }}>
                <Text style={{ fontSize: 13, color: C.ink }}>
                  {t("Saha ücretin:")} <Text style={{ fontWeight: "900" }}>{ev.myPayment.amount}₺</Text> · <Text style={{ fontWeight: "800", color: ev.myPayment.status === "odendi" ? C.pitch : ev.myPayment.status === "odedim" ? C.kit : C.faint }}>{t(PAYMENT_LABEL[ev.myPayment.status])}</Text>
                </Text>
                {ev.myPayment.status === "bekliyor" && (
                  onPay ? (
                    <TouchableOpacity onPress={() => onPay(ev)} activeOpacity={0.9} style={[st.cta, { backgroundColor: C.pitch, marginTop: 10, flexDirection: "row", justifyContent: "center", gap: 8 }]}>
                      <Ionicons name="flash-outline" size={16} color="#fff" />
                      <Text style={st.ctaText}>{t("Payını öde")} · {ev.myPayment.amount}₺</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                      <TouchableOpacity onPress={() => onCopyIban(ev.id)} style={[st.cta, st.btnGhost, { flex: 1, flexDirection: "row", justifyContent: "center", gap: 6 }]}>
                        <Ionicons name="copy-outline" size={15} color={C.turfText} /><Text style={[st.ctaText, { color: C.turfText }]}>{t("IBAN'ı kopyala")}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => onClaimPayment(ev.id)} style={[st.cta, { backgroundColor: C.turf, flex: 1 }]}>
                        <Text style={st.ctaText}>{t("Ödedim")}</Text>
                      </TouchableOpacity>
                    </View>
                  )
                )}
                {ev.myPayment.status === "odedim" && <Text style={{ fontSize: 12, color: C.faint, marginTop: 6 }}>{t("Organizatör onaylayınca \"Ödendi\" olur.")}</Text>}
              </View>
            )}
          </View>
        )}

        {ev.mine && disputes.length > 0 && (
          <View style={[st.card, { borderWidth: 1.5, borderColor: C.kit }]}>
            <Text style={st.cardTitle}>YOKLAMA İTİRAZLARI ({disputes.length})</Text>
            {disputes.map((d) => (
              <View key={d.userId} style={st.payRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "800", fontSize: 13, color: C.ink }}>{d.name}</Text>
                  <Text style={{ fontSize: 12, color: C.faint }}>"{d.description || "Oradaydım"}"</Text>
                </View>
                <TouchableOpacity onPress={() => onFixAttendance(ev.id, d.userId)} style={[st.payBtn, { backgroundColor: C.pitch }]}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: "#fff" }}>{t("Haklı · katıldı yap")}</Text>
                </TouchableOpacity>
              </View>
            ))}
            <Text style={{ fontSize: 11, color: C.faint, marginTop: 6 }}>Haksızsa bir şey yapma; 7 gün içinde yöneticiye gider.</Text>
          </View>
        )}

        {ev.status === "tamamlandi" && (
          <View style={[st.card, { borderWidth: 1.5, borderColor: "#F5B301" }]}>
            <Text style={st.cardTitle}>{t("MAÇ SONUCU")}</Text>
            {ev.score ? (
              <View style={{ marginTop: 6 }}>
                <Text style={{ fontSize: 26, fontWeight: "900", color: C.ink }}>{ev.score.home} – {ev.score.away}</Text>
                <Text style={{ fontSize: 12, color: C.faint }}>{ev.score.label}</Text>
              </View>
            ) : ev.mine ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
                <TextInput value={sh} onChangeText={setSh} keyboardType="number-pad" placeholder={ev.kind === "rakip" ? "Biz" : "Yelekliler"} placeholderTextColor={C.placeholder} style={st.scoreInput} maxLength={2} />
                <Text style={{ fontSize: 18, fontWeight: "900", color: C.faint }}>–</Text>
                <TextInput value={sa} onChangeText={setSa} keyboardType="number-pad" placeholder={ev.kind === "rakip" ? "Rakip" : "Yeleksizler"} placeholderTextColor={C.placeholder} style={st.scoreInput} maxLength={2} />
                <TouchableOpacity disabled={sh === "" || sa === ""} onPress={() => onRecordScore(ev.id, Number(sh), Number(sa))} style={[st.btn, { backgroundColor: C.turf, paddingHorizontal: 14, paddingVertical: 10 }, (sh === "" || sa === "") && { opacity: 0.4 }]}>
                  <Text style={[st.btnText, { color: "#fff" }]}>{t("Kaydet")}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={{ fontSize: 13, color: C.faint, marginTop: 6 }}>{t("Organizatör skoru henüz girmedi.")}</Text>
            )}
            <View style={{ marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ fontSize: 18 }}>🏆</Text>
              <View style={{ flex: 1 }}>
                {ev.mvp ? (
                  <Text style={{ fontSize: 13, color: C.ink }}>
                    <Text style={{ fontWeight: "900" }}>{ev.mvp.final ? "Maçın oyuncusu: " : "Önde: "}{ev.mvp.name}</Text> · {ev.mvp.votes} oy{ev.mvp.final ? "" : " · oylama sürüyor"}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 13, color: C.faint }}>{t("MVP oylaması sürüyor — puanlama ekranından oy ver.")}</Text>
                )}
                {myMvpVote && <Text style={{ fontSize: 11, color: C.faint }}>{t("Oyunu verdin.")}</Text>}
              </View>
            </View>
            {stats.some((x) => x.goals > 0 || x.assists > 0) && (
              <Text style={{ fontSize: 13, color: C.ink, marginTop: 10 }}>
                ⚽ {stats.filter((x) => x.goals > 0).sort((a, b) => b.goals - a.goals).map((x) => `${x.name.split(" ")[0]} ${x.goals}`).join(", ") || "—"}
                {stats.some((x) => x.assists > 0) ? `  ·  🎯 ${stats.filter((x) => x.assists > 0).sort((a, b) => b.assists - a.assists).map((x) => `${x.name.split(" ")[0]} ${x.assists}`).join(", ")}` : ""}
              </Text>
            )}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              {ev.mine && (
                <TouchableOpacity onPress={() => setOpenStats((o) => !o)} style={[st.btn, st.btnGhost, { flex: 1, paddingVertical: 9 }]}>
                  <Text style={[st.btnText, { color: C.turfText }]}>{openStats ? "Gol/asist girişini kapat" : "Gol / asist gir"}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={ozetPaylas} testID="mac-sonu-paylas" style={[st.btn, { flex: 1, backgroundColor: "#25D366", paddingVertical: 9, flexDirection: "row", gap: 6 }]}>
                <Ionicons name="logo-whatsapp" size={16} color="#fff" /><Text style={[st.btnText, { color: "#fff" }]}>{t("Özeti gruba at")}</Text>
              </TouchableOpacity>
            </View>
            {ev.mine && openStats && (
              <View style={{ marginTop: 8 }}>
                {statRoster.map((m) => {
                  const sv = statOf(m.id);
                  return (
                    <View key={m.id} style={st.payRow}>
                      <Text style={{ flex: 1, fontWeight: "800", fontSize: 13, color: C.ink }} numberOfLines={1}>{m.name}{m.guest ? " ·" : ""}{m.guest ? <Text style={{ color: C.faint, fontWeight: "600" }}> {t("misafir")}</Text> : null}</Text>
                      {[["⚽", "goals"], ["🎯", "assists"]].map(([ic, k]) => (
                        <View key={k} style={{ flexDirection: "row", alignItems: "center", marginLeft: 8 }}>
                          <Text style={{ fontSize: 12 }}>{ic}</Text>
                          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Azalt")} onPress={() => onSetStat(ev.id, m, { ...sv, [k]: Math.max(0, sv[k] - 1) })} style={st.stepBtn}><Ionicons name="remove" size={14} color={C.turfText} /></TouchableOpacity>
                          <Text style={{ width: 18, textAlign: "center", fontWeight: "900", color: C.ink }}>{sv[k]}</Text>
                          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Artır")} onPress={() => onSetStat(ev.id, m, { ...sv, [k]: Math.min(30, sv[k] + 1) })} style={st.stepBtn}><Ionicons name="add" size={14} color={C.turfText} /></TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {false && showAv && (
          <View style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.pitch }]}>
            <Text style={st.cardTitle}>{t("BU HAFTA VAR MISIN?")}</Text>
            {!av.asked ? (
              <View style={{ marginTop: 6 }}>
                <Text style={{ fontSize: 13, color: C.faint, lineHeight: 18 }}>
                  {ev.mine ? `Bu haftanın ilanı geçen haftadan kopyalandı (${ev.needed} eksik). Sabit kadroya maça 72 saat kala otomatik sorulur; cevaplara göre eksik sayısı önerilir — istersen şimdi sor.` : "Sabit kadroya henüz sorulmadı; maça 72 saat kala sistem kendisi sorar, cevap vermeyenlere 24 saat kala hatırlatır."}
                </Text>
                {ev.mine && (
                  <TouchableOpacity onPress={() => onAskAvailability(ev.id)} style={[st.btn, st.btnGhost, { alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 14 }]}>
                    <Text style={[st.btnText, { color: C.turfText }]}>{t("Şimdi sor")}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <View style={{ marginTop: 8 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {[["✅", av.varim, "varım", C.pitch], ["❌", av.yokum, "yokum", C.kit], ["🤔", av.belirsiz, "belli değil", C.faint], ["⏳", av.cevapsiz, "cevapsız", C.faint]].map(([ic, n, l, col]) => (
                    <View key={l} style={st.avChip}><Text style={{ fontSize: 12, fontWeight: "900", color: col }}>{ic} {n} {l}</Text></View>
                  ))}
                </View>
                {!ev.mine && (
                  <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
                    {VARMISIN_OPTIONS.map((o) => (
                      <TouchableOpacity key={o.id} onPress={() => onAnswer(ev.id, o.id)}
                        style={[st.avAnswer, av.myAnswer === o.id && { backgroundColor: C.turf, borderColor: C.turf }]}>
                        <Text style={{ fontSize: 12, fontWeight: "800", color: av.myAnswer === o.id ? "#fff" : C.ink }}>{t(o.text)}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
                {ev.mine && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={{ fontSize: 13, color: C.ink }}>
                      Kadro hesabı: {ev.capacity} kişilik, {ev.offlineRegulars || 0} uygulama dışı sabit oyuncu, {av.varim} "varım"
                      {" "}→ önerilen eksik <Text style={{ fontWeight: "900", color: av.suggested !== ev.needed ? C.kit : C.pitch }}>{av.suggested}</Text> (şu an {ev.needed})
                    </Text>
                    {av.suggested !== ev.needed && (
                      <TouchableOpacity onPress={() => onApplySuggested(ev.id)} style={[st.cta, { backgroundColor: C.kit, marginTop: 10 }]}>
                        <Text style={st.ctaText}>Eksiği {av.suggested} yap · kadroya duyur</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        <View style={st.card}>
          <TouchableOpacity onPress={() => setOpenDesc((o) => !o)} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[st.cardTitle, { flex: 1 }]}>{t("AÇIKLAMA")}</Text>
              {ev.mine && onUpdateDesc && (
                <TouchableOpacity onPress={() => openPrompt({
                  title: t("Açıklamayı düzenle"),
                  fields: [{ key: "desc", multiline: true, maxLength: 1000, initial: ev.desc || "", placeholder: t("Saha, kurallar, buluşma noktası…") }],
                  onSubmit: ({ desc }) => onUpdateDesc(ev.id, desc),
                })} style={{ padding: 8 }} accessibilityLabel={t("Açıklamayı düzenle")}>
                  <Ionicons name="create-outline" size={16} color={C.turfText} />
                </TouchableOpacity>
              )}
            </View>
            <Ionicons name={openDesc ? "chevron-up" : "chevron-down"} size={16} color={C.faint} />
          </TouchableOpacity>
          <Text style={{ fontSize: 14, color: C.ink, lineHeight: 21, marginTop: 6 }} numberOfLines={openDesc ? undefined : 2}>{ev.desc}</Text>
          {ev.recurrence === "haftalik" && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, backgroundColor: C.pitchSoft, borderRadius: 10, padding: 10 }}>
              <Ionicons name="repeat" size={16} color={C.turfText} />
              <Text style={{ flex: 1, fontSize: 12, color: C.turfText, fontWeight: "700", lineHeight: 17 }}>
                Her {GUNLER_UZUN[ev.weekday]} {ev.time || ""} tekrar eder. Maç bitince gelecek hafta otomatik açılır; ekip grubu aynı kalır.
              </Text>
            </View>
          )}
        </View>

        {!ev.mine && (
          <TouchableOpacity onPress={() => onOrganizer(ev.org)} style={[st.card, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
            <Avatar name={ev.org.name} uri={ev.org.avatar} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "800", color: C.ink, fontSize: 14 }}>{ev.org.name}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                <Stars value={ev.org.rating} size={12} />
                <Text style={{ fontWeight: "800", fontSize: 12, color: C.ink }}>{ev.org.rating}</Text>
                <Text style={{ fontSize: 12, color: C.faint }}>({ev.org.count} puan)</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 }}>
                <Ionicons name="shield-checkmark" size={12} color={C.pitch} />
                <Text style={{ fontSize: 12, fontWeight: "700", color: C.pitch }}>
                  {relInfo(ev.org).text} güvenilirlik
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.gray} />
          </TouchableOpacity>
        )}

        {ev.mine && ev.waitlist && ev.waitlist.length > 0 && (
          <View style={st.card}>
            <Text style={st.cardTitle}>YEDEKLER ({ev.waitlist.length})</Text>
            {ev.waitlist.map((w, i) => (
              <View key={w.id || i} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: "900", color: C.faint, width: 18 }}>{i + 1}.</Text>
                <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: C.ink }}>{w.name}</Text>
                <Text style={{ fontSize: 12, color: C.faint }}>{w.position ? `${posIcon(w.position)} ${posLabel(w.position)}` : "Farketmez"}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 11, color: C.faint, marginTop: 4 }}>{t("Yer açılınca sıradaki yedeğe 2 saatlik onay teklifi gider.")}</Text>
          </View>
        )}

        {ev.mine && !rakip && onWebVarimListe && (
          <WebVarimKart eventId={ev.id} eventTitle={ev.title} yukle={onWebVarimListe} karar={onWebVarimKarar} yenile={guests.length} />
        )}

        {ev.mine && (
          <View style={st.card} testID="basvuru-karti">
            <TouchableOpacity onPress={() => setOpenApps((o) => !o)} accessibilityRole="button" style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Text style={[st.cardTitle, { flex: 1 }]}>
                {rakip ? t("RAKİP TEKLİFLERİ") : t("BAŞVURULAR")}{gruplar.bekleyen.length > 0 ? ` · ${gruplar.bekleyen.length} ${t("BEKLİYOR")}` : ` (${eventApps.length})`}
              </Text>
              {!rakip && manageable && (
                <View style={{ backgroundColor: kalan > 0 ? C.pitchSoft : C.chalk, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: "900", color: kalan > 0 ? C.turfText : C.faint }}>{kalan > 0 ? t("{p0} yer kaldı", { p0: kalan }) : t("Kadro dolu")}</Text>
                </View>
              )}
              <Ionicons name={openApps ? "chevron-up" : "chevron-down"} size={16} color={C.faint} />
            </TouchableOpacity>
            {!rakip && ev.hizli && (
              <View testID="hizli-katilim-bilgi" style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.pitchSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, marginTop: 8 }}>
                <Ionicons name="flash" size={13} color={C.ink} />
                <Text style={{ flex: 1, fontSize: 12, fontWeight: "700", color: C.ink }}>{t("Hızlı katılım açık · %85+ güvenilir oyuncular onaysız kadroya giriyor")}</Text>
              </View>
            )}
            {openApps && eventApps.length === 0 && (
              <View>
                <Text style={{ color: C.faint, fontSize: 13, marginTop: 6 }}>
                  {rakip ? t("Henüz teklif yok — ilan yayında, rakip takımlar burada listelenecek.") : t("Henüz başvuru yok — talep yayında, gelenler burada listelenecek.")}
                </Text>
                {manageable && (
                  <TouchableOpacity testID="basvuru-bos-paylas" onPress={() => (rakip ? onShare(ev) : paylasSec())} accessibilityRole="button"
                    style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, marginTop: 10 }}>
                    <Ionicons name="share-social-outline" size={14} color={C.turfText} />
                    <Text style={{ fontSize: 13, fontWeight: "800", color: C.turfText }}>{t("Paylaş")}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {openApps && eventApps.length > 0 && (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 2 }}>
                {[["bekleyen", t("Bekleyen")], ["kadroda", rakip ? t("Onaylı") : t("Kadroda")], ["diger", t("Diğer")]].map(([k, l]) => {
                  const on = sekme === k;
                  return (
                    <TouchableOpacity key={k} testID={`basvuru-sekme-${k}`} onPress={() => setSekme(k)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                      style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: on ? C.chipOn : C.line, backgroundColor: on ? C.chipOn : "transparent" }}>
                      <Text style={{ fontSize: 13, fontWeight: "800", color: on ? C.chipOnText : C.faint }}>{l} ({gruplar[k].length})</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            {openApps && eventApps.length > 0 && gruplar[sekme].length === 0 && (
              <Text style={{ color: C.faint, fontSize: 13, marginTop: 10 }}>
                {sekme === "bekleyen" ? t("Bekleyen başvuru yok.") : sekme === "kadroda" ? t("Henüz kimseyi onaylamadın.") : t("Burada başvuru yok.")}
              </Text>
            )}
            {openApps && gruplar[sekme].map((a) => {
              const who = a.who || {};
              const g = basvuruGuven(who);
              const sv = rakip ? null : seviyeUyumu(who, ev);
              const not = (a.note || "").trim();
              const bekliyor = a.status === "beklemede";
              const yerYok = !rakip && kalan <= 0;
              const ad = rakip ? `${teamLabel(who)} · ${(who.name || "").split(" ")[0]}` : who.name;
              const onayla = () => {
                if (onaylanan || yerYok) return;
                setOnaylanan(a.id); setHataIds((h) => h.filter((x) => x !== a.id));
                Promise.resolve(onApprove(a.id)).then((ok) => { if (ok === false) setHataIds((h) => [...h, a.id]); }).finally(() => setOnaylanan(null));
              };
              return (
                <View key={a.id} style={st.appRow} testID={`basvuru-satir-${a.id}`}>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TouchableOpacity onPress={() => onOpenUser(who)} activeOpacity={0.7} accessibilityRole="button"
                      accessibilityLabel={`${ad}, ${g.text}${sv ? ", " + sv.text : ""}`} style={{ flex: 1, flexDirection: "row", gap: 10 }}>
                      <Avatar name={who.name || "?"} uri={who.avatar} size={44} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Text numberOfLines={1} style={{ flexShrink: 1, fontWeight: "800", fontSize: 14, color: C.ink }}>{ad}</Text>
                          <Ionicons name="chevron-forward" size={13} color={C.faint} />
                          <View style={{ flex: 1 }} />
                          {a.createdAt && <Text style={{ fontSize: 11, color: C.faint }}>{timeAgo(a.createdAt, simdi)}</Text>}
                        </View>
                        <View testID={`basvuru-guven-${g.tur}`} style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", backgroundColor: g.zemin, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginTop: 4, maxWidth: "100%" }}>
                          <Ionicons name={g.simge} size={11} color={g.renk} />
                          <Text style={{ flexShrink: 1, fontSize: 11.5, fontWeight: "800", color: g.renk }}>{g.text}</Text>
                        </View>
                        {(a.position || sv) && (
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                            {a.position && <View style={st.miniChip}><Text style={{ fontSize: 11.5, fontWeight: "800", color: C.ink }}>{posIcon(a.position)} {posLabel(a.position)}</Text></View>}
                            {sv && <View style={st.miniChip}><Text style={{ fontSize: 11.5, fontWeight: "800", color: sv.uyumlu ? C.pitch : C.faint }}>{sv.text}</Text></View>}
                          </View>
                        )}
                        {!!not && <Text style={st.note}>{`"${not}"`}</Text>}
                      </View>
                    </TouchableOpacity>
                    {bekliyor && (
                      <View style={{ gap: 8 }}>
                        <TouchableOpacity testID={`basvuru-onayla-${a.id}`} accessibilityRole="button" accessibilityLabel={rakip ? t("Onayla") : t("Kadroya al")}
                          disabled={onaylanan === a.id || yerYok} accessibilityState={{ disabled: yerYok, busy: onaylanan === a.id }} onPress={onayla}
                          style={[st.kararBtn, { backgroundColor: C.pitchBtn }, (yerYok || onaylanan === a.id) && { opacity: 0.4 }]}>
                          {onaylanan === a.id ? <ActivityIndicator size="small" color={C.pitchBtnText} /> : <Ionicons name="checkmark" size={22} color={C.pitchBtnText} />}
                        </TouchableOpacity>
                        <TouchableOpacity testID={`basvuru-reddet-${a.id}`} accessibilityRole="button" accessibilityLabel={t("Reddet")} onPress={() => redBaslat(a)}
                          style={[st.kararBtn, { borderWidth: 1, borderColor: C.line }]}>
                          <Ionicons name="close" size={22} color={C.faint} />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                  {bekliyor && yerYok && <Text style={{ fontSize: 12, fontWeight: "700", color: C.faint, marginTop: 8 }}>{t("Yer kalmadı · eksik sayısını artırırsan onaylayabilirsin")}</Text>}
                  {bekliyor && hataIds.includes(a.id) && (
                    <TouchableOpacity onPress={onayla} accessibilityRole="button" style={{ marginTop: 8 }}>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: C.danger }}>{t("Kadroya alınamadı · Tekrar dene")}</Text>
                    </TouchableOpacity>
                  )}
                  {a.status === "orgBekliyor" && (
                    <Text style={{ fontSize: 12, fontWeight: "800", color: C.kit, marginTop: 8 }}>
                      {a.fromWaitlist ? `Yer teklif edildi · ${(who.name || "").split(" ")[0]}'ın cevabı bekleniyor…` : a.invited ? `Davet ettin · ${(who.name || "").split(" ")[0]}'ın cevabı bekleniyor…` : `${(who.name || "").split(" ")[0]}'ın cevabı bekleniyor…`}
                    </Text>
                  )}
                  {a.status === "onaylandi" && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8 }}>
                      <Ionicons name="checkmark" size={14} color={C.pitch} />
                      <Text style={{ fontSize: 12, fontWeight: "900", color: C.pitch }}>
                        {t("Kadroda — grup sohbetine eklendi")}
                      </Text>
                    </View>
                  )}
                  {a.status === "reddedildi" && (
                    <Text style={{ fontSize: 12, fontWeight: "700", color: C.faint, marginTop: 8 }}>{t("Reddedildi")}</Text>
                  )}
                  {a.status === "iptal" && (
                    <Text style={{ fontSize: 12, fontWeight: "700", color: C.faint, marginTop: 8 }}>{t("Başvurusunu geri çekti")}</Text>
                  )}
                </View>
              );
            })}
          </View>
        )}
        {manageable && (
        <View style={{ marginTop: 16 }}>
          {onRepeat && (
            <TouchableOpacity onPress={() => onRepeat(ev)} style={[st.btn, { backgroundColor: C.pitchSoft, paddingVertical: 12, flexDirection: "row", gap: 6, justifyContent: "center", marginBottom: 8 }]}>
              <Ionicons name="repeat" size={16} color={C.turfText} />
              <Text style={[st.btnText, { color: C.turfText }]}>{t("Bu maçı tekrarla")}</Text>
            </TouchableOpacity>
          )}
          {ev.mine && ev.recurrence === "haftalik" && onStopSeries && (
            <TouchableOpacity onPress={() => Alert.alert("⏹ " + t("Seriyi durdur"), t("Bu hafta oynanır, sonraki haftalar açılmaz. Grup sohbeti durur ama silinmez."), [
              { text: t("Vazgeç"), style: "cancel" },
              { text: t("Durdur"), style: "destructive", onPress: () => onStopSeries(ev.id) },
            ])} style={[st.btn, { backgroundColor: "#FEE2E2", paddingVertical: 12, flexDirection: "row", gap: 6, justifyContent: "center", marginBottom: 8 }]}>
              <Ionicons name="stop-circle-outline" size={16} color="#DC2626" />
              <Text style={[st.btnText, { color: "#DC2626" }]}>{t("Seriyi durdur")}</Text>
            </TouchableOpacity>
          )}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity onPress={() => onEdit(ev.id)} style={[st.btn, st.btnGhost, { paddingVertical: 12, flexDirection: "row", gap: 6 }]}>
              <Ionicons name="create-outline" size={16} color={C.turfText} />
              <Text style={[st.btnText, { color: C.turfText }]}>{t("Düzenle")}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onCancel(ev.id)} style={[st.btn, st.btnGhost, { paddingVertical: 12, flexDirection: "row", gap: 6 }]}>
              <Ionicons name="close-circle-outline" size={16} color={C.danger} />
              <Text style={[st.btnText, { color: C.danger }]}>{t("İptal et")}</Text>
            </TouchableOpacity>
          </View>
        </View>
        )}
      </ScrollView>

      {rosterOpen && (
        <Modal visible transparent animationType="slide" onRequestClose={() => setRosterOpen(false)}>
          <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }} activeOpacity={1} onPress={() => setRosterOpen(false)}>
            <TouchableOpacity activeOpacity={1} style={{ backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 28, maxHeight: "85%" }}>
              <Text style={{ fontSize: 16, fontWeight: "900", color: C.ink }}>{t("WhatsApp listesini yapıştır")}</Text>
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 3 }}>{t("Kadro mesajını olduğu gibi yapıştırın; adları biz ayıklarız.")}</Text>
              <TextInput value={rosterText} onChangeText={setRosterText} multiline placeholder={"1. Ali Yılmaz\n2. Veli (kaleci)\n3. Hasan"}
                placeholderTextColor={C.placeholder}
                style={{ backgroundColor: C.chalk, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 12, minHeight: 110, maxHeight: 170, fontSize: 14, color: C.ink, marginTop: 10, textAlignVertical: "top" }} />
              {rosterParsed.length > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                  {rosterParsed.map((p, i2) => (
                    <View key={i2} style={{ backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 }}>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: C.turfText }}>{p.gk ? "🧤 " : ""}{p.name}</Text>
                    </View>
                  ))}
                </View>
              )}
              <TouchableOpacity disabled={!rosterParsed.length} onPress={rosterConfirm}
                style={{ backgroundColor: C.kit, opacity: rosterParsed.length ? 1 : 0.4, borderRadius: 14, paddingVertical: 13, alignItems: "center", marginTop: 12 }}>
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>
                  {rosterParsed.length ? rosterParsed.length + " " + t("kişiyi misafir olarak ekle") : t("Liste bekleniyor…")}
                </Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      )}

      {(action || onerilen.length > 0) && !kbOpen && (
        <View style={st.bottomBar} onLayout={(e) => setBarH(e.nativeEvent.layout.height)}>
          {onerilen.length > 0 ? (
            <View>
              <TouchableOpacity testID="basvuru-onerilen-al" onPress={topluAl} disabled={topluBusy} activeOpacity={0.9} accessibilityRole="button" accessibilityState={{ busy: topluBusy }}
                style={[st.cta, { backgroundColor: C.pitchBtn, flexDirection: "row", justifyContent: "center", gap: 8 }, topluBusy && { opacity: 0.8 }]}>
                {topluBusy && <ActivityIndicator size="small" color={C.pitchBtnText} />}
                <Text style={[st.ctaText, { color: C.pitchBtnText }]}>{topluBusy ? t("Kadroya alınıyor…") : t("Önerilen {p0} kişiyi kadroya al", { p0: onerilen.length })}</Text>
              </TouchableOpacity>
              <Text numberOfLines={2} style={{ textAlign: "center", fontSize: 12, color: C.faint, marginTop: 7 }}>
                {onerilen.map((a) => (a.who.name || "").split(" ")[0]).join(", ")}{dikkatliVar ? " · ⚠ " + t("işaretliler önerilmez") : ""}
              </Text>
            </View>
          ) : (
          <>
          {action.kind === "invite" && (
            <Text style={{ textAlign: "center", fontSize: 13, fontWeight: "800", color: action.offer ? C.kit : C.turfText, marginBottom: 8 }}>
              {action.offer
                ? `Yer açıldı! ${myApp.offerExpiresAt ? myApp.offerExpiresAt + "'ye kadar" : "Süresi içinde"} onayla${myApp.position ? ` · ${posLabel(myApp.position)}` : ""}`
                : `${ev.org ? ev.org.name.split(" ")[0] : "Organizatör"} seni kadroya davet etti${myApp.position ? ` · ${posLabel(myApp.position)}` : ""}`}
            </Text>
          )}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {passiveAction ? (
              <View testID="event-primary-cta" style={[st.cta, { flex: 1, backgroundColor: action.kind === "waitlisted" ? C.kitSoft : C.pitchSoft, shadowOpacity: 0, elevation: 0 }]}>
                <Text style={[st.ctaText, { color: action.kind === "waitlisted" ? C.kit : C.turfText }]}>{t(action.label)}</Text>
              </View>
            ) : (
              <TouchableOpacity testID="event-primary-cta" onPress={doAction} activeOpacity={0.9}
                disabled={action.kind === "confirm" && onaylaniyor} accessibilityState={{ busy: action.kind === "confirm" && onaylaniyor }}
                style={[st.cta, { flex: 1, backgroundColor: action.kind === "applied" ? C.pitchSoft : actionColor, flexDirection: "row", justifyContent: "center", gap: 8 },
                  action.kind === "confirm" && onaylaniyor && { opacity: 0.8 }]}>
                {action.kind === "rate" && <Ionicons name="star" size={16} color={C.star} />}
                {action.kind === "code" && <Ionicons name="keypad-outline" size={16} color="#fff" />}
                {action.kind === "applied" && <Ionicons name="chatbubble-ellipses-outline" size={16} color={C.turfText} />}
                {action.kind === "confirm" && onaylaniyor && <ActivityIndicator size="small" color={ctaYazi} />}
                <Text style={[st.ctaText, action.kind === "applied" && { color: C.turfText }, action.kind === "confirm" && { color: ctaYazi }]}>
                  {action.kind === "confirm" && onaylaniyor ? t("Onaylanıyor…") : t(action.label)}
                </Text>
              </TouchableOpacity>
            )}
            {action.kind === "invite" && (
              <TouchableOpacity onPress={() => onDeclineInvite(myApp.id)} style={[st.cta, st.btnGhost, { paddingHorizontal: 16 }]}>
                <Text style={[st.ctaText, { color: C.danger }]}>{t("Reddet")}</Text>
              </TouchableOpacity>
            )}
            {action.canDecline && (
              <TouchableOpacity testID="basvuru-vazgec" onPress={() => onWithdraw(ev)} disabled={onaylaniyor} style={[st.cta, st.btnGhost, { paddingHorizontal: 18 }]}>
                <Text style={[st.ctaText, { color: C.danger }]}>{t("Vazgeç")}</Text>
              </TouchableOpacity>
            )}
            {action.canWithdraw && (
              <TouchableOpacity testID="basvuru-geri-cek" onPress={() => onWithdraw(ev)} style={[st.cta, st.btnGhost, { paddingHorizontal: 14 }]}>
                <Text style={[st.ctaText, { color: C.faint }]}>{t("Geri çek")}</Text>
              </TouchableOpacity>
            )}
            {action.kind === "chat" && action.canLeave && (
              <TouchableOpacity onPress={() => onLeave(ev.id)} style={[st.cta, st.btnGhost, { paddingHorizontal: 14 }]}>
                <Text style={[st.ctaText, { color: C.danger }]}>{t("Ayrıl")}</Text>
              </TouchableOpacity>
            )}
            {action.kind === "waitlisted" && (
              <TouchableOpacity onPress={() => onLeaveWaitlist(ev.id)} style={[st.cta, st.btnGhost, { paddingHorizontal: 14 }]}>
                <Text style={[st.ctaText, { color: C.faint }]}>{t("Ayrıl")}</Text>
              </TouchableOpacity>
            )}
            {(ev.mine || ev.joined) && action.kind !== "chat" && (
              <TouchableOpacity onPress={() => onGoChat("g-" + ev.id)} accessibilityLabel={t("Grup sohbetine git")} style={[st.cta, st.chatBtn]}>
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={C.turfText} />
              </TouchableOpacity>
            )}
          </View>
          </>
          )}
        </View>
      )}
      {redBekleyen && (
        <View testID="basvuru-red-toast" style={{ position: "absolute", left: 16, right: 16, bottom: ((action || onerilen.length > 0) && !kbOpen ? barH : 0) + 12, backgroundColor: C.ink, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: "800", color: C.surface }}>
              {t("{p0} reddedildi", { p0: redBekleyen.ad || t("Başvuru") })}{redBekleyen.sebep ? ` · “${t(redBekleyen.sebep)}”` : ""}
            </Text>
            <TouchableOpacity testID="basvuru-red-geri-al" onPress={redGeriAl} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: "900", color: C.pitchSoft, textDecorationLine: "underline" }}>{t("Geri al")}</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
            {["Kadro doldu", "Seviye uymadı"].map((sb) => {
              const on = redBekleyen.sebep === sb;
              return (
                <TouchableOpacity key={sb} onPress={() => redSebep(sb)} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ borderRadius: 999, borderWidth: 1, borderColor: on ? C.pitchSoft : C.faint, backgroundColor: on ? C.pitchSoft : "transparent", paddingHorizontal: 10, minHeight: 30, justifyContent: "center" }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: on ? C.ink : C.surface }}>{t(sb)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
      {promptEl}
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.pitchDark, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  back: { flexDirection: "row", alignItems: "center" },

  title: { color: "#fff", fontSize: 22, fontWeight: "900", marginTop: 4 },
  infoBox: {
    flex: 1, backgroundColor: C.surface, borderRadius: 14, paddingVertical: 12,
    alignItems: "center", justifyContent: "center",
  },
  card: { backgroundColor: C.surface, borderRadius: 20, padding: 16, marginTop: 12, borderWidth: 1, borderColor: C.line },
  cardTitle: { fontSize: 10.5, fontWeight: "900", letterSpacing: 1.2, color: C.faint },
  gunChip: { flex: 1, minHeight: 44, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 6 },
  gunChipOn: { backgroundColor: C.chipOn, borderColor: C.chipOn },
  gunChipText: { fontSize: 13, fontWeight: "900", color: C.ink },
  gunSatir: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line, marginTop: 6 },
  sonCagri: { backgroundColor: C.kitSoft, borderRadius: 16, padding: 14, marginBottom: 12 },
  sonCagriBtn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  yerineBtn: { marginLeft: 8, backgroundColor: C.pitch, borderRadius: 12, paddingHorizontal: 10, minHeight: 32, alignItems: "center", justifyContent: "center" },
  legend: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendText: { fontSize: 11, fontWeight: "600", color: C.faint },
  dot: { width: 10, height: 10, borderRadius: 5 },
  miniChip: { backgroundColor: C.chalk, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  kararBtn: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  appRow: { borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, marginTop: 10 },
  note: {
    backgroundColor: C.chalk, borderRadius: 10, padding: 10, marginTop: 8,
    fontSize: 13, fontStyle: "italic", color: C.ink,
  },
  btn: { flex: 1, borderRadius: 12, alignItems: "center", paddingVertical: 9 },
  btnGhost: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  input: { backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontWeight: "700", color: C.ink },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  posChip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  stepBtn: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.pitchSoft, alignItems: "center", justifyContent: "center", marginHorizontal: 2 },
  guestRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  payRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  payBtn: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  scoreInput: { width: 64, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 8, textAlign: "center", fontSize: 18, fontWeight: "900", color: C.ink, backgroundColor: C.surface },
  avChip: { backgroundColor: C.chalk, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  avAnswer: { flex: 1, alignItems: "center", borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: 10, paddingVertical: 9 },
  disputeBtn: {
    alignSelf: "flex-start", backgroundColor: C.chalk, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 7, marginTop: 8,
  },
  // Sabit alt çubuk: tab bar bu ekranda gizli; alt güvenli alanı dıştaki SafeAreaView (edges: bottom) karşılar
  bottomBar: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, },
  chatBtn: { width: 56, paddingHorizontal: 0, backgroundColor: C.pitchSoft, shadowOpacity: 0, elevation: 0 },
  stepLine: { position: "absolute", top: 15, left: 0, right: "50%", height: 3 },
  stepDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.turfLight, alignItems: "center", justifyContent: "center" },
  stepLabel: { color: C.mist, fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 6, lineHeight: 13 },
  nextCard: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: C.pitchSoft, borderRadius: 20, padding: 16, marginTop: 12 },
  durumDaire: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  durumHap: { backgroundColor: C.chalk, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  nextIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.pitch, alignItems: "center", justifyContent: "center" },
  detayRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, marginTop: 8 },
  cta: { borderRadius: 16, alignItems: "center", paddingVertical: 15, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  ctaText: { color: "#fff", fontWeight: "900", fontSize: 14 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
