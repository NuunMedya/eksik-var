import React, { useState, useEffect, useRef } from "react";
import { View, Text, TouchableOpacity, TextInput, FlatList, Keyboard, StyleSheet, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { ilceleri } from "../trIlIlce";
import { C, onThemeChange } from "../theme";
import { relInfo, relColor, sortDistricts } from "../data";
import { Avatar, Stars, EksikBadge, trLower, Chip } from "../components";
import PostCard from "./PostCard";
import { aktifSuzgecler, suzgecUygula, aramaDurumu, suzgecAnalizi, belirtmeEki, ilceOnerileri, ilceyleAra } from "../aramaDurum";

export default function SearchScreen({ onSearchUsers, onSearchEvents, suggestions = [], recent = [], onAddRecent, onOpenUser, onOpenEvent, posts = [], onLikePost = () => {}, onDeletePost = null, onCompose = () => {}, onOfferPost = null, onMessagePost = null, onCommentsPost = null, onEditPost = null, onArchivePost = null, onReportPost = null, onBlockPost = null, cityName = "", district = "", seed = null }) {
  // seed: { q, cat } — "Benzer maçlara bak" maçlar sekmesini ilçe + branşla açar
  const [q, setQ] = useState(seed ? seed.q || "" : "");
  const [segment, setSegment] = useState(seed ? "etkinlikler" : "kisiler");
  // Sonuçlar hangi sekmeye ait: sekme değişince eski liste yanlış satırla çizilmesin, yerine iskelet gelsin
  const [sonuc, setSonuc] = useState({ seg: seed ? "etkinlikler" : "kisiler", list: [] });
  const [postIlce, setPostIlce] = useState("Tümü");
  const [fCat, setFCat] = useState(seed && seed.cat ? seed.cat : 0); const [fFree, setFFree] = useState(false); const [fLevel, setFLevel] = useState(null);
  const suzgecler = aktifSuzgecler({ cat: fCat, free: fFree, level: fLevel });
  const suzgecTemizle = () => { setFCat(0); setFFree(false); setFLevel(null); };
  const suzgecKaldir = (id) => { if (id === "cat") setFCat(0); else if (id === "free") setFFree(false); else if (id === "level") setFLevel(null); };
  const [deneme, setDeneme] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hata, setHata] = useState(null);
  const timer = useRef(null);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.replace(/^@/, "").trim();
    if (timer.current) clearTimeout(timer.current);
    if (term.length < 2) { setSonuc({ seg: segment, list: [] }); setLoading(false); setHata(null); return; }
    setLoading(true); setHata(null);
    const my = ++seq.current;
    timer.current = setTimeout(async () => {
      try {
        const r = segment === "kisiler" ? await onSearchUsers(term) : await onSearchEvents(term);
        if (my === seq.current) setSonuc({ seg: segment, list: r || [] });
      } catch (e) { if (my === seq.current) { setSonuc({ seg: segment, list: [] }); setHata((e && e.message) || String(e)); } }
      finally { if (my === seq.current) setLoading(false); }
    }, 300);
    return () => timer.current && clearTimeout(timer.current);
  }, [q, segment, deneme]);

  const openUser = (u) => { Keyboard.dismiss(); onAddRecent && onAddRecent(u); onOpenUser(u); };
  const term = q.replace(/^@/, "").trim();

  const UserRow = ({ u }) => (
    <TouchableOpacity onPress={() => openUser(u)} style={st.row}>
      <Avatar name={u.name} uri={u.avatar} size={44} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ fontWeight: "800", fontSize: 14, color: C.ink }} numberOfLines={1}>{u.name}</Text>
          {u.verified && <Ionicons name="shield-checkmark" size={13} color={C.pitch} />}
        </View>
        <Text style={{ fontSize: 12, color: C.faint }} numberOfLines={1}>
          @{u.username}{u.city ? ` · ${u.district ? u.district + ", " : ""}${u.city}` : ""}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Stars value={u.rating || 0} size={10} />
          <Text style={{ fontSize: 12, fontWeight: "900", color: C.ink }}>{u.rating || "–"}</Text>
        </View>
        <Text style={{ fontSize: 11, fontWeight: "700", color: relColor(u) }}>{relInfo(u).text}</Text>
      </View>
    </TouchableOpacity>
  );

  const EventRow = ({ e }) => (
    <TouchableOpacity onPress={() => { Keyboard.dismiss(); onOpenEvent(e); }} style={st.row}>
      <View style={st.catBox}><Text style={{ fontSize: 18 }}>{e.cat === 2 ? "🏀" : e.cat === 3 ? "🏐" : e.cat === 4 ? "🎾" : "⚽"}</Text></View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ fontWeight: "800", fontSize: 14, color: C.ink }} numberOfLines={1}>{e.title}</Text>
        <Text style={{ fontSize: 12, color: C.faint }} numberOfLines={1}>{e.venue.split(",")[0]} · {e.district || ""}{e.district ? ", " : ""}{e.city} · {e.date}</Text>
      </View>
      <EksikBadge ev={e} />
    </TouchableOpacity>
  );

  const showEmpty = term.length < 2;
  const ham = sonuc.seg === segment ? sonuc.list : [];
  const gorunen = segment === "etkinlikler" ? suzgecUygula(ham, suzgecler) : ham;
  // Sekme değiştiyse ve yeni sonuç henüz gelmediyse yükleniyor say (bir an "sonuç yok" görünmesin)
  const durum = aramaDurumu({ loading: loading || sonuc.seg !== segment, hata, ham, gorunen });

  const SuzgecChip = ({ on, label, onPress, testID }) => (
    <TouchableOpacity onPress={onPress} testID={testID} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={[st.fChip, on && st.fOn]}>
      <Text style={{ fontSize: 12, fontWeight: "800", color: on ? C.chipOnText : C.ink }}>{label}</Text>
    </TouchableOpacity>
  );

  const Iskelet = () => (
    <View testID="arama-iskelet">
      {[0, 1, 2].map((i) => (
        <View key={i} style={st.row}>
          <View style={[st.skel, { width: 44, height: 44, borderRadius: 12 }]} />
          <View style={{ flex: 1, marginLeft: 12, gap: 8 }}>
            <View style={[st.skel, { height: 12, width: i === 1 ? "55%" : "70%" }]} />
            <View style={[st.skel, { height: 10, width: i === 2 ? "35%" : "50%" }]} />
          </View>
        </View>
      ))}
    </View>
  );

  const BosDurum = () => {
    if (durum === "hata") return (
      <View style={[st.card, { borderColor: C.danger }]} testID="arama-hata">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="warning" size={16} color={C.danger} />
          <Text style={[st.cardTitle, { color: C.danger }]}>{t("Arama yapılamadı")}</Text>
        </View>
        <Text style={st.cardBody}>{t("Bağlantı kurulamadı. Sonuç yok demek değil.")}</Text>
        <TouchableOpacity onPress={() => setDeneme((n) => n + 1)} testID="arama-tekrar-dene" accessibilityRole="button" style={[st.pill, { backgroundColor: C.danger }]}>
          <Text style={{ color: C.isDark ? C.chalk : "#fff", fontWeight: "900", fontSize: 13 }}>{t("Tekrar dene")}</Text>
        </TouchableOpacity>
      </View>
    );
    if (durum === "suzgec") {
      const { toplam, enCok } = suzgecAnalizi(ham, suzgecler);
      const adlar = suzgecler.map((s) => `"${s.label}"`);
      const neden = adlar.length > 1 ? `${adlar.slice(0, -1).join(", ")} ve ${adlar[adlar.length - 1]} birlikte sonuç bırakmadı.` : `${adlar[0]} süzgeci sonuç bırakmadı.`;
      return (
        <View style={st.card} testID="arama-suzgec-bos">
          <Text style={st.cardTitle}>{toplam} {t("maç süzgeçlere takıldı")}</Text>
          <Text style={st.cardBody}>
            {neden}
            {enCok && suzgecler.length > 1 ? <Text> {t("En çok eleyen:")} <Text style={{ fontWeight: "800", color: C.ink }}>{enCok.label}</Text> ({enCok.elenen} {t("maç")}).</Text> : null}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 14, marginTop: 12 }}>
            <TouchableOpacity onPress={suzgecTemizle} testID="arama-suzgec-temizle" accessibilityRole="button" style={[st.pill, { backgroundColor: C.kitSoft, marginTop: 0 }]}>
              <Text style={{ color: C.kit, fontWeight: "900", fontSize: 13 }}>{t("Süzgeçleri temizle")}</Text>
            </TouchableOpacity>
            {enCok && suzgecler.length > 1 ? (
              <TouchableOpacity onPress={() => suzgecKaldir(enCok.id)} testID="arama-suzgec-kaldir" accessibilityRole="button">
                <Text style={{ color: C.kit, fontWeight: "900", fontSize: 13 }}>"{enCok.label}"{belirtmeEki(enCok.label)} {t("kaldır")}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      );
    }
    // Gerçekten sonuç yok
    const yogunluk = {};
    posts.forEach((p) => { if (p.district) yogunluk[p.district] = (yogunluk[p.district] || 0) + 1; });
    const ilceler = ilceleri(cityName);
    const oneriler = segment === "etkinlikler" ? ilceOnerileri({ ilceler, term, kendiIlcem: district, yogunluk }) : [];
    return (
      <View style={st.card} testID="arama-sonuc-yok">
        <Text style={st.cardTitle}>"{term}" {segment === "kisiler" ? t("için kimse yok") : t("için maç yok")}</Text>
        {segment === "kisiler" ? (
          <Text style={st.cardBody}>{t("Kullanıcı adını tam yazmayı dene.")}</Text>
        ) : oneriler.length > 0 ? (
          <>
            <Text style={st.cardBody}>{t("Şehrindeki diğer ilçelerde deneyebilirsin:")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {oneriler.map((d) => (
                <TouchableOpacity key={d} onPress={() => setQ(ilceyleAra(term, ilceler, d))} testID={"arama-ilce-" + d} accessibilityRole="button" style={[st.pill, { backgroundColor: C.pitchSoft, marginTop: 0 }]}>
                  <Text style={{ color: C.pitch, fontWeight: "900", fontSize: 13 }}>{d}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : (
          <Text style={st.cardBody}>{t("Başka bir saha ya da ilçe dene.")}</Text>
        )}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }}>
      <View style={st.header}>
        <View style={st.searchBox}>
          <Ionicons name="search" size={18} color={C.faint} />
          <TextInput
            value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
            placeholder={segment === "kisiler" ? "Ad veya @kullanıcı adı ara" : "Etkinlik, saha ya da ilçe ara"}
            placeholderTextColor={C.placeholder} style={st.input}
          />
          {q.length > 0 && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Aramayı temizle")} onPress={() => setQ("")}><Ionicons name="close-circle" size={18} color={C.faint} /></TouchableOpacity>
          )}
        </View>
        <View style={st.segments}>
          {[["kisiler", "Kişiler"], ["etkinlikler", "Etkinlikler"]].map(([id, label]) => (
            <TouchableOpacity key={id} onPress={() => setSegment(id)} style={[st.segBtn, segment === id && st.segOn]}>
              <Text style={{ fontWeight: "800", fontSize: 13, color: segment === id ? C.turfText : C.mist }}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {showEmpty ? (
        <FlatList
          data={[]}
          renderItem={null}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 18, paddingBottom: 120 }}
          ListHeaderComponent={
            <View>
              {segment === "kisiler" && recent.length > 0 && (
                <>
                  <Text style={st.section}>{t("SON ARAMALAR")}</Text>
                  {recent.map((u) => <UserRow key={"r-" + u.id} u={u} />)}
                </>
              )}
              {segment === "etkinlikler" && (
                <View style={st.hint}>
                  <Ionicons name="search-outline" size={30} color={C.gray} />
                  <Text style={{ color: C.faint, fontSize: 13, textAlign: "center", marginTop: 8 }}>
                    {t("Etkinlik adı, saha adı ya da ilçe yaz — Türkiye'nin her yerinden açık talepler.")}
                  </Text>
                </View>
              )}
              {segment === "kisiler" && (
                <View style={{ marginTop: recent.length || suggestions.length ? 18 : 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <Text style={st.section}>{t("KEŞFET")}</Text>
                    <TouchableOpacity onPress={onCompose} style={st.composeBtn}>
                      <Ionicons name="add" size={15} color="#fff" />
                      <Text style={{ color: "#fff", fontSize: 12, fontWeight: "900" }}>{t("Paylaş")}</Text>
                    </TouchableOpacity>
                  </View>
                  {(() => {
                    const sayilar = {};
                    posts.forEach((p) => { if (p.district) sayilar[p.district] = (sayilar[p.district] || 0) + 1; });
                    const sirali = sortDistricts(ilceleri(cityName), sayilar).filter((d) => sayilar[d]);
                    return sirali.length > 0 ? (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                        <Chip label={t("Tüm ilçeler")} active={postIlce === "Tümü"} onPress={() => setPostIlce("Tümü")} />
                        {sirali.map((d) => (
                          <Chip key={d} label={`${d} · ${sayilar[d]}`} active={postIlce === d} onPress={() => setPostIlce(d)} />
                        ))}
                      </ScrollView>
                    ) : null;
                  })()}
                  {(() => { const gp = posts.filter((p) => postIlce === "Tümü" || p.district === postIlce); return gp.length === 0 ? (
                    <View style={st.hint}>
                      <Ionicons name="megaphone-outline" size={30} color={C.gray} />
                      <Text style={{ color: C.faint, fontSize: 13, textAlign: "center", marginTop: 8 }}>
                        {t("Henüz paylaşım yok — ilk gönderiyi sen at, kendini tanıt!")}
                      </Text>
                    </View>
                  ) : gp.map((p) => (
                    <PostCard key={p.id} p={p} onLike={onLikePost} onDelete={onDeletePost} onOffer={onOfferPost} onMessage={onMessagePost}
                      onComments={onCommentsPost} onEdit={onEditPost} onArchive={onArchivePost} onReport={onReportPost} onBlock={onBlockPost}
                      onOpenUser={(x) => onOpenUser({ id: x.userId, name: x.name })} />
                  )); })()}
                </View>
              )}
            </View>
          }
        />
      ) : (
        <FlatList
          data={gorunen}
          keyExtractor={(x) => x.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 18, paddingBottom: 120 }}
          renderItem={({ item }) => segment === "kisiler" ? <UserRow u={item} /> : <EventRow e={item} />}
          ListHeaderComponent={
            segment === "etkinlikler" ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {[[0, "Tümü"], [1, "⚽"], [2, "🏀"], [3, "🏐"], [4, "🎾"]].map(([id, l]) => (
                  <SuzgecChip key={id} on={fCat === id} label={l} onPress={() => setFCat(id)} />
                ))}
                <SuzgecChip on={fFree} label={t("Ücretsiz")} onPress={() => setFFree((v) => !v)} />
                {["Başlangıç", "Orta", "İleri"].map((l) => (
                  <SuzgecChip key={l} on={fLevel === l} label={l} onPress={() => setFLevel((v) => (v === l ? null : l))} />
                ))}
                {suzgecler.length > 0 && (
                  <TouchableOpacity onPress={suzgecTemizle} testID="arama-suzgec-rozet" accessibilityRole="button" accessibilityLabel={t("Süzgeçleri temizle")} style={[st.fChip, { borderColor: C.kit, flexDirection: "row", alignItems: "center", gap: 4 }]}>
                    <Text style={{ fontSize: 12, fontWeight: "800", color: C.kit }}>{t("Süzgeç")} · {suzgecler.length}</Text>
                    <Ionicons name="close" size={13} color={C.kit} />
                  </TouchableOpacity>
                )}
              </View>
            ) : null
          }
          ListEmptyComponent={durum === "yukleniyor" ? <Iskelet /> : <BosDurum />}
        />
      )}
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.turf, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  input: { flex: 1, fontSize: 15, color: C.ink, padding: 0 },
  segments: { flexDirection: "row", gap: 6, marginTop: 10 },
  segBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)" },
  segOn: { backgroundColor: C.surface },
  section: { fontSize: 11, fontWeight: "900", letterSpacing: 0.8, color: C.turfText, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", backgroundColor: C.surface, borderRadius: 16, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.line },
  catBox: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.pitchSoft, alignItems: "center", justifyContent: "center" },
  hint: { alignItems: "center", padding: 30 },
  card: { backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 16 },
  cardTitle: { fontSize: 16, fontWeight: "900", color: C.ink },
  cardBody: { fontSize: 13, color: C.faint, marginTop: 4, lineHeight: 19 },
  pill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, marginTop: 12 },
  skel: { backgroundColor: C.line, borderRadius: 6 },
  fChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  fOn: { backgroundColor: C.chipOn, borderColor: C.chipOn },
  composeBtn: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: C.kit, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });

export const matchesQuery = (text, term) => trLower(text).includes(trLower(term));
