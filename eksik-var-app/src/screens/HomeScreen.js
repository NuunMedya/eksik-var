import React, { useState, useRef } from "react";
import {
  View, Text, TouchableOpacity, FlatList, ScrollView, StyleSheet,
  TextInput, Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";
import { CATEGORIES, GUNLER_UZUN, sortDistricts, needsSummary, venueModeLabel, costModeLabel, formatLabel, relInfo, relColor } from "../data";
import { ILLER, ilceleri } from "../trIlIlce";
import { Stars, EksikBadge, Chip, PickerSheet, GuvenRozeti } from "../components";
import MarketCard from "./MarketCard";
import LigKart from "./LigKart";
import BosSaatSerit from "./BosSaatSerit";
import { marketFilter, posLabel, akisUygunluk, uygunlariOneAl, akisaEkle } from "../data";
import { saatBlogu, segmentSayilari, segmenteUyar, varsayilanSegment, sonrakiDoluSegment, gruplaBasliklarla } from "../zaman";
import { olay } from "../izleme";
import { LIG_GORUNURLUK, gorunenLigler } from "../ligGorunum";

const SEG_AD = { bugun: "Bugün", yarin: "Yarın", hsonu: "H. sonu", tumu: "Tümü" };
const SEG_UZUN = { bugun: "Bugün", yarin: "Yarın", hsonu: "Hafta sonu", tumu: "" };

function RakipCard({ ev, onOpen }) {
  const cat = CATEGORIES.find((c) => c.id === ev.cat);
  return (
    <TouchableOpacity onPress={() => onOpen(ev.id)} style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.kit }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={st.teamBox}><Text style={{ fontSize: 20 }}>{cat ? cat.icon : "⚽"}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={st.title} numberOfLines={1}>{ev.teamName}</Text>
          <Text style={st.sub}>{formatLabel(ev.cat, ev.format)} · {ev.level} · {ev.date}</Text>
        </View>
        <EksikBadge ev={ev} />
      </View>
      <View style={[st.metaRow, { marginTop: 10 }]}>
        <View style={st.meta}><Ionicons name="location-outline" size={13} color={C.faint} /><Text style={st.metaText}>{ev.venue ? ev.venue.split(",")[0] + " · " : ""}{venueModeLabel(ev.venueMode)}</Text></View>
        <View style={st.meta}><Ionicons name="cash-outline" size={13} color={C.faint} /><Text style={st.metaText}>{costModeLabel(ev.costMode)}</Text></View>
        {ev.org && (<View style={st.meta}><Ionicons name="shield-checkmark" size={13} color={relColor(ev.org)} /><Text style={st.metaText}>{relInfo(ev.org).text}</Text></View>)}
      </View>
    </TouchableOpacity>
  );
}

// Sol saat bloğu: maçın ne zaman olduğu ilk bakışta okunur; başlamasına <2 saat kalan yeşil
function SaatBlok({ ev }) {
  const b = saatBlogu(ev);
  return (
    <View style={[st.saatBlok, b.yaklasan && { backgroundColor: C.pitch }]} testID={b.yaklasan ? "saat-blok-yaklasan" : "saat-blok"}>
      {!!b.ust && <Text style={[st.saatUst, b.yaklasan && { color: "#fff" }]} numberOfLines={1}>{t(b.ust)}</Text>}
      <Text style={st.saat}>{b.saat}</Text>
      {!!b.alt && <Text style={[st.saatAlt, b.yaklasan && { color: "rgba(255,255,255,0.85)" }]} numberOfLines={1}>{t(b.alt)}</Text>}
    </View>
  );
}

// Kartta "bana uygun mu?" satırı: mevki eşleşmesi ve onaysız katılım hapları; eşleşme yoksa genel eksik özeti
function UygunlukSatiri({ ev, u }) {
  const ozet = needsSummary(ev);
  if (!u.eslesen.length && !u.hizli) {
    return ozet ? (
      <Text style={{ fontSize: 12, fontWeight: "800", color: u.mevkiDolu ? C.faint : C.kit, marginTop: 7 }}>
        {ozet}{u.mevkiDolu ? " · " + t("senin mevkin dolu") : ""}
      </Text>
    ) : null;
  }
  return (
    <View style={{ gap: 6, marginTop: 7, alignItems: "flex-start" }}>
      {u.eslesen.length > 0 && (
        <View style={[st.uygunHap, { backgroundColor: C.pitchSoft }]} testID="kart-uygun-hap">
          <Ionicons name="checkmark" size={12} color={C.pitch} />
          <Text style={[st.uygunText, { color: C.pitch }]} numberOfLines={1}>{t("Senin mevkin aranıyor")} · {u.eslesen.join(", ")}</Text>
        </View>
      )}
      {u.hizli && (
        <View style={[st.uygunHap, { backgroundColor: C.kitSoft }]} testID="kart-hizli-hap">
          <Text style={[st.uygunText, { color: C.kit }]}>⚡ {t("Onaysız katıl")}</Text>
        </View>
      )}
    </View>
  );
}

