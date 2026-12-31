import React, { useState, useEffect } from "react";
import { BACK_ICON, IconButton } from "../components";
import { View, Text, TouchableOpacity, SectionList, RefreshControl, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { NOTIF_META } from "../data";
import { bildirimBolumleri, GRUP_BASLIK, macGunuHatirlatma } from "../bildirim";
import { BildirimSeridi } from "./BildirimDurumu";
import { seritGoster } from "../bildirimIzni";
import AsyncStorage from "@react-native-async-storage/async-storage";

const SERIT_ANAHTAR = "ev_bildirim_serit_kapatildi";

// Renkli zemin üstündeki yazı: açık temada beyaz yüzey, koyu temada koyu zemin (yalnız tokenlar)
const onAccent = () => (C.isDark ? C.chalk : C.surface);

export default function NotificationsScreen({
  notifications, onBack, onOpen, onReadAll, onSettings, attendance = [], onAttendance = () => {},
  answerFor = () => null, onRespond = null, onRefresh = null, loading = false, error = null, onRetry = null, onFindMatch = null, onSeriAc = null,
  bildirimDurumu = null, bildirimCanAskAgain = true, onBildirimSor = () => {}, onBildirimAyarlari = () => {},
  kapaliMi = () => false,   // maçı iptal edilmiş ya da artık bulunamayan satır: soluk "Kapandı" çipi
}) {
  // İzin kapalıyken üstte ince şerit; kapatılırsa 7 gün sonra yeniden çıkar
  const [seritKapatildi, setSeritKapatildi] = useState(undefined);   // undefined: henüz okunmadı
  useEffect(() => {
    AsyncStorage.getItem(SERIT_ANAHTAR).then((v) => setSeritKapatildi(v || null)).catch(() => setSeritKapatildi(null));
  }, []);
  const seritKapat = () => { const now = String(Date.now()); setSeritKapatildi(now); AsyncStorage.setItem(SERIT_ANAHTAR, now).catch(() => {}); };
  const serit = seritKapatildi !== undefined && seritGoster(bildirimDurumu, seritKapatildi) ? (
    <BildirimSeridi durum={bildirimDurumu} canAskAgain={bildirimCanAskAgain} onSor={onBildirimSor} onAyarlar={onBildirimAyarlari} onKapat={seritKapat} />
  ) : null;
  const unread = notifications.filter((n) => !n.read).length;
  const [refreshing, setRefreshing] = useState(false);
  const [optimistic, setOptimistic] = useState({});   // bildirim id → "varim" | "yokum" (sunucu yanıtı gelene kadar)

  const refresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try { await onRefresh(); } catch { /* hata satırı üst bileşenden gelir */ } finally { setRefreshing(false); }
  };

  const respond = async (n, answer) => {
    if (!onRespond) return;
    setOptimistic((o) => ({ ...o, [n.id]: answer }));
    try { await onRespond(n, answer); }
    catch {
      // haplar eski hâline döner; toast üst bileşende gösterilir
      setOptimistic((o) => { const x = { ...o }; delete x[n.id]; return x; });
    }
  };

  const sections = [
    ...(attendance.length > 0 ? [{ key: "bekleyen", data: attendance }] : []),
    ...(loading && notifications.length === 0 ? [] : bildirimBolumleri(notifications)),
  ];

  const renderPending = (e) => (
    <View key={"att-" + e.id} style={st.task}>
      <View style={st.taskIcon}><Ionicons name="clipboard-outline" size={20} color={C.kit} /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: "900", fontSize: 14, color: C.ink }}>{t("Yoklama bekliyor")}</Text>
        <Text style={{ fontSize: 12.5, color: C.faint, marginTop: 2 }} numberOfLines={1}>{e.title} · {e.date}</Text>
        <TouchableOpacity onPress={() => onAttendance(e.id)} style={st.taskBtn} accessibilityRole="button" testID={"bildirim-yoklama-" + e.id}>
          <Text style={{ color: onAccent(), fontWeight: "900", fontSize: 13 }}>{t("Yoklamayı yap")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderAnswer = (n) => {
    const live = answerFor(n);
    if (!live) return null;
    const mg = macGunuHatirlatma(n);   // maç günü hatırlatması: "Geliyorum / Gelemiyorum"
    const mine = optimistic[n.id];
    const durum = live.durum === "bekliyor" && mine ? mine : live.durum;
    if (durum === "kapali") {
      return <Text style={{ fontSize: 12.5, fontWeight: "800", color: C.faint, marginTop: 8 }}>{t(live.neden)}</Text>;
    }
    if (durum === "varim" || durum === "yokum") {
      return (
        <Text style={{ fontSize: 13, fontWeight: "900", color: durum === "varim" ? C.pitch : C.faint, marginTop: 8 }} testID={"bildirim-yanit-" + n.id}>
          {mg ? (durum === "varim" ? t("Geliyorum ✓") : t("Gelemiyorum")) : (durum === "varim" ? t("Varım ✓") : t("Yokum"))} · {t("Organizatöre iletildi")}
        </Text>
      );
    }
    if (!onRespond) return null;
    return (
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <TouchableOpacity onPress={() => respond(n, "varim")} style={[st.pill, st.pillOn]} accessibilityRole="button" testID={"bildirim-varim-" + n.id}>
          <Text style={{ color: onAccent(), fontWeight: "900", fontSize: 14 }}>{mg ? t("Geliyorum") : t("Varım")}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => respond(n, "yokum")} style={[st.pill, st.pillOff]} accessibilityRole="button" testID={"bildirim-yokum-" + n.id}>
          <Text style={{ color: C.ink, fontWeight: "900", fontSize: 14 }}>{mg ? t("Gelemiyorum") : t("Yokum")}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderNotif = (n) => {
    const raw = NOTIF_META[n.type] || NOTIF_META.mesaj; const m = { icon: raw.icon, color: C[raw.color] || raw.color, bg: C[raw.bg] || raw.bg };
    return (
      <TouchableOpacity onPress={() => onOpen(n)} style={[st.row, !n.read && st.rowUnread]} testID={"bildirim-" + n.id}>
        <View style={[st.icon, { backgroundColor: n.read ? m.bg : C.surface }]}>
          <Ionicons name={m.icon} size={18} color={m.color} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontWeight: n.read ? "700" : "900", fontSize: 14, color: C.ink, flex: 1 }} numberOfLines={1}>
              {n.title}
            </Text>
            <Text style={{ fontSize: 11, color: n.read ? C.faint : C.pitch, marginLeft: 8 }}>{n.time}</Text>
          </View>
          <Text style={{ fontSize: 13, color: n.read ? C.faint : C.ink, marginTop: 2, lineHeight: 18 }} numberOfLines={2}>
            {n.body}
          </Text>
          {kapaliMi(n) && (
            <View style={st.kapaliCip} testID={"bildirim-kapandi-" + n.id} accessibilityLabel={t("Maç kapandı")}>
              <Ionicons name="lock-closed-outline" size={11} color={C.faint} />
              <Text style={{ color: C.faint, fontSize: 11, fontWeight: "800" }}>{t("Kapandı")}</Text>
            </View>
          )}
          {renderAnswer(n)}
          {n.type === "seri_acilamadi" && onSeriAc && (
            <TouchableOpacity onPress={() => onSeriAc(n)} style={st.taskBtn} accessibilityRole="button" testID={"bildirim-seri-ac-" + n.id}>
              <Text style={{ color: onAccent(), fontWeight: "900", fontSize: 13 }}>{t("İlanı aç")}</Text>
            </TouchableOpacity>
          )}
        </View>
        {!n.read && <View style={st.dot} />}
      </TouchableOpacity>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }}>
      <View style={st.header}>
        <IconButton icon={BACK_ICON} label={t("Geri")} onPress={onBack} size={24} bleed style={{ marginRight: 8 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>{t("Bildirimler")}</Text>
          <Text style={{ color: C.mist, fontSize: 11 }}>
            {loading && notifications.length === 0 ? t("Yükleniyor…") : unread > 0 ? `${unread} okunmamış` : "Hepsi okundu"}
          </Text>
        </View>
        {unread > 0 && (
          <TouchableOpacity onPress={onReadAll} style={st.readAll}>
            <Ionicons name="checkmark-done" size={15} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>{t("Tümünü oku")}</Text>
          </TouchableOpacity>
        )}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item, i) => String(item.id || i)}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.pitch} colors={[C.pitch]} /> : undefined}
        ListHeaderComponent={<>{serit}{error ? (
          <TouchableOpacity onPress={onRetry || refresh} style={st.error} accessibilityRole="button" testID="bildirim-hata">
            <Ionicons name="alert-circle-outline" size={18} color={C.danger} />
            <Text style={{ flex: 1, color: C.ink, fontSize: 13, fontWeight: "700" }}>
              {t("Bildirimler yüklenemedi")} · <Text style={{ color: C.kit, fontWeight: "900" }}>{t("Tekrar dene")}</Text>
            </Text>
          </TouchableOpacity>
        ) : null}</>}
        renderSectionHeader={({ section }) => (
          <Text style={st.section}>{section.key === "bekleyen" ? t("BEKLEYEN İŞLER") : t(GRUP_BASLIK[section.key])}</Text>
        )}
        renderItem={({ item, section }) => (section.key === "bekleyen" ? renderPending(item) : renderNotif(item))}
        ListEmptyComponent={loading ? (
          <View testID="bildirim-iskelet">
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={[st.row, { opacity: 1 - i * 0.18 }]}>
                <View style={[st.icon, { backgroundColor: C.line }]} />
                <View style={{ flex: 1, gap: 8, paddingTop: 2 }}>
                  <View style={[st.bone, { width: "62%" }]} />
                  <View style={[st.bone, { width: "88%" }]} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={st.empty}>
            <Ionicons name="notifications-off-outline" size={36} color={C.gray} />
            <Text style={{ fontWeight: "800", color: C.ink, marginTop: 10 }}>{t("Henüz bildirim yok")}</Text>
            <Text style={{ color: C.faint, fontSize: 13, marginTop: 4, textAlign: "center" }}>
              {t("Başvurular, onaylar ve maç hatırlatmaları burada görünecek.")}
            </Text>
            {onFindMatch && (
              <TouchableOpacity onPress={onFindMatch} style={[st.taskBtn, { backgroundColor: C.pitch, marginTop: 14, alignSelf: "center" }]} accessibilityRole="button" testID="bildirim-mac-ara">
                <Text style={{ color: onAccent(), fontWeight: "900", fontSize: 13 }}>{t("Maç ara")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        ListFooterComponent={
          <TouchableOpacity onPress={onSettings} style={st.footer}>
            <Ionicons name="settings-outline" size={14} color={C.faint} />
            <Text style={{ fontSize: 12, color: C.faint }}>{t("Bildirim tercihlerini Ayarlar'dan yönet")}</Text>
          </TouchableOpacity>
        }
      />
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  kapaliCip: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: C.line, opacity: 0.85 },
  header: { backgroundColor: C.turf, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12 },
  readAll: {
    flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6,
  },
  section: { fontSize: 11.5, fontWeight: "900", letterSpacing: 0.8, color: C.faint, marginTop: 6, marginBottom: 8 },
  task: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: C.kitSoft, borderRadius: 16, padding: 14, marginBottom: 10 },
  taskIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: C.surface },
  taskBtn: { alignSelf: "flex-start", backgroundColor: C.kit, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, marginTop: 10 },
  row: {
    flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: C.surface,
    borderRadius: 16, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.line,
  },
  // Okunmamış satır: tema tokenı (açık #E1F2E9, koyu #173125) — eskiden sabit açık renkti, koyu temada yazı okunmuyordu
  rowUnread: { borderColor: C.pitchSoft, backgroundColor: C.pitchSoft, borderLeftWidth: 3, borderLeftColor: C.pitch },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.pitch, marginTop: 6 },
  pill: { minHeight: 40, minWidth: 84, borderRadius: 999, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  pillOn: { backgroundColor: C.pitch },
  pillOff: { borderWidth: 1.5, borderColor: C.line, backgroundColor: C.surface },
  bone: { height: 10, borderRadius: 5, backgroundColor: C.line },
  error: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.danger, padding: 12, marginBottom: 12 },
  empty: { alignItems: "center", padding: 32, marginTop: 20 },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 16 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
