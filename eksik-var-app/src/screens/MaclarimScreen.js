import React, { useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BACK_ICON, IconButton } from "../components";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { saatBlogu, macBaslangic } from "../zaman";
import { FILTRELER, maclarimBolumleri } from "../maclarim";

/* Maçlarım — eylem kutusu: cevabını bekleyen davet/teklifler, başvurularım, yaklaşan ve geçmiş maçlar.
   Satırda saat bloğu + durum çipi + bir sonraki adım (journey.js); davete maçı açmadan cevap verilir. */

const tonRenk = (tone) => ({
  kit: { bg: C.kitSoft, fg: C.kitInk },
  warn: { bg: C.warnSoft, fg: C.warn },
  danger: { bg: C.dangerSoft, fg: C.dangerInk },
  pitch: { bg: C.pitchSoft, fg: C.pitchInk },
  faint: { bg: C.chalk, fg: C.faint },
}[tone] || { bg: C.chalk, fg: C.faint });

// 56 pt blokta "1 sa 3 dk sonra" sığmaz: yaklaşan maçta üstte gün, altta kısa kalan süre
function miniBlok(ev, now = new Date()) {
  const b = saatBlogu(ev, now);
  const bas = macBaslangic(ev);
  if (b.yaklasan && bas) {
    const dk = Math.max(1, Math.round((bas - now) / 60000));
    return { ...b, ust: b.alt, alt: dk < 60 ? `${dk} dk kaldı` : `${Math.floor(dk / 60)} sa kaldı` };
  }
  return b;
}

function MiniSaat({ ev }) {
  const b = miniBlok(ev);
  return (
    <View style={[st.saatBlok, b.yaklasan && { backgroundColor: C.pitch }]} testID={b.yaklasan ? "maclarim-saat-yaklasan" : "maclarim-saat"}>
      {!!b.ust && <Text style={[st.saatUst, b.yaklasan && { color: "#fff" }]} numberOfLines={1}>{t(b.ust).toLocaleUpperCase("tr")}</Text>}
      <Text style={st.saat} numberOfLines={1} adjustsFontSizeToFit>{b.saat}</Text>
      {!!b.alt && <Text style={[st.saatAlt, b.yaklasan && { color: "rgba(255,255,255,0.85)" }]} numberOfLines={1}>{t(b.alt)}</Text>}
    </View>
  );
}

