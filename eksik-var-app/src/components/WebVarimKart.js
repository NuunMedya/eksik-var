import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TouchableOpacity, Linking, ActivityIndicator, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { posLabel } from "../data";

/* Organizatör: maç linkinden uygulamasız "Varım" diyenler (web-varim.sql).
   Ara / WhatsApp / Kadroya al (misafir olarak) / Reddet. Liste yoksa kart görünmez. */
const telGoster = (tel) => (tel || "").replace(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/, "0$1 $2 $3 $4");

export default function WebVarimKart({ eventId, eventTitle, yukle, karar, yenile = 0 }) {
  const [liste, setListe] = useState(null);
  const [isleniyor, setIsleniyor] = useState(null);
  const getir = useCallback(() => { yukle(eventId).then(setListe).catch(() => setListe([])); }, [eventId]);
  useEffect(() => { getir(); }, [getir, yenile]);
  if (!liste || !liste.length) return null;
  const bekleyen = liste.filter((w) => w.durum === "bekliyor").length;
  const ver = async (w, k) => {
    setIsleniyor(w.id + k);
    try { await karar(w.id, k); getir(); } finally { setIsleniyor(null); }
  };
  const wa = (w) => {
    const metin = encodeURIComponent(t("Merhaba {p0}, Eksik Var'daki \"{p1}\" maçına web'den Varım demişsin. Geliyor musun?", { p0: w.ad.split(" ")[0], p1: eventTitle || "" }));
    Linking.openURL(`https://wa.me/${w.tel.replace(/^\+/, "")}?text=${metin}`).catch(() => {});
  };
  return (
    <View style={st.kart}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={st.baslik}>{t("WEB'DEN GELENLER")}</Text>
        {bekleyen > 0 && <View style={st.sayi}><Text style={{ color: C.pitchBtnText || "#fff", fontSize: 11, fontWeight: "900" }}>{bekleyen}</Text></View>}
      </View>
      <Text style={st.alt}>{t("Maç linkini açıp uygulamasız \"Varım\" diyenler. Arayıp kesinleştir, uyanı kadroya al.")}</Text>
      {liste.map((w) => (
        <View key={w.id} style={[st.satir, w.durum === "reddedildi" && { opacity: 0.5 }]}>
          <View style={{ flex: 1 }}>
            <Text style={st.ad} numberOfLines={1}>{w.ad}{w.mevki ? ` · ${posLabel(w.mevki)}` : ""}</Text>
            <Text style={st.tel}>{telGoster(w.tel)}{w.uygulamada ? ` · ${t("uygulamada kayıtlı")}` : ""}</Text>
            {w.durum !== "bekliyor" && (
              <Text style={{ fontSize: 11.5, fontWeight: "800", marginTop: 2, color: w.durum === "alindi" ? C.pitch : C.faint }}>
                {w.durum === "alindi" ? t("Kadroya alındı (misafir)") : t("Reddedildi")}
              </Text>
            )}
          </View>
          <TouchableOpacity onPress={() => Linking.openURL(`tel:${w.tel}`).catch(() => {})} style={st.ikon} accessibilityLabel={t("Ara")}>
            <Ionicons name="call" size={17} color={C.ink} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => wa(w)} style={st.ikon} accessibilityLabel={t("WhatsApp'tan yaz")}>
            <Ionicons name="logo-whatsapp" size={18} color={C.pitch} />
          </TouchableOpacity>
          {w.durum === "bekliyor" && (
            <>
              <TouchableOpacity onPress={() => ver(w, "reddet")} style={st.ikon} accessibilityLabel={t("Reddet")} disabled={!!isleniyor}>
                <Ionicons name="close" size={18} color={C.faint} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => ver(w, "al")} style={st.al} disabled={!!isleniyor} accessibilityLabel={t("Kadroya al")}>
                {isleniyor === w.id + "al" ? <ActivityIndicator size="small" color={C.pitchBtnText || "#fff"} /> : <Text style={{ color: C.pitchBtnText || "#fff", fontWeight: "900", fontSize: 12.5 }}>{t("Kadroya al")}</Text>}
              </TouchableOpacity>
            </>
          )}
        </View>
      ))}
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  kart: { backgroundColor: C.surface, borderRadius: 16, padding: 14, marginTop: 12, borderWidth: 1, borderColor: C.line, borderLeftWidth: 4, borderLeftColor: C.pitch },
  baslik: { fontSize: 11, fontWeight: "900", letterSpacing: 0.8, color: C.faint },
  sayi: { backgroundColor: C.pitchBtn || C.pitch, borderRadius: 999, minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  alt: { fontSize: 12, color: C.faint, marginTop: 4, lineHeight: 17 },
  satir: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line, marginTop: 8 },
  ad: { fontSize: 14, fontWeight: "900", color: C.ink },
  tel: { fontSize: 12, color: C.faint, marginTop: 1 },
  ikon: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  al: { backgroundColor: C.pitchBtn || C.pitch, borderRadius: 999, paddingHorizontal: 12, height: 36, alignItems: "center", justifyContent: "center", minWidth: 92 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
