// Bildirimden açılan maç cihazdaki listede yoksa: yükleniyor iskeleti, ağ hatası ya da durum kartı.
// Ekran asla boş kalmaz; geri oku hep görünür (sekme çubuğu bu görünümde gizli).
import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BACK_ICON, IconButton } from "../components";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";

const KARTLAR = {
  iptal: { icon: "close-circle-outline", baslik: () => t("Bu maç iptal edildi"), renk: "danger", zemin: "dangerSoft" },
  doldu: { icon: "time-outline", baslik: () => t("Bu maçın puanlama süresi doldu"), renk: "warn", zemin: "warnSoft" },
  sehir: { icon: "location-outline", baslik: () => t("Bu maç başka bir şehirde"), renk: "pitch", zemin: "pitchSoft" },
  yok: { icon: "search-outline", baslik: () => t("Bu maça artık ulaşılamıyor"), renk: "faint", zemin: "line" },
  hata: { icon: "cloud-offline-outline", baslik: () => t("Maç açılamadı"), renk: "danger", zemin: "dangerSoft" },
};

function aciklama(tip, ev, sehir) {
  if (tip === "iptal") return ev && ev.org && ev.org.name ? t("Organizatör: {p0}", { p0: ev.org.name }) : t("Organizatör maçı iptal etti.");
  if (tip === "doldu") return t("Maç kapandı ve puan verilecek kadro kalmadı.");
  if (tip === "sehir") return t("Bu maç {p0} şehrinde; sen {p1} maçlarını görüyorsun.", { p0: (ev && ev.city) || "?", p1: sehir || "?" });
  if (tip === "hata") return t("İnternet bağlantısı yok ya da sunucuya ulaşılamadı.");
  return t("Maç silinmiş ya da artık görüntülenemiyor olabilir.");
}

export default function MacDurumKarti({ tip, ev = null, sehir = null, benzer = [], geriMetni, onBack, onRetry, onOpenAnyway, onOpenEvent }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }} testID={"mac-durum-" + tip}>
      <View style={st.header}>
        <IconButton icon={BACK_ICON} label={t("Geri")} onPress={onBack} size={24} bleed style={{ marginRight: 8 }} testID="mac-durum-geri" />
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17, flex: 1 }} numberOfLines={1}>
          {tip === "yukleniyor" ? t("Maç yükleniyor") : (ev && ev.title) || t("Maç")}
        </Text>
      </View>
      {tip === "yukleniyor" ? <Iskelet /> : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
          <Kart tip={tip} ev={ev} sehir={sehir} geriMetni={geriMetni} onBack={onBack} onRetry={onRetry} onOpenAnyway={onOpenAnyway} />
          {benzer.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={{ color: C.faint, fontWeight: "800", fontSize: 12, letterSpacing: 0.4 }}>{t("BENZER MAÇLAR")}</Text>
              {benzer.slice(0, 3).map((e) => (
                <TouchableOpacity key={e.id} onPress={() => onOpenEvent(e.id)} style={st.satir} accessibilityRole="button" testID={"mac-durum-benzer-" + e.id}>
                  <View style={st.saat}><Text style={{ color: C.pitch, fontWeight: "900", fontSize: 13 }}>{e.time}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.ink, fontWeight: "800", fontSize: 14 }} numberOfLines={1}>{e.title}</Text>
                    <Text style={{ color: C.faint, fontSize: 12 }} numberOfLines={1}>{[e.date, e.venue].filter(Boolean).join(" · ")}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.faint} />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function Kart({ tip, ev, sehir, geriMetni, onBack, onRetry, onOpenAnyway }) {
  const k = KARTLAR[tip] || KARTLAR.yok;
  return (
    <View style={st.kart}>
      <View style={[st.simge, { backgroundColor: C[k.zemin] }]}>
        <Ionicons name={k.icon} size={34} color={C[k.renk]} />
      </View>
      <Text style={st.baslik} accessibilityRole="header">{k.baslik()}</Text>
      <Text style={st.metin}>{aciklama(tip, ev, sehir)}</Text>
      {tip === "hata" && (
        <TouchableOpacity onPress={onRetry} style={st.anaDugme} accessibilityRole="button" testID="mac-durum-tekrar">
          <Ionicons name="refresh" size={16} color={C.pitchBtnText} />
          <Text style={st.anaMetin}>{t("Tekrar dene")}</Text>
        </TouchableOpacity>
      )}
      {tip === "sehir" && (
        <TouchableOpacity onPress={onOpenAnyway} style={st.anaDugme} accessibilityRole="button" testID="mac-durum-yine-de-ac">
          <Text style={st.anaMetin}>{t("Maçı aç")}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity onPress={onBack} style={tip === "hata" || tip === "sehir" ? st.ikinciDugme : st.anaDugme} accessibilityRole="button" testID="mac-durum-don">
        <Text style={tip === "hata" || tip === "sehir" ? st.ikinciMetin : st.anaMetin}>{geriMetni}</Text>
      </TouchableOpacity>
    </View>
  );
}

// İskelet maç kartı: saat bloğu + başlık çubukları
function Iskelet() {
  return (
    <View style={{ padding: 16 }} accessibilityLabel={t("Maç yükleniyor")} testID="mac-durum-iskelet">
      <View style={[st.kart, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
        <View style={[st.saat, { width: 56, height: 56, backgroundColor: C.line }]} />
        <View style={{ flex: 1, gap: 8 }}>
          <View style={[st.cubuk, { width: "80%" }]} />
          <View style={[st.cubuk, { width: "55%" }]} />
          <View style={[st.cubuk, { width: "35%" }]} />
        </View>
      </View>
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.turf, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12 },
  kart: { backgroundColor: C.surface, borderRadius: 18, padding: 20, alignItems: "center", borderWidth: 1, borderColor: C.line },
  simge: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  baslik: { color: C.ink, fontWeight: "900", fontSize: 18, textAlign: "center" },
  metin: { color: C.faint, fontSize: 14, lineHeight: 20, textAlign: "center", marginTop: 6 },
  anaDugme: { marginTop: 16, alignSelf: "stretch", flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: C.pitchBtn, borderRadius: 14, paddingVertical: 13 },
  anaMetin: { color: C.pitchBtnText, fontWeight: "900", fontSize: 15 },
  ikinciDugme: { marginTop: 10, alignSelf: "stretch", alignItems: "center", justifyContent: "center", borderRadius: 14, paddingVertical: 12, borderWidth: 1, borderColor: C.line },
  ikinciMetin: { color: C.ink, fontWeight: "800", fontSize: 15 },
  satir: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.line },
  saat: { width: 52, height: 44, borderRadius: 12, backgroundColor: C.pitchSoft, alignItems: "center", justifyContent: "center" },
  cubuk: { height: 12, borderRadius: 6, backgroundColor: C.line },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
