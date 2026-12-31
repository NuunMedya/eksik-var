import React, { forwardRef } from "react";
import { View, Text, StyleSheet } from "react-native";

/* Maç sonu paylaşım kartı: skor, MVP, goller ve kadro tek görselde → WhatsApp grubuna.
   Ekranda görünmez (EventDetailScreen ekran dışına koyar); react-native-view-shot ile PNG'ye çekilir.
   Renkler sabit (tema değil): görsel her telefonda aynı görünsün. Veri: data.js macSonuKarti(). */
const buyuk = (x) => String(x || "").toLocaleUpperCase("tr-TR");   // textTransform Türkçe İ/I'yı bozar
const R = { zemin: "#1B2838", zemin2: "#24344A", cim: "#3DBF7A", cimKoyu: "#2E9E68", yazi: "#FFFFFF", soluk: "#A9B8C9", altin: "#E8AD1C", cizgi: "rgba(255,255,255,0.12)", saha: "rgba(255,255,255,0.06)" };

const MacSonuKart = forwardRef(function MacSonuKart({ k }, ref) {
  if (!k) return null;
  return (
    <View ref={ref} collapsable={false} style={st.kart}>
      {/* saha çizgileri: orta yuvarlak ve orta çizgi, hafif */}
      <View style={st.ortaCizgi} />
      <View style={st.ortaYuvarlak} />

      <View style={st.ust}>
        <Text style={st.marka}>EKSİK <Text style={{ color: R.cim }}>VAR</Text></Text>
        <View style={st.rozet}><Text style={st.rozetYazi}>MAÇ SONU</Text></View>
      </View>
      <Text style={st.baslik} numberOfLines={2}>{k.ikon} {k.baslik}</Text>
      <Text style={st.alt1} numberOfLines={2}>{[k.tarih, k.yer].filter(Boolean).join("  ·  ")}</Text>

      {k.skor ? (
        <View style={st.skorKutu}>
          <View style={st.takim}><Text style={st.takimAd} numberOfLines={1}>{buyuk(k.skor.solEtiket)}</Text></View>
          <Text style={st.skor}>{k.skor.sol}<Text style={{ color: R.soluk }}> – </Text>{k.skor.sag}</Text>
          <View style={st.takim}><Text style={st.takimAd} numberOfLines={1}>{buyuk(k.skor.sagEtiket)}</Text></View>
        </View>
      ) : (
        <View style={st.skorKutu}><Text style={[st.skor, { fontSize: 30 }]}>Maç oynandı ✓</Text></View>
      )}

      {k.mvp && (
        <View style={st.mvp}>
          <Text style={{ fontSize: 26 }}>🏆</Text>
          <View style={{ flex: 1 }}>
            <Text style={st.mvpEtiket}>{k.mvp.kesin ? "MAÇIN OYUNCUSU" : "MVP · OYLAMA SÜRÜYOR"}</Text>
            <Text style={st.mvpAd} numberOfLines={1}>{k.mvp.ad}</Text>
          </View>
          <Text style={st.mvpOy}>{k.mvp.oy} oy</Text>
        </View>
      )}

      {(k.goller.length > 0 || k.asistler.length > 0) && (
        <View style={st.satirlar}>
          {k.goller.length > 0 && (
            <Text style={st.satir} numberOfLines={2}><Text style={st.satirBas}>⚽ Goller  </Text>{k.goller.map((g) => `${g.ad}${g.n > 1 ? ` ×${g.n}` : ""}`).join("   ")}</Text>
          )}
          {k.asistler.length > 0 && (
            <Text style={[st.satir, { marginTop: 6 }]} numberOfLines={1}><Text style={st.satirBas}>🎯 Asist  </Text>{k.asistler.map((g) => `${g.ad}${g.n > 1 ? ` ×${g.n}` : ""}`).join("   ")}</Text>
          )}
        </View>
      )}

      {k.kadro.length > 0 && (
        <View style={{ marginTop: 14 }}>
          <Text style={st.kadroBas}>KADRO · {k.kadroSayi} OYUNCU</Text>
          <Text style={st.kadro} numberOfLines={3}>{k.kadro.join("  ·  ")}{k.kadroSayi > k.kadro.length ? `  +${k.kadroSayi - k.kadro.length}` : ""}</Text>
        </View>
      )}

      <View style={{ flex: 1 }} />
      <View style={st.altSerit}>
        <Text style={st.altYazi}>{k.alt}</Text>
      </View>
    </View>
  );
});
export default MacSonuKart;

const st = StyleSheet.create({
  kart: { width: 360, height: 450, backgroundColor: R.zemin, borderRadius: 24, padding: 22, overflow: "hidden" },
  ortaCizgi: { position: "absolute", left: 0, right: 0, top: 196, height: 2, backgroundColor: R.saha },
  ortaYuvarlak: { position: "absolute", left: 120, top: 137, width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: R.saha },
  ust: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  marka: { color: R.yazi, fontSize: 17, fontWeight: "900", fontStyle: "italic", letterSpacing: -0.3 },
  rozet: { backgroundColor: R.cim, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  rozetYazi: { color: R.zemin, fontSize: 10.5, fontWeight: "900", letterSpacing: 1 },
  baslik: { color: R.yazi, fontSize: 19, fontWeight: "900", marginTop: 14, lineHeight: 24 },
  alt1: { color: R.soluk, fontSize: 12, marginTop: 4 },
  skorKutu: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 18, paddingVertical: 10 },
  takim: { flex: 1, alignItems: "center" },
  takimAd: { color: R.soluk, fontSize: 12, fontWeight: "800", letterSpacing: 0.6 },
  skor: { color: R.yazi, fontSize: 52, fontWeight: "900", letterSpacing: -1, marginHorizontal: 8 },
  mvp: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: R.zemin2, borderRadius: 16, padding: 12, marginTop: 10, borderWidth: 1, borderColor: "rgba(232,173,28,0.35)" },
  mvpEtiket: { color: R.altin, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  mvpAd: { color: R.yazi, fontSize: 17, fontWeight: "900", marginTop: 1 },
  mvpOy: { color: R.soluk, fontSize: 12, fontWeight: "800" },
  satirlar: { marginTop: 12 },
  satir: { color: R.yazi, fontSize: 13, fontWeight: "700", lineHeight: 18 },
  satirBas: { color: R.cim, fontWeight: "900" },
  kadroBas: { color: R.soluk, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  kadro: { color: R.yazi, fontSize: 12, marginTop: 4, lineHeight: 17, opacity: 0.9 },
  altSerit: { borderTopWidth: 1, borderTopColor: R.cizgi, paddingTop: 10, marginTop: 10 },
  altYazi: { color: R.soluk, fontSize: 11, fontWeight: "700", textAlign: "center" },
});
