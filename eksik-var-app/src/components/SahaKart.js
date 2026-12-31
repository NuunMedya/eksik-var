import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { sahaKarti, venueModeLabel } from "../data";
import { haritaDurumu, HARITA_ZAMAN_ASIMI_MS } from "../harita";
import SahaHarita, { HARITA_VAR } from "./SahaHarita";

/* Maç detayında üst şeridin hemen altındaki Saha kartı:
   iğneli sahada statik harita küçük resmi, saha adı, 44 pt 'Yol tarifi', ücret satırı ve konum notu.
   Harita yüklenemez/anahtar yoksa küçük resim gizlenir, metin kartı kalır. */
export default function SahaKart({ ev, onDirections, onPinVenue = null, onAddVenue = null, odemeOzet = "" }) {
  const k = sahaKarti(ev);
  const { fontScale } = useWindowDimensions();
  const [harita, setHarita] = React.useState("yukleniyor");   // yukleniyor | hazir | yok
  const haritaAcik = HARITA_VAR && k.hal === "igneli" && haritaDurumu();
  React.useEffect(() => {
    if (!haritaAcik || harita !== "yukleniyor") return undefined;
    const id = setTimeout(() => setHarita((h) => (h === "yukleniyor" ? "yok" : h)), HARITA_ZAMAN_ASIMI_MS);
    return () => clearTimeout(id);
  }, [haritaAcik, harita]);
  const yolTarifi = () => onDirections(ev);
  const kucukResim = haritaAcik && harita !== "yok";
  const rakip = ev.kind === "rakip";

  if (k.hal === "bos") {
    return (
      <View testID="saha-kart" style={[st.kart, k.pasif && st.pasif]}>
        <View style={st.govde}>
          <View style={st.ikon}><Ionicons name="location-outline" size={18} color={C.faint} /></View>
          <View style={{ flex: 1 }}>
            <Text style={st.ad}>{t("Saha henüz belli değil")}</Text>
            {rakip ? <Text style={st.yer}>{venueModeLabel(ev.venueMode)}</Text> : null}
          </View>
          {ev.mine && onAddVenue && !k.pasif ? (
            <TouchableOpacity testID="saha-kart-ekle" onPress={() => onAddVenue(ev.id)} hitSlop={10} accessibilityRole="button">
              <Text style={{ fontSize: 13.5, fontWeight: "900", color: C.turfText }}>{t("Saha ekle")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <UcretSatiri ucret={k.ucret} rakip={rakip} odemeOzet={odemeOzet} />
      </View>
    );
  }

  return (
    <View testID="saha-kart" style={[st.kart, k.pasif && st.pasif]}>
      {kucukResim ? (
        <TouchableOpacity testID="saha-kart-harita" activeOpacity={0.85} onPress={yolTarifi} disabled={k.pasif}
          accessibilityRole="button" accessibilityLabel={t("Haritada aç")} style={st.harita}>
          {harita === "yukleniyor" ? <View style={[StyleSheet.absoluteFill, { backgroundColor: C.line }]} /> : null}
          <SahaHarita lat={ev.venueLat} lng={ev.venueLng} renk={C.pitch} gizli={harita === "yukleniyor"} onHazir={() => setHarita("hazir")} />
          <View style={st.haritadaAc}><Text style={{ fontSize: 12, fontWeight: "800", color: C.ink }}>{t("Haritada aç")}</Text></View>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity activeOpacity={0.7} onPress={yolTarifi} disabled={!k.yolTarifi} style={st.govde}
        accessibilityRole="button" accessibilityLabel={k.yolTarifi ? t("Saha: {p0}, yol tarifi al", { p0: ev.venue }) : t("Saha: {p0}", { p0: ev.venue })}>
        <View style={{ flex: 1 }}>
          <Text testID="saha-kart-ad" style={st.ad} numberOfLines={fontScale > 1.2 ? 3 : 2}>{ev.venue}</Text>
          {k.yer ? <Text style={st.yer} numberOfLines={1}>{k.yer}</Text> : null}
        </View>
        {k.yolTarifi ? (
          <TouchableOpacity testID="saha-kart-yol" onPress={yolTarifi} style={st.yolDugme} accessibilityRole="button" accessibilityLabel={t("event.directions")}>
            <Ionicons name="navigate" size={16} color={C.pitchBtnText} />
            <Text style={{ fontSize: 15, fontWeight: "900", color: C.pitchBtnText }}>{t("event.directions")}</Text>
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>

      <UcretSatiri ucret={k.ucret} rakip={rakip} odemeOzet={odemeOzet} />

      {k.pasif ? null : k.hal === "igneli" ? (
        <View testID="saha-kart-not" style={[st.not, { backgroundColor: C.pitchSoft }]}>
          <Ionicons name="information-circle-outline" size={15} color={C.turfText} />
          <Text style={[st.notYazi, { color: C.turfText }]}>{t("Konum iğneli · Yol tarifi seni sahanın kapısına götürür")}</Text>
        </View>
      ) : ev.mine && onPinVenue ? (
        <TouchableOpacity testID="saha-kart-igne" onPress={() => onPinVenue(ev)} accessibilityRole="button" style={[st.not, { backgroundColor: C.chalk }]}>
          <Ionicons name="pin-outline" size={15} color={C.ink} />
          <Text style={[st.notYazi, { color: C.ink }]}>{t("Konum işaretsiz · iğnele ki gelenler kapıyı bulsun")}</Text>
          <Ionicons name="chevron-forward" size={15} color={C.ink} />
        </TouchableOpacity>
      ) : (
        <View testID="saha-kart-not" style={[st.not, { backgroundColor: C.chalk }]}>
          <Ionicons name="information-circle-outline" size={15} color={C.faint} />
          <Text style={[st.notYazi, { color: C.faint }]}>{t("Konum işaretsiz · yol tarifi saha adıyla arar")}</Text>
        </View>
      )}
    </View>
  );
}

function UcretSatiri({ ucret, rakip, odemeOzet }) {
  return (
    <View style={st.ucret}>
      <Text style={{ fontSize: 14, color: C.ink, flexShrink: 1 }} numberOfLines={1}>
        {rakip ? t("Masraf") : t("Ücret")} <Text testID="saha-kart-ucret" style={{ fontWeight: "900" }}>{ucret}</Text>
      </Text>
      {odemeOzet ? <View style={st.cip}><Text style={{ fontSize: 12.5, fontWeight: "800", color: C.ink }} numberOfLines={1}>{odemeOzet}</Text></View> : null}
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  kart: { backgroundColor: C.surface, borderRadius: 20, marginTop: 12, borderWidth: 1, borderColor: C.line, overflow: "hidden" },
  pasif: { opacity: 0.55 },
  harita: { height: 108, backgroundColor: C.line },
  haritadaAc: { position: "absolute", left: 10, bottom: 10, backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  govde: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  ikon: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.chalk, alignItems: "center", justifyContent: "center" },
  ad: { fontSize: 15, fontWeight: "900", color: C.ink, lineHeight: 20 },
  yer: { fontSize: 12.5, color: C.faint, marginTop: 3 },
  yolDugme: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.pitchBtn, borderRadius: 14, paddingHorizontal: 14 },
  ucret: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line },
  cip: { backgroundColor: C.kitSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 0 },
  not: { flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: 12, marginBottom: 12, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9 },
  notYazi: { flex: 1, fontSize: 12.5, fontWeight: "700", lineHeight: 17 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