function EventCard({ ev, onOpen, me }) {
  const done = ev.status === "doldu";
  const u = akisUygunluk(ev, me);
  const etiket = [ev.title, saatBlogu(ev).saat, (ev.venue || "").split(",")[0], u.eslesen.length ? t("senin mevkin aranıyor") : null, u.hizli ? t("onaysız katılabilirsin") : null].filter(Boolean).join(", ");
  return (
    <TouchableOpacity
      onPress={() => onOpen(ev.id)}
      activeOpacity={0.85}
      style={[st.card, st.cardSatir, done && !ev.joined && { opacity: 0.65 }]}
      testID="akis-kart"
      accessibilityRole="button"
      accessibilityLabel={etiket}
    >
      <SaatBlok ev={ev} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Text style={st.title} numberOfLines={2}>{ev.title}</Text>
            {ev.mine && (
              <View style={st.mineTag}>
                <Text style={{ fontSize: 9, fontWeight: "800", color: C.kit }}>{t("SENİN")}</Text>
              </View>
            )}
            {ev.degisti && !ev.mine && (
              <View style={[st.mineTag, { backgroundColor: C.kitSoft }]} testID="kart-degisti">
                <Text style={{ fontSize: 9, fontWeight: "800", color: C.kit }}>{t("DEĞİŞTİ")}</Text>
              </View>
            )}
          </View>
          <EksikBadge ev={ev} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginTop: 3 }}>
          <Ionicons name="location-outline" size={12} color={C.faint} />
          <Text style={st.sub} numberOfLines={1}>{ev.venue.split(",")[0]} · {ev.district || ev.city}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
          <View style={[st.pill, { backgroundColor: ev.price === 0 ? C.pitchSoft : C.chalk }]}><Text style={[st.pillText, ev.price === 0 && { color: C.pitch }]}>{ev.price === 0 ? t("Ücretsiz") : `${ev.price}₺/kişi`}</Text></View>
          {ev.level && ev.level !== "Farketmez" && <View style={[st.pill, { backgroundColor: C.chalk }]}><Text style={st.pillText}>{ev.level}</Text></View>}
          {ev.format ? <View style={[st.pill, { backgroundColor: C.chalk }]}><Text style={st.pillText}>{formatLabel(ev.cat, ev.format)}</Text></View> : null}
          {ev.recurrence === "haftalik" && <View style={[st.pill, { backgroundColor: C.chalk }]}><Text style={[st.pillText, { color: C.turfText }]}>↻ Her {GUNLER_UZUN[ev.weekday]}</Text></View>}
          {ev.gorev && ev.gorev.hakem && !ev.hakem && <View style={[st.pill, { backgroundColor: C.roleSoft }]}><Text style={[st.pillText, { color: C.role }]}>🟣 {t("Hakem aranıyor")}</Text></View>}
          {ev.gorev && ev.gorev.medya && !ev.medya && <View style={[st.pill, { backgroundColor: C.roleSoft }]}><Text style={[st.pillText, { color: C.role }]}>🎥 {t("Kameraman aranıyor")}</Text></View>}
        </View>
        <UygunlukSatiri ev={ev} u={u} />
        {ev.status === "doldu" && !ev.joined && (
          <Text style={{ fontSize: 12, fontWeight: "700", color: C.faint, marginTop: 7 }}>
            ⏳ {ev.myWaitlist ? "Yedek listesindesin" : ev.waitlistCount ? `${ev.waitlistCount} yedek bekliyor · yedek olabilirsin` : "Yedek olabilirsin"}
          </Text>
        )}
        {ev.mine ? (
          <Text style={st.orgSatir}>{t("Organizatör: Sen")}</Text>
        ) : ev.org ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 7 }}>
            <Text style={[st.orgSatir, { marginTop: 0 }]} numberOfLines={1}>{ev.org.name}</Text>
            {ev.org.count > 0 && <Stars value={ev.org.rating} size={9} />}
            <GuvenRozeti user={ev.org} small />
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

