import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View, Text, TouchableOpacity, TextInput, FlatList,
  KeyboardAvoidingView, Platform, Image, StyleSheet, Keyboard, Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { ARAMA_AKTIF } from "../config";
import { C, onThemeChange } from "../theme";
import { senderColor, REACTION_EMOJIS, myReaction, reactionList, replyPreview } from "../data";
import { Avatar, BACK_ICON, IconButton } from "../components";
import { useAudioRecorder, RecordingPresets, AudioModule, createAudioPlayer } from "expo-audio";
import * as Location from "expo-location";
import MapView from "react-native-maps";
import { haritaDurumu, HARITA_ZAMAN_ASIMI_MS } from "../harita";
import { Linking } from "react-native";
import { PollSheet } from "./sheets";
import { pollVoters, extractIban, sesParse as sesCoz } from "../data";
import { Modal } from "react-native";

/* Gizli kovadaki dosyanın gösterilecek adresi: imzalı bağlantıyı çözer; yükleniyor / hazır / hata.
   Görsel yüklenemezse (süresi dolmuş imza) bir kez sessizce yeniden imzalar, yine olmazsa hata gösterir. */
function useDosyaUrl(src, cozumle) {
  const [d, setD] = useState(() => (cozumle ? { url: null, durum: "yukleniyor" } : { url: src, durum: "hazir" }));
  const sessizDeneme = useRef(0);
  const yukle = useCallback(async (yenile) => {
    if (!cozumle) { setD({ url: src, durum: "hazir" }); return; }
    setD((x) => (x.url && yenile ? x : { url: null, durum: "yukleniyor" }));
    try { const url = await cozumle(src, { yenile }); setD({ url, durum: url ? "hazir" : "hata" }); }
    catch { setD({ url: null, durum: "hata" }); }
  }, [src, cozumle]);
  useEffect(() => { sessizDeneme.current = 0; yukle(false); }, [yukle]);
  const gorselHata = () => {
    if (sessizDeneme.current < 1) { sessizDeneme.current += 1; yukle(true); }
    else setD({ url: null, durum: "hata" });
  };
  const tekrar = () => { sessizDeneme.current = 0; setD({ url: null, durum: "yukleniyor" }); yukle(true); };
  return { ...d, gorselHata, tekrar };
}

function DosyaHata({ onRetry, style }) {
  return (
    <TouchableOpacity testID="dosya-tekrar" onPress={onRetry} activeOpacity={0.8}
      style={[{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }, style]}>
      <Ionicons name="alert-circle-outline" size={16} color={C.faint} />
      <Text style={{ fontSize: 12.5, color: C.faint, fontWeight: "700" }}>
        {t("Dosya açılamadı")} · <Text style={{ color: C.turfText, fontWeight: "900" }}>{t("Tekrar dene")}</Text>
      </Text>
    </TouchableOpacity>
  );
}

function SohbetResmi({ src, cozumle, style }) {
  const f = useDosyaUrl(src, cozumle);
  if (f.durum === "hata") return <DosyaHata onRetry={f.tekrar} style={[style, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line }]} />;
  if (!f.url) return <View testID="resim-iskelet" style={[style, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line }]} />;
  return <Image source={{ uri: f.url }} style={style} resizeMode="cover" onError={f.gorselHata} />;
}

