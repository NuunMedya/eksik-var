// Bildirim durumu: Ayarlar › Bildirimler kartı ve Bildirimler sekmesinin üstündeki şerit.
// Hal (izinli/kapali/sorulmadi/hata/yukleniyor/desteklenmiyor) LiveApp'te kartDurumu() ile hesaplanır.
import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { C, onThemeChange } from "../theme";
import { t } from "../i18n";
import { birincilEylem } from "../bildirimIzni";

const NEDEN = "Başvurun onaylandığında, kadro dolduğunda, maç iptal olduğunda ve maça 2 saat kala haber veriyoruz. Bildirimler kapalıyken bunları ancak uygulamayı açınca görürsün.";
const nedenGoster = () => Alert.alert(t("Bildirimler neden önemli?"), t(NEDEN));

// Birincil düğme zemini: açıkta turf + beyaz, koyuda pitch + koyu metin (chipOn deseni; koyuda turf zeminle karışıyor)
function Birincil({ label, onPress, testID, ok = false }) {
  return (
    <TouchableOpacity onPress={onPress} style={st.birincil} accessibilityRole="button" testID={testID}>
      <Text style={st.birincilYazi}>{label}</Text>
      {ok ? <Ionicons name="chevron-forward" size={18} color={C.chipOnText} /> : null}
    </TouchableOpacity>
  );
}

export function BildirimKarti({ durum, canAskAgain = true, onSor, onAyarlar, onTekrar, onDeneme }) {
  if (!durum) return null;
  if (durum === "yukleniyor") {
    return <View testID="bildirim-durum-yukleniyor" style={[st.card, { paddingVertical: 16 }]}><View style={[st.bone, { width: "58%" }]} /></View>;
  }
  if (durum === "desteklenmiyor") {
    return (
      <View testID="bildirim-durum-desteklenmiyor" style={[st.card, st.satir]}>
        <Ionicons name="phone-portrait-outline" size={18} color={C.faint} />
        <Text style={{ flex: 1, fontSize: 13, color: C.faint }}>{t("Bu cihazda bildirim desteklenmiyor")}</Text>
      </View>
    );
  }
  if (durum === "izinli") {
    return (
      <View testID="bildirim-durum-izinli" style={[st.card, st.satir, st.yesil]}>
        <Ionicons name="checkmark" size={18} color={C.pitch} />
        <Text style={{ flex: 1, fontSize: 13.5, fontWeight: "800", color: C.pitch }}>{t("Bu cihaza bildirim gidiyor")}</Text>
        {onDeneme ? (
          <TouchableOpacity onPress={onDeneme} accessibilityRole="button" testID="bildirim-deneme" hitSlop={8}>
            <Text style={{ fontSize: 13.5, fontWeight: "800", color: C.kit }}>{t("Deneme gönder")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }
  if (durum === "hata") {
    return (
      <View testID="bildirim-durum-hata" style={[st.card, st.kirmizi]}>
        <View style={st.ust}>
          <View style={st.simge}><Ionicons name="cloud-offline-outline" size={20} color={C.danger} /></View>
          <View style={{ flex: 1 }}>
            <Text style={st.baslik}>{t("Cihaz kaydedilemedi")}</Text>
            <Text style={st.metin}>{t("Bildirim izni açık ama bu cihaz sunucuya kaydedilemedi. Bağlantını kontrol edip tekrar dene.")}</Text>
          </View>
        </View>
        <Birincil label={t("Tekrar dene")} onPress={onTekrar} testID="bildirim-tekrar" />
      </View>
    );
  }
  // kapali | sorulmadi
  const eylem = birincilEylem(durum, canAskAgain);
  const kapali = durum === "kapali";
  return (
    <View testID={kapali ? "bildirim-durum-kapali" : "bildirim-durum-sorulmadi"} style={[st.card, kapali ? st.kirmizi : null]}>
      <View style={st.ust}>
        <View style={[st.simge, !kapali && { backgroundColor: C.kitSoft }]}>
          <Ionicons name="notifications-off-outline" size={20} color={kapali ? C.danger : C.kit} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[st.baslik, !kapali && { color: C.ink }]}>{kapali ? t("Bildirimler kapalı") : t("Bildirimler henüz açılmadı")}</Text>
          <Text style={st.metin}>{t("Başvurun onaylandığında, kadro dolduğunda ve maça 2 saat kala haber veremiyoruz.")}</Text>
        </View>
      </View>
      {eylem === "sor"
        ? <Birincil label={t("Bildirimleri aç")} onPress={onSor} testID="bildirim-ac" />
        : <Birincil label={t("Ayarlardan aç")} onPress={onAyarlar} testID="bildirim-ayarlar" ok />}
      <TouchableOpacity onPress={nedenGoster} accessibilityRole="button" testID="bildirim-neden" style={{ alignSelf: "center", paddingTop: 12, paddingBottom: 2 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "800", color: C.kit }}>{t("Neden önemli?")}</Text>
      </TouchableOpacity>
    </View>
  );
}

// Bildirimler sekmesinin üstündeki 36 pt şerit (kapatılabilir; 7 gün sonra yeniden)
export function BildirimSeridi({ durum, canAskAgain = true, onSor, onAyarlar, onKapat }) {
  const eylem = birincilEylem(durum, canAskAgain);
  return (
    <View testID="bildirim-serit" style={st.serit}>
      <Ionicons name="notifications-off-outline" size={15} color={C.danger} />
      <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "700", color: C.ink }} numberOfLines={1}>
        {durum === "kapali" ? t("Bildirimler kapalı") : t("Bildirimler henüz açılmadı")}
      </Text>
      <TouchableOpacity onPress={eylem === "sor" ? onSor : onAyarlar} accessibilityRole="button" testID="bildirim-serit-ac" hitSlop={8}>
        <Text style={{ fontSize: 12.5, fontWeight: "900", color: C.kit }}>{eylem === "sor" ? t("Aç") : t("Ayarlardan aç")}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onKapat} accessibilityRole="button" accessibilityLabel={t("Kapat")} testID="bildirim-serit-kapat" hitSlop={10}>
        <Ionicons name="close" size={16} color={C.faint} />
      </TouchableOpacity>
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.line, marginBottom: 10 },
  kirmizi: { borderColor: C.danger, borderWidth: 1.5 },
  yesil: { borderColor: C.pitch, backgroundColor: C.pitchSoft },
  satir: { flexDirection: "row", alignItems: "center", gap: 10 },
  ust: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 14 },
  simge: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: C.danger + "1F" },   // danger tokenı, yarı saydam (iki temada da)
  baslik: { fontSize: 15, fontWeight: "900", color: C.danger },
  metin: { fontSize: 13, color: C.faint, marginTop: 3, lineHeight: 18 },
  birincil: { minHeight: 48, borderRadius: 14, backgroundColor: C.chipOn, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  birincilYazi: { color: C.chipOnText, fontWeight: "900", fontSize: 15 },
  bone: { height: 12, borderRadius: 6, backgroundColor: C.line },
  serit: { height: 36, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.danger, backgroundColor: C.surface, marginBottom: 12 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
