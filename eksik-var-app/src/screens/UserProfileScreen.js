import React from "react";
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { ARAMA_AKTIF } from "../config";
import { C, onThemeChange } from "../theme";
import { Avatar, Stars, BACK_ICON, IconButton, RolRozeti, GuvenRozeti, YorumMenu } from "../components";
import { posLabel, relInfo, guvenInfo, CATEGORIES, timeAgo } from "../data";
import { earnedBadges } from "../badges";

export default function UserProfileScreen({ user, comments = [], rules, blocked = false, loading = false,
  onBack, onMessage, onCall, onBlock, onReport, onInvite, onTeamInvite = null, listing = null, posts = [], onOffer = null,
  meId = null, onReportReview = null, onBlockReviewer = null }) {
  if (!user) return null;
  const ri = relInfo(user);
  const confirmBlock = () =>
    blocked ? onBlock(user)
      : Alert.alert(t("Engelle"), `${user.name} artık sana yazamaz, arayamaz; etkinliklerini görmezsin.`,
          [{ text: t("Vazgeç"), style: "cancel" }, { text: t("Engelle"), style: "destructive", onPress: () => onBlock(user) }]);

  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }}>
      <View style={st.header}>
        <IconButton icon={BACK_ICON} label={t("Geri")} onPress={onBack} size={24} style={st.back} />
        {(user.favCats || []).length > 0 && (
          <View style={{ position: "absolute", right: 14, top: 58, backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, flexDirection: "row", gap: 3 }}>
            {(user.favCats || []).slice(0, 4).map((cid) => (
              <Text key={cid} style={{ fontSize: 13 }}>{(CATEGORIES.find((c) => c.id === cid) || {}).icon}</Text>
            ))}
          </View>
        )}
        <Avatar name={user.name} uri={user.avatar} size={88} />
        <Text style={st.name}>{user.name}</Text>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 4, marginBottom: 2 }}>
          <GuvenRozeti user={user} light />
          <RolRozeti user={user} light />
        </View>
        <Text style={{ color: C.mist, fontSize: 13 }}>
          @{user.username}{user.city ? ` · ${user.district ? user.district + ", " : ""}${user.city}` : ""}{user.level && user.level !== "Farketmez" ? ` · ${user.level}` : ""}
        </Text>
        {user.bio ? <Text style={{ color: "#fff", fontSize: 12, marginTop: 4, textAlign: "center", paddingHorizontal: 24 }}>{user.bio}</Text> : null}
        <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
          {user.verified && (
            <View style={st.tag}><Ionicons name="shield-checkmark" size={12} color={C.star} /><Text style={st.tagText}>{t("Doğrulanmış")}</Text></View>
          )}
          {user.role === "organizator" && (<View style={st.tag}><Text style={st.tagText}>{t("Organizatör")}</Text></View>)}
          {user.mvpCount > 0 && (<View style={[st.tag, { backgroundColor: "rgba(245,179,1,0.25)" }]}><Text style={st.tagText}>🏆 MVP ×{user.mvpCount}</Text></View>)}
          {user.paymentStats && user.paymentStats.pct != null && (<View style={st.tag}><Text style={st.tagText}>💳 Ödeme %{user.paymentStats.pct}</Text></View>)}
          {user.totals && (user.totals.goals > 0 || user.totals.assists > 0) && (<View style={st.tag}><Text style={st.tagText}>⚽ {user.totals.goals} gol · 🎯 {user.totals.assists} asist</Text></View>)}
          {user.teamName && (<View style={[st.tag, { backgroundColor: "rgba(244,96,12,0.25)" }]}><Text style={st.tagText}>🆚 {user.teamName}{user.teamMatches ? ` · ${user.teamMatches} maç` : ""}</Text></View>)}
          {blocked && (<View style={[st.tag, { backgroundColor: C.kit }]}><Text style={st.tagText}>{t("Engelledin")}</Text></View>)}
        </View>
        {(() => { const eb = earnedBadges(user); return eb.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 8, paddingHorizontal: 20 }}>
            {eb.map((b) => (<View key={b.id} style={st.tag}><Text style={st.tagText}>{b.icon} {t(b.title)}</Text></View>))}
          </View>
        ); })()}
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <View style={st.statsRow}>
          <View style={st.statBox}>
            <Stars value={user.rating || 0} size={13} />
            <Text style={st.statBig}>{user.rating ? user.rating : "–"}</Text>
            <Text style={st.statSub}>{user.count || 0} değerlendirme</Text>
          </View>
          <View style={st.statBox}>
            <Ionicons name={guvenInfo(user).isNew ? "leaf-outline" : "shield-checkmark"} size={16} color={guvenInfo(user).renk} />
            <Text style={[st.statBig, { color: guvenInfo(user).renk, fontSize: guvenInfo(user).isNew ? 13 : 17 }]}>{guvenInfo(user).isNew ? ri.text : guvenInfo(user).puan}</Text>
            <Text style={st.statSub}>{guvenInfo(user).isNew ? "güven puanı (henüz yok)" : `güven · katılım %${ri.pct ?? user.rel}${user.odemePct != null ? ` · ödeme %${Math.round(user.odemePct)}` : ""}`}</Text>
          </View>
          <View style={st.statBox}>
            <Ionicons name="football-outline" size={16} color={C.turfText} />
            <Text style={st.statBig}>{user.joined != null ? user.joined : "–"}</Text>
            <Text style={st.statSub}>{user.organized != null ? `${user.organized} organizasyon` : "katılım"}</Text>
          </View>
        </View>

        {rules && !user.isMe && (
          <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 18, marginTop: 14 }}>
            <TouchableOpacity disabled={!rules.canMessage} onPress={() => onMessage(user)}
              style={[st.btn, { backgroundColor: C.pitchSoft }, !rules.canMessage && { opacity: 0.4 }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={16} color={C.turfText} />
              <Text style={[st.btnText, { color: C.turfText }]}>{t("Mesaj")}</Text>
            </TouchableOpacity>
            {ARAMA_AKTIF && (
              <TouchableOpacity disabled={!rules.canCall} onPress={() => onCall(user)}
                style={[st.btn, { backgroundColor: C.pitch }, !rules.canCall && { opacity: 0.4 }]}>
                <Ionicons name="call" size={16} color="#fff" />
                <Text style={[st.btnText, { color: "#fff" }]}>{t("Ara")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {rules && !!(rules.messageReason || rules.callReason) && (
          <Text style={st.reason}>{rules.messageReason || rules.callReason}</Text>
        )}
        {onInvite && !user.isMe && !blocked && (
          <TouchableOpacity onPress={() => onInvite(user)} style={[st.btn, { backgroundColor: C.kitSoft, marginHorizontal: 18, marginTop: 10 }]}>
            <Ionicons name="person-add-outline" size={17} color={C.kit} />
            <Text style={[st.btnText, { color: C.kit }]}>{"\u26BD "}{t("Maç kadrosuna çağır")}</Text>
          </TouchableOpacity>
        )}

        <View style={st.card}>
          {listing && (
            <View style={[st.card, { borderWidth: 1.5, borderStyle: "dashed", borderColor: C.kit }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ fontSize: 18 }}>{(CATEGORIES.find((c) => c.id === listing.cat) || {}).icon || "🏪"}</Text>
                <Text style={[st.cardTitle, { color: C.kit }]}>{t("TRANSFER PAZARI")} · {t("VİTRİNDE")}</Text>
              </View>
              {(listing.positions || []).length > 0 && (
                <Text style={{ fontSize: 13, fontWeight: "800", color: C.ink, marginTop: 6 }}>{listing.positions.map((x) => posLabel(x)).join(" · ")}</Text>
              )}
              {!!listing.bio && <Text style={{ fontSize: 13, color: C.faint, marginTop: 4, lineHeight: 18 }}>{listing.bio}</Text>}
              {onOffer && (
                <TouchableOpacity onPress={onOffer} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: C.kit, borderRadius: 12, paddingVertical: 11, marginTop: 10 }}>
                  <Text style={{ fontSize: 15 }}>💌</Text>
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 13 }}>{t("Teklif gönder")}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {posts.length > 0 && (
            <View style={st.card}>
              <Text style={st.cardTitle}>{t("SON PAYLAŞIMLARI")}</Text>
              {posts.slice(0, 3).map((p) => (
                <View key={p.id} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 8, marginTop: 8 }}>
                  {!!p.caption && <Text style={{ fontSize: 13, color: C.ink, lineHeight: 18 }} numberOfLines={2}>{p.caption}</Text>}
                  <Text style={{ fontSize: 11, color: C.faint, marginTop: 3 }}>{p.image ? "📷 " : p.video ? "🎬 " : ""}{timeAgo(p.createdAt)} · ❤️ {(p.likes || []).length}</Text>
                </View>
              ))}
            </View>
          )}
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={st.cardTitle}>{t("HAKKINDA SÖYLENENLER")}</Text>
            <Text style={{ fontSize: 12, fontWeight: "800", color: C.faint }}>{comments.length} yorum</Text>
          </View>
          {loading && <ActivityIndicator color={C.pitch} style={{ marginTop: 12 }} />}
          {!loading && comments.length === 0 && (
            <Text style={{ color: C.faint, fontSize: 13, marginTop: 8 }}>{t("Henüz yorum yok. Birlikte oynadıktan sonra ilk yorumu sen yazabilirsin.")}</Text>
          )}
          {comments.map((c, i) => (
            <View key={c.id || i} style={[st.comment, i === comments.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Avatar name={c.from} uri={c.avatar} size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "800", fontSize: 13, color: C.ink }}>{c.from}</Text>
                  {c.event ? <Text style={{ fontSize: 11, color: C.faint }}>{c.event}{c.time ? ` · ${c.time}` : ""}</Text> : null}
                </View>
                <Stars value={c.stars} size={11} />
                <YorumMenu yorum={c} meId={meId} onReport={onReportReview} onBlock={onBlockReviewer} />
              </View>
              {c.text ? <Text style={{ fontSize: 13, color: C.ink, marginTop: 6, lineHeight: 18 }}>"{c.text}"</Text> : null}
            </View>
          ))}
        </View>

        {!user.isMe && onBlock && (
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 22, marginTop: 16 }}>
            <TouchableOpacity onPress={confirmBlock} style={st.minor}>
              <Ionicons name={blocked ? "lock-open-outline" : "ban-outline"} size={14} color={C.faint} />
              <Text style={st.minorText}>{blocked ? "Engeli kaldır" : "Engelle"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onReport(user)} style={st.minor}>
              <Ionicons name="flag-outline" size={14} color={C.faint} />
              <Text style={st.minorText}>{t("Şikayet et")}</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.turf, alignItems: "center", paddingTop: 6, paddingBottom: 40 },
  back: { alignSelf: "flex-start", marginTop: -4, marginBottom: -4 },
  name: { color: "#fff", fontWeight: "900", fontSize: 20, marginTop: 10 },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  statsRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, marginTop: 12 },
  statBox: { flex: 1, backgroundColor: C.surface, borderRadius: 18, paddingVertical: 16, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", gap: 4, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  statBig: { fontSize: 17, fontWeight: "900", color: C.turfText },
  statSub: { fontSize: 10.5, color: C.faint, textAlign: "center", lineHeight: 13 },
  btn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 12 },
  btnText: { fontWeight: "900", fontSize: 14 },
  reason: { textAlign: "center", fontSize: 12, color: C.faint, marginTop: 8, marginHorizontal: 18 },
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 14, marginHorizontal: 18, marginTop: 14 },
  cardTitle: { fontSize: 11, fontWeight: "900", letterSpacing: 0.8, color: C.turfText },
  comment: { borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 10 },
  minor: { flexDirection: "row", alignItems: "center", gap: 4 },
  minorText: { fontSize: 12, fontWeight: "700", color: C.faint },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
