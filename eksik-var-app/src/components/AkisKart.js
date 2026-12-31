import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { CATEGORIES, GUNLER_UZUN, needsSummary, venueModeLabel, costModeLabel, formatLabel, relInfo, relColor, akisUygunluk } from "../data";
import { Stars, EksikBadge, GuvenRozeti } from "../components";
import { saatBlogu } from "../zaman";

/* Akış kartları: Ana sayfa listesi ve talep açmanın "Önizle ve yayınla" adımı (oyuncular böyle görecek) AYNI
   bileşeni kullanır; önizleme ayrı bir kopya değildir. Önizlemede kart pointerEvents="none" sarmalayıcıyla gelir. */

export function RakipCard({ ev, onOpen }) {
  const cat = CATEGORIES.find((c) => c.id === ev.cat);
  return (
    <TouchableOpacity onPress={() => onOpen(ev.id)} style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.kit }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={st.teamBox}><Text style={{ fontSize: 20 }}>{cat ? cat.icon : "⚽"}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={st.title} numberOfLines={1}>{ev.teamName}</Text>
          <Text style={st.sub}>{formatLabel(ev.cat, ev.format)} · {ev.level} · {ev.date}</Text>
        </View>
        <EksikBadge ev={ev} />
      </View>
      <View style={[st.metaRow, { marginTop: 10 }]}>
        <View style={st.meta}><Ionicons name="location-outline" size={13} color={C.faint} /><Text style={st.metaText}>{ev.venue ? ev.venue.split(",")[0] + " · " : ""}{venueModeLabel(ev.venueMode)}</Text></View>
        <View style={st.meta}><Ionicons name="cash-outline" size={13} color={C.faint} /><Text style={st.metaText}>{costModeLabel(ev.costMode)}</Text></View>
        {ev.org && (<View style={st.meta}><Ionicons name="shield-checkmark" size={13} color={relColor(ev.org)} /><Text style={st.metaText}>{relInfo(ev.org).text}</Text></View>)}
      </View>
    </TouchableOpacity>
  );
}

// Sol saat bloğu: maçın ne zaman olduğu ilk bakışta okunur; başlamasına <2 saat kalan yeşil
export function SaatBlok({ ev }) {
  const b = saatBlogu(ev);
  return (
    <View style={[st.saatBlok, b.yaklasan && { backgroundColor: C.pitch }]} testID={b.yaklasan ? "saat-blok-yaklasan" : "saat-blok"}>
      {!!b.ust && <Text style={[st.saatUst, b.yaklasan && { color: "#fff" }]} numberOfLines={1}>{t(b.ust)}</Text>}
      <Text style={st.saat}>{b.saat}</Text>
      {!!b.alt && <Text style={[st.saatAlt, b.yaklasan && { color: "rgba(255,255,255,0.85)" }]} numberOfLines={1}>{t(b.alt)}</Text>}
    </View>
  );
}

// Kartta "bana uygun mu?" satırı: mevki eşleşmesi ve onaysız katılım hapları; eşleşme yoksa genel eksik özeti
export function UygunlukSatiri({ ev, u }) {
  const ozet = needsSummary(ev);
  if (!u.eslesen.length && !u.hizli) {
    return ozet ? (
      <Text style={{ fontSize: 12, fontWeight: "800", color: u.mevkiDolu ? C.faint : C.kit, marginTop: 7 }}>
        {ozet}{u.mevkiDolu ? " · " + t("senin mevkin dolu") : ""}
      </Text>
    ) : null;
  }
  return (
    <View style={{ gap: 6, marginTop: 7, alignItems: "flex-start" }}>
      {u.eslesen.length > 0 && (
        <View style={[st.uygunHap, { backgroundColor: C.pitchSoft }]} testID="kart-uygun-hap">
          <Ionicons name="checkmark" size={12} color={C.pitch} />
          <Text style={[st.uygunText, { color: C.pitch }]} numberOfLines={1}>{t("Senin mevkin aranıyor")} · {u.eslesen.join(", ")}</Text>
        </View>
      )}
      {u.hizli && (
        <View style={[st.uygunHap, { backgroundColor: C.kitSoft }]} testID="kart-hizli-hap">
          <Text style={[st.uygunText, { color: C.kit }]}>⚡ {t("Onaysız katıl")}</Text>
        </View>
      )}
    </View>
  );
}

// Kartta ince kadro çubuğu: "kaç kişi oldu" ilk bakışta okunur (13/14 → neredeyse tamam)
export function KadroCizgi({ ev }) {
  const kap = ev.capacity || 0;
  if (!kap || ev.status === "doldu" || ev.status === "iptal") return null;
  const var_ = Math.max(0, Math.min(kap, kap - ((ev.needed || 0) - (ev.filled || 0))));
  const oran = var_ / kap;
  const renk = oran >= 0.85 ? C.pitch : C.kit;
  return (
    <View style={st.kadroSatir} testID="kart-kadro" accessibilityLabel={`${var_}/${kap} ${t("kişi")}`}>
      <View style={st.kadroRay}><View style={[st.kadroDolu, { width: `${Math.round(oran * 100)}%`, backgroundColor: renk }]} /></View>
      <Text style={st.kadroYazi}>{var_}/{kap}</Text>
    </View>
  );
}