// Boş saatler akışta tek satır: "🏟️ 3 boş saat var · gör ›" — dokununca işletme saatleri şeridi açılır
function BosSaatSatir({ slots, acik, onToggle, onTake }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <TouchableOpacity onPress={onToggle} activeOpacity={0.85} testID="akis-bos-saat" accessibilityRole="button" accessibilityState={{ expanded: !!acik }}
        style={st.bosSaatSatir}>
        <Text style={{ fontSize: 14 }}>🏟️</Text>
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "800", color: C.ink }} numberOfLines={1}>
          {t("{n} boş saat var", { n: slots.length })} <Text style={{ color: C.faint, fontWeight: "600" }}>· {t("saha sahiplerinden")}</Text>
        </Text>
        <Text style={{ fontSize: 13, fontWeight: "800", color: C.turfText }}>{acik ? t("gizle") : t("gör")} {acik ? "▴" : "›"}</Text>
      </TouchableOpacity>
      {acik && <View style={{ marginHorizontal: -16 }}><BosSaatSerit slots={slots} onTake={onTake} /></View>}
    </View>
  );
}

function Secenek({ ikon, baslik, alt, onPress, testID, tone }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} testID={testID} accessibilityRole="button" accessibilityLabel={baslik}
      style={st.secenek}>
      <View style={[st.secenekIkon, { backgroundColor: tone }]}><Text style={{ fontSize: 20 }}>{ikon}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: "900", color: C.ink }}>{baslik}</Text>
        <Text style={{ fontSize: 12, color: C.faint, marginTop: 1 }}>{alt}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.faint} />
    </TouchableOpacity>
  );
}

// "İlan ver" alt sayfası: Oyuncu arıyorum · Rakip arıyorum · Boş saat al (varsa)
function IlanVerSheet({ visible, onClose, onOyuncu, onRakip, slots, onTake }) {
  const [bosAcik, setBosAcik] = useState(false);
  const kapat = () => { setBosAcik(false); onClose(); };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={kapat}>
      <View style={st.backdrop}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={kapat} accessibilityLabel={t("Kapat")} />
        <View style={st.sheet} testID="ilan-ver-sayfa">
          <Text style={{ fontSize: 17, fontWeight: "900", color: C.ink, marginBottom: 10 }}>{t("İlan ver")}</Text>
          <Secenek ikon="🧤" baslik={t("Oyuncu arıyorum")} alt={t("Kadronu tamamla")} onPress={onOyuncu} testID="ilan-oyuncu" tone={C.pitchSoft} />
          <Secenek ikon="🆚" baslik={t("Rakip arıyorum")} alt={t("Takımına rakip bul")} onPress={onRakip} testID="ilan-rakip" tone={C.kitSoft} />
          {slots.length > 0 && (
            <Secenek ikon="🏟️" baslik={t("Boş saat al")} alt={t("{n} saha saati boşta · saha, saat ve ücret hazır gelir", { n: slots.length })}
              onPress={() => setBosAcik((a) => !a)} testID="ilan-bos-saat" tone={C.chalk} />
          )}
          {bosAcik && <View style={{ marginHorizontal: -16 }}><BosSaatSerit slots={slots} onTake={(s2) => { kapat(); onTake(s2); }} /></View>}
        </View>
      </View>
    </Modal>
  );
}