function Satir({ s, onOpen, onAccept, onDecline, mesgul }) {
  const { ev, chip, next, actions } = s;
  const renk = chip ? tonRenk(chip.tone) : null;
  const alt = s.alt || [ev.venue ? String(ev.venue).split(",")[0] : null, ev.mine ? t("organizatörsün") : ev.joined ? t("kadrodasın") : null].filter(Boolean).join(" · ");
  const isMesgul = mesgul === (s.app && s.app.id);
  return (
    <TouchableOpacity onPress={() => onOpen(ev.id)} activeOpacity={0.85} testID={`maclarim-satir-${s.bolum}`}
      accessibilityRole="button" accessibilityLabel={`${ev.title}${chip ? ", " + chip.text : ""}`}
      style={[st.satir, s.bolum === "bekliyor" && st.satirBekliyor]}>
      <MiniSaat ev={ev} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
          <Text style={st.baslik} numberOfLines={1}>{ev.title}</Text>
          {chip && (
            <View style={[st.cip, { backgroundColor: renk.bg }]} testID="maclarim-cip">
              <Text style={[st.cipText, { color: renk.fg }]}>{t(chip.text)}</Text>
            </View>
          )}
        </View>
        {!!alt && <Text style={st.alt} numberOfLines={1}>{alt}</Text>}
        {next && <Text style={[st.next, { color: tonRenk(next.tone).fg }]} numberOfLines={2}>{t(next.text)}</Text>}
        {actions && (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 9 }}>
            <TouchableOpacity onPress={() => onAccept(s.app.id)} disabled={!!mesgul} testID="maclarim-kabul"
              accessibilityRole="button" accessibilityState={{ busy: isMesgul, disabled: !!mesgul }}
              style={[st.btn, st.btnAna, mesgul && !isMesgul && { opacity: 0.6 }]}>
              {isMesgul ? <ActivityIndicator size="small" color={C.isDark ? C.chalk : "#fff"} /> : <Text style={st.btnAnaText}>{t(actions.accept)}</Text>}
            </TouchableOpacity>
            {actions.decline && (
              <TouchableOpacity onPress={() => onDecline(s.app.id)} disabled={!!mesgul} testID="maclarim-ret"
                accessibilityRole="button" style={[st.btn, st.btnIkinci, mesgul && { opacity: 0.6 }]}>
                <Text style={st.btnIkinciText}>{t(actions.decline)}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

function Bolum({ baslik, sayi, children, testID }) {
  return (
    <View style={{ marginBottom: 6 }} testID={testID}>
      <View style={st.bolumSatir}>
        <Text style={st.bolum}>{t(baslik)}</Text>
        <Text style={st.bolumSayi}>{sayi}</Text>
      </View>
      {children}
    </View>
  );
}

export default function MaclarimScreen({ events = [], apps = [], ratedIds = [], onOpen = () => {}, onBack,
  onAcceptInvite = () => {}, onDeclineInvite = () => {}, onBrowse = () => {}, onCreate = () => {}, offline = false, onRefresh = null }) {
  const [filtre, setFiltre] = useState("hepsi");
  const [mesgul, setMesgul] = useState(null);
  const b = maclarimBolumleri(events, apps, { filtre, ratedIds });
  const bos = !b.bekliyor.length && !b.basvuru.length && !b.yaklasan.length && !b.gecmis.length;
  const sar = (fn) => async (appId) => {
    if (mesgul) return;
    setMesgul(appId);
    try { await fn(appId); } finally { setMesgul(null); }
  };
  const ortak = { onOpen, onAccept: sar(onAcceptInvite), onDecline: sar(onDeclineInvite), mesgul };
  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }}>
      <View style={st.header}>
        <IconButton icon={BACK_ICON} label={t("Geri")} onPress={onBack} size={22} bleed style={{ marginRight: 4 }} />
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17, flex: 1 }}>🗓 {t("Maçlarım")}</Text>
        {b.bekleyenSayi > 0 && (
          <View style={st.rozet} testID="maclarim-rozet" accessibilityLabel={`${b.bekleyenSayi} cevap bekliyor`}>
            <Text style={st.rozetText}>{b.bekleyenSayi} {t("cevap bekliyor")}</Text>
          </View>
        )}
      </View>
      {offline && (
        <View style={st.offline} testID="maclarim-offline">
          <Ionicons name="cloud-offline-outline" size={14} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{t("Bağlantı yok — son veriler gösteriliyor")}</Text>
          {onRefresh && (
            <TouchableOpacity onPress={onRefresh} hitSlop={8}><Text style={{ color: "#fff", fontSize: 12, fontWeight: "900", textDecorationLine: "underline" }}>{t("Yenile")}</Text></TouchableOpacity>
          )}
        </View>
      )}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={st.filtreler} accessibilityRole="tablist">
          {FILTRELER.map((f) => {
            const on = filtre === f.id;
            return (
              <TouchableOpacity key={f.id} onPress={() => setFiltre(f.id)} testID={`maclarim-filtre-${f.id}`}
                accessibilityRole="tab" accessibilityState={{ selected: on }}
                style={[st.filtre, on && { backgroundColor: C.chipOn, borderColor: C.chipOn }]}>
                <Text style={[st.filtreText, on && { color: C.chipOnText }]}>{t(f.label)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {bos && (
          <View style={st.bos} testID="maclarim-bos">
            <Text style={{ fontSize: 28 }}>⚽</Text>
            <Text style={{ fontWeight: "800", color: C.ink, fontSize: 15, marginTop: 6, textAlign: "center" }}>
              {filtre === "organizator" ? t("Henüz kurduğun maç yok") : filtre === "oyuncu" ? t("Henüz oynadığın maç yok") : t("Henüz maçın yok")}
            </Text>
            <Text style={{ color: C.faint, fontSize: 13, marginTop: 4, textAlign: "center" }}>{t("Yakınındaki bir maça katıl ya da kendi maçını kur.")}</Text>
            <TouchableOpacity onPress={onBrowse} style={st.bosAna} testID="maclarim-bos-bak" accessibilityRole="button">
              <Ionicons name="search" size={17} color={C.chipOnText} />
              <Text style={{ color: C.chipOnText, fontWeight: "900", fontSize: 14 }}>{t("Yakınındaki maçlara bak")}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onCreate} style={st.bosIkinci} testID="maclarim-bos-kur" accessibilityRole="button">
              <Ionicons name="add" size={17} color={C.ink} />
              <Text style={{ color: C.ink, fontWeight: "800", fontSize: 14 }}>{t("Maç kur")}</Text>
            </TouchableOpacity>
          </View>
        )}

        {b.bekliyor.length > 0 && (
          <Bolum baslik="CEVABINI BEKLİYOR" sayi={b.bekliyor.length} testID="maclarim-bolum-bekliyor">
            {b.bekliyor.map((s) => <Satir key={s.ev.id} s={s} {...ortak} />)}
          </Bolum>
        )}
        {b.basvuru.length > 0 && (
          <Bolum baslik="BAŞVURULARIM" sayi={b.basvuru.length} testID="maclarim-bolum-basvuru">
            {b.basvuru.map((s) => <Satir key={s.ev.id} s={s} {...ortak} />)}
          </Bolum>
        )}
        {b.yaklasan.length > 0 && (
          <Bolum baslik="YAKLAŞAN" sayi={b.yaklasan.length} testID="maclarim-bolum-yaklasan">
            {b.yaklasan.map((s) => <Satir key={s.ev.id} s={s} {...ortak} />)}
          </Bolum>
        )}
        {b.gecmis.length > 0 && (
          <Bolum baslik="GEÇMİŞ" sayi={b.gecmis.length} testID="maclarim-bolum-gecmis">
            {b.gecmis.map((s) => <Satir key={s.ev.id} s={s} {...ortak} />)}
          </Bolum>
        )}
      </ScrollView>
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.pitchDark, paddingTop: 58, paddingBottom: 14, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  rozet: { backgroundColor: C.kit, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  rozetText: { color: C.isDark ? C.chalk : "#fff", fontSize: 12, fontWeight: "900" },
  offline: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: C.kit, paddingVertical: 6 },
  filtreler: { flexDirection: "row", gap: 8, marginBottom: 16, flexWrap: "wrap" },
  filtre: { borderRadius: 999, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.surface, paddingHorizontal: 14, paddingVertical: 7 },
  filtreText: { fontSize: 13, fontWeight: "800", color: C.faint },
  bolumSatir: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  bolum: { fontSize: 11.5, fontWeight: "900", letterSpacing: 0.8, color: C.turfText },
  bolumSayi: { fontSize: 12, fontWeight: "800", color: C.faint },
  satir: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 11, marginBottom: 10 },
  satirBekliyor: { borderLeftWidth: 4, borderLeftColor: C.kit },
  saatBlok: { width: 56, height: 56, borderRadius: 12, backgroundColor: C.saatZemin, alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  saatUst: { fontSize: 9, fontWeight: "800", color: C.saatEtiket },
  saat: { fontSize: 17, fontWeight: "900", color: "#fff", letterSpacing: -0.6 },
  saatAlt: { fontSize: 9, fontWeight: "700", color: C.mist },
  baslik: { flex: 1, fontSize: 14.5, fontWeight: "800", color: C.ink },
  cip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  cipText: { fontSize: 11.5, fontWeight: "800" },
  alt: { fontSize: 12, color: C.faint, marginTop: 2 },
  next: { fontSize: 12, fontWeight: "800", marginTop: 4 },
  btn: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 16, minHeight: 36, minWidth: 72, alignItems: "center", justifyContent: "center" },
  btnAna: { backgroundColor: C.pitchInk },
  btnAnaText: { color: C.isDark ? C.chalk : "#fff", fontWeight: "900", fontSize: 13.5 },
  btnIkinci: { backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line },
  btnIkinciText: { color: C.faint, fontWeight: "800", fontSize: 13.5 },
  bos: { borderWidth: 1.5, borderStyle: "dashed", borderColor: C.line, borderRadius: 18, padding: 24, alignItems: "center", marginTop: 8 },
  bosAna: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.chipOn, borderRadius: 14, paddingVertical: 13, marginTop: 14, alignSelf: "stretch" },
  bosIkinci: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingVertical: 12, marginTop: 8, alignSelf: "stretch" },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