export function EventCard({ ev, onOpen, me, testID = "akis-kart" }) {
  const done = ev.status === "doldu";
  const u = akisUygunluk(ev, me);
  const etiket = [ev.title, saatBlogu(ev).saat, (ev.venue || "").split(",")[0], u.eslesen.length ? t("senin mevkin aranıyor") : null, u.hizli ? t("onaysız katılabilirsin") : null].filter(Boolean).join(", ");
  return (
    <TouchableOpacity
      onPress={() => onOpen(ev.id)}
      activeOpacity={0.85}
      style={[st.card, st.cardSatir, done && !ev.joined && { opacity: 0.65 }]}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={etiket}
    >
      <SaatBlok ev={ev} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Text style={st.title} numberOfLines={2}>{ev.title}</Text>
            {ev.mine && (
              <View style={st.mineTag}>
                <Text style={{ fontSize: 9, fontWeight: "800", color: C.kit }}>{t("SENİN")}</Text>
              </View>
            )}
            {ev.degisti && !ev.mine && (
              <View style={[st.mineTag, { backgroundColor: C.kitSoft }]} testID="kart-degisti">
                <Text style={{ fontSize: 9, fontWeight: "800", color: C.kit }}>{t("DEĞİŞTİ")}</Text>
              </View>
            )}
          </View>
          <EksikBadge ev={ev} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginTop: 3 }}>
          <Ionicons name="location-outline" size={12} color={C.faint} />
          <Text style={st.sub} numberOfLines={1}>{ev.venue.split(",")[0]} · {ev.district || ev.city}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
          <View style={[st.pill, { backgroundColor: ev.price === 0 ? C.pitchSoft : C.chalk }]}><Text style={[st.pillText, ev.price === 0 && { color: C.pitch }]}>{ev.price === 0 ? t("Ücretsiz") : `${ev.price}₺/kişi`}</Text></View>
          {ev.level && ev.level !== "Farketmez" && <View style={[st.pill, { backgroundColor: C.chalk }]}><Text style={st.pillText}>{ev.level}</Text></View>}
          {ev.format ? <View style={[st.pill, { backgroundColor: C.chalk }]}><Text style={st.pillText}>{formatLabel(ev.cat, ev.format)}</Text></View> : null}
          {ev.recurrence === "haftalik" && <View style={[st.pill, { backgroundColor: C.chalk }]}><Text style={[st.pillText, { color: C.turfText }]}>↻ Her {GUNLER_UZUN[ev.weekday]}</Text></View>}
          {ev.gorev && ev.gorev.hakem && !ev.hakem && <View style={[st.pill, { backgroundColor: C.roleSoft }]}><Text style={[st.pillText, { color: C.role }]}>🟣 {t("Hakem aranıyor")}</Text></View>}
          {ev.gorev && ev.gorev.medya && !ev.medya && <View style={[st.pill, { backgroundColor: C.roleSoft }]}><Text style={[st.pillText, { color: C.role }]}>🎥 {t("Kameraman aranıyor")}</Text></View>}
        </View>
        <KadroCizgi ev={ev} />
        <UygunlukSatiri ev={ev} u={u} />
        {ev.status === "doldu" && !ev.joined && (
          <Text style={{ fontSize: 12, fontWeight: "700", color: C.faint, marginTop: 7 }}>
            ⏳ {ev.myWaitlist ? "Yedek listesindesin" : ev.waitlistCount ? `${ev.waitlistCount} yedek bekliyor · yedek olabilirsin` : "Yedek olabilirsin"}
          </Text>
        )}
        {ev.mine ? (
          <Text style={st.orgSatir}>{t("Organizatör: Sen")}</Text>
        ) : ev.org ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 7 }}>
            <Text style={[st.orgSatir, { marginTop: 0 }]} numberOfLines={1}>{ev.org.name}</Text>
            {ev.org.count > 0 && <Stars value={ev.org.rating} size={9} />}
            <GuvenRozeti user={ev.org} small />
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export function AkisIskelet() {
  return (
    <View>
      {[0, 1, 2].map((k) => (
        <View key={k} style={[st.card, st.cardSatir, { opacity: 0.6 }]}>
          <View style={[st.saatBlok, { backgroundColor: C.line }]} />
          <View style={{ flex: 1 }}>
            <View style={{ height: 14, width: "60%", backgroundColor: C.line, borderRadius: 6 }} />
            <View style={{ height: 10, width: "75%", backgroundColor: C.line, borderRadius: 6, marginTop: 10 }} />
            <View style={{ height: 18, width: "45%", backgroundColor: C.line, borderRadius: 9, marginTop: 12 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  card: {
    backgroundColor: C.surface, borderRadius: 18, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: C.line,
  },
  title: { fontWeight: "800", fontSize: 15.5, color: C.ink, letterSpacing: -0.2 },
  cardSatir: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  saatBlok: { width: 72, minHeight: 72, borderRadius: 14, backgroundColor: C.saatZemin, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 2 },
  saatUst: { fontSize: 10.5, fontWeight: "800", color: C.saatEtiket },
  saat: { fontSize: 22, fontWeight: "900", color: "#fff", letterSpacing: -0.8, marginVertical: 1 },
  saatAlt: { fontSize: 10.5, fontWeight: "700", color: C.mist },
  orgSatir: { fontSize: 11.5, fontWeight: "700", color: C.faint, marginTop: 7, flexShrink: 1 },
  mineTag: { backgroundColor: C.kitSoft, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 },
  sub: { fontSize: 12, color: C.faint },
  meta: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: 12, fontWeight: "600", color: C.faint },
  teamBox: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.kitSoft, alignItems: "center", justifyContent: "center" },
  pill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3.5 },
  pillText: { fontSize: 11, fontWeight: "800", color: C.ink },
  uygunHap: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, maxWidth: "100%" },
  kadroSatir: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 9 },
  kadroRay: { flex: 1, height: 5, borderRadius: 3, backgroundColor: C.chalk, overflow: "hidden" },
  kadroDolu: { height: 5, borderRadius: 3 },
  kadroYazi: { fontSize: 11, fontWeight: "800", color: C.faint, minWidth: 34, textAlign: "right" },
  uygunText: { fontSize: 11, fontWeight: "800", flexShrink: 1 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