export default function ChatRoomScreen({
  chat, apps, rules, onBack, onSend, onConfirmJoin, onGoChat, onCall, onInfo, onLineup,
  onCreatePoll, onVote, onClosePoll, onCopy = () => {}, onReact = null,
  onPin = null, canPin = false, onSendImage = null, onLoadOlder = null, loadingOlder = false,
  onSendVoice = null, onResolveFile = null,
}) {
  const [msgSheet, setMsgSheet] = useState(null);   // uzun basılan mesaj
  const [replyTo, setReplyTo] = useState(null);     // yanıtlanan mesajın özeti
  const longPress = (m) => {
    if (m.from === "sys" || m.from === "approval" || m.poll) return;
    setMsgSheet(m);
  };
  const [showPoll, setShowPoll] = useState(false);
  const [input, setInput] = useState("");
  const listRef = useRef(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [rec, setRec] = useState(null);
  const [recSec, setRecSec] = useState(0);
  const recTimer = useRef(null);
  const [playingId, setPlayingId] = useState(null);
  const soundRef = useRef(null);
  const konumParse = (m) => {
    const t0 = m.text || "";
    const k = t0.indexOf("KONUM|");
    if (k === -1 || k > 6) return null;
    const p = t0.slice(k + 6).split("|");
    const la = Number(p[0]), ln = Number(p[1]);
    return isFinite(la) && isFinite(ln) ? { lat: la, lng: ln } : null;
  };
  const [konumSec, setKonumSec] = useState(null);   // {benim:{lat,lng,acc}} | null
  const [merkez, setMerkez] = useState(null);
  const [adresQ, setAdresQ] = useState("");
  const konumMapRef = useRef(null);
  // Harita yedeği: Android derlemesinde Google Maps anahtarı yoksa ya da harita
  // zamanında hazır olmazsa haritasız görünüm: mevcut konum ya da aranan adres gönderilir.
  const haritaYapilandi = haritaDurumu();
  const [konumHaritaHata, setKonumHaritaHata] = useState(false);
  const [konumHaritaHazir, setKonumHaritaHazir] = useState(false);
  const [adresNokta, setAdresNokta] = useState(null);   // haritasız görünümde bulunan adres {lat,lng,q}
  const konumHaritaVar = haritaYapilandi && !konumHaritaHata;
  useEffect(() => {
    if (!konumSec || !konumHaritaVar || konumHaritaHazir) return;
    const z = setTimeout(() => setKonumHaritaHata(true), HARITA_ZAMAN_ASIMI_MS);
    return () => clearTimeout(z);
  }, [konumSec, konumHaritaVar, konumHaritaHazir]);
  useEffect(() => { if (!konumSec) { setKonumHaritaHazir(false); setKonumHaritaHata(false); setAdresNokta(null); } }, [konumSec]);
  const konumGonder = async () => {
    try {
      const izin = await Location.requestForegroundPermissionsAsync();
      if (!izin.granted) return;
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const b = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0) };
      setMerkez({ lat: b.lat, lng: b.lng });
      setAdresQ("");
      setKonumSec({ benim: b });
    } catch {}
  };
  const konumYolla = (la, ln) => {
    setKonumSec(null);
    onSend(chat.id, "\u{1F4CD}KONUM|" + la.toFixed(6) + "|" + ln.toFixed(6));
  };
  const adresAra = async () => {
    const q = adresQ.trim(); if (!q) return;
    Keyboard.dismiss();
    try {
      let r = await Location.geocodeAsync(q);
      if (!(r && r[0])) r = await Location.geocodeAsync(q + ", Ankara");
      if (r && r[0] && !konumHaritaVar) {
        setAdresNokta({ lat: r[0].latitude, lng: r[0].longitude, q });
      } else if (r && r[0] && konumMapRef.current) {
        konumMapRef.current.animateToRegion({ latitude: r[0].latitude, longitude: r[0].longitude, latitudeDelta: 0.015, longitudeDelta: 0.015 }, 500);
      } else {
        Alert.alert("\u{1F50D} " + t("Adres bulunamadı"),
          t("Mahalle, cadde ya da açık adres yaz (işletme adları çıkmayabilir). Sahayı işaretlemek için haritayı kaydırıp \u{1F3AF} iğneyi noktaya getir."));
      }
    } catch {
      Alert.alert("\u{1F50D} " + t("Adres bulunamadı"), t("Bağlantıyı kontrol edip tekrar dene."));
    }
  };
  const konumAc = (k) => {
    const url = Platform.OS === "ios"
      ? `http://maps.apple.com/?ll=${k.lat},${k.lng}&q=${encodeURIComponent(t("Paylaşılan konum"))}`
      : `https://www.google.com/maps/search/?api=1&query=${k.lat},${k.lng}`;
    Linking.openURL(url).catch(() => {});
  };
  const sesParse = (m) => sesCoz(m.text);
  const [sesDurum, setSesDurum] = useState({});   // mesaj id → "yukleniyor" | "hata"
  const sesIstek = useRef(0);                      // son oynatma isteği
  // Ekrandan çıkınca: süre sayacı, mikrofon kaydı ve çalan sesli mesaj dursun
  useEffect(() => () => {
    clearInterval(recTimer.current); recTimer.current = null;
    if (kayitRef.current) { kayitRef.current = false; try { recorder.stop(); } catch {} }
    sesIstek.current++;   // imza beklenen ses, ekran kapandıktan sonra çalmasın
    try { if (soundRef.current) soundRef.current.remove(); } catch {}
    soundRef.current = null;
  }, []);
  const kayitRef = useRef(false);
  const kayitBaslat = async () => {
    if (kayitRef.current) return;      // çift dokunuş iki sayaç başlatıyordu
    kayitRef.current = true;
    try {
      const izin = await AudioModule.requestRecordingPermissionsAsync();
      if (!izin.granted) { kayitRef.current = false; return; }
      await AudioModule.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRec(true); setRecSec(0);
      clearInterval(recTimer.current);
      recTimer.current = setInterval(() => setRecSec((x) => x + 1), 1000);
    } catch { kayitRef.current = false; }
  };
  const kayitBitir = async (gonder) => {
    clearInterval(recTimer.current); recTimer.current = null;
    if (!rec) return;
    kayitRef.current = false;
    setRec(null);
    try {
      await recorder.stop();
      await AudioModule.setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (gonder && onSendVoice && uri) onSendVoice(chat.id, uri, recSec);
    } catch {}
  };
  const sesOynat = async (m, src) => {
    if (soundRef.current) { try { soundRef.current.remove(); } catch {} soundRef.current = null; }
    if (playingId === m.id) { setPlayingId(null); return; }
    let url = src;
    const istek = ++sesIstek.current;   // imza beklenirken başka sese dokunulursa eski istek yok sayılır
    if (onResolveFile) {
      setSesDurum((x) => ({ ...x, [m.id]: "yukleniyor" }));
      try { url = await onResolveFile(src); setSesDurum((x) => { const y = { ...x }; delete y[m.id]; return y; }); }
      catch { setSesDurum((x) => ({ ...x, [m.id]: "hata" })); return; }
      if (istek !== sesIstek.current) return;
    }
    try {
      const player = createAudioPlayer({ uri: url });
      player.addListener("playbackStatusUpdate", (st2) => { if (st2.didJustFinish) setPlayingId(null); });
      player.play();
      soundRef.current = player; setPlayingId(m.id);
    } catch { setPlayingId(null); }
  };

  const send = () => {
    const txt = input.trim();
    if (!txt) return;
    onSend(chat.id, txt, replyTo);
    setInput("");
    setReplyTo(null);
  };

  /* uzun basma eylem kartı: hızlı tepki + yanıtla / kopyala / sabitle */
  const MsgSheet = ({ m }) => {
    const isPinned = chat.pinned && chat.pinned.id === m.id;
    const mine = myReaction(m.reactions);
    const close = () => setMsgSheet(null);
    const Row = ({ icon, label, onPress, color }) => (
      <TouchableOpacity onPress={() => { close(); onPress(); }} style={st.sheetRow}>
        <Ionicons name={icon} size={19} color={color || C.turfText} />
        <Text style={{ fontSize: 15, fontWeight: "700", color: color || C.ink }}>{label}</Text>
      </TouchableOpacity>
    );
    return (
      <Modal visible transparent animationType="fade" onRequestClose={close}>
        <TouchableOpacity style={st.sheetBackdrop} activeOpacity={1} onPress={close}>
          <TouchableOpacity activeOpacity={1} style={st.sheet}>
            {onReact && (
              <View style={st.emojiRow}>
                {REACTION_EMOJIS.map((e) => (
                  <TouchableOpacity key={e} onPress={() => { close(); onReact(chat.id, m.id, e); }}
                    style={[st.emojiBtn, mine === e && { backgroundColor: C.pitchSoft, borderColor: C.pitch }]}>
                    <Text style={{ fontSize: 24 }}>{e}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <Row icon="arrow-undo-outline" label={t("Yanıtla")} onPress={() => setReplyTo(replyPreview(m))} />
            {!!m.text && !sesParse(m) && !konumParse(m) && <Row icon="copy-outline" label={t("Kopyala")} onPress={() => onCopy(m.text, t("Mesaj kopyalandı"))} />}
            {canPin && onPin && (
              <Row icon="pin-outline" label={isPinned ? t("Sabitlemeyi kaldır") : t("Sabitle")}
                onPress={() => onPin(chat.id, isPinned ? null : m)} />
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    );
  };

  /* balonun altındaki tepki çipleri */
  const Reactions = ({ m, mine }) => {
    const list = reactionList(m.reactions);
    if (!list.length) return null;
    const my = myReaction(m.reactions);
    return (
      <View style={[st.reactRow, mine ? { justifyContent: "flex-end" } : null]}>
        {list.map(([e, vs]) => (
          <TouchableOpacity key={e} disabled={!onReact} onPress={() => onReact(chat.id, m.id, e)}
            style={[st.reactChip, my === e && { backgroundColor: C.pitchSoft, borderColor: C.pitch }]}>
            <Text style={{ fontSize: 13 }}>{e}</Text>
            {vs.length > 1 && <Text style={{ fontSize: 11, fontWeight: "800", color: C.turfText }}>{vs.length}</Text>}
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  /* balon içindeki alıntı kutusu */
  const ReplyQuote = ({ r }) => (
    <View style={st.quote}>
      <Text style={{ fontSize: 11, fontWeight: "900", color: C.turfText }}>{r.name ? r.name.split(" ")[0] : t("Sen")}</Text>
      <Text style={{ fontSize: 12, color: C.faint }} numberOfLines={1}>{r.text}</Text>
    </View>
  );

  const PollCard = ({ m }) => {
    const poll = m.poll;
    const total = pollVoters(poll);
    const mine = new Set(Object.entries(poll.votes || {}).filter(([, vs]) => vs.some((v) => v.id === "me")).map(([id]) => id));
    return (
      <View style={st.pollCard}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="stats-chart" size={16} color={C.turfText} />
          <Text style={{ flex: 1, fontWeight: "900", fontSize: 14, color: C.ink }}>{poll.question}</Text>
        </View>
        <Text style={{ fontSize: 11, color: C.faint, marginTop: 2, marginBottom: 8 }}>
          {m.from === "me" ? "Sen" : m.name} · {poll.multiple ? "çoklu seçim" : "tek seçim"}{poll.closed ? " · kapandı" : ""}
        </Text>
        {poll.options.map((o) => {
          const vs = (poll.votes && poll.votes[o.id]) || [];
          const pct = total ? Math.round((vs.length / total) * 100) : 0;
          const sel = mine.has(o.id);
          return (
            <TouchableOpacity key={o.id} disabled={poll.closed} onPress={() => onVote && onVote(chat.id, poll.id, o.id, !sel)} style={st.pollOpt}>
              <View style={[st.pollBar, { width: `${Math.max(pct, 4)}%`, backgroundColor: sel ? C.pitch : C.pitchSoft }]} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10 }}>
                <Ionicons name={sel ? (poll.multiple ? "checkbox" : "radio-button-on") : (poll.multiple ? "square-outline" : "radio-button-off")} size={18} color={sel ? "#fff" : C.turfText} />
                <Text style={{ flex: 1, fontWeight: "800", fontSize: 13, color: sel ? "#fff" : C.ink }}>{o.text}</Text>
                <Text style={{ fontSize: 12, fontWeight: "900", color: sel ? "#fff" : C.turfText }}>{vs.length} · %{pct}</Text>
              </View>
              {vs.length > 0 && (
                <Text style={{ fontSize: 11, color: sel ? "rgba(255,255,255,0.85)" : C.faint, paddingHorizontal: 10, paddingBottom: 6, marginTop: -4 }} numberOfLines={1}>
                  {vs.slice(0, 3).map((v) => (v.id === "me" ? "Sen" : v.name.split(" ")[0])).join(", ")}{vs.length > 3 ? ` +${vs.length - 3}` : ""}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
          <Text style={{ fontSize: 11, color: C.faint }}>{total} kişi oy verdi</Text>
          {poll.createdBy === "me" && !poll.closed && onClosePoll && (
            <TouchableOpacity onPress={() => onClosePoll(chat.id, poll.id)}><Text style={{ fontSize: 11, fontWeight: "800", color: C.kit }}>{t("Anketi kapat")}</Text></TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderMsg = ({ item: m }) => {
    if (m.poll) return <View style={{ marginVertical: 6 }}><PollCard m={m} /></View>;
    if (m.image) {
      const mine = m.from === "me";
      return (
        <TouchableOpacity onLongPress={() => longPress(m)} activeOpacity={0.9} style={[st.imgWrap, mine ? { alignSelf: "flex-end" } : { alignSelf: "flex-start" }]}>
          {!mine && m.name && <Text style={st.imgName}>{m.name.split(" ")[0]}</Text>}
          <SohbetResmi src={m.image} cozumle={onResolveFile} style={st.img} />
          <Text style={[st.time, { alignSelf: "flex-end", marginTop: 4 }]}>{m.time}</Text>
          <Reactions m={m} mine={mine} />
        </TouchableOpacity>
      );
    }
    if (m.from === "sys" && extractIban(m.text)) {
      const ib = extractIban(m.text);
      return (
        <View style={st.ibanCard}>
          <Text style={{ fontSize: 12, color: C.faint }} selectable>{m.text.replace(/IBAN:\s*TR[0-9 ]+/i, "").replace(" ·  ·", " ·")}</Text>
          <Text style={{ fontSize: 15, fontWeight: "900", color: C.ink, marginTop: 6, letterSpacing: 0.5 }} selectable>{ib.display}</Text>
          <TouchableOpacity onPress={() => onCopy(ib.raw)} style={st.copyBtn}>
            <Ionicons name="copy-outline" size={15} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>{t("IBAN'ı kopyala")}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (m.from === "sys")
      return (
        <View style={{ alignItems: "center", marginVertical: 4 }}>
          <View style={st.sysPill}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#6B5E2E", textAlign: "center" }}>
              {m.text}
            </Text>
          </View>
        </View>
      );

    if (m.from === "approval") {
      const app = apps.find((a) => a.id === m.appId);
      const done = app?.status === "onaylandi";
      const invited = !!(app && app.invited);
      const offer = !!(app && app.fromWaitlist);
      return (
        <View style={{ alignItems: "flex-start", marginVertical: 4 }}>
          <View style={st.approvalCard}>
            <View style={[st.approvalHead, { backgroundColor: done ? C.turf : C.pitch }]}>
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 11, letterSpacing: 0.4 }}>
                {done ? "KADRODASIN 🎉" : offer ? "YER AÇILDI ⏳" : invited ? "KADROYA DAVET EDİLDİN 🎉" : "ORGANİZATÖR ONAYI GELDİ ✅"}
              </Text>
            </View>
            <View style={{ padding: 12 }}>
              <Text style={{ fontSize: 13, color: C.ink, lineHeight: 19 }}>
                {done
                  ? "Yerin kesinleşti ve grup sohbetine eklendin. Maçta görüşürüz!"
                  : offer ? `Yedek listesinden sıra sana geldi. ${app.offerExpiresAt ? app.offerExpiresAt + "'ye kadar" : "Süresi içinde"} onaylarsan yerin kesinleşir; yoksa sıradaki yedeğe geçer.`
                  : invited ? "Organizatör seni doğrudan kadroya davet etti. Kabul edersen yerin kesinleşir; istemiyorsan etkinlik sayfasından reddedebilirsin."
                  : "Organizatör seni kadroya almak istiyor. Son onayı sen veriyorsun çünkü bu bir söz: onaylayınca yerin kesinleşir, gelmezsen güvenilirliğin düşer. Emin değilsen önce konuş, sonra onayla."}
              </Text>
              {done ? (
                <TouchableOpacity
                  onPress={() => onGoChat("g-" + app.eventId)}
                  style={[st.approvalBtn, { backgroundColor: C.pitchSoft }]}
                >
                  <Text style={{ color: C.turfText, fontWeight: "900", fontSize: 13 }}>{t("Grup sohbetine git")}</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={() => onConfirmJoin(m.appId)}
                  style={[st.approvalBtn, { backgroundColor: C.pitch }]}
                >
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 13 }}>
                    {offer ? "Yerimi onayla" : invited ? "Daveti kabul et" : "Onayla ve kadroya katıl"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      );
    }

    const mine = m.from === "me";
    return (
      <View style={{ alignItems: mine ? "flex-end" : "flex-start", marginVertical: 3 }}>
        <TouchableOpacity
          onLongPress={() => longPress(m)} activeOpacity={0.85}
          style={[
            st.bubble,
            {
              backgroundColor: mine ? C.waMine : C.surface,
              borderTopRightRadius: mine ? 4 : 16,
              borderTopLeftRadius: mine ? 16 : 4,
            },
          ]}
        >
          {!mine && chat.type === "grup" && m.name && (
            <Text style={{ fontSize: 11, fontWeight: "900", color: senderColor(m.from) }}>
              {m.name}
            </Text>
          )}
          {m.replyTo && <ReplyQuote r={m.replyTo} />}
          {konumParse(m) ? (
            <TouchableOpacity onPress={() => konumAc(konumParse(m))} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4, minWidth: 170 }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.pitchSoft, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 20 }}>{"\u{1F4CD}"}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13.5, fontWeight: "900", color: C.ink }}>{t("Konum paylaşıldı")}</Text>
                <Text style={{ fontSize: 11.5, fontWeight: "800", color: C.turfText, marginTop: 2 }}>{"\u{1F9ED} "}{t("Haritada aç")}</Text>
              </View>
            </TouchableOpacity>
          ) : sesParse(m) && sesDurum[m.id] === "hata" ? (
            <DosyaHata onRetry={() => sesOynat(m, sesParse(m).src)} style={{ paddingVertical: 10, minWidth: 150 }} />
          ) : sesParse(m) ? (
            <TouchableOpacity testID="ses-oynat" onPress={() => sesOynat(m, sesParse(m).src)} disabled={sesDurum[m.id] === "yukleniyor"} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4, minWidth: 150 }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.pitch, alignItems: "center", justifyContent: "center", opacity: sesDurum[m.id] === "yukleniyor" ? 0.55 : 1 }}>
                <Ionicons name={sesDurum[m.id] === "yukleniyor" ? "hourglass-outline" : playingId === m.id ? "pause" : "play"} size={17} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ height: 3, backgroundColor: "rgba(0,0,0,0.12)", borderRadius: 2 }} />
                <Text style={{ fontSize: 11, color: C.faint, marginTop: 4 }}>{"\u{1F399}"} {t("Sesli mesaj")} · 0:{String(sesParse(m).sec).padStart(2, "0")}</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <Text style={{ fontSize: 14, color: C.ink }}>{m.text}</Text>
          )}
          <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 3, marginTop: 2 }}>
            <Text style={{ fontSize: 11, color: "#8CA096" }}>{m.time}</Text>
            {mine && <Ionicons name="checkmark-done" size={13} color="#4FB6E0" />}
          </View>
        </TouchableOpacity>
        <Reactions m={m} mine={mine} />
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 44 : 0}
    >
      <View style={st.header}>
        <IconButton icon={BACK_ICON} label={t("Geri")} onPress={onBack} size={24} bleed style={{ marginRight: 6 }} />
        <TouchableOpacity onPress={onInfo} style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
          {chat.type === "grup" ? (
            <View style={st.groupIcon}>
              <Ionicons name="people" size={17} color="#fff" />
            </View>
          ) : (
            <Avatar name={chat.title} size={36} />
          )}
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text numberOfLines={1} style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
              {chat.title}
            </Text>
            <Text style={{ color: C.mist, fontSize: 11 }}>
              {chat.type === "grup"
                ? `${chat.members ? chat.members.length + " üye" : chat.sub} · bilgi için dokun`
                : chat.sub || "profil için dokun"}
            </Text>
          </View>
        </TouchableOpacity>
        {chat.type === "grup" && onLineup && (chat.members || []).length >= 4 && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Takımları ayır")} onPress={onLineup} style={st.callBtn} hitSlop={4}>
            <Ionicons name="shuffle" size={20} color="#fff" />
          </TouchableOpacity>
        )}
        {ARAMA_AKTIF && chat.type === "birebir" && (
          <TouchableOpacity testID="sohbet-ara" accessibilityRole="button" accessibilityLabel={t("Sesli ara")}
            onPress={onCall}
            style={[st.callBtn, rules && !rules.canCall && { opacity: 0.35 }]}
          >
            <Ionicons name="call" size={20} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {chat.pinned && (
        <TouchableOpacity onPress={() => canPin && onPin && onPin(chat.id, null)} style={st.pinBar} activeOpacity={canPin ? 0.7 : 1}>
          <Ionicons name="pin" size={14} color={C.kit} />
          <Text style={{ flex: 1, fontSize: 12, color: C.ink }} numberOfLines={2}>{chat.pinned.text}</Text>
          {canPin && <Ionicons name="close" size={14} color={C.faint} />}
        </TouchableOpacity>
      )}
      <FlatList
        ref={listRef}
        data={chat.msgs}
        keyExtractor={(m) => m.id}
        renderItem={renderMsg}
        style={{ backgroundColor: C.waBg }}
        contentContainerStyle={{ padding: 10, paddingBottom: 16 }}
        ListHeaderComponent={chat.hasMore && onLoadOlder ? (
          <TouchableOpacity onPress={() => onLoadOlder(chat.id)} disabled={loadingOlder} style={st.olderBtn}>
            <Text style={{ fontSize: 12, fontWeight: "800", color: C.turfText }}>{loadingOlder ? "Yükleniyor…" : "Daha eski mesajları göster"}</Text>
          </TouchableOpacity>
        ) : null}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        onLayout={() => listRef.current?.scrollToEnd({ animated: false })}
      />

      {rules && !rules.canMessage ? (
        <View style={st.blockedBar}>
          <Ionicons name="lock-closed-outline" size={16} color={C.faint} />
          <Text style={st.blockedText}>{rules.messageReason}</Text>
          {ARAMA_AKTIF && rules.canCall && (
            <TouchableOpacity onPress={onCall} style={st.blockedCall}>
              <Ionicons name="call" size={14} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{t("Ara")}</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View>
          {replyTo && (
            <View style={st.replyBar}>
              <Ionicons name="arrow-undo" size={15} color={C.turfText} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, fontWeight: "900", color: C.turfText }}>{replyTo.name ? replyTo.name.split(" ")[0] : t("Sen")}</Text>
                <Text style={{ fontSize: 12, color: C.faint }} numberOfLines={1}>{replyTo.text}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Yanıtı kapat")} onPress={() => setReplyTo(null)} style={{ padding: 4 }}>
                <Ionicons name="close" size={17} color={C.faint} />
              </TouchableOpacity>
            </View>
          )}
        {rec ? (
          <View style={[st.inputBar, { backgroundColor: "#FEE2E2" }]}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#DC2626" }} />
            <Text style={{ flex: 1, fontSize: 14, fontWeight: "900", color: "#DC2626" }}>{t("Kaydediliyor")} · 0:{String(recSec).padStart(2, "0")}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Kaydı sil")} onPress={() => kayitBitir(false)} style={{ padding: 8 }}>
              <Ionicons name="trash-outline" size={22} color={C.faint} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Ses kaydını gönder")} onPress={() => kayitBitir(true)} style={st.sendBtn}>
              <Ionicons name="send" size={17} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : (
        <View style={st.inputBar}>
          {onSendVoice && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Sesli mesaj kaydet")} onPress={kayitBaslat} style={[st.pollBtn, { backgroundColor: C.kitSoft, marginRight: 0 }]}>
              <Ionicons name="mic-outline" size={20} color={C.kit} />
            </TouchableOpacity>
          )}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Konum gönder")} onPress={konumGonder} style={[st.pollBtn, { backgroundColor: C.pitchSoft, marginRight: 0 }]}>
            <Ionicons name="location-outline" size={20} color={C.turfText} />
          </TouchableOpacity>
          {chat.type === "grup" && onCreatePoll && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Anket oluştur")} onPress={() => setShowPoll(true)} style={st.pollBtn}>
              <Ionicons name="stats-chart-outline" size={20} color={C.turfText} />
            </TouchableOpacity>
          )}
          {onSendImage && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Fotoğraf gönder")} onPress={() => onSendImage(chat.id)} style={[st.pollBtn, { backgroundColor: C.chalk }]}>
              <Ionicons name="image-outline" size={20} color={C.turfText} />
            </TouchableOpacity>
          )}
          <TextInput
            value={input}
            onChangeText={setInput}
            maxLength={1000}
            placeholder={t("Mesaj yaz…")}
            placeholderTextColor={C.placeholder}
            style={st.input}
            onSubmitEditing={send}
            returnKeyType="send"
          />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Gönder")} onPress={send} style={st.sendBtn}>
            <Ionicons name="send" size={17} color="#fff" />
          </TouchableOpacity>
        </View>
        )}
        </View>
      )}
      {konumSec && (
        <Modal visible animationType="slide" onRequestClose={() => setKonumSec(null)}>
          <View style={{ flex: 1, backgroundColor: C.chalk }}>
            <View style={{ backgroundColor: C.turf, paddingTop: 56, paddingBottom: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 }}>
              <IconButton icon="close" label={t("Kapat")} onPress={() => setKonumSec(null)} bleed />
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17, flex: 1 }}>{t("Konum gönder")}</Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, margin: 12, marginBottom: 0, borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
              <Ionicons name="search" size={16} color={C.faint} />
              <TextInput value={adresQ} onChangeText={setAdresQ} placeholder={t("Adres ara…")} placeholderTextColor={C.placeholder}
                style={{ flex: 1, fontSize: 14, color: C.ink, paddingVertical: 9 }} returnKeyType="search" onSubmitEditing={adresAra} />
            </View>
            {!konumHaritaVar && (
              <View style={{ flex: 1, marginTop: 10, paddingHorizontal: 12, gap: 10 }} testID="konum-harita-yedek">
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.pitchSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 }}>
                  <Ionicons name="map-outline" size={18} color={C.turfText} />
                  <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "800", color: C.turfText }}>{t("Harita açılamadı — mevcut konumunu ya da aradığın adresi gönderebilirsin.")}</Text>
                  {haritaYapilandi && (
                    <TouchableOpacity accessibilityRole="button" onPress={() => { setKonumHaritaHazir(false); setKonumHaritaHata(false); }}>
                      <Text style={{ fontSize: 12.5, fontWeight: "900", color: C.turfText }}>{t("Tekrar dene")}</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {adresNokta && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 10 }}>
                    <Text style={{ fontSize: 16 }}>{"\u{1F4CD}"}</Text>
                    <Text style={{ flex: 1, fontSize: 13, fontWeight: "800", color: C.ink }} numberOfLines={2}>{adresNokta.q}</Text>
                  </View>
                )}
              </View>
            )}
            {konumHaritaVar && (
            <View style={{ flex: 1, marginTop: 10 }}>
              <MapView ref={konumMapRef} style={{ flex: 1 }}
                onMapReady={() => setKonumHaritaHazir(true)}
                initialRegion={{ latitude: konumSec.benim.lat, longitude: konumSec.benim.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
                showsUserLocation
                onPress={() => Keyboard.dismiss()}
                onRegionChangeComplete={(r) => setMerkez({ lat: r.latitude, lng: r.longitude })} />
              <View pointerEvents="none" style={{ position: "absolute", top: "50%", left: "50%", marginLeft: -16, marginTop: -30, alignItems: "center" }}>
                <Text style={{ fontSize: 32 }}>{"\u{1F4CD}"}</Text>
              </View>
              <TouchableOpacity onPress={() => konumMapRef.current && konumMapRef.current.animateToRegion({ latitude: konumSec.benim.lat, longitude: konumSec.benim.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 400)}
                accessibilityRole="button" accessibilityLabel={t("Konumuma git")} hitSlop={8}
                style={{ position: "absolute", right: 14, bottom: 14, width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 }}>
                <Ionicons name="locate" size={22} color={C.ink} />
              </TouchableOpacity>
            </View>
            )}
            <View style={{ padding: 14, paddingBottom: 30, gap: 9, backgroundColor: C.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
              <TouchableOpacity onPress={() => konumYolla(konumSec.benim.lat, konumSec.benim.lng)}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.turf, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13 }}>
                <Ionicons name="navigate" size={19} color="#fff" />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>{t("Mevcut konumu gönder")}</Text>
                  <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 11.5 }}>{konumSec.benim.acc ? konumSec.benim.acc + t("m'ye kadar doğru") : t("GPS konumun")}</Text>
                </View>
              </TouchableOpacity>
              {konumHaritaVar ? (
                <TouchableOpacity onPress={() => merkez && konumYolla(merkez.lat, merkez.lng)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.pitchSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13 }}>
                  <Text style={{ fontSize: 17 }}>{"\u{1F3AF}"}</Text>
                  <Text style={{ flex: 1, fontWeight: "900", fontSize: 14, color: C.turfText }}>{t("Haritadaki noktayı gönder")}</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity disabled={!adresNokta} onPress={() => adresNokta && konumYolla(adresNokta.lat, adresNokta.lng)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.pitchSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13, opacity: adresNokta ? 1 : 0.45 }}>
                  <Text style={{ fontSize: 17 }}>{"\u{1F50D}"}</Text>
                  <Text style={{ flex: 1, fontWeight: "900", fontSize: 14, color: C.turfText }}>{adresNokta ? t("Bulunan adresi gönder") : t("Önce yukarıdan adres ara")}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </Modal>
      )}
      {msgSheet && <MsgSheet m={msgSheet} />}
      <PollSheet visible={showPoll} onClose={() => setShowPoll(false)} onSend={(q, options, multiple) => { setShowPoll(false); onCreatePoll(chat.id, q, options, multiple); }} />
    </KeyboardAvoidingView>
  );
}

const mkSt = () => StyleSheet.create({
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 14, paddingBottom: 28 },
  emojiRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  emojiBtn: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.chalk, alignItems: "center", justifyContent: "center" },
  sheetRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderTopWidth: 1, borderTopColor: C.line },
  reactRow: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 3, maxWidth: "80%" },
  reactChip: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  quote: { borderLeftWidth: 3, borderLeftColor: C.pitch, backgroundColor: "rgba(0,0,0,0.05)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 5 },
  replyBar: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 12, paddingVertical: 7 },
  header: {
    backgroundColor: C.turf, flexDirection: "row", alignItems: "center",
    paddingHorizontal: 10, paddingVertical: 10,
  },
  groupIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center", justifyContent: "center",
  },
  sysPill: {
    backgroundColor: C.waNotice, borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 5, maxWidth: "85%",
  },
  approvalCard: {
    backgroundColor: C.surface, borderRadius: 16, overflow: "hidden",
    maxWidth: "88%", elevation: 1,
    shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 },
  },
  approvalHead: { paddingHorizontal: 12, paddingVertical: 8 },
  approvalBtn: { borderRadius: 12, alignItems: "center", paddingVertical: 9, marginTop: 10 },
  bubble: {
    borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7, maxWidth: "80%",
    elevation: 1,
    shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 },
  },
  inputBar: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line, padding: 10,
  },
  input: {
    flex: 1, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line,
    borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9,
    fontSize: 14, color: C.ink,
  },
  sendBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.pitch,
    alignItems: "center", justifyContent: "center",
  },
  ibanCard: { alignSelf: "center", backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.pitchSoft, padding: 12, marginVertical: 8, maxWidth: "88%" },
  copyBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: C.turf, borderRadius: 10, paddingVertical: 9, marginTop: 10 },
  pinBar: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.kitSoft, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  olderBtn: { alignSelf: "center", backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, marginBottom: 10 },
  imgWrap: { maxWidth: "75%", marginVertical: 4, backgroundColor: C.surface, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: C.line },
  imgName: { fontSize: 11, fontWeight: "800", color: C.turfText, marginLeft: 4, marginBottom: 2 },
  img: { width: 220, height: 165, borderRadius: 10 },
  pollBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.pitchSoft, alignItems: "center", justifyContent: "center", marginRight: 8 },
  pollCard: { backgroundColor: C.surface, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: C.line, maxWidth: "92%", alignSelf: "flex-start", minWidth: "80%" },
  pollOpt: { borderRadius: 12, overflow: "hidden", backgroundColor: C.chalk, marginBottom: 6 },
  pollBar: { position: "absolute", left: 0, top: 0, bottom: 0 },
  callBtn: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center", justifyContent: "center", marginLeft: 6,
  },
  blockedBar: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  blockedText: { flex: 1, fontSize: 13, color: C.faint, fontWeight: "600" },
  blockedCall: {
    flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.pitch,
    borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8,
  },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
