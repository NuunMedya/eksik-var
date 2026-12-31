import React, { useState } from "react";
import {
  View, Text, TouchableOpacity, TextInput, Modal,
  KeyboardAvoidingView, Platform, StyleSheet, ActivityIndicator, ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "./../theme";
import { openPositions, positionSlots, POLL_TEMPLATES, hizliKatilim, formatLabel, costModeLabel } from "../data";
import { basvuruOzeti, orgIlkAd, hazirCumleler, gonderimSonucu, NOT_SINIRI } from "../basvuru";

function SheetShell({ visible, onClose, children }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={st.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={st.sheet}>{children}</View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ---------- Başvuru ----------
   Yukarıdan aşağıya: başlık + 44 pt kapat → maç özeti şeridi → mevki (seçili chipOn + ✓) → hazır cümle (tek seçim)
   → not + sayaç → bilgi satırı → ana düğme. onSend "ok" | "ag" | "dolu" | "hata" döndürebilir (bkz. src/basvuru.js):
   hata/dolu durumunda sayfa açık kalır, not ve mevki korunur. */
export function ApplySheet({ visible, ev, onClose, onSend, onYedek = null, myPositions = [], mode = "basvuru", me = null }) {
  const [note, setNote] = useState("");
  const [position, setPosition] = useState(null);
  const [sending, setSending] = useState(false);   // çift dokunuş engeli + dönen gösterge
  const [hataMetni, setHataMetni] = useState(null);
  const [dolu, setDolu] = useState(false);
  const evId = ev && ev.id;
  React.useEffect(() => { setHataMetni(null); setDolu(false); }, [evId, visible]);
  if (!ev) return null;
  const yedek = mode === "yedek";
  const rakip = ev.kind === "rakip";
  const slots = yedek ? positionSlots(ev) : openPositions(ev);
  const hasChoice = !rakip && slots.length > 0 && !(slots.length === 1 && slots[0].id === "farketmez");
  const chosen = position || (slots.find((s) => myPositions.includes(s.id)) || slots[0] || {}).id || null;
  // Hızlı katılım: ilan açık + oyuncu %85+ + seçilen mevkide yer → onay beklemeden kadroya girer (sunucu aynı kuralı uygular)
  const hizliAcik = !yedek && !rakip && !!ev.hizli;
  const hizli = hizliAcik && hizliKatilim(ev, me, hasChoice ? chosen : null);
  const ozet = basvuruOzeti(ev, { formatLabel, costModeLabel });
  const ad = orgIlkAd(ev);
  const cumleler = hazirCumleler(chosen);
  const bilgi = yedek ? t("Yer açılınca sıradaki yedeğe 2 saatlik onay teklifi gider; onaylarsan yerin kesinleşir.")
    : rakip ? t("{p0} teklifini görür; kabul ederse sohbet açılır.", { p0: ad })
    : hizli ? t("Hızlı katılım açık — güvenilirliğin yeterli, yerin hemen kesinleşir ve grup sohbetine eklenirsin.")
    : hizliAcik ? t("Hızlı katılım %85+ güvenilirlik ve 5 maç ister; {p0} başvurunu onaylayınca yerin kesinleşir.", { p0: ad })
    : t("{p0} başvurunu görür; onaylarsa bildirim gelir ve sohbet açılır.", { p0: ad });
  const gonder = async () => {
    if (sending) return;
    setSending(true); setHataMetni(null); setDolu(false);
    let r;
    try {
      r = await onSend(note.trim() || (rakip ? "Rakip olmak isteriz, detayları konuşalım." : "Merhaba, ben varım! Detayları konuşabilir miyiz?"), hasChoice ? chosen : null);
    } catch (e) { r = "hata"; }
    finally { setSending(false); }
    const s = gonderimSonucu(r);
    if (s.temizle) { setNote(""); setPosition(null); return; }
    if (s.hata) setHataMetni(t(s.hata));
    if (s.dolu) setDolu(true);
  };
  const baslik = yedek ? t("Yedek listesine gir") : rakip ? t("Rakip teklifi gönder") : t("Bu maça başvur");
  const dugme = sending ? t("Gönderiliyor…") : yedek ? t("Yedek ol") : rakip ? t("Teklif gönder") : hizli ? t("Katıl · yerim kesin") : t("Başvuruyu gönder");
  return (
    <SheetShell visible={visible} onClose={onClose}>
      <View style={st.tutamac} />
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>
      <View style={st.headRow}>
        <Text style={[st.title, { flex: 1, fontSize: 20 }]} accessibilityRole="header">{baslik}</Text>
        <TouchableOpacity testID="basvuru-kapat" accessibilityRole="button" accessibilityLabel={t("Kapat")} onPress={onClose}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={st.kapat}>
          <Ionicons name="close" size={22} color={C.faint} />
        </TouchableOpacity>
      </View>

      {ozet && (
        <View testID="basvuru-ozet" style={st.ozet} accessible accessibilityLabel={`${ozet.saat} ${ozet.gun}, ${ozet.yer}, ${ozet.detay}${ozet.eksik ? `, ${ozet.eksik} ${t("eksik")}` : ""}`}>
          <View style={[st.ozetSaat, ozet.yaklasan && { backgroundColor: C.pitch }]}>
            <Text style={st.ozetSaatText}>{ozet.saat}</Text>
            {!!ozet.gun && <Text style={[st.ozetGun, ozet.yaklasan && { color: "#fff" }]} numberOfLines={1}>{t(ozet.gun)}</Text>}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.ozetYer} numberOfLines={2}>{ozet.yer}</Text>
            <Text style={st.ozetDetay} numberOfLines={1}>{ozet.detay}</Text>
            {ozet.eksik > 0 && !yedek && (
              <View style={st.eksikRozet}><Text style={st.eksikText}>{ozet.eksik} {t("eksik")}</Text></View>
            )}
          </View>
        </View>
      )}

      {hasChoice && (
        <View style={{ marginTop: 16 }}>
          <Text style={st.label}>{yedek ? t("HANGİ MEVKİ İÇİN BEKLEYECEKSİN?") : t("HANGİ MEVKİYE GELİYORSUN?")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {slots.map((sl) => {
              const on = chosen === sl.id;
              return (
                <TouchableOpacity key={sl.id} testID={`basvuru-mevki-${sl.id}`} onPress={() => setPosition(sl.id)}
                  accessibilityRole="radio" accessibilityState={{ selected: on, checked: on }}
                  style={[st.mevkiChip, on && { backgroundColor: C.chipOn, borderColor: C.chipOn }]}>
                  {on && <Ionicons name="checkmark" size={15} color={C.chipOnText} />}
                  <Text style={{ fontSize: 14, fontWeight: "800", color: on ? C.chipOnText : C.ink }}>{sl.icon} {t(sl.label)}</Text>
                  <View style={[st.yerRozet, on && { backgroundColor: C.isDark ? "rgba(15,22,32,0.18)" : "rgba(255,255,255,0.16)" }]}>
                    <Text style={{ fontSize: 11.5, fontWeight: "800", color: on ? C.chipOnText : C.faint }}>
                      {yedek ? `${sl.filled}/${sl.quota}` : `${sl.quota - sl.filled} ${t("yer")}`}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {!yedek && !rakip && (
        <View style={{ marginTop: 16 }}>
          <Text style={st.label}>{t("HAZIR CÜMLE")}</Text>
          <View style={{ gap: 8, alignItems: "flex-start" }}>
            {cumleler.map((tx, i) => {
              const on = note === tx;
              return (
                <TouchableOpacity key={tx} testID={`basvuru-cumle-${i}`} onPress={() => setNote(on ? "" : tx)}
                  accessibilityRole="radio" accessibilityState={{ selected: on, checked: on }}
                  style={[st.cumleChip, on && { backgroundColor: C.kitSoft, borderColor: C.kit }]}>
                  {on && <Ionicons name="checkmark" size={15} color={C.ink} />}
                  <Text style={{ fontSize: 13.5, fontWeight: "700", color: C.ink, flexShrink: 1 }}>{t(tx)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {!yedek && (
        <View style={{ marginTop: 14 }}>
          <TextInput
            testID="basvuru-not"
            value={note}
            onChangeText={setNote}
            maxLength={NOT_SINIRI}
            multiline
            placeholder={rakip ? t("Örn: 7 kişiyiz, saha sizde olur, ücrete varız") : t("Örn: Kaleci lazımsa ben varım, 21:00'e yetişirim")}
            placeholderTextColor={C.placeholder}
            style={[st.textarea, { marginTop: 0, paddingBottom: 26 }]}
          />
          <Text style={st.sayac} testID="basvuru-sayac">{note.length}/{NOT_SINIRI}</Text>
        </View>
      )}

      <View style={st.bilgiSatir}>
        <Ionicons name={hizli ? "flash-outline" : "information-circle-outline"} size={16} color={C.faint} style={{ marginTop: 1 }} />
        <Text testID="basvuru-alt-metin" style={[st.bilgiText, hizli && { color: C.ink, fontWeight: "700" }]}>{bilgi}</Text>
      </View>

      {!!hataMetni && (
        <View testID="basvuru-hata" accessibilityLiveRegion="polite" style={st.hataKutu}>
          <Ionicons name={dolu ? "people-outline" : "cloud-offline-outline"} size={16} color={C.danger} />
          <Text style={st.hataText}>{hataMetni}</Text>
        </View>
      )}
      </ScrollView>

      {dolu && onYedek ? (
        <TouchableOpacity testID="basvuru-yedek" accessibilityRole="button" style={[st.cta, st.ctaIkincil]} onPress={() => onYedek(ev)}>
          <Ionicons name="hourglass-outline" size={16} color={C.ink} />
          <Text style={[st.ctaText, { color: C.ink }]}>{t("Kadro doldu — yedek listesine gir")}</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          testID="basvuru-gonder"
          accessibilityRole="button"
          accessibilityLabel={dugme}
          accessibilityState={{ busy: sending, disabled: sending }}
          disabled={sending}
          style={[st.cta, sending && { opacity: 0.85 }]}
          onPress={gonder}
        >
          {sending ? <ActivityIndicator size="small" color="#fff" />
            : <Ionicons name={yedek ? "hourglass-outline" : hizli ? "flash" : "send"} size={15} color="#fff" />}
          <Text style={st.ctaText}>{dugme}</Text>
        </TouchableOpacity>
      )}
    </SheetShell>
  );
}

/* ---------- Puanlama ---------- */
export function RateSheet({ visible, onClose, onSubmit }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  return (
    <SheetShell visible={visible} onClose={onClose}>
      <View style={st.headRow}>
        <Text style={st.title}>{t("Zeynep Arslan'ı puanla")}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Kapat")} onPress={onClose}>
          <Ionicons name="close" size={20} color={C.faint} />
        </TouchableOpacity>
      </View>
      <Text style={st.sub}>{t("Cuma Halı Saha · organizatör")}</Text>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 8, marginVertical: 16 }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("{n} yıldız", { n: i })} key={i} onPress={() => setStars(i)}>
            <Ionicons
              name={i <= stars ? "star" : "star-outline"}
              size={34}
              color={i <= stars ? C.star : "#C9C4B8"}
            />
          </TouchableOpacity>
        ))}
      </View>
      <TextInput
        value={comment}
        onChangeText={setComment}
        maxLength={200}
        multiline
        placeholder={t("İsteğe bağlı yorum: organizasyon, saha, dakiklik…")}
        placeholderTextColor={C.placeholder}
        style={[st.textarea, { minHeight: 60 }]}
      />
      <TouchableOpacity
        disabled={stars === 0}
        style={[st.cta, { opacity: stars > 0 ? 1 : 0.45 }]}
        onPress={() => {
          onSubmit(stars, comment);
          setStars(0);
          setComment("");
        }}
      >
        <Text style={st.ctaText}>{t("Puanı gönder")}</Text>
      </TouchableOpacity>
    </SheetShell>
  );
}

const mkSt = () => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(11,26,20,0.55)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 34, maxHeight: "92%",
  },
  headRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { fontSize: 11, fontWeight: "900", letterSpacing: 0.6, color: C.turfText, marginBottom: 8 },
  posChip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  title: { fontSize: 17, fontWeight: "900", color: C.ink },
  sub: { fontSize: 13, color: C.faint, marginTop: 3 },
  textarea: {
    borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12,
    fontSize: 14, color: C.ink, minHeight: 80, textAlignVertical: "top", marginTop: 12,
  },
  cta: {
    backgroundColor: C.pitch, borderRadius: 12, marginTop: 12,
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 13,
  },
  ctaText: { color: "#fff", fontWeight: "900", fontSize: 14 },
  tutamac: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, marginTop: -8, marginBottom: 10 },
  kapat: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.chalk, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  ozet: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: C.pitchSoft, borderRadius: 12, padding: 10, marginTop: 12 },
  ozetSaat: { width: 64, minHeight: 58, borderRadius: 10, backgroundColor: C.saatZemin, alignItems: "center", justifyContent: "center", paddingVertical: 6 },
  ozetSaatText: { fontSize: 18, fontWeight: "900", color: "#fff", letterSpacing: -0.6 },
  ozetGun: { fontSize: 10.5, fontWeight: "800", color: C.saatEtiket, marginTop: 1 },
  ozetYer: { fontSize: 14.5, fontWeight: "800", color: C.ink },
  ozetDetay: { fontSize: 12.5, color: C.faint, marginTop: 2 },
  eksikRozet: { alignSelf: "flex-start", backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 6 },
  eksikText: { fontSize: 11.5, fontWeight: "900", color: C.pitch },
  mevkiChip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: 999, paddingLeft: 12, paddingRight: 6, paddingVertical: 6, minHeight: 40 },
  yerRozet: { backgroundColor: C.chalk, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  cumleChip: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, maxWidth: "100%" },
  sayac: { position: "absolute", right: 12, bottom: 8, fontSize: 11, color: C.faint },
  bilgiSatir: { flexDirection: "row", gap: 6, alignItems: "flex-start", marginTop: 10 },
  bilgiText: { flex: 1, fontSize: 12.5, color: C.faint, lineHeight: 17 },
  hataKutu: { flexDirection: "row", gap: 6, alignItems: "center", marginTop: 10 },
  hataText: { flex: 1, fontSize: 12.5, fontWeight: "700", color: C.danger },
  ctaIkincil: { backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.line },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: C.ink, marginTop: 4 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });

/* ---------- Anket oluştur ---------- */
export function OfferSheet({ visible, kisi, onClose, onSend, myEvents = [] }) {
  const [metin, setMetin] = React.useState("");
  const [secili, setSecili] = React.useState(null);
  React.useEffect(() => { if (visible) { setMetin(""); setSecili(null); } }, [visible]);
  if (!visible) return null;
  const ad = ((kisi && kisi.name) || "").split(" ")[0];
  const sablon = t("Merhaba {p0}! Kadromuzda eksik var, seni maçımızda görmek isteriz — detayları konuşalım mı?", { p0: ad });
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={{ backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 34 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <Text style={{ fontSize: 22 }}>{"\u{1F48C}"}</Text>
            <Text style={{ flex: 1, fontSize: 17, fontWeight: "900", color: C.ink }}>{t("{p0} için davet", { p0: ad })}</Text>
          </View>
          <Text style={{ fontSize: 12.5, color: C.faint, marginBottom: 10 }}>{t("Maç, yer, ücret gibi detayları kendi cümlelerinle yaz — boş bırakırsan nazik bir davet bizden gider.")}</Text>
          {myEvents.length > 0 && (
            <View style={{ marginBottom: 10 }}>
              <Text style={{ fontSize: 11, fontWeight: "900", letterSpacing: 0.6, color: C.faint, marginBottom: 6 }}>{"\u{1F4CB} "}{t("BİR İLANINA DAVET ET (İSTEĞE BAĞLI)")}</Text>
              {myEvents.slice(0, 4).map((ev) => {
                const sec = secili && secili.id === ev.id;
                return (
                  <TouchableOpacity key={ev.id} onPress={() => setSecili(sec ? null : ev)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: sec ? C.turf : C.line, backgroundColor: sec ? C.pitchSoft : C.chalk, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9, marginBottom: 6 }}>
                    <Text style={{ fontSize: 14 }}>{sec ? "\u2705" : "\u{1F4CB}"}</Text>
                    <Text style={{ flex: 1, fontSize: 13, fontWeight: "800", color: C.ink }} numberOfLines={1}>{ev.title} · {ev.date} {ev.time}</Text>
                    {ev.missing > 0 && <Text style={{ fontSize: 11.5, fontWeight: "900", color: C.kit }}>{ev.missing} {t("eksik")}</Text>}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
          <TextInput value={metin} onChangeText={setMetin} multiline placeholder={sablon}
            placeholderTextColor={C.placeholder} maxLength={300}
            style={{ minHeight: 120, textAlignVertical: "top", backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, fontSize: 14.5, color: C.ink, lineHeight: 21 }} />
          <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
            <TouchableOpacity onPress={onClose} style={{ flex: 1, backgroundColor: C.chalk, borderRadius: 14, paddingVertical: 13, alignItems: "center" }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: C.faint }}>{t("Vazgeç")}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onSend((metin || "").trim() || sablon, secili)} style={{ flex: 1.4, backgroundColor: C.kit, borderRadius: 14, paddingVertical: 13, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 6 }}>
              <Text style={{ fontSize: 14 }}>{"\u{1F48C}"}</Text>
              <Text style={{ fontSize: 14, fontWeight: "900", color: "#fff" }}>{t("Daveti gönder")}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function PollSheet({ visible, onClose, onSend }) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const apply = (tp) => { setQ(t(tp.q)); setOpts(tp.options.map((o) => t(o))); setMultiple(!!tp.multiple); };
  const setOpt = (i, v) => setOpts((o) => o.map((x, k) => (k === i ? v : x)));
  const clean = opts.map((o) => o.trim()).filter(Boolean);
  const valid = q.trim().length > 0 && clean.length >= 2;
  const reset = () => { setQ(""); setOpts(["", ""]); setMultiple(false); };
  return (
    <SheetShell visible={visible} onClose={() => { reset(); onClose(); }}>
      <View style={st.headRow}>
        <Text style={st.title}>{t("Anket oluştur")}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Kapat")} onPress={() => { reset(); onClose(); }}><Ionicons name="close" size={20} color={C.faint} /></TouchableOpacity>
      </View>
      <Text style={[st.label, { marginTop: 10 }]}>{t("HAZIR ŞABLON")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {POLL_TEMPLATES.map((tp) => (
          <TouchableOpacity key={tp.label} onPress={() => apply(tp)} style={st.posChip}>
            <Text style={{ fontSize: 12, fontWeight: "800", color: C.ink }}>{t(tp.label)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={[st.label, { marginTop: 14 }]}>{t("SORU")}</Text>
      <TextInput value={q} onChangeText={setQ} maxLength={200} placeholder={t("Örn: Bu hafta hangi gün?")} placeholderTextColor={C.placeholder} style={st.input} />
      <Text style={[st.label, { marginTop: 12 }]}>{t("SEÇENEKLER")}</Text>
      {opts.map((o, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <TextInput value={o} onChangeText={(v) => setOpt(i, v)} maxLength={40} placeholder={`Seçenek ${i + 1}`} placeholderTextColor={C.placeholder} style={[st.input, { flex: 1, marginTop: 0 }]} />
          {opts.length > 2 && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Seçeneği sil")} onPress={() => setOpts((x) => x.filter((_, k) => k !== i))}><Ionicons name="remove-circle-outline" size={22} color={C.faint} /></TouchableOpacity>
          )}
        </View>
      ))}
      {opts.length < 5 && (
        <TouchableOpacity onPress={() => setOpts((x) => [...x, ""])} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <Ionicons name="add-circle-outline" size={18} color={C.pitch} />
          <Text style={{ fontSize: 13, fontWeight: "800", color: C.pitch }}>{t("Seçenek ekle")}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity onPress={() => setMultiple((m) => !m)} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 }}>
        <Ionicons name={multiple ? "checkbox" : "square-outline"} size={22} color={multiple ? C.pitch : C.faint} />
        <Text style={{ fontSize: 13, color: C.ink }}>{t("Birden fazla seçenek işaretlenebilsin")}</Text>
      </TouchableOpacity>
      <TouchableOpacity disabled={!valid} onPress={() => { onSend(q.trim(), clean, multiple); reset(); }} style={[st.cta, !valid && { opacity: 0.45 }]}>
        <Text style={st.ctaText}>{t("Anketi gönder")}</Text>
      </TouchableOpacity>
    </SheetShell>
  );
}
