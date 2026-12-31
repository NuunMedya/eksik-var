import React, { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, TextInput, KeyboardAvoidingView, Platform, ActivityIndicator, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { Avatar, BACK_ICON, IconButton } from "../components";

const MVP_GORUNEN = 4; // MVP çiplerinde ilk 4 kişi; kalanlar "+N" ile açılır
const GERI_AL_MS = 5000;

// Çip adı: aynı ilk adı taşıyan başka biri varsa "Ahmet K.", yoksa yalnız "Ahmet".
export function chipNames(people) {
  const ilk = (p) => String(p.name || "").trim().split(/\s+/)[0] || "Oyuncu";
  const say = {};
  people.forEach((p) => { const k = ilk(p).toLocaleLowerCase("tr"); say[k] = (say[k] || 0) + 1; });
  return Object.fromEntries(people.map((p) => {
    const parcalar = String(p.name || "").trim().split(/\s+/);
    const ad = ilk(p);
    if (say[ad.toLocaleLowerCase("tr")] < 2 || parcalar.length < 2) return [p.id, ad];
    return [p.id, `${ad} ${parcalar[parcalar.length - 1][0].toLocaleUpperCase("tr")}.`];
  }));
}

export default function RateScreen({ event, people, onBack, onSubmit, mvpEnabled = true, myMvpVote = null, mvpHaric = [] }) {
  // Varsayılan 0 yıldız: dokunulmayan kişiye puan gönderilmez.
  const [ratings, setRatings] = useState(() => Object.fromEntries(people.map((p) => [p.id, { stars: 0, comment: "" }])));
  const [mvp, setMvp] = useState(myMvpVote);
  const [mvpAcik, setMvpAcik] = useState(false);
  const [geriAl, setGeriAl] = useState(null); // { label, prev }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const geriAlTimer = useRef(null);
  useEffect(() => () => clearTimeout(geriAlTimer.current), []);

  const set = (id, patch) => { setError(null); setRatings((r) => ({ ...r, [id]: { stars: 0, comment: "", ...(r[id] || {}), ...patch } })); };
  const total = people.length;
  const rated = Object.values(ratings).filter((r) => r.stars > 0).length;
  const unrated = total - rated;
  const yeniMvp = mvpEnabled && mvp && mvp !== myMvpVote && !mvpHaric.includes(mvp);
  const canSubmit = !busy && (rated > 0 || !!yeniMvp);
  const names = chipNames(people);

  const topluVer = (stars) => {
    const prev = ratings;
    setError(null);
    setRatings((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, stars }])));
    clearTimeout(geriAlTimer.current);
    setGeriAl({ label: stars ? t("Herkese {p0} yıldız verildi", { p0: stars }) : t("Tüm puanlar temizlendi"), prev });
    geriAlTimer.current = setTimeout(() => setGeriAl(null), GERI_AL_MS);
  };
  const geriAlYap = () => {
    if (!geriAl || busy) return;
    clearTimeout(geriAlTimer.current);
    setRatings(geriAl.prev);
    setGeriAl(null);
  };

  const gonder = async () => {
    if (!canSubmit) return;
    clearTimeout(geriAlTimer.current); setGeriAl(null); // gönderilen anlık görüntü sonradan geri alınamasın
    setBusy(true); setError(null);
    try {
      await onSubmit(ratings, yeniMvp ? mvp : null);
    } catch (e) {
      setError(t("Puanlar gönderilemedi. Bağlantını kontrol edip tekrar dene."));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <View style={st.header}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton testID="rate-back" icon={BACK_ICON} label={t("Geri")} onPress={onBack} size={24} bleed style={{ marginRight: 8 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>{t("Takım arkadaşlarını puanla")}</Text>
          <Text style={{ color: C.mist, fontSize: 11 }} numberOfLines={1}>{event.title} · {event.date}</Text>
        </View>
      </View>
      {total > 0 && (
        <View style={{ marginTop: 12 }} testID="rate-progress">
          <View style={st.track}>
            <View style={[st.fill, { width: `${Math.round((rated / total) * 100)}%` }]} />
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
            <Text style={st.progText}>{t("{p0} / {p1} puanlandı", { p0: rated, p1: total })}</Text>
            {unrated > 0 && <Text style={st.progText}>{t("{p0} kişi puansız kalacak", { p0: unrated })}</Text>}
          </View>
        </View>
      )}
    </View>
  );

  if (!total) {
    return (
      <View style={{ flex: 1, backgroundColor: C.chalk }}>
        {header}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }} testID="rate-empty">
          <Text style={{ fontSize: 32 }}>⭐</Text>
          <Text style={{ fontSize: 15, fontWeight: "800", color: C.ink, marginTop: 8, textAlign: "center" }}>{t("Bu maçta puanlanacak kimse yok")}</Text>
          <TouchableOpacity onPress={onBack} style={[st.cta, { marginTop: 16, paddingHorizontal: 28 }]}>
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>{t("Geri")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // MVP çipleri: seçili kişi her zaman görünür; kalabalıkta "+N" ile açılır.
  // 'gelmedi' işaretlenenler aday değil (sunucu da reddeder); verilmiş oy görünür kalır
  const adaylar = people.filter((p) => p.id === myMvpVote || !mvpHaric.includes(p.id));
  const mvpListe = mvpAcik || adaylar.length <= MVP_GORUNEN + 1 ? adaylar : (() => {
    const ilk = adaylar.slice(0, MVP_GORUNEN);
    const secili = adaylar.find((p) => p.id === mvp);
    return secili && !ilk.includes(secili) ? [secili, ...ilk.slice(0, MVP_GORUNEN - 1)] : ilk;
  })();
  const gizli = adaylar.length - mvpListe.length;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.chalk }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {header}

      <ScrollView testID="rate-list" contentContainerStyle={{ padding: 18, paddingBottom: 170 }} keyboardShouldPersistTaps="handled" pointerEvents={busy ? "none" : "auto"}>
        <Text style={st.note}>
          {t("Yalnız dokunduğun yıldızlar gönderilir. Puanlamadıkların ortalamayı etkilemez. Puanlar adınla görünür.")}
        </Text>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
          <TouchableOpacity testID="rate-all-5" onPress={() => topluVer(5)} style={st.quick}><Text style={st.quickText}>{t("Hepsine 5 ⭐")}</Text></TouchableOpacity>
          <TouchableOpacity testID="rate-all-4" onPress={() => topluVer(4)} style={st.quick}><Text style={st.quickText}>{t("Hepsine 4")}</Text></TouchableOpacity>
          {rated > 0 && <TouchableOpacity testID="rate-clear" onPress={() => topluVer(0)} style={st.quick}><Text style={st.quickText}>{t("Temizle")}</Text></TouchableOpacity>}
        </View>
        {mvpEnabled && (
          <View style={[st.card, { borderWidth: 1.5, borderColor: C.star }]}>
            <Text style={{ fontWeight: "900", fontSize: 14, color: C.ink }}>{t("🏆 Maçın oyuncusu (MVP)")}</Text>
            <Text style={{ fontSize: 12, color: C.faint, marginTop: 2, marginBottom: 8 }}>
              {myMvpVote ? t("Oyunu verdin · 48 saat sonra sayılır") : t("Bir kişi seç. Oylar 48 saat sonra sayılır, kazanan profilinde rozet kazanır.")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {mvpListe.map((p) => {
                const secili = mvp === p.id;
                return (
                  <TouchableOpacity key={"mvp-" + p.id} testID={"mvp-chip-" + p.id} disabled={!!myMvpVote} onPress={() => setMvp(p.id)}
                    style={[st.mvpChip, secili && { backgroundColor: C.star, borderColor: C.star }, !!myMvpVote && !secili && { opacity: 0.5 }]}>
                    <Text style={{ fontSize: 12, fontWeight: "800", color: secili ? "#3A2A00" : C.ink }}>{secili ? "✓ " : ""}{names[p.id]}</Text>
                  </TouchableOpacity>
                );
              })}
              {gizli > 0 && (
                <TouchableOpacity testID="mvp-more" onPress={() => setMvpAcik(true)} style={st.mvpChip}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: C.ink }}>+{gizli}</Text>
                </TouchableOpacity>
              )}
            </View>
            {!myMvpVote && adaylar.length < people.length ? (
              <Text testID="mvp-gelmedi-not" style={{ fontSize: 11.5, color: C.faint, marginTop: 8 }}>{t("Gelmedi işaretlenenler MVP seçilemez")}</Text>
            ) : null}
          </View>
        )}
        {people.map((p) => {
          const r = ratings[p.id] || { stars: 0, comment: "" };
          const puanli = r.stars > 0;
          return (
            <View key={p.id} style={st.card} testID={"rate-card-" + p.id}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Avatar name={p.name} uri={p.avatar} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "800", fontSize: 14, color: C.ink }}>{p.name}</Text>
                  <Text style={{ fontSize: 11, color: C.faint }}>
                    {p.role === "organizator" ? t("Organizatör") : t("Kadro")} · şu an ★ {p.rating} ({p.count})
                  </Text>
                </View>
                <View style={[st.tag, puanli ? { backgroundColor: C.pitchSoft } : { backgroundColor: C.chalk }]}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: puanli ? C.pitch : C.faint }}>{puanli ? t("Puanladın") : t("Puanlamadın")}</Text>
                </View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 10 }}>
                <View style={{ flexDirection: "row", gap: 10, flex: 1 }}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <TouchableOpacity key={i} testID={`star-${p.id}-${i}`} onPress={() => set(p.id, { stars: i })} hitSlop={8} accessibilityLabel={t("{p0} yıldız", { p0: i })}>
                      <Ionicons name={i <= r.stars ? "star" : "star-outline"} size={30} color={i <= r.stars ? C.star : C.line} />
                    </TouchableOpacity>
                  ))}
                </View>
                {puanli ? (
                  <TouchableOpacity testID={"rate-skip-" + p.id} onPress={() => set(p.id, { stars: 0 })} hitSlop={8}>
                    <Text style={st.skip}>{t("Kaldır")}</Text>
                  </TouchableOpacity>
                ) : (
                  <Text style={st.skip}>{t("Atla")}</Text>
                )}
              </View>
              {puanli && (
                <TextInput
                  value={r.comment}
                  onChangeText={(v) => set(p.id, { comment: v })}
                  maxLength={200}
                  placeholder={t("Yorum (isteğe bağlı): dakiklik, oyun, saygı…")}
                  placeholderTextColor={C.placeholder}
                  style={st.input}
                />
              )}
            </View>
          );
        })}
      </ScrollView>

      {geriAl && (
        <View style={st.snack} testID="rate-undo-bar">
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13, flex: 1 }}>{geriAl.label}</Text>
          <TouchableOpacity testID="rate-undo" onPress={geriAlYap} hitSlop={8}>
            <Text style={{ color: "#6FD39C", fontWeight: "900", fontSize: 13 }}>{t("Geri al")}</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={st.bottomBar}>
        {error && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 }} testID="rate-error">
            <Ionicons name="alert-circle" size={16} color={C.danger} />
            <Text style={{ color: C.danger, fontSize: 12, fontWeight: "700", flex: 1 }}>{error}</Text>
          </View>
        )}
        <TouchableOpacity testID="rate-submit" disabled={!canSubmit} onPress={gonder} style={[st.cta, !canSubmit && !busy && { opacity: 0.45 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={error ? "refresh" : "star"} size={16} color="#fff" />}
          <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>
            {busy ? t("Gönderiliyor…")
              : error ? t("Tekrar dene")
              : !canSubmit ? t("En az bir kişiyi puanla")
              : [rated ? t("{p0} puanı gönder", { p0: rated }) : t("Gönder"), yeniMvp ? t("MVP oyu") : null].filter(Boolean).join(" · ")}
          </Text>
        </TouchableOpacity>
        {unrated > 0 && rated > 0 && (
          <Text style={st.foot}>{t("Puanlamadığın {p0} kişiye bir şey gönderilmez", { p0: unrated })}</Text>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.turf, paddingHorizontal: 14, paddingVertical: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.14)", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.pitch },
  progText: { color: C.mist, fontSize: 12, fontWeight: "800" },
  note: { fontSize: 12, color: C.faint, lineHeight: 17, marginBottom: 12 },
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.line },
  tag: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  skip: { fontSize: 12, fontWeight: "800", color: C.faint },
  quick: { flex: 1, alignItems: "center", backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingVertical: 8 },
  quickText: { fontSize: 12, fontWeight: "800", color: C.turfText },
  mvpChip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  input: { marginTop: 10, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, color: C.ink },
  snack: { position: "absolute", left: 14, right: 14, bottom: 118, backgroundColor: C.pitchDark, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  bottomBar: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line, padding: 14 },
  cta: { backgroundColor: C.pitch, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14 },
  foot: { fontSize: 11, color: C.faint, textAlign: "center", marginTop: 6 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