function Skeleton() {
  return (
    <View>
      {[0, 1, 2].map((k) => (
        <View key={k} style={[st.card, st.cardSatir, { opacity: 0.6 }]}>
          <View style={[st.saatBlok, { backgroundColor: C.line }]} />
          <View style={{ flex: 1 }}>
            <View style={{ height: 14, width: "60%", backgroundColor: C.line, borderRadius: 6 }} />
            <View style={{ height: 10, width: "75%", backgroundColor: C.line, borderRadius: 6, marginTop: 10 }} />
            <View style={{ height: 18, width: "45%", backgroundColor: C.line, borderRadius: 9, marginTop: 12 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/* Öne çıkan (ilk) lig başlıkta; kalanlar akışa her 8 ilanda bir serpiştirilir */
function ligSerpistir(list, leagues, kind) {
  if (kind !== "oyuncu" || !leagues || leagues.length < 2 || list.length < 4) return list;
  const out = []; let li = 1;
  list.forEach((e, i) => { out.push(e); if ((i + 1) % 8 === 0 && li < leagues.length) { out.push({ id: "lig-" + leagues[li].id, kind: "lig", lig: leagues[li] }); li++; } });
  return out;
}

export default function HomeScreen({ user, events, onOpen, onAttendance, onChangeCity, onNotifications, unreadCount = 0, blockedIds = [], onCreate = () => {}, onBringTeam = () => {}, loading = false, offline = false, sponsors = [], onSponsor = () => {}, market = [], onOpenPlayer = () => {}, onEditListing = () => {}, onOfferPlayer = null, initialKind = "oyuncu" , onCreateRakip, onMatches = () => {}, onOpenShowcase = () => {}, leagues = [], onLeagueApply = () => {}, onLeagueOpen = () => {}, onLeagueSeen = () => {}, slots = [], onTakeSlot = () => {}, onEditProfile = () => {} }) {
  const [district, setDistrict] = useState("Tümü");
  const [cat, setCat] = useState(1); // açılış: ⚽ seçili
  const [kind, setKind] = useState(initialKind);
  const [cityPicker, setCityPicker] = useState(false);
  // Lig gösterimi: yalnız kart ekranda %50 / 1 sn göründüğünde (ligGorunum.js)
  const ligGorulduRef = useRef(onLeagueSeen); ligGorulduRef.current = onLeagueSeen;
  const akisGorunur = useRef(({ viewableItems }) => { gorunenLigler(viewableItems).forEach((l) => ligGorulduRef.current(l)); }).current;
  // Öne çıkan lig artık akışın içinde (3. karttan sonra): gösterimi diğer lig kartları gibi FlatList görünürlüğüyle sayılır
  const oneLig = kind === "oyuncu" && leagues.length > 0 ? leagues[0] : null;
  const [banaUygun, setBanaUygun] = useState(false);
  const [ilanSheet, setIlanSheet] = useState(false);
  const [bosSaatAcik, setBosSaatAcik] = useState(false);
  const mevkiVar = (user.positions || []).length > 0;
  const uygunMu = (e) => akisUygunluk(e, user).uygun;
  const counts = {};
  events.forEach((e) => {
    if (e.ended || e.status === "iptal" || e.city !== user.city) return;
    if ((e.kind || "oyuncu") !== kind) return;
    if (cat !== 0 && e.cat !== cat) return;
    if (e.org && blockedIds.includes(e.org.id)) return;
    if (e.district) counts[e.district] = (counts[e.district] || 0) + 1;
  });
  const allDistricts = sortDistricts(ilceleri(user.city), counts);
  const [districtPicker, setDistrictPicker] = useState(false);
  const mineFirst = user.district ? [user.district, ...allDistricts.filter((d) => d !== user.district)] : allDistricts;
  const districts = mineFirst.slice(0, 6);
  const [pazarQ, setPazarQ] = useState("");
  const kucult = (x) => (x || "").toLocaleLowerCase("tr");
  const pazarAra = (rows) => {
    const q = kucult(pazarQ.trim());
    if (q.length < 2) return rows;
    return rows.filter((p) => [p.name, p.bio, p.district, (p.positions || []).map(posLabel).join(" ")]
      .some((alan) => kucult(alan).includes(q)));
  };
  const canli = events.filter((e) => !e.ended && e.status !== "iptal" && e.city === user.city && !(e.org && blockedIds.includes(e.org.id)));
  const oyuncuSay = canli.filter((e) => (e.kind || "oyuncu") === "oyuncu").length;
  const rakipSay = canli.filter((e) => e.kind === "rakip").length;
  const tumHam = events.filter(
    (e) => !e.ended && e.status !== "iptal" && (e.kind || "oyuncu") === kind && e.city === user.city && !(e.org && blockedIds.includes(e.org.id)) &&
      (district === "Tümü" || e.district === district) && (cat === 0 || e.cat === cat)
  );
  // "🎯 Bana uygun": yalnız oyuncu ilanlarında; mevki eşleşen ya da serbest yeri / onaysız katılımı olan maçlar
  const uygunSuz = banaUygun && kind === "oyuncu" && mevkiVar;
  const tumList = uygunSuz ? tumHam.filter(uygunMu) : tumHam;
  // Zaman süzgeci: sayılar ekrandaki listeyle (tür + ilçe + kategori) aynı kümeden sayılır, rozet = kart sayısı
  const segSay = segmentSayilari(tumList);
  const [segSecim, setSegSecim] = useState(null);   // null = otomatik (bugün maç varsa "Bugün")
  const seg = segSecim || varsayilanSegment(segSay);
  const segSec = (s2) => { setSegSecim(s2); olay("akis_segment", { segment: s2, sayi: segSay[s2] }); };
  const zamanli = kind !== "pazar";
  const list = zamanli ? tumList.filter((e) => segmenteUyar(e, seg)) : tumList;
  const segHam = zamanli ? tumHam.filter((e) => segmenteUyar(e, seg)) : tumHam;   // süzgeçsiz, aynı zaman diliminde
  const banaSay = kind === "oyuncu" && mevkiVar ? segHam.filter(uygunMu).length : 0;
  const bosSlots = kind === "oyuncu" ? slots.filter((s) => s.cat === cat && (district === "Tümü" || s.district === district)) : [];
  const ekler = kind === "oyuncu" ? [
    oneLig && { id: "lig-one-" + oneLig.id, kind: "lig", lig: oneLig, featured: true },
    bosSlots.length > 0 && { id: "bos-saat", kind: "bossaat" },
  ].filter(Boolean) : [];
  const akisVeri = () => {
    if (kind === "pazar") return pazarAra(marketFilter(market, { cat, district }));
    if (loading && list.length === 0) return [];
    if (list.length === 0) return ekler.length ? [{ id: "akis-bos", kind: "bos" }, ...ekler] : [];
    return ligSerpistir(akisaEkle(uygunlariOneAl(gruplaBasliklarla(list), user), ekler), leagues, kind);
  };
  const ilanVer = (fn) => { setIlanSheet(false); olay("akis_ilan_ver", { secim: fn === onCreateRakip ? "rakip" : "oyuncu" }); fn && fn(); };
  const acDetay = (id) => { olay("akis_detay_ac", { segment: zamanli ? seg : "pazar" }); onOpen(id); };
  const yer = district === "Tümü" ? user.city : district;
  const sonraki = zamanli && seg !== "tumu" ? sonrakiDoluSegment(seg, segSay) : null;

  const bosIcerik = () => (
    <View>
      {uygunSuz && segHam.length > 0 ? (
        <View style={st.empty} testID="akis-bos-uygun">
          <Text style={{ fontWeight: "800", color: C.ink, textAlign: "center" }}>
            {`${t(SEG_UZUN[seg] || "")} ${yer}'da ${t("senin mevkine yer yok")}`.trim()}
          </Text>
          <TouchableOpacity onPress={() => setBanaUygun(false)} style={{ marginTop: 8 }} testID="akis-tum-maclar">
            <Text style={{ color: C.pitch, fontWeight: "800", fontSize: 13 }}>{t("Tüm maçlar ({n})", { n: segHam.length })} ›</Text>
          </TouchableOpacity>
        </View>
      ) : (zamanli && seg !== "tumu" && tumList.length > 0 ? (
          <View style={st.empty} testID="akis-bos-segment">
            <Text style={{ fontWeight: "800", color: C.ink, textAlign: "center" }}>
              {`${t(SEG_UZUN[seg])} ${yer}'da ${kind === "rakip" ? "rakip arayan yok" : "eksik yok"}`}
            </Text>
            {sonraki && (
              <TouchableOpacity onPress={() => segSec(sonraki)} style={{ marginTop: 6 }} testID="akis-sonraki-segment">
                <Text style={{ color: C.pitch, fontWeight: "800", fontSize: 13 }}>
                  {sonraki === "tumu" ? `Tüm günlerde ${segSay.tumu} maç var →` : `${t(SEG_UZUN[sonraki])} ${segSay[sonraki]} maç var →`}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={kind === "rakip" ? onCreateRakip : onCreate} style={st.emptyBtn} testID="akis-bos-ilan-ver">
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>{t("İlan ver")}</Text>
            </TouchableOpacity>
          </View>
          ) : (
          <View style={st.empty}>
            <Text style={{ fontWeight: "800", color: C.ink }}>
              {kind === "pazar" ? t("Takım arayan oyuncu yok") : kind === "rakip" ? "Rakip arayan takım yok" : district === "Tümü" ? `${user.city}'da henüz açık talep yok` : `${district}'da açık talep yok`}
            </Text>
            <Text style={{ color: C.faint, fontSize: 13, marginTop: 4, textAlign: "center" }}>
              {kind === "pazar" ? t("İlk vitrini sen aç; puanın ve güvenilirliğin kartında hazır.") : kind === "rakip" ? "İlk rakip ilanını sen aç; ilindeki takım kaptanlarına bildirim gider." : "Yakınında ilan açıldığında sana bildirim gelir."}
            </Text>

          </View>
          ))}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }}>
      <View style={st.header}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={st.brand}>
            {t("EKSİK")} <Text style={{ color: C.kit }}>VAR</Text>
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View style={{ backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingHorizontal: 5, paddingVertical: 3, flexDirection: "row", gap: 2 }}>
            {[1, ...(user.favCats || []).filter((c) => c !== 1)].slice(0, 4).map((cid) => (
              <TouchableOpacity key={cid} onPress={() => setCat(cat === cid ? 0 : cid)} hitSlop={{ top: 9, bottom: 9 }}
                accessibilityRole="button" accessibilityLabel={t((CATEGORIES.find((c) => c.id === cid) || {}).name || "Branş")} accessibilityState={{ selected: cat === cid }}
                style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: cat === cid ? "rgba(255,255,255,0.4)" : "transparent" }}>
                <Text style={{ fontSize: 13.5 }}>{(CATEGORIES.find((c) => c.id === cid) || {}).icon}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Maçlarım")} onPress={onMatches} style={{ padding: 4 }} hitSlop={8}>
            <Ionicons name="calendar-outline" size={21} color={C.mist} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onNotifications} style={{ padding: 4 }} hitSlop={8} accessibilityRole="button"
            accessibilityLabel={unreadCount > 0 ? t("Bildirimler, {n} okunmamış", { n: unreadCount }) : t("Bildirimler")}>
            <Ionicons name={unreadCount > 0 ? "notifications" : "notifications-outline"} size={22} color={unreadCount > 0 ? "#fff" : C.mist} />
            {unreadCount > 0 && (
              <View style={st.bellBadge}>
                <Text style={{ color: "#fff", fontSize: 9, fontWeight: "900" }}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 8 }}>
          <View>
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>Selam {user.name.split(" ")[0]} 👋</Text>
            <Text style={{ color: C.mist, fontSize: 12 }}>{t("Bugün hangi kadroyu tamamlıyoruz?")}</Text>
          </View>
          <TouchableOpacity onPress={() => setCityPicker(true)} style={st.cityBtn}>
            <Ionicons name="location" size={13} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{user.city}</Text>
            <Ionicons name="chevron-down" size={13} color={C.mist} />
          </TouchableOpacity>
        </View>
        {zamanli && (
          <View style={st.segment} testID="akis-segment">
            {["bugun", "yarin", "hsonu", "tumu"].map((k3) => (
              <TouchableOpacity key={k3} onPress={() => segSec(k3)} testID={"segment-" + k3}
                accessibilityRole="button" accessibilityState={{ selected: seg === k3 }}
                style={[st.segBtn, seg === k3 && { backgroundColor: C.pitch }]}>
                <Text style={[st.segText, seg === k3 && { color: "#fff" }]} numberOfLines={1}>
                  {t(SEG_AD[k3])}{k3 !== "tumu" ? ` · ${segSay[k3]}` : ""}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <View style={{ flexDirection: "row", marginHorizontal: 16, marginTop: 10, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 4, gap: 4 }}>
        {[["oyuncu", "\u{1F9E4} " + t("Oyuncu arayanlar"), oyuncuSay], ["rakip", "\u{1F19A} " + t("Rakip arayanlar"), rakipSay]].map(([k2, ad, say]) => (
          <TouchableOpacity key={k2} onPress={() => setKind(k2)}
            style={{ flex: 1, borderRadius: 10, paddingVertical: 9, alignItems: "center", backgroundColor: kind === k2 ? C.turf : "transparent" }}>
            <Text style={{ fontSize: 12.5, fontWeight: "900", color: kind === k2 ? "#fff" : C.faint }}>{ad}{say > 0 ? " · " + say : ""}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {kind !== "pazar" && (
        <View style={st.hizliSatir}>
          <TouchableOpacity onPress={() => setIlanSheet(true)} activeOpacity={0.85} testID="akis-ilan-ver"
            accessibilityRole="button" accessibilityLabel={t("İlan ver")}
            style={[st.hizliHap, { backgroundColor: C.pitchBtn }]}>
            <Ionicons name="add" size={18} color={C.pitchBtnText} />
            <Text style={[st.hizliText, { color: C.pitchBtnText }]}>{t("İlan ver")}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onOpenShowcase} activeOpacity={0.85} testID="akis-takim-ariyorum"
            accessibilityRole="button" accessibilityLabel={t("Takım arıyorum")} accessibilityHint={t("Oyuncu ilanını paylaş, teklifler gelsin")}
            style={[st.hizliHap, { backgroundColor: C.kitSoft }]}>
            <Text style={{ fontSize: 15 }}>🎽</Text>
            <Text style={[st.hizliText, { color: C.kit }]}>{t("Takım arıyorum")}</Text>
          </TouchableOpacity>
        </View>
      )}
      <View style={{ paddingTop: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
          {kind === "oyuncu" && (mevkiVar ? (
            <TouchableOpacity onPress={() => { const yeni = !banaUygun; setBanaUygun(yeni); setSegSecim(null); olay("akis_bana_uygun", { acik: yeni, sayi: banaSay }); }}
              testID="akis-bana-uygun" accessibilityRole="button" accessibilityState={{ selected: banaUygun }}
              accessibilityLabel={t("Bana uygun, {n} maç", { n: banaSay })}
              style={[st.uygunCip, banaUygun ? { backgroundColor: C.chipOn, borderColor: C.chipOn } : { backgroundColor: C.surface, borderColor: C.line }]}>
              <Text style={[st.uygunCipText, { color: banaUygun ? C.chipOnText : C.ink }]}>🎯 {t("Bana uygun")} · {banaSay}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={onEditProfile} testID="akis-mevki-sec" accessibilityRole="button"
              style={[st.uygunCip, { backgroundColor: C.surface, borderColor: C.line, borderStyle: "dashed" }]}>
              <Text style={[st.uygunCipText, { color: C.turfText }]}>🎯 {t("Mevkini seç, sana uygun maçları öne çıkaralım")} ›</Text>
            </TouchableOpacity>
          ))}
          <Chip label={t("home.allDistricts")} active={district === "Tümü"} onPress={() => setDistrict("Tümü")} />
          {districts.map((d) => (
            <Chip
              key={d}
              label={`${d === user.district ? "📍 " : ""}${d}${counts[d] ? ` · ${counts[d]}` : ""}`}
              active={district === d}
              onPress={() => setDistrict(d)}
            />
          ))}
          {allDistricts.length > districts.length && (
            <Chip label={district !== "Tümü" && !districts.includes(district) ? `${district} ▾` : t("home.otherDistricts")} active={district !== "Tümü" && !districts.includes(district)} onPress={() => setDistrictPicker(true)} />
          )}
        </ScrollView>
      </View>

      {offline && (
        <View style={st.offline}><Ionicons name="cloud-offline-outline" size={14} color="#fff" /><Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{t("home.offline")}</Text></View>
      )}
      {loading && list.length === 0 ? <View style={{ padding: 16 }}><Skeleton /></View> : null}
      <FlatList
        data={akisVeri()}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => kind === "pazar" ? <MarketCard p={item} onOpen={() => onOpenPlayer(item)} onOffer={onOfferPlayer} />
          : item.kind === "lig" ? <LigKart lig={item.lig} featured={!!item.featured} onApply={onLeagueApply} onOpen={onLeagueOpen} />
          : item.kind === "bossaat" ? <BosSaatSatir slots={bosSlots} acik={bosSaatAcik} onToggle={() => setBosSaatAcik((a) => !a)} onTake={onTakeSlot} />
          : item.kind === "bos" ? bosIcerik()
          : item.kind === "baslik" ? <Text style={st.bolum}>{t(item.baslik).toLocaleUpperCase("tr")}</Text>
          : item.kind === "rakip" ? <RakipCard ev={item} onOpen={acDetay} /> : <EventCard ev={item} onOpen={acDetay} me={user} />}
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        viewabilityConfig={LIG_GORUNURLUK}
        onViewableItemsChanged={akisGorunur}
        ListHeaderComponent={
          <View>
            {kind === "pazar" && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, marginBottom: 12 }}>
                <Ionicons name="search" size={16} color={C.faint} />
                <TextInput value={pazarQ} onChangeText={setPazarQ} placeholder={t("İsim, mevki ya da kelime ara…")}
                  placeholderTextColor={C.placeholder} style={{ flex: 1, paddingVertical: 10, fontSize: 13, color: C.ink }} />
                {pazarQ.length > 0 && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Aramayı temizle")} onPress={() => setPazarQ("")}><Ionicons name="close-circle" size={16} color={C.faint} /></TouchableOpacity>
                )}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={loading ? null : bosIcerik()}
      />

      <IlanVerSheet visible={ilanSheet} onClose={() => setIlanSheet(false)}
        onOyuncu={() => ilanVer(onCreate)} onRakip={() => ilanVer(onCreateRakip)}
        slots={slots.filter((s2) => s2.cat === cat && (district === "Tümü" || s2.district === district))} onTake={onTakeSlot} />
      <PickerSheet
        visible={districtPicker}
        title={`${user.city} ilçeleri`}
        items={allDistricts.map((d) => ({ label: d, sub: counts[d] ? `${counts[d]} etkinlik` : undefined }))}
        value={district}
        onSelect={(d) => { setDistrict(d); setDistrictPicker(false); }}
        onClose={() => setDistrictPicker(false)}
        placeholder={t("İlçe ara…")}
      />
      <PickerSheet
        visible={cityPicker}
        title={t("İl değiştir")}
        items={ILLER}
        value={user.city}
        onSelect={(c) => { onChangeCity(c); setDistrict("Tümü"); setCityPicker(false); }}
        onClose={() => setCityPicker(false)}
        placeholder={t("İl ara…")}
      />
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  header: { backgroundColor: C.turf, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 },
  brand: { color: "#fff", fontSize: 19, fontWeight: "900", fontStyle: "italic", letterSpacing: -0.5 },
  card: {
    backgroundColor: C.surface, borderRadius: 18, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: C.line,
  },
  catBox: {
    width: 42, height: 42, borderRadius: 12, backgroundColor: C.pitchSoft,
    alignItems: "center", justifyContent: "center",
  },
  title: { fontWeight: "800", fontSize: 15, color: C.ink },
  cardSatir: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  saatBlok: { width: 72, minHeight: 72, borderRadius: 14, backgroundColor: C.saatZemin, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 2 },
  saatUst: { fontSize: 10.5, fontWeight: "800", color: C.saatEtiket },
  saat: { fontSize: 22, fontWeight: "900", color: "#fff", letterSpacing: -0.8, marginVertical: 1 },
  saatAlt: { fontSize: 10.5, fontWeight: "700", color: C.mist },
  orgSatir: { fontSize: 11.5, fontWeight: "700", color: C.faint, marginTop: 7, flexShrink: 1 },
  segment: { flexDirection: "row", backgroundColor: C.isDark ? C.turfLight : "#28394F", borderRadius: 999, padding: 4, marginTop: 12, gap: 2 },
  segBtn: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 999 },
  segText: { fontSize: 12.5, fontWeight: "900", color: "#C9D3DF" },
  bolum: { fontSize: 11.5, fontWeight: "900", letterSpacing: 0.8, color: C.faint, marginTop: 4, marginBottom: 8 },
  mineTag: { backgroundColor: C.kitSoft, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 },
  sub: { fontSize: 12, color: C.faint },
  meta: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: 12, fontWeight: "600", color: C.faint },
  footer: {
    flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12,
    borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10,
  },
  kindRow: { flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingTop: 10 },
  kindBtn: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  kindOn: { backgroundColor: C.pitchSoft, borderColor: C.pitch },
  teamBox: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.kitSoft, alignItems: "center", justifyContent: "center" },
  bellBadge: {
    position: "absolute", top: -2, right: -4, backgroundColor: C.kit, borderRadius: 8,
    minWidth: 16, height: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 3,
    borderWidth: 1.5, borderColor: C.turf,
  },
  cityBtn: {
    flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6,
  },
  attBanner: {
    flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.kit,
    borderRadius: 16, padding: 12, marginBottom: 12,
  },
  attIcon: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center", justifyContent: "center",
  },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: "800", color: C.ink },
  sectionMini: { fontSize: 11, fontWeight: "900", letterSpacing: 0.8, color: C.turfText, marginBottom: 6 },
  upCard: { width: 170, backgroundColor: C.surface, borderRadius: 14, padding: 10, borderWidth: 1.5, borderColor: C.pitchSoft },
  offline: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: C.kit, paddingVertical: 6 },
  emptyBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.turf, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 22, marginTop: 12, alignSelf: "stretch" },
  hizliSatir: { flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 },
  hizliHap: { flex: 1, minHeight: 44, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 12 },
  hizliText: { fontSize: 14, fontWeight: "900" },
  uygunCip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, marginRight: 8, justifyContent: "center" },
  uygunCipText: { fontSize: 13, fontWeight: "800" },
  uygunHap: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, maxWidth: "100%" },
  uygunText: { fontSize: 11, fontWeight: "800", flexShrink: 1 },
  bosSaatSatir: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, minHeight: 44 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 32, gap: 8 },
  secenek: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface },
  secenekIkon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  empty: {
    borderWidth: 1.5, borderStyle: "dashed", borderColor: C.line,
    borderRadius: 18, padding: 28, alignItems: "center", marginTop: 8,
  },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
