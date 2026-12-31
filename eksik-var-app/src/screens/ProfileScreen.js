import React from "react";
import { View, Text, TouchableOpacity, ScrollView, Alert, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { ARAMA_AKTIF } from "../config";
import { C, onThemeChange } from "../theme";
import { MODE_LABEL, DEFAULT_SETTINGS } from "../data";
import { badgesFor } from "../badges";
import { guvenInfo } from "../data";
import { AvatarPicker, RolRozeti, GuvenRozeti, Stars, YorumMenu } from "../components";
import { chooseAvatar } from "../avatar";

export default function ProfileScreen({ user, pendingRate, onRate, onLogout, onSettings, onInvite, onAvatar, settings = DEFAULT_SETTINGS, events = [], team = null, onTeam = () => {}, marketMine = null, onMarket = () => {}, onOpenEvent = () => {}, onPositionsChange = () => {}, onEdit = () => {}, onBringTeam = () => {}, onBosSaat = () => {}, comments = [], onReportReview = null, onBlockReviewer = null }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.chalk }} contentContainerStyle={{ paddingBottom: 120 }}>
      <View style={st.header}>
        <View style={{ marginBottom: 8, padding: 4, borderRadius: 50, backgroundColor: "rgba(255,255,255,0.16)" }}>
          <AvatarPicker name={user.name} uri={user.avatar} size={84} light onPress={() => chooseAvatar(user.avatar, onAvatar)} />
        </View>
        {!user.avatar && (
          <Text style={{ color: C.mist, fontSize: 11, marginBottom: 4 }}>{t("Fotoğraf eklemek için dokun")}</Text>
        )}
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 19 }}>{user.name}</Text>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 4, marginBottom: 2 }}>
          <GuvenRozeti user={user} light />
          <RolRozeti user={user} light />
        </View>
        <Text style={{ color: C.mist, fontSize: 13 }}>
          @{user.username} · {user.district ? `${user.district}, ` : ""}{user.city}{user.level && user.level !== "Farketmez" ? ` · ${user.level}` : ""}
        </Text>
        {user.bio ? <Text style={{ color: "#fff", fontSize: 12, marginTop: 4, textAlign: "center", paddingHorizontal: 24 }}>{user.bio}</Text> : null}
        {user.totals && (user.totals.goals > 0 || user.totals.assists > 0) && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>⚽ {user.totals.goals} gol · 🎯 {user.totals.assists} asist</Text>
          </View>
        )}
        {user.mvpCount > 0 && (
          <TouchableOpacity onPress={() => Alert.alert(t("MVP"), t("Tamamlanan maçlarda takım arkadaşların 'maçın oyuncusu' oyu verir; oylar 48 saat sonra sayılır, en çok oyu alan MVP olur."))} style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6, backgroundColor: "rgba(245,179,1,0.18)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ fontSize: 12 }}>🏆</Text>
            <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>MVP ×{user.mvpCount}</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={st.statsRow}>
        {[
          { top: `★ ${user.rating}`, label: "Puan", sub: `${user.count} değerlendirme`, renk: C.star },
          { top: guvenInfo(user).isNew ? "Yeni" : String(guvenInfo(user).puan), label: "Güven puanı", sub: user.odemePct != null ? `katılım %${user.rel} · ödeme %${Math.round(user.odemePct)}` : `katılım %${user.rel}`, renk: guvenInfo(user).isNew ? C.faint : guvenInfo(user).renk },
          { top: String(user.joined), label: "Katılım", sub: `${user.organized} organizasyon`, renk: C.kit },
        ].map((s, i) => (
          <View key={i} style={[st.statBox, { borderTopWidth: 3, borderTopColor: s.renk }]}>
            <Text style={{ fontSize: 17, fontWeight: "900", color: s.renk }}>{s.top}</Text>
            <Text style={{ fontSize: 12, fontWeight: "800", color: C.ink }}>{s.label}</Text>
            <Text style={{ fontSize: 11, color: C.faint, textAlign: "center" }}>{s.sub}</Text>
          </View>
        ))}
      </View>

      {pendingRate && (
        <View style={st.pending} testID="profile-pending-rate">
          <Text style={{ fontWeight: "900", fontSize: 13, color: C.ink }}>{t("⭐ Bekleyen puanlama")}</Text>
          <Text style={{ fontSize: 13, color: C.faint, marginTop: 4, lineHeight: 19 }}>
            "{pendingRate.title}" tamamlandı — takım arkadaşlarını puanla, topluluk puanları herkes için işlesin.
          </Text>
          <TouchableOpacity testID="profile-rate-now" onPress={() => onRate(pendingRate.id)} style={st.rateBtn}>
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 13 }}>{t("Şimdi puanla")}</Text>
          </TouchableOpacity>
        </View>
      )}


      <TouchableOpacity onPress={onEdit} activeOpacity={0.85}
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.kit, borderRadius: 14, marginHorizontal: 18, marginTop: 12, paddingVertical: 13 }}>
        <Text style={{ fontSize: 15 }}>✏️</Text>
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>{t("Profili düzenle")}</Text>
      </TouchableOpacity>


      {comments.length > 0 && (
        <View style={st.card} testID="profil-yorumlar">
          <Text style={st.cardTitle}>💬 {t("HAKKINDA SÖYLENENLER")}</Text>
          {comments.slice(0, 3).map((c, i, arr) => (
            <View key={c.id || i} style={{ paddingVertical: 6, borderBottomWidth: i === arr.length - 1 ? 0 : 1, borderBottomColor: C.line }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontWeight: "800", fontSize: 12.5, color: C.ink, flex: 1 }} numberOfLines={1}>{c.from}</Text>
                <Stars value={c.stars} size={11} />
                <YorumMenu yorum={c} meId={user && user.id} onReport={onReportReview} onBlock={onBlockReviewer} />
              </View>
              {!!c.text && <Text style={{ fontSize: 12.5, color: C.faint, marginTop: 2 }}>"{c.text}"</Text>}
            </View>
          ))}
        </View>
      )}

      {(() => { const list = badgesFor(user); const earned = list.filter((b) => b.earned).length; return (
        <View style={st.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={st.cardTitle}>{t("ROZETLER")}</Text>
            <Text style={{ fontSize: 12, fontWeight: "800", color: C.faint }}>{earned}/{list.length}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 4 }}>
            {[...list].sort((x, y) => (y.earned ? 1 : 0) - (x.earned ? 1 : 0)).map((b) => (
              <TouchableOpacity
                key={b.id}
                onPress={() => Alert.alert(`${b.icon} ${t(b.title)}`, `${t(b.desc)}\n\n${b.earned ? t("Kazanıldı ✓") : t("İlerleme: {p0}/{p1}", { p0: b.value, p1: b.goal })}`)}
                style={{ width: 74, alignItems: "center", opacity: b.earned ? 1 : 0.45 }}
              >
                <View style={[st.badgeCell, b.earned && { backgroundColor: C.pitchSoft, borderColor: C.pitch }]}>
                  <Text style={{ fontSize: 22 }}>{b.icon}</Text>
                </View>
                <Text style={{ fontSize: 10, fontWeight: "800", color: C.ink, marginTop: 3, textAlign: "center" }} numberOfLines={1}>{t(b.title)}</Text>
                {!b.earned && <Text style={{ fontSize: 9, color: C.faint }}>{b.value}/{b.goal}</Text>}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ); })()}


      {user.role === "isletme" && (
        <TouchableOpacity onPress={onBosSaat} style={st.settingsRow}>
          <View style={[st.settingsIcon, { backgroundColor: "#E7ECFE" }]}>
            <Text style={{ fontSize: 16 }}>🏟️</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "800", fontSize: 14, color: C.ink }}>{t("Boş saatlerim")}</Text>
            <Text style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>
              {user.roleStatus === "onayli" ? t("Dolmayan saatini ilan et, organizatörler alsın") : t("İşletme onayı bekleniyor")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.gray} />
        </TouchableOpacity>
      )}
      <TouchableOpacity onPress={onSettings} style={st.settingsRow}>
        <View style={st.settingsIcon}>
          <Ionicons name="settings-outline" size={18} color={C.turfText} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "800", fontSize: 14, color: C.ink }}>{t("Ayarlar")}</Text>
          <Text style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>
            {ARAMA_AKTIF ? MODE_LABEL[settings.contact.mode] : t("Mesajlar açık")} · {settings.contact.scope === "herkes" ? "herkes ulaşabilir" : "sadece kadrom"}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={C.gray} />
      </TouchableOpacity>

      <TouchableOpacity onPress={onInvite} style={st.inviteRow}>
        <View style={[st.settingsIcon, { backgroundColor: C.kitSoft }]}>
          <Ionicons name="gift-outline" size={18} color={C.kit} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "800", fontSize: 14, color: C.ink }}>{t("Arkadaşını davet et")}</Text>
          <Text style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>{user.davetSayisi > 0 ? t("{p0} kişi senin linkinle katıldı · eksikvarapp.com/d/{p1}", { p0: user.davetSayisi, p1: user.username }) : t("Linkin: eksikvarapp.com/d/{p0} · 3 davet = 🎟️ rozet", { p0: user.username })}</Text>
        </View>
        <Ionicons name="share-social-outline" size={18} color={C.kit} />
      </TouchableOpacity>

      <TouchableOpacity onPress={onLogout} style={st.logout}>
        <Ionicons name="log-out-outline" size={16} color={C.danger} />
        <Text style={{ color: C.danger, fontWeight: "800", fontSize: 13 }}>{t("Çıkış yap")}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.turf, alignItems: "center", paddingTop: 22, paddingBottom: 30 },
  avatar: {
    width: 76, height: 76, borderRadius: 38,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center", justifyContent: "center", marginBottom: 8,
  },
  statsRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, marginTop: -16 },
  statBox: {
    flex: 1, backgroundColor: C.surface, borderRadius: 16, paddingVertical: 12,
    alignItems: "center", elevation: 2,
    shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 2 },
  },
  pending: {
    marginHorizontal: 18, marginTop: 14, borderRadius: 16, padding: 14,
    borderWidth: 2, borderColor: C.star, backgroundColor: "#FFFBEF",
  },
  rateBtn: {
    backgroundColor: C.turf, borderRadius: 12, alignItems: "center",
    paddingVertical: 10, marginTop: 10,
  },
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 14, marginHorizontal: 18, marginTop: 14 },
  teamRow: {
    flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface,
    borderRadius: 16, padding: 14, marginHorizontal: 18, marginTop: 14,
    borderWidth: 1.5, borderColor: C.pitchSoft,
  },
  emblem: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  badgeCell: {
    width: 48, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: C.line,
    backgroundColor: C.chalk, alignItems: "center", justifyContent: "center",
  },
  settingsRow: {
    flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface,
    borderRadius: 16, padding: 14, marginHorizontal: 18, marginTop: 14,
  },
  settingsIcon: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: C.pitchSoft,
    alignItems: "center", justifyContent: "center",
  },
  cardTitle: { fontSize: 11, fontWeight: "900", letterSpacing: 0.8, color: C.turfText, marginBottom: 4 },
  comment: { borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 10 },
  subTitle: { fontSize: 11, fontWeight: "800", color: C.faint, marginTop: 6, marginBottom: 2 },
  evRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line },
  inviteRow: {
    flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface,
    borderRadius: 16, padding: 14, marginHorizontal: 18, marginTop: 14,
    borderWidth: 1.5, borderColor: C.kitSoft,
  },
  logout: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 16,
    paddingVertical: 12, marginHorizontal: 18, marginTop: 14,
  },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
