import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  View, Text, TouchableOpacity, Share, BackHandler, ActivityIndicator, Image,
  StyleSheet, AppState,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { C, onThemeChange } from "../theme";
import { contactRules, DEFAULT_SETTINGS, buildShareText, buildInviteText, buildTeamInvite, extractIban, guestPlayers, buildMatchSummary, REPORT_REASONS, CONTENT_REPORT_REASONS, engelliSuz, memberFromOrg, openPositions, isPastEvent, onizlemeEv } from "../data";
import { useDeepLink, bekleyenDavet, davetTemizle } from "../deeplink";
import { copyText } from "../clipboard";
import { pickPhoto } from "../avatar";
import OdemeSheet from "../screens/OdemeSheet";
import { olay, kimlik, hata } from "../izleme";
import { addToCalendar, takvimIzniUyarisi } from "../calendar";
import { Linking, Modal, ScrollView, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { t, onLangChange } from "../i18n";
import { ARAMA_AKTIF } from "../config";
import { saveTheme, saveLang } from "../prefs";
import { Toast, PickerSheet, Avatar } from "../components";
import { usePrompt } from "../components/TextPromptModal";
import { OfferSheet } from "../screens/sheets";
import { Alert } from "react-native";
import * as api from "./api";
import { DEFAULT_SPONSORS } from "../sponsors";
import { cloneForRepeat, CATEGORIES, lastOwnPrice, POSITIONS, GUNLER, LEVELS } from "../data";
import { yanitDurumu, bildirimOlayi, macGunuHatirlatma } from "../bildirim";
import { kayitSonucu, degisenMaclar } from "../degisiklik";
// Son 24 saatte saati/sahası değişen maçlara "Değişti" rozeti (bildirimdeki yapısal farktan)
const degisenleIsaretle = (events, notifs) => {
  const m = degisenMaclar(notifs);
  return Object.keys(m).length ? events.map((e) => (m[e.id] ? { ...e, degisti: true } : e)) : events;
};
import * as ImagePicker from "expo-image-picker";
import { ilceleri } from "../trIlIlce";
import PostComposer from "../screens/PostComposer";
import { yolSec } from "../yol";
import VenueSheet from "../screens/VenueSheet";
import HubScreen from "../screens/HubScreen";
import PenaltyScreen from "../screens/PenaltyScreen";
import KadroDeneScreen from "../screens/KadroDeneScreen";
import OyunSalonuScreen from "../screens/OyunSalonuScreen";
import MaclarimScreen from "../screens/MaclarimScreen";
import { maclarimBolumleri } from "../maclarim";
import BasketScreen from "../screens/BasketScreen";
import OffersScreen from "../screens/OffersScreen";
import ClubBoardScreen from "../screens/ClubBoardScreen";
import TakimScreen from "../screens/TakimScreen";
import ArenaScreen from "../screens/ArenaScreen";
import TeamKurModal from "../screens/TeamKurModal";
import CommentsSheet from "../screens/CommentsSheet";
import NewChatModal from "../screens/NewChatModal";
import VolleyScreen from "../screens/VolleyScreen";
import TennisScreen from "../screens/TennisScreen";
import { registerForPush, onNotificationTap, denemeBildirimi, bildirimKategorileriniKur } from "../push";
import { eylemDurumu, orgGunKartiAcik } from "../macGunu";
import { kartDurumu } from "../bildirimIzni";
import AuthScreen from "../screens/AuthScreen";
import HomeScreen from "../screens/HomeScreen";
import BosSaatScreen from "../screens/BosSaatScreen";
import EventDetailScreen from "../screens/EventDetailScreen";
import CreateScreen from "../screens/CreateScreen";
import ChatsScreen from "../screens/ChatsScreen";
import ChatRoomScreen from "../screens/ChatRoomScreen";
import ProfileScreen from "../screens/ProfileScreen";
import SettingsScreen from "../screens/SettingsScreen";
import CallScreen from "../screens/CallScreen";
import GroupInfoScreen, { MemberSheet } from "../screens/GroupInfoScreen";
import AttendanceScreen from "../screens/AttendanceScreen";
import NotificationsScreen from "../screens/NotificationsScreen";
import RateScreen from "../screens/RateScreen";
import BlockedScreen from "../screens/BlockedScreen";
import UserProfileScreen from "../screens/UserProfileScreen";
import LineupScreen from "../screens/LineupScreen";
import SearchScreen from "../screens/SearchScreen";
import EditProfileScreen from "../screens/EditProfileScreen";
import OnboardingScreen from "../screens/OnboardingScreen";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApplySheet } from "../screens/sheets";
import { benzerMaclar } from "../journey";
import { macKarti, MAC_GORUNUMLERI, bildirimKapali, bildirimEvId } from "../macDurum";
import MacDurumKarti from "../screens/MacDurumKarti";

// Hata mesajlarını kullanıcı diline çevir
// Sunucunun (supabase/setup.sql) döndürdüğü hata anahtarları → kullanıcı mesajı
const HATA_MESAJI = {
  cok_hizli:            "Biraz yavaş 🙂 Kısa bir ara verip tekrar dene",
  cok_hizli_ilan:       "Bugünlük ilan hakkın doldu (günde 5) — yarın devam",
  cok_fazla_acik_ilan:  "Aynı anda en fazla 10 açık ilanın olabilir — önce birini kapat",
  seri_bitti:           "Bu seri bitiş tarihine ulaştı — yeni ilan açabilirsin",
  cok_hizli_basvuru:    "Bugünlük başvuru hakkın doldu — yarın tekrar dene",
  engellendi:           "Bu kişiyle aranızda engel var",
  kadro_dolu:           "Kontenjan doldu — yedek listesine girebilirsin",
  yetki_yok:            "Bu işlem için yetkin yok",
  kaydedilemedi:        "Kaydedilemedi · Tekrar dene",
  YETKI_YOK:            "Bu işlem için yetkin yok",   // 1-veritabani şeması (27. göç) büyük harf döner
  kapali_hesap:         "Hesabın şu an işlem yapamıyor. Bilgi için destek@eksikvarapp.com",
  kapali_ilan:          "Bu etkinlik başvuruya kapalı",
  zaten_kadroda:        "Zaten kadrodasın",
  zaten_sikayet:        "Bu kişiyi bugün zaten şikayet ettin — ekip inceliyor",
  zaten_sikayet_icerik: "Bu içeriği zaten şikayet ettin — ekip inceliyor",
  gecmis_tarih:         "Geçmiş bir tarihe ilan açılamaz",
  kendi_ilanin:         "Kendi ilanına başvuramazsın",
  bulunamadi:           "Kayıt bulunamadı — sayfayı yenileyip tekrar dene",
  gecersiz:             "Geçersiz değer",
  mac_tamamlanmadi:     "Maç henüz tamamlanmadı",
  mac_oynanmadi:        "Maç saati gelmeden tamamlanamaz",
  oylama_kapandi:       "MVP oylaması kapandı",
  yedek_kapali:         "Yedek listesi yalnızca kadro dolunca açılır",
  eksik_kadrodan_az:    "Eksik sayısı kadrodaki kişi sayısından az olamaz",
  kod_hatali:           "Kod yanlış",
  kod_kapali:           "Organizatör henüz kodu açmadı",
  kod_gerekli:          "Organizatör yoklama kodu açtı · sahadaki 4 haneli kodu gir",
  kod_kilitli:          "Çok fazla hatalı kod · biraz sonra tekrar dene",
  erken:                "Sahadayım işareti maç saatine yakın kullanılabilir",
  iban_yok:             "Önce Ayarlar > Ödeme bilgileri'ne IBAN'ını yaz",
  grup_yok:             "Bu maçın grup sohbeti bulunamadı",
  gecersiz_dekont:      "Dekont yüklenemedi, fotoğrafı yeniden seçip tekrar dene",
  misafir_yetki_yok:    "Bu maça yalnız organizatör misafir ekleyebilir",
  basvuru_geri_cekilemez: "Bu başvuru artık geri çekilemez",
  gun_erken:            "Maç günü durumu maçtan 6 saat önce açılır",
  gun_gecti:            "Maç saati geçti — durum değiştirilemez",
  yerine_acilamaz:      "Kapasite dolu — eksik sayısı artırılamaz",
  son_cagri_hakki_yok:  "Bu maç için duyuru hakkın bitti (2/2)",
  son_cagri_erken:      "Tüm şehre duyuru maça 12 saat kala açılır",
  son_cagri_bekle:      "Az önce duyuruldu · biraz sonra tekrar dene",
  BASVURU_YOK:          "Başvurun bulunamadı",
  teklif_takim_yetki:   "Bu takım adına teklif gönderemezsin",
  iletisim_kapali:      "Bu kişi gizlilik ayarı nedeniyle yalnızca kadrosundakilerden mesaj alıyor",
};

// Ağ hatası mı? (fetch düştü / zaman aşımı) — sunucu hatalarından ayrı gösterilir
const agHatasi = (e) => /Network request failed|Failed to fetch|fetch failed|NetworkError|timeout|ECONN|ENOTFOUND/i.test((e && e.message) || String(e || ""));

const friendly = (e) => {
  const m = (e && e.message) || String(e);
  if (HATA_MESAJI[m.trim()]) return HATA_MESAJI[m.trim()];
  if (m.includes("row-level security")) return "Bu işlem için yetkin yok";
  if (m.includes("MESAJ_IZNI_YOK")) return "Karşı tarafın iletişim tercihleri bu mesaja izin vermiyor";
  if (m.includes("Kontenjan dolu")) return "Kontenjan doldu";
  if (m.includes("başvuruya kapalı")) return "Bu etkinlik başvuruya kapalı";
  if (m.includes("Invalid login")) return "Giriş bilgileri hatalı";
  if (m.includes("rate limit") || m.includes("Too many")) return "Çok sık denendi, birkaç dakika sonra tekrar dene";
  if (m.includes("User not found") || m.includes("not found")) return "Bu e-postayla kayıtlı hesap bulunamadı";
  if (m.includes("Token has expired") || m.includes("otp_expired")) return "Kod hatalı ya da süresi dolmuş";
  if (m.includes("same_password") || m.includes("different from the old")) return "Yeni şifre eskisiyle aynı olamaz";
  if (m.includes("email_exists") || m.includes("already been registered")) return "Bu e-posta başka bir hesapta kayıtlı";
  if (m.includes("already registered")) return "Bu numara zaten kayıtlı — Giriş yap sekmesini kullan";
  if (m.includes("Signups not allowed") || m.includes("otp_disabled")) return "Bu numara kayıtlı değil — Kayıt ol sekmesini kullan";
  if (m.includes("Token has expired") || m.includes("invalid") && m.includes("otp")) return "Kod hatalı ya da süresi dolmuş";
  if (m.includes("banned")) return "Bu hesap kapatılmış. İtiraz için destek@eksikvarapp.com";
  if (m.includes("HESAP_YASAKLI")) return "Bu numara ile hesap açılamıyor. Bilgi için destek@eksikvarapp.com";
  if (m.includes("rate limit") || m.includes("Too many")) return "Çok fazla deneme — biraz bekleyip tekrar dene";
  if (m.includes("MEVKI_DOLU")) return "Bu mevki için yer kalmadı";
  if (m.includes("DAVET_VAR")) return "Bu kişi zaten başvurmuş ya da davetli";
  if (m.includes("ENGEL")) return "Bu kişiyle aranızda engel var";
  if (m.includes("ETKINLIK_KAPALI")) return "Etkinlik başvuruya kapalı";
  if (m.includes("KENDINI_DAVET")) return "Kendini davet edemezsin";
  if (m.includes("TAKIM_ADI")) return "Takım adı gerekli";
  if (m.includes("MAC_TAMAMLANMADI")) return "Maç henüz tamamlanmadı";
  if (m.includes("IBAN_YOK")) return "Önce Ayarlar > Ödeme bilgileri'ne IBAN'ını yaz";
  if (m.includes("ZAMAN_DISI")) return "Maçtan 2-3 saat önce ile 4 saat sonra arasında kullanılabilir";
  if (m.includes("KOD_YANLIS")) return "Kod yanlış";
  if (m.includes("KOD_YOK")) return "Organizatör henüz kodu açmadı";
  if (m.includes("YOKLAMA_GEC")) return "Yoklama 30 gün sonra değiştirilemez";
  if (m.includes("ODEME_YOK")) return "Bu maç için ödeme kaydı yok";
  if (m.includes("OYLAMA_KAPANDI")) return "MVP oylaması kapandı";
  if (m.includes("MACTA_DEGILSIN")) return "Bu maçta oynamadığın için oy veremezsin";
  if (m.includes("OYUNCU_MACTA_DEGIL")) return "Bu oyuncu maçta yoktu";
  if (m.includes("YER_VAR")) return "Bu mevkide yer var — doğrudan başvurabilirsin";
  if (m.includes("ZATEN_KADRODA")) return "Zaten kadrodasın";
  if (m.includes("BASVURU_VAR")) return "Zaten bekleyen bir başvurun var";
  if (m.includes("TEKLIF_SURESI_DOLDU")) return "Yedek teklifinin süresi doldu";
  if (m.includes("MEVKI_TOPLAMI_FAZLA")) return "Mevki sayıları eksik oyuncu sayısını aşamaz";
  if (m.includes("Password should be")) return "Şifre en az 6 karakter olmalı";
  if (m.includes("users_username_key")) return "Bu kullanıcı adı alınmış";
  if (m.includes("Network request failed")) return "İnternet bağlantısı yok";
  return m.length > 90 ? m.slice(0, 90) + "…" : m;
};

export default function LiveApp() {
  const [session, setSession] = useState(undefined); // undefined = yükleniyor, null = çıkış
  const [me, setMe] = useState(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [events, setEvents] = useState([]);
  const [apps, setApps] = useState([]);
  const [chats, setChats] = useState([]);
  const [notifs, setNotifs] = useState([]);
  const [notifsLoading, setNotifsLoading] = useState(true);
  const [notifsError, setNotifsError] = useState(false);
  const [myComments, setMyComments] = useState([]);
  const [sponsors, setSponsors] = useState(DEFAULT_SPONSORS);   // panel listesi varsayılanı ezer
  const [leagues, setLeagues] = useState([]);
  const [slots, setSlots] = useState([]);
  const slotRef = useRef(null);   // "Bu saati al" ile açılan ilan formu → hangi boş saat
  const [posts, setPosts] = useState([]);
  const [composer, setComposer] = useState(false);
  const [postBusy, setPostBusy] = useState(false);
  const refreshPosts = async () => { try { setPosts(await api.listPosts(meId, user.city)); } catch { /* sessiz */ } };
  const likePost = async (p) => {
    const liked = (p.likes || []).includes("me");
    setPosts((ps) => ps.map((x) => x.id !== p.id ? x : { ...x, likes: liked ? x.likes.filter((l) => l !== "me") : [...x.likes, "me"] }));
    try { await api.togglePostLike(meId, p.id, liked); } catch { refreshPosts(); }
  };
  const sharePost = async (f) => {
    if (postBusy) return;
    setPostBusy(true);
    try { await api.createPost(meId, user, f); setComposer(false); await refreshPosts(); showToast(t("Paylaşıldı! 🎉")); }
    catch (e) { fail(e); } finally { setPostBusy(false); }
  };
  const [offers, setOffers] = useState([]);
  const [clubRows, setClubRows] = useState([]);
  const [myTeamRow, setMyTeamRow] = useState(null);
  const [teamKur, setTeamKur] = useState(null);          // { sonra }
  const [yeniSohbet, setYeniSohbet] = useState(null);   // 'kisi' | 'grup'
  const [sohbetBusy, setSohbetBusy] = useState(false);
  const sohbetAyar = async (c, patch, mesaj) => {
    try { await api.setChatFlags(meId, c.id, patch); await refreshChats(); if (mesaj) showToast(mesaj); }
    catch (e) { fail(e); }
  };
  const [yorumlar, setYorumlar] = useState(null);
  const acYorumlar = async (p) => {
    setYorumlar({ post: p, rows: [], busy: true });
    try { setYorumlar({ post: p, rows: await api.listComments(p.id), busy: false }); }
    catch (e) { setYorumlar(null); fail(e); }
  };
  const refreshOffers = async () => { try { setOffers(await api.myOffers(meId)); } catch { /* sessiz */ } };
  const [takimUyeler, setTakimUyeler] = useState([]);
  const refreshTakim = async () => { try {
    const tk = await api.myTeam(meId);
    setMyTeamRow(tk);
    setTakimUyeler(tk ? await api.teamMembers(tk.id) : []);
  } catch { /* sessiz */ } };
  const refreshClub = async () => { try {
    const [rows, tk] = await Promise.all([api.listClub(user.city), api.myTeam(meId)]);
    setClubRows(rows); setMyTeamRow(tk);
  } catch { /* sessiz */ } };
  const [venueSeed, setVenueSeed] = useState("");
  const [favSahalar, setFavSahalar] = useState([]);
  const favYenile = () => api.listSavedVenues(meId).then(setFavSahalar).catch(() => {});
  useEffect(() => { favYenile(); }, []);
  const favDegistir = async (v, kat, kayitli) => {
    try { await api.toggleSavedVenue(meId, v, kat, kayitli); favYenile(); showToast(kayitli ? t("Favorilerden çıktı") : t("⭐ Favorilere eklendi")); }
    catch (e) { fail(e); }
  };
  const [teklifKisi, setTeklifKisi] = useState(null);
  useEffect(() => {
    if (view.name === "chat" && chats.length > 0 && !chats.some((c) => String(c.id) === String(view.id))) {
      setView({ name: "root" });
    }
  }, [view, chats]);
  const teklifGonder = (p) => setTeklifKisi(p);
  const teklifYolla = async (metin, ilan) => {
    const p = teklifKisi; setTeklifKisi(null);
    if (!p) return;
    try {
      const govde = ilan ? "\u{1F3AF} " + ilan.title + " \u00B7 " + ilan.date + " " + ilan.time + "\n" + metin : metin;
      await api.createOffer(meId, { kind: "oyuncu", toUser: p.userId, message: govde });
      showToast(t("💌 {p0}'a davet gönderildi — Tekliflerim'den takip et", { p0: (p.name || "").split(" ")[0] }));
    } catch (e) { fail(e); }
  };
  const takimDaveti = async (kisi, tk) => { try {
    await api.createOffer(meId, { kind: "takim", toUser: kisi.id, teamId: tk.id, message: t("🏆 {p0} seni kadrosuna davet ediyor!", { p0: tk.name }) });
    showToast(t("🏆 Takım daveti gönderildi"));
  } catch (e) { fail(e); } };
  const removePost = (p) => Alert.alert(t("Gönderiyi sil?"), "", [
    { text: t("Vazgeç"), style: "cancel" },
    { text: t("Sil"), style: "destructive", onPress: async () => { try { await api.deletePost(p.id); await refreshPosts(); showToast(t("Gönderi silindi")); } catch (e) { fail(e); } } },
  ]);
  const [market, setMarket] = useState([]);
  const [myListing, setMyListing] = useState(null);
  const refreshMarket = async () => {
    try { setMarket(await api.listMarket(meId, user.city)); setMyListing(await api.myListing(meId)); } catch { /* sessiz */ }
  };
  const vitrinHazirla = (f) => {
    setVitrinYazi((f.bio || "").trim()); setVitrinUcret("");
    const kat = f.cat || 1;
    setVitrinCat(kat);
    const gecerli = new Set(((POSITIONS[kat] || []).map((p2) => p2.id)));
    setVitrinPos(((f.positions && f.positions.length ? f.positions : me.positions) || []).filter((x) => gecerli.has(x)));
    setVitrinGun(f.days || []);
    setVitrinSeviye((me.catLevels && me.catLevels[kat]) || "Farketmez");
    setVitrinIlce(me.district || "");
    setVitrinMedya(null);
    setVitrinOniz(f);
  };
  const saveListing = async (f) => { try {
    await api.upsertListing(meId, user, f); await refreshMarket();
    showToast(t("Kaydedildi ✓ — vitrin kartını + Paylaş'tan basabilirsin 🎯"));
  } catch (e) { fail(e); } };
  const vitrinAtolyeAc = () => {
    const kayit = myListing && myListing.active ? myListing : null;
    vitrinHazirla(kayit
      ? { cat: kayit.cat, positions: kayit.positions || [], days: kayit.days || [], bio: kayit.bio || "" }
      : { cat: (me.favCats && me.favCats[0]) || 1, positions: me.positions || [], days: [], bio: "" });
  };
  const [vitrinCat, setVitrinCat] = useState(1);
  const [vitrinPos, setVitrinPos] = useState([]);
  const [vitrinGun, setVitrinGun] = useState([]);
  const [vitrinSeviye, setVitrinSeviye] = useState("Farketmez");
  const [vitrinIlce, setVitrinIlce] = useState("");
  const [ilceSecici, setIlceSecici] = useState(false);
  const [vitrinMedya, setVitrinMedya] = useState(null);
  const vitrinMedyaSec = async () => {
    try {
      const izin = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!izin.granted) return;
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All, quality: 0.8 });
      if (!r.canceled && r.assets && r.assets[0]) {
        const a2 = r.assets[0];
        setVitrinMedya({ uri: a2.uri, video: a2.type === "video" });
      }
    } catch {}
  };
  const [vitrinOniz, setVitrinOniz] = useState(null);
  const [vitrinYazi, setVitrinYazi] = useState("");
  const [vitrinUcret, setVitrinUcret] = useState("");
  const vitrinPaylas = async () => {
    setVitrinOniz(null);
    try {
      const govde = (vitrinYazi || "").trim() || t("🎯 Vitrindeyim — kadronda eksik varsa hazırım!");
      const ucretSatir = vitrinUcret.trim() ? "\n\u{1F4B0} " + t("Maç başı") + " " + vitrinUcret.trim() + "\u20BA" : "";
      await api.upsertListing(meId, user, { cat: vitrinCat, positions: vitrinPos, days: vitrinGun, bio: (vitrinYazi || "").trim() });
      const yeniSeviyeler = { ...(me.catLevels || {}), [vitrinCat]: vitrinSeviye };
      await api.updateIdentity(meId, { favCats: me.favCats || [], positions: me.positions || [], levels: yeniSeviyeler });
      setMe((u) => (u ? { ...u, catLevels: yeniSeviyeler } : u));
      if (vitrinIlce && vitrinIlce !== me.district) {
        try { await api.setDistrict(meId, user.city, vitrinIlce); setMe((u) => (u ? { ...u, district: vitrinIlce } : u)); } catch { /* sessiz */ }
      }
      await refreshMarket();
      await api.createPost(meId, me, { caption: govde + ucretSatir, attach: true,
        imageUri: vitrinMedya && !vitrinMedya.video ? vitrinMedya.uri : null,
        videoUri: vitrinMedya && vitrinMedya.video ? vitrinMedya.uri : null });
      await refreshPosts();
      showToast(t("Keşfet'te yayında — 🎯 Oyuncu vitrini süzgecinde"));
    } catch (e) { fail(e); }
  };
  const dropListing = async () => { try { await api.closeListing(meId); await refreshMarket(); showToast(t("Vitrinden indin")); } catch (e) { fail(e); } };
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [tab, setTab] = useState("home");
  const [homeKind, setHomeKind] = useState("oyuncu");
  const [venueHub, setVenueHub] = useState(false);
  const [hubCat, setHubCat] = useState(1);
  const hubGo = (k) => {
    if (k === "create") setView({ name: "create" });
    else if (k === "kadro") setView({ name: "kadroDene" });
    else if (k === "oyunlar") setView({ name: "oyunlar" });
    else if (k === "maclarim") setView({ name: "maclarim" });
    else if (k === "penalti") setView({ name: "penalti" });
    else if (k === "basket") setView({ name: "basket" });
    else if (k === "arena") setView({ name: "arena" });
    else if (k === "takim") { refreshTakim(); setView({ name: "takim" }); }
    else if (k === "teklifler") { refreshOffers(); setView({ name: "teklifler" }); }
    else if (k === "kulup") { refreshClub(); setView({ name: "kulup" }); }
    else if (k === "voleybol") setView({ name: "voleybol" });
    else if (k === "tenis") setView({ name: "tenis" });
    else if (k === "rakip") { setHomeKind("rakip"); setTab("home"); setView({ name: "root" }); }
    else if (k === "kesfet") { setTab("search"); setView({ name: "root" }); }
    else if (k === "sahalar") setVenueHub(true);
  };

  const [view, setView] = useState({ name: "root" });
  const [call, setCall] = useState(null);
  const [memberSheet, setMemberSheet] = useState(null);
  const [toast, setToast] = useState(null);
  const [toastTon, setToastTon] = useState(null);
  const [promptEl, openPrompt] = usePrompt();
  const [blocked, setBlocked] = useState([]);
  const [ratedEvents, setRatedEvents] = useState([]);
  const [mvpVotes, setMvpVotes] = useState({});
  const [mvpHaric, setMvpHaric] = useState({});   // eventId → MVP'ye aday olamayan kullanıcılar ('gelmedi')
  const [paymentDetails, setPaymentDetails] = useState(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [onboarded, setOnboarded] = useState(null); // null = okunuyor
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const cacheTimer = useRef(null);
  const saveCache = (ev, ch) => { if (cacheTimer.current) clearTimeout(cacheTimer.current); cacheTimer.current = setTimeout(() => AsyncStorage.setItem("ev_cache", JSON.stringify({ events: ev.slice(0, 60), chats: ch.slice(0, 30).map((c) => ({ ...c, msgs: c.msgs.slice(-30) })), ts: Date.now() })).catch(() => {}), 800); };
  useEffect(() => { if (me) saveCache(events, chats); }, [events, chats]);  
  useEffect(() => { AsyncStorage.getItem("ev_onboarded").then((v) => setOnboarded(!!v)).catch(() => setOnboarded(true)); }, []);
  const finishOnboarding = () => { setOnboarded(true); AsyncStorage.setItem("ev_onboarded", "1").catch(() => {}); };
  const [profileError, setProfileError] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [icerikSikayet, setIcerikSikayet] = useState(null);   // { kind: "post" | "comment", id, userId, name }
  const [profile, setProfile] = useState(null); // { user, comments, loading }
  const [recentSearches, setRecentSearches] = useState([]);
  const [inviteTarget, setInviteTarget] = useState(null);
  const [waitEvent, setWaitEvent] = useState(null);
  const [searchSeed, setSearchSeed] = useState(null);     // "Benzer maçlara bak": Arama maçlar sekmesi, ilçe + branş süzgeci

  const macKartRef = useRef(null);
  const viewRef = useRef(view);
  const afterDeleteRef = useRef(() => {});
  const silmeRef = useRef(null);   // hesap silme: 'siliniyor' | 'silindi' | null (Android geri tuşu için)
  const timers = useRef([]);
  useEffect(() => { viewRef.current = view; }, [view]);
  const activeEventRef = useRef(null);
  const infoChatRef = useRef(null);
  const chatDebounce = useRef(null);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // Derin bağlantı: kullanıcı ve etkinlikler hazır olunca ilgili etkinliği aç
  const [pendingLink, setPendingLink] = useState(null);
  // Listede olmayan, tek tek çekilen maçlar (bildirim/push/derin bağlantı): id → { durum: yukleniyor|hata|tamam, ev, zorla }
  const [disMac, setDisMac] = useState({});
  const disMacRef = useRef({});
  disMacRef.current = disMac;
  // Ortak maç çözücü: önce yerel liste, yoksa çekilmiş maç — detay ekranı eylemleri iki kaynakta da çalışır
  const evBul = (id) => events.find((e) => e.id === id) || (disMac[id] && disMac[id].durum === "tamam" ? disMac[id].ev : null) || undefined;
  // Ortak güvenli açıcı: maç listede yoksa görünüm "Maç yükleniyor" → maç ya da durum kartı (bkz. disMac)
  // kaynak: "bildirim" (liste) | "push" | "link" — geri düğmesi buna göre döner; tur: bildirim türü
  function openEventSafe(evId, hedef = "event", kaynak = null, tur = null) {
    if (!evId) return;
    setDisMac((m) => { if (!m[evId]) return m; const n = { ...m }; delete n[evId]; return n; });   // eski sonuç: yeniden çek
    setTab("home"); setView({ name: hedef, id: evId, kaynak, tur });
  }
  useDeepLink(setPendingLink);
  // Davet linkiyle gelen yeni hesap → davetçiye yaz (sunucu 7 gün / tek sefer kuralını uygular)
  useEffect(() => {
    if (!me) return;
    bekleyenDavet().then(async (kod) => {
      if (!kod) return;
      try { const ok = await api.davetKaydet(kod); if (ok) { olay("davet_kaydedildi"); showToast(t("@{p0} seni davet etmişti — hoş geldin 🎉", { p0: kod })); } } catch { /* sessiz */ }
      davetTemizle();
    });
  }, [me && me.id]);
  useEffect(() => {
    if (!pendingLink || !me) return;
    // Listede yoksa tek maç çekilir; kapalıysa durum kartı (eski "artık açık değil" toast'ının yerine)
    openEventSafe(pendingLink, "event", "link");
    setPendingLink(null);
  }, [pendingLink, me]);  
  // Android geri tuşu: açık kaplamayı kapat, sohbetten listeye dön, ana sayfadaysan sistem davranışı
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const v = viewRef.current;
      if (call) { return true; }                                   // arama ekranı: geri tuşu yok
      if (silmeRef.current === "siliniyor") return true;           // hesap siliniyor: ekran kilitli
      if (silmeRef.current === "silindi") { afterDeleteRef.current(); return true; }   // silindi: geri = Tamam (oturum temizlenir)
      if (memberSheet) { setMemberSheet(null); return true; }
      if (macKartRef.current) { macKartRef.current.geri(); return true; }   // listede olmayan maçın durum kartı
      if (v.name === "create" && createBackRef.current) { createBackRef.current(); return true; }   // talep ekranı: değişmiş formda taslak alt sayfası
      if (v.name === "root") { if (tab !== "home") { setTab("home"); return true; } return false; }
      if (v.name === "chat") { setView({ name: "root" }); return true; }
      if (v.name === "groupInfo" || v.name === "lineup") { setView({ name: "chat", id: v.id }); return true; }
      if (v.name === "attendance" || v.name === "rate" || v.name === "apply") { setView({ name: "event", id: v.id }); return true; }
      if (v.name === "blocked") { setView({ name: "settings" }); return true; }
      setView({ name: "root" }); return true;
    });
    return () => sub.remove();
  }, [tab, call, memberSheet]);

  // Tema / dil değişince tüm ağacı yeniden çiz
  const [, setUiVersion] = useState(0);
  useEffect(() => { const a = onThemeChange(() => setUiVersion((v) => v + 1)); const b = onLangChange(() => setUiVersion((v) => v + 1)); return () => { a(); b(); }; }, []);

  const showToast = (msg, ton = null) => { setToast(msg); setToastTon(ton); timers.current.push(setTimeout(() => { setToast(null); setToastTon(null); }, 3000)); };
  const fail = (e) => { hata(e); showToast(friendly(e)); };
  const meId = me ? me.id : null;
  const isViewingChat = (chatId) => viewRef.current.name === "chat" && viewRef.current.id === chatId;

  /* ---------- oturum ---------- */
  useEffect(() => {
    api.getSession().then(setSession).catch(() => setSession(null));
    const { data } = api.onAuthChange((s) => { setSession(s); kimlik(s && s.user ? s.user.id : null); });
    return () => data.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async (uid) => {
    const p = await api.getProfile(uid);
    if (!p) throw new Error("Profil bulunamadı — kayıt tamamlanmamış olabilir");
    setMe(p);
    setSettings({ contact: p.contact, notif: p.notif, yuklenemedi: !!p.ayarYuklenemedi });
    return p;
  }, []);
  // Ayarlar yüklenemediyse (me_hesap hatası) profili yeniden yükle; başarılıysa anahtarlar açılır
  const ayarlariYenile = useCallback(async () => {
    if (!meId) return false;
    try { const p = await loadProfile(meId); return !p.ayarYuklenemedi; } catch { return false; }
  }, [meId, loadProfile]);

  const refreshEvents = useCallback(async (p) => {
    const prof = p || me; if (!prof) return;
    try {
      setEvents(await api.listEvents(prof.id, prof.cityId)); setOffline(false);
      // Çekilmiş (listede olmayan) maçlar da tazelenir: görev alma, yedek olma vb. sonrası detay bayat kalmasın
      Object.entries(disMacRef.current).filter(([, v]) => v.durum === "tamam" && v.ev).forEach(([id]) => {
        api.getEvent(prof.id, id).then((ev) => setDisMac((m) => (m[id] ? { ...m, [id]: { ...m[id], ev } } : m))).catch(() => {});
      });
    }
    catch (e) { if (String(e && e.message).includes("Network")) { setOffline(true); return; } throw e; }
  }, [me]);
  const refreshApps = useCallback(async (uid) => { const id = uid || meId; if (id) { const a = await api.listApplications(id); setApps(a); return a; } return []; }, [meId]);
  const refreshChats = useCallback(async (uid, appList) => {
    const id = uid || meId; if (!id) return;
    const myApps = (appList || appsRef.current).filter((a) => a.who === "me");
    setChats(await api.listChats(id, myApps));
  }, [meId]);
  // Gerçek zamanlı abonelik yalnız meId değişince kurulur; içindeki işleyiciler
  // en güncel listeye ve fonksiyonlara bu ref'lerden ulaşır (eski kapanım hatası).
  const appsRef = useRef(apps); appsRef.current = apps;
  const chatsRef = useRef(chats); chatsRef.current = chats;
  const canliRef = useRef({}); canliRef.current = { refreshChats, refreshEvents, refreshPosts, refreshOffers };

  useEffect(() => {
    if (!session) { setMe(null); return; }
    (async () => {
      try { const raw = await AsyncStorage.getItem("ev_cache"); if (raw) { const c = JSON.parse(raw); if (c.events) setEvents(c.events.map((e) => ({ ...e, ended: isPastEvent(e) }))); if (c.chats) setChats(c.chats); } } catch { /* sessiz */ }
      try {
        const p = await loadProfile(session.user.id);
        const a = await refreshApps(p.id);
        await Promise.all([refreshEvents(p), refreshChats(p.id, a), api.listNotifications().then((ns) => { setNotifs(ns); setNotifsError(false); }).catch(() => setNotifsError(true)).finally(() => setNotifsLoading(false)),
          api.getPublicProfile(p.id).then((pp) => setMyComments(pp.comments || [])).catch(() => {}),
          api.listBlocked(p.id).then(setBlocked).catch(() => {}), api.listRatedEventIds(p.id).then(setRatedEvents).catch(() => {}),
          api.myMvpVotes(p.id).then(setMvpVotes).catch(() => {}), api.getPaymentDetails(p.id).then(setPaymentDetails).catch(() => {}),
          api.paymentStats(p.id).then((ps) => ps && setMe((m) => (m ? { ...m, paymentStats: ps } : m))).catch(() => {}),
          api.playerTotals(p.id).then((t) => t && setMe((m) => (m ? { ...m, totals: t } : m))).catch(() => {}),
          api.listSavedVenues(p.id).then((v) => setMe((m) => (m ? { ...m, savedVenues: v } : m))).catch(() => {})]);
        setOffline(false);
      } catch (e) { if (String(e && e.message).includes("Network")) setOffline(true); else fail(e); }
      finally { setLoading(false); }
    })();
  }, [session]);

  // Uygulama açıkken başlama saati geçen maçlar "yaklaşan" listesinde kalmasın
  useEffect(() => {
    const iv = setInterval(() => setEvents((es) => (es.some((e) => !e.ended && isPastEvent(e)) ? es.map((e) => (e.ended || !isPastEvent(e) ? e : { ...e, ended: true })) : es)), 60000);
    return () => clearInterval(iv);
  }, []);

  /* ---------- gerçek zamanlı ---------- */
  useEffect(() => {
    if (!meId) return;
    const unsub = api.subscribe({
      onChangeCalls: (p) => {
        const r = p && p.new;
        if (!r) return;
        if (!ARAMA_AKTIF) return; // eski sürümlerden gelen çağrı kaydı sessiz ekranla çalmasın
        if (p.eventType === "INSERT" && r.callee_id === meId && !r.ended_at) {
          const tumu = [];
          chatsRef.current.forEach((c) => { if (c.other) tumu.push(c.other); (c.members || []).forEach((m) => tumu.push(m)); });
          const kisi = tumu.find((u) => u.id === r.caller_id);
          setCall({ callId: r.id, live: true, status: "gelen", name: (kisi && kisi.name) || t("Biri"), avatar: kisi && kisi.avatar });
        } else if (r.caller_id === meId || r.callee_id === meId) {
          setCall((c) => {
            if (!c || c.callId !== r.id) return c;
            if (r.status === "cevaplandi" && !r.ended_at) return { ...c, status: "bağlandı" };
            if (r.ended_at || r.status === "cevapsiz" || r.status === "reddedildi") {
              const sn = (r.answered_at && r.ended_at) ? Math.max(1, Math.round((new Date(r.ended_at) - new Date(r.answered_at)) / 1000)) : 0;
              callIz(c.convId, sn);
              return null;
            }
            return c;
          });
        }
      },
      onMessage: (row) => {
        setChats((cs) => {
          const idx = cs.findIndex((c) => c.id === row.conversation_id);
          if (idx < 0 || row.poll_id) { canliRef.current.refreshChats(); return cs; }
          const c = cs[idx];
          if (c.msgs.some((m) => m.dbId === row.id)) return cs;
          const senderName = (c.members || []).concat(c.other ? [c.other] : []).find((m) => m.id === row.sender_id);
          const msg = {
            id: String(row.id), dbId: row.id,
            from: row.type === "sistem" || !row.sender_id ? "sys" : row.sender_id === meId ? "me" : row.sender_id,
            name: senderName ? senderName.name : undefined, text: row.content, time: api.fmtTime(row.created_at),
          };
          const bump = msg.from !== "me" && !isViewingChat(c.id);
          const updated = { ...c, msgs: [...c.msgs.filter((m) => m.from !== "approval"), msg, ...c.msgs.filter((m) => m.from === "approval")], lastTime: msg.time, unread: bump ? c.unread + 1 : c.unread };
          const next = cs.slice(); next.splice(idx, 1); return [updated, ...next];
        });
      },
      onChange: async (what, p) => {
        const { refreshChats, refreshEvents, refreshPosts, refreshOffers } = canliRef.current;
        if (what === "posts") { refreshPosts(); return; }
        if (what === "offers") { refreshOffers(); try { setNotifs(await api.listNotifications()); } catch { /* sessiz */ } return; }
        if (what === "chats") { if (chatDebounce.current) clearTimeout(chatDebounce.current); chatDebounce.current = setTimeout(async () => { try { await refreshChats(); await refreshEvents(); } catch { /* sessiz */ } }, 400); return; }
        try {
          if (what === "applications") { const a = await refreshApps(); await Promise.all([refreshEvents(), refreshChats(undefined, a)]); }
          else if (what === "events") await refreshEvents();
          else if (what === "notifications") {
            setNotifs(await api.listNotifications());
            // "Ali gelemiyor": organizatörün açık maç günü kartı hemen güncellensin (participants yayında değil)
            if (p && p.new && p.new.type === "gun_durumu") await refreshEvents();
          }
        } catch { /* sessiz */ }
      },
    });
    return unsub;
  }, [meId]);

  /* ---------- push: belirteci kaydet, dokununca yönlendir ---------- */
  const [pushTap, setPushTap] = useState(null);
  const pushAsked = useRef(false);
  // Bildirim durumu: izin (izinli/kapali/sorulmadi) ve belirteç kaydı ayrı tutulur → Ayarlar'daki kart doğru hali gösterir
  const [pushIzin, setPushIzin] = useState({ yukleniyor: true, destek: true, izin: "sorulmadi", canAskAgain: true, kayitHatasi: false });
  const sonToken = useRef(null);
  const pushKaydet = async (sonuc) => {
    if (!sonuc || !meId) return;
    let kayitHatasi = !!sonuc.hata;
    if (sonuc.token && sonuc.token !== sonToken.current) {
      const r = await api.savePushToken(meId, sonuc.token).catch((e) => ({ error: e }));
      if (r?.error) kayitHatasi = true; else sonToken.current = sonuc.token;
    }
    setPushIzin({ yukleniyor: false, destek: sonuc.destek !== false, izin: sonuc.izin, canAskAgain: sonuc.canAskAgain !== false, kayitHatasi });
  };
  // Sistem penceresi açmadan durumu oku; izin zaten verilmişse belirteci kaydet
  const pushYenile = () => registerForPush({ sor: false }).then(pushKaydet).catch(() => {});
  const askPush = async () => {          // ilk kadroya giriş / ilk ilan sonrasında, gerekçesiyle
    if (pushAsked.current || !meId) return; pushAsked.current = true;
    const flag = await AsyncStorage.getItem("ev_push_asked").catch(() => null);
    if (flag) { pushKaydet(await registerForPush()); return; }
    Alert.alert(t("Maçı kaçırma"), t("Başvurun onaylanınca, kadro dolunca ve maça 2 saat kala haber verelim mi?"), [
      { text: t("Şimdi değil"), style: "cancel", onPress: () => { pushAsked.current = false; } },
      { text: t("Evet, bildir"), onPress: async () => { AsyncStorage.setItem("ev_push_asked", "1").catch(() => {}); pushKaydet(await registerForPush()); } },
    ]);
  };
  // Kart eylemleri: sistem izni iste / sistem ayarını aç / kaydı yeniden dene / deneme bildirimi
  const bildirimSor = async () => { AsyncStorage.setItem("ev_push_asked", "1").catch(() => {}); await pushKaydet(await registerForPush({ sor: true })); };
  const bildirimAyarlari = () => { olay("bildirim_ayarlari"); Linking.openSettings().catch(() => {}); };
  const bildirimDeneme = async () => {
    try { await denemeBildirimi(t("Eksik Var"), t("Deneme bildirimi: bu cihaza bildirim gidiyor ✓")); }
    catch { showToast(t("Deneme bildirimi gönderilemedi")); }
  };
  useEffect(() => {
    if (!meId) return;
    pushYenile();
    // Kullanıcı Ayarlar'dan dönünce izin yeniden okunur; kart kendiliğinden yeşile döner ve belirteç kaydedilir
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") pushYenile(); });
    const off = onNotificationTap((data) => setPushTap({ ...data, t: Date.now() }));
    bildirimKategorileriniKur();   // "Geliyorum / Gelemiyorum" düğmeleri (maç günü hatırlatması)
    return () => { sub.remove(); off(); };
  }, [meId]);
  const bildirimDurumu = kartDurumu(pushIzin);
  useEffect(() => { if (!pushIzin.yukleniyor) olay("bildirim_durumu", { durum: bildirimDurumu }); }, [bildirimDurumu]);
  useEffect(() => {
    if (!pushTap || !meId) return;
    // Maç günü hatırlatmasındaki düğme: cevabı gönder, maçı aç (gönderim hatası toast'la görünür)
    const durum = pushTap._eylem ? eylemDurumu(pushTap._eylem) : null;
    const evId = pushTap.event_id || pushTap.eventId;
    if (durum && evId) gunDurumuYaz(evId, durum).catch(() => {});
    openNotif({ id: "push", type: pushTap.type, data: pushTap });
    setPushTap(null);
  }, [pushTap, meId, chats, events]);  

  /* ---------- kimlik (telefon + şifre, SMS'siz) ---------- */
  const handleLogin = async ({ phone, password }) => {
    setAuthError(null); setAuthBusy(true);
    try { await api.signInPhone({ phone, password }); olay("giris"); }
    catch (e) { setAuthError(friendly(e)); olay("giris_hata"); }
    finally { setAuthBusy(false); }
  };
  const handleRegister = async (f) => {
    setAuthError(null); setAuthBusy(true);
    try {
      const s = await api.signUpPhone(f);
      olay("kayit", { tur: f.accountType || "oyuncu", eposta: !!f.email, foto: !!f.avatar });
      if (s && f.avatar) { try { await api.uploadAvatar(s.user.id, f.avatar); } catch { /* sessiz */ } }
      if (s && f.email) showToast(t("E-postana doğrulama kodu gönderdik — Ayarlar → Kurtarma e-postası'ndan doğrula"));
    } catch (e) { setAuthError(friendly(e)); }
    finally { setAuthBusy(false); }
  };
  const handleResetRequest = async (email) => {
    setAuthError(null); setAuthBusy(true);
    try { await api.requestPasswordReset(email); return true; }
    catch (e) { setAuthError(friendly(e)); return false; }
    finally { setAuthBusy(false); }
  };
  const handleResetConfirm = async (f) => {
    setAuthError(null); setAuthBusy(true);
    try { await api.confirmPasswordReset(f); showToast(t("Şifren güncellendi, hoş geldin")); }
    catch (e) { setAuthError(friendly(e)); }
    finally { setAuthBusy(false); }
  };
  const [emailState, setEmailState] = useState({ email: null, pending: null });
  const refreshEmail = () => api.authEmailState().then(setEmailState).catch(() => {});
  useEffect(() => { if (session) refreshEmail(); else setEmailState({ email: null, pending: null }); }, [session]);
  const changePassword = ({ current, next }) => api.changePassword({ phone: session && session.user && session.user.phone ? "+" + String(session.user.phone).replace(/^\+/, "") : "", current, next });
  const changeEmail = async (email) => { await api.changeEmail(meId, email); await refreshEmail(); };
  const verifyEmail = async (email, code) => { await api.verifyEmailCode(meId, email, code); await refreshEmail(); };
  const logout = async () => { olay("cikis"); if (meId) await api.clearPushToken(meId); await api.signOut(); sonToken.current = null; setPushIzin((p) => ({ ...p, kayitHatasi: false })); kimlik(null); setView({ name: "root" }); setTab("home"); };

  /* ---------- yardımcılar ---------- */
  const groupFor = (ev) => chats.find((c) => c.type === "grup" && (c.eventId === ev.id || (ev.seriesId && c.seriesId === ev.seriesId)));
  const rosterFor = (ev) => { const g = groupFor(ev); return g && g.members ? g.members.filter((m) => m.id !== "me" && m.role !== "organizator") : []; };
  const sharesSquad = (otherId) =>
    chats.some((c) => c.type === "grup" && c.members && c.members.some((m) => m.id === otherId)) ||
    events.some((e) => e.joined && e.org && e.org.id === otherId);
  const isBlocked = (id) => blocked.some((b) => b.id === id);
  const BLOCK_RULES = { canMessage: false, canCall: false, messageReason: "Bu kişiyi engelledin", callReason: "Bu kişiyi engelledin" };
  const rulesFor = (chat) => (!chat || chat.type !== "birebir") ? null : isBlocked(chat.otherId) ? BLOCK_RULES : contactRules(chat.other, sharesSquad(chat.otherId), !!chat.eventId);
  const rulesForMember = (member) => isBlocked(member.id) ? BLOCK_RULES : contactRules(member && member.contact ? member : null, sharesSquad(member.id), false);
  // Geri çekilmiş başvuru yok sayılır (oyuncu yeniden başvurabilir)
  const myAppFor = (evId) => apps.find((a) => a.eventId === evId && a.who === "me" && a.status !== "iptal");

  const openChat = (id) => {
    const c = chats.find((x) => x.id === id);
    setChats((cs) => cs.map((x) => (x.id === id ? { ...x, unread: 0 } : x)));
    setTab("chats"); setView({ name: "chat", id });
    if (c && c.msgs.length) { const last = [...c.msgs].reverse().find((m) => m.dbId); if (last) api.markChatRead(meId, id, last.dbId); }
  };

  /* ---------- akışlar ---------- */
  const applyingRef = useRef(false);          // çift dokunuş kilidi (başvuru)
  // Dönüş (ApplySheet için): "ok" | "ag" (bağlantı koptu — sayfa açık, not korunur) | "dolu" (son yer gitti — sayfa
  // yedek düğmesi gösterir) | "hata" (toast gösterildi, sayfa açık) | "mesgul" (önceki istek sürüyor)
  const applyToEvent = async (ev, note, position = null) => {
    if (applyingRef.current) return "mesgul";
    applyingRef.current = true;
    try {
      const r = await api.applyToEvent(meId, ev.id, note, position);
      olay("basvuru", { brans: ev.cat, mevki: position || null, ucretli: ev.price > 0, hizli: r.status === "onaylandi" });
      if (r.status === "onaylandi") {          // hızlı katılım: sunucu onaysız kadroya aldı (supabase/hizli-katilim.sql)
        const a = await refreshApps().catch(() => null);
        await Promise.all([refreshEvents(), refreshChats(undefined, a || undefined)]).catch(() => {});
        setView({ name: "event", id: ev.id });
        showToast(t("Kadrodasın 🎉 · yerin kesin"));
        setTimeout(askPush, 1200);
        return "ok";
      }
      // Başvuru sunucuya yazıldı: liste yenilemesi düşse bile sayfa kapanır (aksi hâlde tekrar denemek çift başvuru olur)
      const a = await refreshApps().catch(() => null);
      await refreshChats(undefined, a || undefined).catch(() => {});
      // Maç ekranında kal: "Başvuru durumu" kartı güncellenir; sohbet kartın içinden ikincil bağlantı
      setView({ name: "event", id: ev.id });
      showToast(t("Başvurun iletildi 👋"));
      return "ok";
    } catch (e) {
      const m = String((e && e.message) || e).trim();
      if (m === "kadro_dolu" && ev.kind !== "rakip") {   // son yer az önce gitti → sayfada yedek önerisi
        hata(e);
        await refreshEvents().catch(() => {});
        return "dolu";
      }
      if (agHatasi(e)) { hata(e); return "ag"; }         // sayfa içinde "Bağlantı koptu — notun duruyor" gösterilir
      fail(e);
      return "hata";
    }
    finally { applyingRef.current = false; }
  };
  // Son onay: sohbet kartı ve maç detayı aynı yolu kullanır; kilit çift dokunuşta ikinci isteği keser.
  // Dönüş: "ok" | "ag" (bağlantı koptu — detay kart içinde gösterir) | "hata" (toast gösterildi)
  const confirmingRef = useRef(false);
  const confirmJoin = async (appId, { inline = false } = {}) => {
    if (confirmingRef.current) return "hata";
    confirmingRef.current = true;
    try { await api.setApplication(appId, { applicant_approved: true }); const a = await refreshApps(); await Promise.all([refreshEvents(), refreshChats(undefined, a)]); showToast(t("Kadrodasın 🎉")); setTimeout(askPush, 1200); return "ok"; }
    catch (e) { if (inline && agHatasi(e)) { hata(e); return "ag"; } fail(e); return "hata"; }
    finally { confirmingRef.current = false; }
  };
  // Başvuruyu geri çek (beklemede ya da organizatör onaylamış): onay sorulur, yeniden başvurulabilir
  const withdrawApp = (ev, { sonra = null, baslik = "Başvurun silinsin mi?", mesaj = "Yeniden başvurabilirsin.", dugme = "Geri çek" } = {}) => new Promise((resolve) => {
    Alert.alert(t(baslik), t(mesaj), [
      { text: t("Vazgeç"), style: "cancel", onPress: () => resolve(false) },
      { text: t(dugme), style: "destructive", onPress: async () => {
        try {
          await api.withdrawApplication(ev.id);
          const a = await refreshApps(); await Promise.all([refreshEvents(), refreshChats(undefined, a)]);
          if (sonra) sonra(); else showToast(t("Başvurun geri çekildi"));
          resolve(true);
        } catch (e) {
          fail((e && e.message || "").includes("DURUM_UYGUN_DEGIL") ? new Error("basvuru_geri_cekilemez") : e); resolve(false);
        }
      } },
    ]);
  });
  const approveApp = async (appId) => {
    try {
      await api.setApplication(appId, { organizer_approved: true });
      const a = await refreshApps();
      const app = (a || []).find((x) => x.id === appId);
      // açık ilan başvurusu tek onaylı: organizatör onayı kadroya alır; yalnız eski/davetli satırda karşı taraf beklenir
      if (!app || app.status === "onaylandi") { await refreshEvents(); showToast(t("Kadroya alındı ✓")); }
      else showToast(t("Onayladın · karşı tarafın cevabı bekleniyor"));
      return true;
    }
    catch (e) {
      // Eşzamanlı onayda son yer az önce dolduysa sunucu 'kadro_dolu' döner (supabase/kadro-kilit.sql):
      // organizatöre kendi diliyle söyle ve listeyi yenile ki sayaç ile başvuru durumu güncel görünsün.
      if (((e && e.message) || "").trim() === "kadro_dolu") {
        showToast(t("Kadro az önce doldu — bu başvuru onaylanamadı"));
        try { await Promise.all([refreshApps(), refreshEvents()]); } catch { /* sessiz */ }
        return false;
      }
      fail(e);
      return false;
    }
  };
  // Toplu onay: her başvuru tek tek onaylanır (kadro kilidi sunucuda, kadro-kilit.sql); hata olan satır ekranda işaretlenir
  const approveMany = async (ids) => {
    const basarisiz = [];
    for (const id of ids) {
      try { await api.setApplication(id, { organizer_approved: true }); }
      catch (e) { basarisiz.push(id); if (((e && e.message) || "").trim() === "kadro_dolu") { basarisiz.push(...ids.slice(ids.indexOf(id) + 1)); break; } }
    }
    try { await Promise.all([refreshApps(), refreshEvents()]); } catch { /* sessiz */ }
    const tamam = ids.length - basarisiz.length;
    if (tamam > 0 && !basarisiz.length) showToast(t("{p0} kişi kadroya alındı ✓", { p0: tamam }));
    else if (tamam > 0) showToast(t("{p0} kişi kadroya alındı · {p1} başvuru alınamadı", { p0: tamam, p1: basarisiz.length }));
    else showToast(t("Kadroya alınamadı · Tekrar dene"));
    return basarisiz;
  };
  // Ret geri alınamaz (basvuru-koruma.sql); ekran 5 sn 'Geri al' süresinden sonra çağırır.
  // Hazır gerekçe seçildiyse başvurunun sohbetine kısa bir mesaj olarak yazılır (oyuncuya bildirim gider).
  const rejectApp = async (appId, sebep = null) => {
    try {
      await api.setApplication(appId, { status: "reddedildi" });
      const app = apps.find((x) => x.id === appId);
      if (sebep && app && app.conversationId) {
        try { await api.sendMessage(meId, app.conversationId, t("Başvurun bu kez olmadı · {p0}", { p0: t(sebep) })); } catch { /* gerekçe yazılamazsa ret yine geçerli */ }
      }
      await refreshApps();
    } catch (e) { fail(e); }
  };
  const creatingRef = useRef(false);          // çift dokunuş kilidi
  const createBackRef = useRef(null);         // talep ekranının geri işleyicisi (taslak alt sayfası); Android geri tuşu buna sorar
  // Sonuç: { ok: true } | { ok: false, hata, cevrimdisi }. Hata toast'la değil, ekrandaki kalıcı 'Tekrar dene' kartıyla gösterilir.
  // Başlık kuralı (en az 3, en çok 60 harf) 1. adımda uygulanır; buradaki denetim yalnız son savunma.
  const createEvent = async (f) => {
    const baslik = (f.title || "").trim();
    if (baslik.length < 3) return { ok: false, hata: t("Başlık en az 3 harf olmalı") };
    if (baslik.length > 60) return { ok: false, hata: t("Başlık en fazla 60 harf olabilir") };
    if (creatingRef.current) return { ok: false, hata: t("Zaten gönderiliyor") };
    creatingRef.current = true;
    let olustu = null;   // ilan sunucuda açıldıysa sonraki adımların hatası "Yayınlanamadı" sayılmaz (tekrar dene çift ilan açmasın)
    try {
      const id = await api.createEvent(meId, f);
      olustu = id;
      if (slotRef.current) { const sid = slotRef.current; slotRef.current = null; try { await api.takeSlot(sid, id); olay("bos_saat_alindi"); refreshSlots(); } catch { showToast(t("Maç açıldı ama boş saat az önce başkası tarafından alınmış olabilir; işletmeyle teyitleş")); } }
      olay("ilan_acildi", { brans: Number(f.cat), tur: f.kind || "oyuncu", ucretli: Number(f.price) > 0, toplamdan: !!f.totalCost, haftalik: f.recurrence === "haftalik" });
      if (f.cat && !((me.favCats || []).includes(f.cat))) {
        const yeniBrans = [...(me.favCats || []), f.cat];
        try {
          await api.updateIdentity(meId, { favCats: yeniBrans, positions: me.positions || [], levels: me.catLevels || {} });
          setMe((u) => (u ? { ...u, favCats: yeniBrans } : u));
        } catch { /* sessiz */ }
      }
      await Promise.all([refreshEvents(), refreshChats()]);
      setTab("home"); setView({ name: "event", id });
      showToast(f.kind === "rakip" ? "Rakip ilanın yayında 🆚" : f.recurrence === "haftalik" ? "Haftalık seri yayında 🔁" : "Talebin yayında 🚀");
      setTimeout(askPush, 1500);
      if (f.preset === "ekip") { const ev = { id, title: f.title, date: `${f.dateISO} ${f.time}`, venue: f.venue, weekday: f.weekday, time: f.time }; setTimeout(() => Share.share({ message: buildTeamInvite(ev, me) }).catch(() => {}), 600); }
      // "Önizle ve yayınla" → "WhatsApp'a at": ilan yayında olunca paylaşım menüsü (bağlantı ilan kimliğini taşır)
      else if (f.paylas) { const ev = { ...onizlemeEv(f, me), id }; setTimeout(() => Share.share({ message: buildShareText(ev, me) }).catch(() => {}), 600); }
      if (f.kind === "rakip" && f.teamName) setMe((m) => ({ ...m, teamName: f.teamName }));
      return { ok: true };
    } catch (e) {
      if (olustu) { fail(e); setTab("home"); setView({ name: "event", id: olustu }); return { ok: true }; }
      hata(e); return { ok: false, hata: t(friendly(e)), cevrimdisi: offline };
    }
    finally { creatingRef.current = false; }
  };
  const createPoll = async (chatId, q, options, multiple) => { try { await api.createPoll(chatId, q, options, multiple); await refreshChats(); showToast(t("Anket gönderildi 📊")); } catch (e) { fail(e); } };
  const vote = async (chatId, pollId, optionId, selected) => {
    // iyimser güncelleme, sonra sunucu
    setChats((cs) => cs.map((c) => c.id !== chatId ? c : { ...c, msgs: c.msgs.map((m) => {
      if (!m.poll || m.poll.id !== pollId) return m;
      const votes = { ...(m.poll.votes || {}) };
      Object.keys(votes).forEach((k) => { votes[k] = votes[k].filter((v) => v.id !== "me" || (m.poll.multiple && k !== optionId)); });
      if (selected) votes[optionId] = [...(votes[optionId] || []), { id: "me", name: me.name }];
      return { ...m, poll: { ...m.poll, votes } };
    }) }));
    const c = chats.find((x) => x.id === chatId);
    const pm = c && c.msgs.find((m) => m.poll && m.poll.id === pollId);
    try { await api.vote(meId, pollId, optionId, selected, !!(pm && pm.poll.multiple)); } catch (e) { fail(e); await refreshChats(); }
  };
  const closePoll = async (chatId, pollId) => { try { await api.closePoll(pollId); await refreshChats(); showToast(t("Anket kapatıldı")); } catch (e) { fail(e); } };

  /* --- var mısın (sabit kadro) --- */
  const availabilityFor = (ev) => {
    if (!ev || !ev.seriesId) return null;
    const base = ev.availability || { asked: !!ev.availabilityAsked, pollId: null, varim: 0, yokum: 0, belirsiz: 0, cevapsiz: 0, suggested: ev.needed, myAnswer: null };
    const g = groupFor(ev); const msg = g && g.msgs.find((m) => m.poll && m.poll.kind === "varmisin" && m.poll.eventId === ev.id);
    const mine = msg ? Object.entries(msg.poll.votes || {}).find(([, vs]) => vs.some((v) => v.id === "me")) : null;
    return { ...base, chatId: g ? g.id : null, pollId: base.pollId || (msg ? msg.poll.id : null), pollClosed: !!(msg && msg.poll.closed), myAnswer: mine ? mine[0] : null };
  };
  const askAvailability = async (eventId) => { try { await api.askAvailability(eventId); await Promise.all([refreshEvents(), refreshChats()]); showToast(t("Sabit kadroya soruldu 📊")); } catch (e) { fail(e); } };
  const answerAvailability = async (eventId, optionId) => {
    const ev = evBul(eventId); const av = availabilityFor(ev);
    if (!av || !av.pollId) { showToast(t("Henüz sorulmadı")); return; }
    await vote(av.chatId, av.pollId, optionId, true);
    await refreshEvents();
  };
  const applySuggested = async (eventId) => { try { const n = await api.applySuggestedNeeded(eventId); await Promise.all([refreshEvents(), refreshChats()]); showToast(t("Eksik {p0} olarak güncellendi · kadroya duyuruldu", { p0: n })); } catch (e) { fail(e); } };

  /* --- misafir oyuncular --- */
  const addGuest = async (eventId, name, pos = null) => { const ev = evBul(eventId); try { await api.addGuest(meId, ev, name, pos); await refreshEvents(); showToast(t("{p0} eklendi", { p0: name })); return true; } catch (e) { fail(e); return false; } };
  const removeGuest = async (eventId, guestId) => { try { await api.removeGuest(guestId); await refreshEvents(); } catch (e) { fail(e); } };
  const toggleGuest = async (eventId, guestId, available) => { try { await api.setGuestRecord(eventId, guestId, { available }); await refreshEvents(); } catch (e) { fail(e); } };
  const rosterWithGuests = (ev) => [...rosterFor(ev).map((m) => ({ ...m, checkedIn: (ev.checkedIns || []).includes(m.id), checkedInKodsuz: (ev.checkedInsKodsuz || []).includes(m.id), checkedInKodlu: (ev.checkedInsKodlu || []).includes(m.id) })), ...guestPlayers(ev)];

  /* --- takvim & yol tarifi --- */
  const calendarFor = async (ev) => {
    try { await addToCalendar(ev); showToast(t("Takvime eklendi · maçtan 2 saat önce hatırlatır 📅")); }
    catch (e) { const m = String(e && e.message); if (m.includes("IZIN_YOK")) takvimIzniUyarisi(t); else showToast(t("Takvime eklenemedi")); }
  };
  const directionsFor = (ev) => yolSec(ev.venue || t("Saha"), ev.venueLat, ev.venueLng, `${ev.venue || ""} ${ev.city || user.city}`);

  /* --- sohbet: sabitleme, fotoğraf, eski mesajlar, sessize alma; sahadayım; itirazlar --- */
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [disputes, setDisputes] = useState({});
  const pinMessage = async (chatId, msg) => { try { await api.pinMessage(chatId, msg ? msg.dbId : null); await refreshChats(); showToast(msg ? "Mesaj sabitlendi 📌" : "Sabitleme kaldırıldı"); } catch (e) { fail(e); } };
  const sendImage = async (chatId) => { const uri = await pickPhoto(); if (!uri) return; try { await api.sendImage(meId, chatId, uri); } catch (e) { fail(e); } };
  const loadOlder = async (chatId) => {
    const c = chats.find((x) => x.id === chatId); const first = c && c.msgs.find((m) => m.dbId); if (!c || !first) return;
    setLoadingOlder(true);
    try {
      const rows = await api.olderMessages(chatId, first.dbId);
      const mapped = rows.map((m) => ({ id: String(m.id), dbId: m.id, from: m.type === "sistem" || !m.sender_id ? "sys" : m.sender_id === meId ? "me" : m.sender_id, name: m.users ? m.users.full_name : undefined, text: m.content, image: m.image_url || undefined, time: api.fmtTime(m.created_at) }));
      setChats((cs) => cs.map((x) => (x.id === chatId ? { ...x, msgs: [...mapped, ...x.msgs], hasMore: rows.length >= 50 } : x)));
    } catch (e) { fail(e); } finally { setLoadingOlder(false); }
  };
  const muteChat = async (chatId, muted) => { try { await api.setMuted(meId, chatId, muted); setChats((cs) => cs.map((c) => (c.id === chatId ? { ...c, muted } : c))); showToast(muted ? "Grup sessize alındı" : "Bildirimler açıldı"); } catch (e) { fail(e); } };
  const checkIn = async (eventId) => { try { await api.checkIn(eventId); await refreshEvents(); showToast(t("Sahadayım dedin ✓")); } catch (e) { fail(e); if (e && e.message === "kod_gerekli") await refreshEvents(); } };
  const fixAttendance = async (eventId, userId) => { try { await api.fixAttendance(eventId, userId); setDisputes((d) => ({ ...d, [eventId]: (d[eventId] || []).filter((x) => x.userId !== userId) })); showToast(t("Yoklama düzeltildi ✓")); } catch (e) { fail(e); } };
  const canPinIn = (chat) => !!chat && chat.type === "grup" && (chat.members || []).some((m) => m.id === "me" && m.role === "organizator");
  useEffect(() => { if (activeEventRef.current && activeEventRef.current.mine && activeEventRef.current.status === "tamamlandi") api.eventDisputes(activeEventRef.current.id).then((d) => setDisputes((x) => ({ ...x, [activeEventRef.current.id]: d }))); }, [view]);  

  const copyToClipboard = async (text, msg = "IBAN kopyalandı 💳") => { const ok = await copyText(text); showToast(ok ? msg : t("Kopyalanamadı")); };
  const copyIbanFor = (eventId) => {
    const ev = evBul(eventId); const g = ev && groupFor ? groupFor(ev) : null;
    const gg = g || chats.find((c) => c.type === "grup" && c.eventId === eventId);
    const msg = gg && [...gg.msgs].reverse().find((m) => m.from === "sys" && extractIban(m.text));
    if (!msg) { showToast(t("Organizatör henüz IBAN göndermedi")); return; }
    copyToClipboard(extractIban(msg.text).raw);
  };

  const reactToMessage = async (chatId, msgId, emoji) => {
    const c = chats.find((x) => x.id === chatId);
    const m = c && c.msgs.find((x) => x.id === msgId);
    if (!m || !m.dbId) return;
    const current = (() => { for (const [e, l] of Object.entries(m.reactions || {})) if (l.some((v) => v.id === "me")) return e; return null; })();
    try { await api.toggleReactionApi(meId, m.dbId, emoji, current); await refreshChats(); } catch (e) { fail(e); }
  };

  const sendMessage = async (chatId, text, replyTo = null) => {
    try { await api.sendMessage(meId, chatId, text, replyTo && replyTo.dbId ? replyTo.dbId : null); } catch (e) { fail(e); }
  };
  const startCall = async (c) => {
    const hedef = c && (c.otherId || (c.other && c.other.id));
    if (!ARAMA_AKTIF || !hedef) return; // ses altyapısı yokken karşı tarafı çaldırma
    try {
      const row = await api.logCall(meId, hedef);
      setCall({ callId: row.id, live: true, status: "aranıyor", name: c.title, avatar: c.other && c.other.avatar, convId: c.id });
    } catch (e) { fail(e); }
  };
  const callIz = (convId, sn) => {
    if (!convId) return;
    const metin = sn > 0 ? `\u{1F4DE} Sesli arama \u00B7 ${Math.floor(sn / 60)}:${String(sn % 60).padStart(2, "0")}` : "\u260E\uFE0F Cevapsız arama";
    api.sendMessage(meId, convId, metin).catch(() => {});
  };
  const endCall = (seconds) => {
    if (call && call.callId) Promise.resolve(api.endCall(call.callId, seconds > 0)).catch(() => {});
    if (call) callIz(call.convId, seconds);
    setCall(null);
  };
  const saveAttendance = async (eventId, marks) => {
    try {
      const r = await api.saveAttendance(eventId, marks);
      await Promise.all([refreshEvents(), refreshChats()]);
      showToast(r ? `Maç tamamlandı · ${r.katildi} katıldı, ${r.gelmedi} gelmedi${r.next_event_id ? " · gelecek hafta açıldı" : ""}` : "Maç tamamlandı");
      setView({ name: "event", id: eventId });
    } catch (e) {
      // complete_event iptal maçta 'kapali_ilan' döner; genel "başvuruya kapalı" metni burada yanıltıcı olur
      if (((e && e.message) || "").trim() === "kapali_ilan") { hata(e); showToast(t("Bu maç iptal edildiği için tamamlanamaz")); refreshEvents(); return; }
      fail(e);
    }
  };
  const disputeAttendance = async (eventId) => {
    const ev = evBul(eventId);
    try { await api.disputeAttendance(meId, eventId, ev && ev.org ? ev.org.id : null); setEvents((es) => es.map((e) => (e.id === eventId ? { ...e, disputed: true } : e))); showToast(t("İtirazın iletildi")); }
    catch (e) { fail(e); }
  };
  // Gizli alanlar okunamadıysa yazma yok: varsayılan değerler kayıtlı tercihlerin üzerine yazılmasın
  const changeSettings = async (s) => { if (settings.yuklenemedi) return; setSettings(s); try { await api.updateSettings(meId, s); } catch (e) { fail(e); } };
  const changeAvatar = async (uri) => {
    try { const url = await api.uploadAvatar(meId, uri); setMe((m) => ({ ...m, avatar: url })); showToast(url ? "Fotoğrafın güncellendi 📸" : "Fotoğraf kaldırıldı"); }
    catch (e) { fail(e); }
  };
  const changeCity = async (city) => {
    try { await api.changeCity(meId, city); const p = await loadProfile(meId); await refreshEvents(p); showToast(t("{p0} etkinlikleri gösteriliyor", { p0: city })); }
    catch (e) { fail(e); }
  };
  // Silme ekranda biter ("Hesabın silindi"); çıkış ancak kullanıcı "Tamam" deyince (afterDelete)
  const deleteAccount = async () => {
    silmeRef.current = "siliniyor";
    try { await api.deleteAccount(); silmeRef.current = "silindi"; olay("hesap_silindi"); }
    catch (e) { silmeRef.current = null; throw e; }
  };
  const afterDelete = async () => { silmeRef.current = null; await api.signOutAfterDelete(); sonToken.current = null; kimlik(null); setView({ name: "root" }); setTab("home"); };
  afterDeleteRef.current = afterDelete;
  const shareEvent = async (ev) => { try { const r = await Share.share({ message: buildShareText(ev, me) }); if (r.action === Share.sharedAction) showToast(t("Paylaşıldı 🚀")); } catch { /* sessiz */ } };
  const inviteFriends = async () => { try { await Share.share({ message: buildInviteText(me) }); } catch { /* sessiz */ } };

  const messageMember = async (member) => { try { const id = await api.openDirectChat(meId, member.id); await refreshChats(); setMemberSheet(null); openChat(id); } catch (e) { fail(e); } };
  const callMember = async (kisi) => { if (!ARAMA_AKTIF) return; try {
    const conv = await api.openDirectChat(meId, kisi.id);
    const row = await api.logCall(meId, kisi.id);
    setCall({ callId: row.id, live: true, status: "aranıyor", name: kisi.name, avatar: kisi.avatar, convId: conv && conv.id });
  } catch (e) { fail(e); } };
  const removeMember = async (chatId, member) => {
    const c = chats.find((x) => x.id === chatId);
    try { await api.removeMember(c ? c.eventId : null, chatId, member.id); await Promise.all([refreshChats(), refreshEvents()]); setMemberSheet(null); showToast(t("{p0} kadrodan çıkarıldı", { p0: member.name.split(" ")[0] })); }
    catch (e) { fail(e); }
  };
  /* --- Bağlantı 2: engelleme, şikayet, puanlama, yönetim --- */
  const toggleBlock = async (member) => {
    try {
      if (isBlocked(member.id)) { await api.unblockUser(meId, member.id); setBlocked((b) => b.filter((x) => x.id !== member.id)); showToast(t("Engel kaldırıldı")); }
      else { await api.blockUser(meId, member.id); setBlocked((b) => [...b, member]); setMemberSheet(null); showToast(t("{p0} engellendi", { p0: member.name.split(" ")[0] })); await refreshEvents(); }
    } catch (e) { fail(e); }
  };
  const submitReport = async (reasonLabel) => {
    const r = REPORT_REASONS.find((x) => x.label === reasonLabel); const target = reportTarget;
    setReportTarget(null); setMemberSheet(null);
    if (!target || !r) return;
    try { await api.reportUser(meId, target.id, r.id); showToast(t("Şikayetin iletildi · inceleniyor")); } catch (e) { fail(e); }
  };
  /* Keşfet içerik şikayeti / engelleme (Apple 1.2): gönderi ve yorum */
  const submitIcerikSikayet = async (reasonLabel) => {
    const r = CONTENT_REPORT_REASONS.find((x) => x.label === reasonLabel); const hedef = icerikSikayet;
    setIcerikSikayet(null);
    if (!hedef || !r) return;
    showToast(t("Şikayet gönderiliyor…"));
    try {
      if (hedef.kind === "rating") {
        // puan yorumu (profil): şikayet edene hemen gizlenir
        await api.reportRating(meId, { ratingId: hedef.id, authorId: hedef.userId }, r.id);
        puanYorumuGizle((c) => c.id === hedef.id);
        showToast(t("Teşekkürler, inceleyeceğiz · yorum senden gizlendi"));
        olay("icerik_sikayet", { tur: "puan", neden: r.id });
        return;
      }
      await api.reportContent(meId, { postId: hedef.kind === "post" ? hedef.id : null, commentId: hedef.kind === "comment" ? hedef.id : null, authorId: hedef.userId }, r.id);
      if (hedef.kind === "post") setPosts((ps) => ps.filter((x) => x.id !== hedef.id));
      else setYorumlar((y) => y ? { ...y, rows: y.rows.filter((x) => x.id !== hedef.id) } : y);
      showToast(t("Şikayetin iletildi, içerik senden gizlendi"));
      olay("icerik_sikayet", { tur: hedef.kind, neden: r.id });
      refreshPosts();
    } catch (e) {
      hata(e);
      const m = ((e && e.message) || "").trim();
      showToast(HATA_MESAJI[m] ? friendly(e) : t("Şikayet gönderilemedi, tekrar dene"));
    }
  };
  // Profil puan yorumlarından süz (başkasının profili + kendi profilim)
  const puanYorumuGizle = (kosul) => {
    setProfile((pr) => pr && pr.comments ? { ...pr, comments: pr.comments.filter((c) => !kosul(c)) } : pr);
    setMyComments((cs) => (cs || []).filter((c) => !kosul(c)));
  };
  const icerikEngelle = (kisi) => {
    if (!kisi || !kisi.id || kisi.id === "me" || kisi.id === meId || isBlocked(kisi.id)) return;
    Alert.alert(t("{p0} engellensin mi?", { p0: (kisi.name || "").split(" ")[0] || t("Kullanıcı") }),
      t("Gönderilerini ve yorumlarını görmezsin; sana mesaj atamaz, maçlarına başvuramaz. Ayarlar'dan kaldırabilirsin."), [
        { text: t("Vazgeç"), style: "cancel" },
        { text: t("Engelle"), style: "destructive", onPress: async () => {
          await toggleBlock({ id: kisi.id, name: kisi.name || t("Kullanıcı"), avatar: kisi.avatar });
          setYorumlar((y) => y ? { ...y, rows: y.rows.filter((x) => x.userId !== kisi.id) } : y);
          puanYorumuGizle((c) => c.fromId === kisi.id);
          refreshPosts();
        } },
      ]);
  };
  const pendingRatings = events.filter((e) => e.status === "tamamlandi" && (e.joined || e.mine) && !ratedEvents.includes(e.id));
  const peopleFor = (ev) => {
    const people = rosterFor(ev).slice();
    if (!ev.mine && ev.org) people.unshift(memberFromOrg(ev.org, "organizator", "ekip"));
    return people;
  };

  /* --- listede olmayan maç: bildirim, push ve derin bağlantı hep openEventSafe'ten geçer --- */
  // Görünüm event/attendance/rate iken maç yerel listede yoksa tek maç çekilir; ekran asla boş kalmaz (src/macDurum.js)
  const macGorunumu = MAC_GORUNUMLERI.includes(view.name) && view.id ? view : null;
  const listedeMac = macGorunumu ? events.find((e) => e.id === macGorunumu.id) || null : null;
  const disYukleme = macGorunumu && !listedeMac ? disMac[macGorunumu.id] || null : null;
  const macKart = macGorunumu && !listedeMac ? macKarti({
    hedef: macGorunumu.name, yukleme: disYukleme, sehir: (me && me.city) || "Ankara", tur: macGorunumu.tur || null,
    puanlanacakVar: disYukleme && disYukleme.ev ? peopleFor(disYukleme.ev).length > 0 : true,
    puanladim: !!(disYukleme && disYukleme.ev && ratedEvents.includes(disYukleme.ev.id)), zorla: !!(disYukleme && disYukleme.zorla),
  }) : null;
  const disAcik = macKart && macKart.tip === "ac" && macKart.hedef === view.name ? disYukleme.ev : null;
  const macGeri = () => setView(view.kaynak === "bildirim" ? { name: "notifications" } : { name: "root" });
  macKartRef.current = macKart && !disAcik ? { geri: macGeri } : null;
  const disDurum = disYukleme ? disYukleme.durum : null;
  useEffect(() => {
    if (!macGorunumu || listedeMac || !meId || disDurum) return;
    const id = macGorunumu.id;
    setDisMac((m) => ({ ...m, [id]: { durum: "yukleniyor", ev: null } }));
    api.getEvent(meId, id)
      .then((ev) => setDisMac((m) => ({ ...m, [id]: { durum: "tamam", ev } })))
      .catch(() => setDisMac((m) => ({ ...m, [id]: { durum: "hata", ev: null } })));
  }, [macGorunumu && macGorunumu.id, !!listedeMac, meId, disDurum]);
  // Çekilen maç başka bir görünümde açılmalıysa (ör. puanlanmış maç → detay) oraya geç
  const macYonlen = macKart && macKart.tip === "ac" && macKart.hedef !== view.name ? macKart.hedef : null;
  useEffect(() => { if (macYonlen) setView((v) => ({ ...v, name: macYonlen })); }, [macYonlen]);
  // Sayaç: bildirimden gelen maç bulunamadı / kapalı (her maç için bir kez)
  const bulunamadiSayildi = useRef(new Set());
  const kartTipi = macKart ? macKart.tip : null;
  useEffect(() => {
    if (!macGorunumu || !["iptal", "doldu", "sehir", "yok", "hata"].includes(kartTipi)) return;
    const k = macGorunumu.id + ":" + kartTipi;
    if (bulunamadiSayildi.current.has(k)) return;
    bulunamadiSayildi.current.add(k);
    olay("bildirim_bulunamadi", { neden: kartTipi, hedef: macGorunumu.name, kaynak: macGorunumu.kaynak || "uygulama" });
  }, [macGorunumu && macGorunumu.id, kartTipi]);
  const macTekrarDene = () => setDisMac((m) => { const n = { ...m }; if (macGorunumu) delete n[macGorunumu.id]; return n; });
  const macYineDeAc = () => setDisMac((m) => (macGorunumu && m[macGorunumu.id] ? { ...m, [macGorunumu.id]: { ...m[macGorunumu.id], zorla: true } } : m));

  const claimPayment =async (eventId) => { try { await api.claimPayment(eventId); await refreshEvents(); showToast(t("Organizatöre bildirildi")); } catch (e) { fail(e); } };
  const [odemeEv, setOdemeEv] = useState(null);
  const odemeOnayla = async (eventId, dekontUri) => {
    try { await api.claimPaymentWithProof(meId, eventId, dekontUri); }
    catch (e) { hata(e); throw new Error(friendly(e)); }   // ödeme sayfası hatayı düğmenin altında gösterir
    olay("odedim", { dekont: !!dekontUri }); await refreshEvents().catch(() => {});
    showToast(dekontUri ? t("Ödemen ve dekontun organizatöre iletildi") : t("Organizatöre bildirildi"));
  };
  const dekontAc = async (src) => {   // gizli kova: dekont süreli imzalı bağlantıyla açılır
    try { await Linking.openURL(await api.chatDosyaUrl(src, { yenile: true })); } catch { showToast(t("Dekont açılamadı")); }
  };
  const yenidenBol = (eventId) => {
    const ev = evBul(eventId);
    Alert.alert(t("Gelenlere göre yeniden böl"), t("Saha ücreti şu anki katılımcı sayısına bölünür; payı değişenlere bildirim gider."), [
      { text: t("Vazgeç"), style: "cancel" },
      { text: t("Böl"), onPress: async () => { try { const yeni = await api.rebalancePrice(eventId); await refreshEvents(); showToast(yeni === (ev && ev.price) ? t("Kişi başı zaten güncel") : t("Kişi başı {p0}₺ oldu · herkese bildirildi", { p0: yeni })); } catch (e) { fail(e); } } },
    ]);
  };
  /* --- hakem / kameraman görevi --- */
  const gorevAl = (eventId, rol) => {
    const ad = rol === "hakem" ? t("Hakem") : t("Kameraman");
    Alert.alert(t("{p0} görevini al", { p0: ad }), t("Maça {p0} olarak atanırsın, grup sohbetine eklenirsin ve organizatöre haber gider.", { p0: ad.toLowerCase() }), [
      { text: t("Vazgeç"), style: "cancel" },
      { text: t("Görevi al"), onPress: async () => { try { await api.gorevAl(eventId, rol); olay("gorev_alindi", { rol }); await refreshEvents(); await refreshChats(); showToast(t("Görev sende · organizatöre bildirildi")); } catch (e) { fail(e); } } },
    ]);
  };
  const gorevBirak = (eventId, rol) => {
    Alert.alert(t("Görevi kaldır"), t("Bu kişi maçtan çıkarılır ve görev yeniden aranır."), [
      { text: t("Vazgeç"), style: "cancel" },
      { text: t("Kaldır"), style: "destructive", onPress: async () => { try { await api.gorevBirak(eventId, rol); await refreshEvents(); await refreshChats(); showToast(t("Görev kaldırıldı")); } catch (e) { fail(e); } } },
    ]);
  };
  /* --- gol/asist, sezon, yoklama kodu --- */
  const [checkinCodes, setCheckinCodes] = useState({});
  const [seasons, setSeasons] = useState({});
  const setStat = async (eventId, m, sv) => {
    setEvents((es) => es.map((e) => (e.id !== eventId ? e : { ...e, stats: [...(e.stats || []).filter((x) => x.id !== m.id), { id: m.id, name: m.name, goals: sv.goals, assists: sv.assists }] })));
    try { await api.setMatchStat(eventId, meId, m, sv); } catch (e) { fail(e); await refreshEvents(); }
  };
  const shareSummary = (ev) => Share.share({ message: buildMatchSummary(ev, { stats: ev.stats || [], mine: ev.mine }) }).catch(() => {});
  const openCode = async (eventId, yeni = false) => { try { const code = await api.openCheckinCode(eventId, yeni); setCheckinCodes((c) => ({ ...c, [eventId]: code })); if (yeni) showToast(t("Yeni kod üretildi · eski kod artık geçmez")); } catch (e) { fail(e); } };
  // Sonucu ekrana döndürür: hatalı kod / kilit alan altında gösterilir (uyarı penceresi yok)
  const checkInWithCode = async (eventId, code) => {
    try {
      const r = await api.checkInWithCode(eventId, code);
      if (r.ok) { await refreshEvents(); showToast(t("Sahadayım kaydedildi ✓")); }
      return r;
    } catch (e) { fail(e); return { ok: false, sebep: "hata" }; }
  };
  useEffect(() => {
    const c = infoChatRef.current;
    if (c && c.type === "grup" && (c.seriesId || c.eventId)) api.seasonTable(meId, c.seriesId || c.eventId).then((rows) => setSeasons((x) => ({ ...x, [c.id]: rows })));
  }, [view]);  

  const payingRef = useRef(false);
  const confirmAllPayments = (eventId) => {
    const ev = evBul(eventId); const pend = ((ev && ev.payments) || []).filter((p) => p.status === "bekliyor" || p.status === "odedim");
    Alert.alert(t("Herkes ödedi"), `${pend.length} kişi 'ödendi' olarak işaretlenecek.`, [{ text: t("Vazgeç"), style: "cancel" }, { text: t("İşaretle"), onPress: async () => {
      if (payingRef.current) return; payingRef.current = true;
      try {
        const r = await Promise.allSettled(pend.map((p) => api.confirmPayment(eventId, p.id, "odendi")));
        const hata = r.filter((x) => x.status === "rejected");
        await refreshEvents().catch(() => {});
        if (hata.length) fail(hata[0].reason); else showToast(t("Tüm ödemeler işaretlendi ✓"));
      } finally { payingRef.current = false; }
    } }]);
  };
  const confirmPayment = async (eventId, userId, status) => { try { await api.confirmPayment(eventId, userId, status); await refreshEvents(); } catch (e) { fail(e); } };
  const sendIban = async (eventId) => { if (!paymentDetails) { showToast(t("Önce Ayarlar > Ödeme bilgileri'ne IBAN'ını yaz")); setView({ name: "settings" }); return; } try { await api.sendIban(eventId); await refreshChats(); showToast(t("IBAN gruba gönderildi 💳")); } catch (e) { fail(e); } };
  const remindPayments = async (eventId) => { try { const n = await api.remindPayments(eventId); await refreshEvents(); showToast(n ? `${n} kişiye hatırlatma gönderildi` : "Bekleyen ödeme yok ya da 24 saat dolmadı"); } catch (e) { fail(e); } };
  const saveIban = async (d) => { try { await api.savePaymentDetails(meId, d); setPaymentDetails(d); showToast(t("Ödeme bilgilerin kaydedildi 💳")); } catch (e) { fail(e); return false; } };
  const recordScore = async (eventId, home, away) => { try { await api.recordScore(eventId, home, away); await Promise.all([refreshEvents(), refreshChats()]); showToast(t("Skor kaydedildi · {p0} – {p1}", { p0: home, p1: away })); } catch (e) { fail(e); } };
  const submitRatings = async (eventId, ratings, mvpId = null) => {
    try {
      // Önce puanlar: MVP oyu reddedilse de (ör. 'gelmedi' olana oy) girilen yıldızlar kaybolmasın
      const n = await api.rateTeammates(meId, eventId, ratings);
      if (n > 0) setRatedEvents((r) => [...r, eventId]);
      let mvpHata = null;
      if (mvpId) {
        try { await api.voteMvp(meId, eventId, mvpId); setMvpVotes((v) => ({ ...v, [eventId]: mvpId })); }
        catch (e) { hata(e); mvpHata = String((e && e.message) || "").trim() === "yetki_yok" ? t("Bu oyuncu MVP seçilemez (maçta yok ya da gelmedi)") : friendly(e); }
      }
      await refreshEvents();
      await refreshChats();
      if (mvpHata) showToast(`${t("{p0} puan kaydedildi ⭐", { p0: n })} · ${mvpHata}`, "hata");
      else showToast(t("{p0} puan kaydedildi ⭐", { p0: n }));
      setView({ name: "event", id: eventId });
    } catch (e) { hata(e); throw e; } // RateScreen hatayı düğmenin üstünde gösterir, girilen puanlar korunur
  };
  const updateEvent = async (id, f) => {
    if (creatingRef.current) return { ok: false, hata: t("Zaten kaydediliyor") };
    creatingRef.current = true;
    // eksik arttıysa sunucu ilanı yeniden açar ve eksik alarmını yayar (supabase/eksik-duzenle.sql)
    const once = evBul(id);
    const artti = !!once && once.kind !== "rakip" && Number(f.needed) > Number(once.needed);
    let kaydedildi = false;   // kayıt sunucuda tamamsa sonraki yenileme hatası "kaydedilemedi" sayılmaz
    try {
      const sonuc = kayitSonucu(await api.updateEvent(id, f));
      kaydedildi = true;
      await Promise.all([refreshEvents(), refreshChats()]);
      setView({ name: "event", id });
      if (sonuc.tekrar) {
        // Kayıt tamam, bildirim gitmedi: fark sunucuda bekliyor, tekrar gönderilebilir
        Alert.alert(t("Kaydedildi ama bildirim gönderilemedi"), t("Değişiklikler kaydedildi. Kadroya haber vermek için tekrar gönder."),
          [{ text: t("Sonra"), style: "cancel" }, { text: t("Tekrar gönder"), onPress: async () => {
            const r = kayitSonucu(await api.notifyEventUpdate(id));
            showToast(t(r.tekrar ? "Bildirim yine gönderilemedi" : r.metin.replace(/^Kaydedildi · /, "")));
          } }]);
      } else showToast(artti && !/kişiye duyuruldu/.test(sonuc.metin) ? t("Kaydedildi · ilan yeniden duyuruldu") : t(sonuc.metin));
      return { ok: true };
    }
    catch (e) {
      if (kaydedildi) { fail(e); setView({ name: "event", id }); return { ok: true }; }
      hata(e); return { ok: false, hata: t(friendly(e)), cevrimdisi: offline };
    }
    finally { creatingRef.current = false; }
  };
  const cancelEvent = (id) => {
    const ev = evBul(id); if (!ev) return;
    Alert.alert(t("Etkinliği iptal et"), `${ev.title} iptal edilecek; kadroya, bekleyen başvurulara ve yedeklere bildirim gidecek. Maça 24 saatten az kaldıysa geç iptal olarak güvenilirliğine işler.`,
      [{ text: t("Vazgeç"), style: "cancel" }, { text: t("İptal et"), style: "destructive", onPress: async () => {
        try { const late = await api.cancelEvent(id); await Promise.all([refreshEvents(), refreshChats()]); showToast(late ? "İptal edildi · geç iptal güvenilirliğine işlendi" : "Etkinlik iptal edildi, herkese bildirildi"); setView({ name: "root" }); }
        catch (e) { fail(e); }
      } }]);
  };
  const leaveEvent = (id) => {
    Alert.alert(t("Kadrodan ayrıl"), t("Yerin yeniden açılır ve organizatöre haber gider. Maça 24 saatten az kaldıysa geç ayrılma sayılır ve güvenilirliğin düşer."),
      [{ text: t("Vazgeç"), style: "cancel" }, { text: t("Ayrıl"), style: "destructive", onPress: async () => {
        try { const late = await api.leaveEvent(id); await Promise.all([refreshEvents(), refreshChats(), refreshApps()]); showToast(late ? "Ayrıldın · geç ayrılma güvenilirliğine işlendi" : "Kadrodan ayrıldın"); setView({ name: "root" }); }
        catch (e) { fail(e); }
      } }]);
  };

  const openProfile = async (member) => {
    setMemberSheet(null);
    setProfile({ user: member, comments: [], loading: true });
    api.userExtras(member.id).then((ex) => setProfile((pr) => ({ ...pr, extras: ex }))).catch(() => {}); setView({ name: "profile", id: member.id });
    try { const p = await api.getPublicProfile(member.id); const [ps, tt] = await Promise.all([api.paymentStats(member.id), api.playerTotals(member.id)]); setProfile({ user: { ...p.user, role: member.role, paymentStats: ps, totals: tt }, comments: p.comments, loading: false }); }
    catch (e) { setProfile((x) => x ? { ...x, loading: false } : x); fail(e); }
  };

  const searchUsers = (term) => api.searchUsers(term);
  const searchEvents = (term) => api.searchEvents(meId, term);
  const openSearchedEvent = (e) => {
    setEvents((es) => (es.some((x) => x.id === e.id) ? es : [...es, e]));
    setTab("home"); setView({ name: "event", id: e.id });
  };
  const suggestions = (() => { const seen = new Set(); const out = [];
    chats.forEach((c) => (c.members || []).forEach((m) => { if (m.id !== "me" && !seen.has(m.id)) { seen.add(m.id); out.push(m); } }));
    return out.slice(0, 6); })();
  const addRecent = (u) => setRecentSearches((r) => [u, ...r.filter((x) => x.id !== u.id)].slice(0, 5));

  const joinWaitlist = async (ev, position) => {
    setWaitEvent(null);
    try { await api.joinWaitlist(meId, ev.id, position); await refreshEvents(); showToast(t("Yedek listesindesin · yer açılınca 2 saatlik onay teklifi gelecek")); }
    catch (e) { fail(e); }
  };
  const leaveWaitlist = async (id) => { try { await api.leaveWaitlist(meId, id); await refreshEvents(); showToast(t("Yedek listesinden ayrıldın")); } catch (e) { fail(e); } };
  const myOpenEvents = events.filter((e) => e.mine && e.status === "acik" && !e.ended);
  const inviteTo = async (member, ev) => {
    setInviteTarget(null);
    const slots = openPositions(ev);
    const slot = slots.find((sl) => (member.positions || []).includes(sl.id)) || slots.find((sl) => sl.id === "farketmez") || slots[0];
    try {
      await api.inviteUser(ev.id, member.id, slot && slot.id !== "farketmez" ? slot.id : null);
      const a = await refreshApps(); await refreshChats(undefined, a);
      showToast(t("Davet gönderildi · {p0} cevaplayınca haber vereceğiz", { p0: member.name.split(" ")[0] }));
    } catch (e) { fail(e); }
  };
  const declineInvite = async (appId) => { try { await api.setApplication(appId, { status: "reddedildi" }); await refreshApps(); showToast(t("Davet reddedildi")); } catch (e) { fail(e); } };

  const openInfo = (chat) => {
    if (chat.type === "grup") { setView({ name: "groupInfo", id: chat.id }); return; }
    setMemberSheet({ member: chat.other || { id: chat.otherId, name: chat.title, username: "-", rating: 0, count: 0, rel: 100 }, chatId: null });
  };
  // Seri açılamadı → "İlanı aç": aynı seri (grup sohbeti, seri misafirleri) sunucuda tek dokunuşla sürer
  const seriAcRef = useRef(false);
  const seriAc = async (n) => {
    const d = n.data || {};
    const evId = d.eventId || d.event_id;
    if (!evId || seriAcRef.current) return;
    seriAcRef.current = true;
    try {
      const yeniId = await api.seriDevamAc(evId);
      olay("seri_devam_acildi");
      await refreshEvents();
      setTab("home");
      if (yeniId) setView({ name: "event", id: yeniId });
      showToast(t("Gelecek haftanın ilanı açıldı · grup aynı kaldı"));
    } catch (e) { fail(e); }
    finally { seriAcRef.current = false; }
  };
  const openNotif = (n) => {
    setNotifs((ns) => ns.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    if (n.dbId) api.markNotifRead(n.dbId);
    const d = n.data || {};
    const evId = d.event_id || d.eventId, chId = d.conversation_id || d.chatId;
    const kaynak = n.id === "push" ? "push" : "bildirim";
    const ac = (hedef) => openEventSafe(evId, hedef, kaynak, n.type);
    if (n.type === "test") { setView({ name: "settings" }); return; }
    if (n.type === "teklif") { refreshOffers(); setView({ name: "teklifler" }); return; }
    if (n.type === "yoklama" && evId) { ac("attendance"); return; }
    if (n.type === "alarm" && evId) { olay("alarm_acildi"); ac("event"); return; }
    if ((n.type === "gorev" || n.type === "bos_saat" || String(n.type || "").startsWith("web_varim")) && evId) { ac("event"); return; }
    if (n.type === "puanlama" && evId) { ac("rate"); return; }
    if (n.type === "seri_acilamadi") { seriAc(n); return; }
    if (n.type === "gun_durumu" && evId) {
      // önbellekteki maç eski olabilir: durumu tazeleyip aç ("Yerine birini bul" düğmesi görünsün)
      refreshEvents().catch(() => {}).finally(() => ac("event"));
      return;
    }
    if (chId && chats.some((c) => c.id === chId)) { openChat(chId); return; }
    if (evId) { ac("event"); return; }
    setView({ name: "root" });
  };
  const readAllNotifs = () => { setNotifs((ns) => ns.map((x) => ({ ...x, read: true }))); api.markAllNotifsRead(); };
  const refreshNotifs = async () => {
    try { setNotifs(await api.listNotifications()); setNotifsError(false); }
    catch (e) { setNotifsError(true); throw e; }
    finally { setNotifsLoading(false); }
  };
  // Bildirim satırından "Varım / Yokum": durum bildirime değil maçın ve davetin bugünkü hâline göre
  const inviteAppFor = (n) => { const d = n.data || {}; const evId = bildirimOlayi(n);
    return apps.find((a) => a.who === "me" && (a.id === d.application_id || (a.invited && a.eventId === evId))) || null; };
  const notifAnswer = (n) => {
    const ev = evBul(bildirimOlayi(n)) || null;
    if (n.type === "varmisin") { const av = ev ? availabilityFor(ev) : null; return yanitDurumu(n, { ev, myAnswer: av ? av.myAnswer : null, pollClosed: !!(av && av.pollClosed) }); }
    return yanitDurumu(n, { ev, app: inviteAppFor(n) });
  };
  // Organizatör maç günü kartına bakarken geliyor / geç bildirimleri bildirim üretmez: açılışta ve 60 sn'de bir tazele
  const gunKartiAcikId = view.name === "event" && events.some((e) => e.id === view.id && e.gunDestek && orgGunKartiAcik(e)) ? view.id : null;
  useEffect(() => {
    if (!gunKartiAcikId) return undefined;
    refreshEvents().catch(() => {});
    const id = setInterval(() => { refreshEvents().catch(() => {}); }, 60000);
    return () => clearInterval(id);
  }, [gunKartiAcikId]);
  // Maç günü durumu (supabase/mac-gunu.sql): oyuncu cevabı ve organizatörün "Yerine birini bul"u
  const gunDurumuYaz = async (evId, durum, gecikme = null) => {
    try {
      await api.setMatchDayStatus(evId, durum, gecikme);
      await refreshEvents();
      showToast(durum === "gelemiyor" ? t("Organizatöre haber verildi — teşekkürler, yerine biri aranabilir")
        : durum === "gec" ? t("Geç kalacağın organizatöre iletildi ⏱") : t("Geliyorum olarak işaretlendin ✓"));
    } catch (e) { fail(e); throw e; }
  };
  const yerineBirini = async (evId, kisi) => {
    try {
      const r = await api.findReplacement(evId, kisi.id);
      await refreshEvents();
      showToast(r.zaten ? t("Bu oyuncu için ilan zaten açıldı")
        : r.alarm > 0 ? t("Eksik 1 arttı · yakındaki {p0} oyuncuya alarm gitti ⚡", { p0: r.alarm }) : t("Eksik 1 arttı · ilan yeniden açık"));
    } catch (e) { fail(e); throw e; }
  };
  // "Tüm şehre duyur" (son çağrı): hata EventDetail'deki şeritte gösterilir, metin toast'ta
  const sonCagriYap = async (evId) => {
    try {
      const r = await api.sendLastCall(evId);
      await refreshEvents();
      showToast(r.gonderilen > 0 ? t("Tüm şehre duyuruldu · {p0} oyuncuya bildirim gitti 📣", { p0: r.gonderilen })
        : t("Duyuruldu · şu an bildirim alabilecek yeni oyuncu yok"));
    } catch (e) { fail(e); throw e; }
  };
  const respondNotif = async (n, answer) => {
    setNotifs((ns) => ns.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    if (n.dbId) api.markNotifRead(n.dbId);
    try {
      if (macGunuHatirlatma(n)) {
        await gunDurumuYaz(bildirimOlayi(n), answer === "varim" ? "geliyor" : "gelemiyor");
      } else if (n.type === "varmisin") {
        const ev = evBul(bildirimOlayi(n)); const av = ev ? availabilityFor(ev) : null;
        const pollId = (n.data && n.data.poll_id) || (av && av.pollId);
        if (!pollId) throw new Error("Anket bulunamadı");
        await api.vote(meId, pollId, answer, true);
        await Promise.all([refreshEvents(), refreshChats()]);
        showToast(answer === "varim" ? t("Varım olarak işaretlendin ✅") : t("Yokum olarak işaretlendin — organizatör eksiği güncelleyebilir"));
      } else {
        const app = inviteAppFor(n); if (!app) throw new Error("Davet bulunamadı");
        await api.setApplication(app.id, answer === "varim" ? { applicant_approved: true } : { status: "reddedildi" });
        const a = await refreshApps(); await Promise.all([refreshEvents(), refreshChats(undefined, a)]);
        showToast(answer === "varim" ? t("Kadrodasın 🎉") : t("Davet reddedildi"));
      }
    } catch (e) { fail(e); throw e; }
  };

  useEffect(() => { if (meId && user) refreshMarket(); }, [meId, user && user.city]);
  useEffect(() => { if (meId && user) refreshPosts(); }, [meId, user && user.city]);
  useEffect(() => { if (meId && user) { refreshOffers(); api.myTeam(meId).then(setMyTeamRow).catch(() => {}); } }, [meId]);
  useEffect(() => {   // puanlama ekranı açılınca 'gelmedi' olanları MVP adaylarından çıkar
    if (view.name !== "rate" || !view.id) return;
    let iptal = false;
    api.mvpDisi(view.id).then((ids) => { if (!iptal) setMvpHaric((m) => ({ ...m, [view.id]: ids })); });
    return () => { iptal = true; };
  }, [view.name, view.id]);
  useEffect(() => { if (meId) api.listSponsors().then((x) => { if (x.length) setSponsors(x); }).catch(() => { /* tablo yoksa varsayılan */ }); }, [meId]);
  useEffect(() => {
    if (!meId || !me) return;
    api.listLeagues(me.cityId || null)
      .then(setLeagues)   // gösterim artık kart ekranda göründüğünde sayılır (ligGoruldu)
      .catch(() => { /* tablo yoksa ya da ağ hatası: mevcut listeyi koru */ });
  }, [meId, me && me.cityId]);
  const refreshSlots = useCallback(async () => {
    if (!meId || !me) return;
    try { setSlots(await api.listSlots(meId, me.cityId || null)); } catch { /* tablo yoksa sessiz */ }
  }, [meId, me && me.cityId]);
  useEffect(() => { refreshSlots(); }, [refreshSlots]);
  const bosSaatAl = (s) => {
    slotRef.current = s.id;
    setTab("home");
    setView({ name: "create", initial: {
      title: "", cat: s.cat, city: s.city || me.city, district: s.district || "", venue: s.venue, dateISO: s.dateISO, weekday: s.weekday, time: s.time,
      capacity: 14, needed: 2, price: s.toplam > 0 ? Math.ceil(s.toplam / 14) : null, totalCost: s.toplam > 0 ? s.toplam : null, level: "Farketmez",
      desc: s.not ? `Saha notu: ${s.not}` : "", kind: "oyuncu", recurrence: "yok",
    }, repeat: true });
    showToast(t("Saha, saat ve ücret dolu geldi — eksik sayısını yaz, yayınla"));
  };
  const ligBasvur = (lig) => {
    const gonder = async (tur) => {
      try { await api.leagueApply(lig.id, { tur, takim: tur === "takim" ? (myTeamRow && myTeamRow.name) || null : null }); } catch { /* sayaç; akışı kesme */ }
      api.leagueClick(lig.id).catch(() => {});
      olay("lig_basvuru", { tur });
      const kim = tur === "takim" ? `${(myTeamRow && myTeamRow.name) ? myTeamRow.name + " takımı" : "Takımımız"} ile` : "Takımım yok, oyuncu olarak";
      const msg = `Merhaba, Eksik Var'da "${lig.baslik}" ilanınızı gördüm. ${kim} lige katılmak istiyorum. (${me.name})`;
      if (lig.tel) Linking.openURL(`https://wa.me/${String(lig.tel).replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`).catch(() => showToast(t("WhatsApp açılamadı")));
      else if (lig.link) Linking.openURL(lig.link).catch(() => {});
      else showToast(t("Başvurun iletildi, organizatör seninle iletişime geçecek"));
    };
    Alert.alert(lig.baslik, t("Nasıl başvurmak istersin?"), [
      { text: "🛡️ " + t("Takımımla başvur"), onPress: () => gonder("takim") },
      { text: "🙋 " + t("Takımım yok, beni yerleştirin"), onPress: () => gonder("oyuncu") },
      { text: t("Vazgeç"), style: "cancel" },
    ]);
  };
  // Lig kartı gerçekten görüldü (%50'si en az 1 sn ekranda): oturumda ilan başına günde bir kez gönder; sunucu da kişi-gün tekilleştirir
  const ligGorulen = useRef(new Set());
  const ligGoruldu = useCallback((lig) => {
    const anahtar = `${lig.id}:${new Date().toDateString()}`;
    if (ligGorulen.current.has(anahtar)) return;
    ligGorulen.current.add(anahtar);
    api.leagueSeen([lig.id]).catch(() => { /* sayaç; akışı kesme */ });
  }, []);
  const ligAc = (lig) => { api.leagueClick(lig.id).catch(() => {}); if (lig.link) Linking.openURL(lig.link).catch(() => showToast(t("Bağlantı açılamadı"))); };

  /* ---------- yerleşim ---------- */
  if (session === undefined)
    return (
      <View style={{ flex: 1, backgroundColor: C.turf, alignItems: "center", justifyContent: "center" }}>
        <StatusBar style="light" />
        <Image source={require("../../assets/logo-mark.png")} style={{ width: 120, height: 120, marginBottom: 20 }} resizeMode="contain" />
        <ActivityIndicator color="#fff" />
      </View>
    );

  if (!session && onboarded === false) return <OnboardingScreen onDone={finishOnboarding} />;
  if (!session)
    return (
      <View style={{ flex: 1, backgroundColor: C.chalk }}>
        <StatusBar style={C.isDark ? "light" : "dark"} />
        <SafeAreaView style={{ flex: 1 }}>
          <AuthScreen onLogin={handleLogin} onRegister={handleRegister} onResetRequest={handleResetRequest} onResetConfirm={handleResetConfirm} busy={authBusy} error={authError} />
        </SafeAreaView>
      </View>
    );

  if (!me)
    return (
      <View style={{ flex: 1, backgroundColor: C.turf, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <StatusBar style="light" />
        <ActivityIndicator color="#fff" />
        <Text style={{ color: C.mist, marginTop: 14, textAlign: "center" }}>{t("Profil yükleniyor…")}</Text>
        <TouchableOpacity onPress={logout} style={{ marginTop: 24 }}><Text style={{ color: "#fff", fontWeight: "800" }}>{t("Çıkış yap")}</Text></TouchableOpacity>
        <Toast text={toast} ton={toastTon} />
      </View>
    );

  const suspended = me.status === "askida" && (!me.suspendedUntil || new Date(me.suspendedUntil) > new Date());
  if (me.status === "banli" || suspended)
    return (
      <View style={{ flex: 1, backgroundColor: C.turf, alignItems: "center", justifyContent: "center", padding: 28 }}>
        <StatusBar style="light" />
        <Ionicons name="lock-closed" size={44} color={C.kit} />
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "900", marginTop: 16, textAlign: "center" }}>
          {me.status === "banli" ? "Hesabın kapatıldı" : "Hesabın askıya alındı"}
        </Text>
        <Text style={{ color: C.mist, fontSize: 14, marginTop: 10, textAlign: "center", lineHeight: 20 }}>
          {me.statusReason ? `Sebep: ${me.statusReason}. ` : ""}
          {suspended && me.suspendedUntil ? `Askı ${new Date(me.suspendedUntil).toLocaleDateString("tr-TR")} tarihine kadar sürecek. ` : ""}
          İtiraz etmek için destek@eksikvarapp.com adresine yazabilirsin.
        </Text>
        <TouchableOpacity onPress={logout} style={{ marginTop: 26, backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 }}>
          <Text style={{ color: "#fff", fontWeight: "800" }}>{t("Çıkış yap")}</Text>
        </TouchableOpacity>
      </View>
    );

  const activeChat = view.name === "chat" ? chats.find((c) => String(c.id) === String(view.id)) : null;
  const infoChat = view.name === "groupInfo" ? chats.find((c) => String(c.id) === String(view.id)) : null;
  infoChatRef.current = infoChat;
  const activeEvent = view.name === "event" ? listedeMac || disAcik : null;
  activeEventRef.current = activeEvent;
  const applyEvent = view.name === "apply" ? evBul(view.id) || null : null;
  const attendanceEvent = view.name === "attendance" ? listedeMac || disAcik : null;
  const rateEvent = view.name === "rate" ? listedeMac || disAcik : null;
  const lineupChat = view.name === "lineup" ? chats.find((c) => c.id === view.id) : null;
  const totalUnread = chats.reduce((s, c) => s + (c.unread || 0), 0);
  const unreadNotifs = notifs.filter((n) => !n.read).length;
  const hideTabs = ["event", "chat", "create", "settings", "groupInfo", "attendance", "notifications", "rate", "blocked", "profile", "lineup", "editProfile", "penalti", "kadroDene", "basket", "voleybol", "tenis", "teklifler", "kulup", "takim", "arena", "oyunlar", "maclarim"].includes(view.name);
  const ustEkran = ["hub", "penalti", "kadroDene", "basket", "voleybol", "tenis", "teklifler", "kulup", "takim", "arena", "oyunlar", "maclarim"].includes(view.name) || !!activeEvent || !!call;
  const user = { ...me, city: me.city || "Ankara" };

  return (
    <View style={{ flex: 1, backgroundColor: C.turf }}>
      <StatusBar style="light" />
      <SafeAreaView edges={["top"]} style={{ flex: 0, backgroundColor: C.turf }} />
      <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: C.surface }}>
        <View style={{ flex: 1, backgroundColor: C.chalk }}>
          {tab === "home" && !ustEkran && view.name !== "event" && (
            <HomeScreen user={user} events={degisenleIsaretle(events, notifs)} onOpen={(id) => setView({ name: "event", id })}
              onAttendance={(id) => setView({ name: "attendance", id })} onChangeCity={changeCity}
              onNotifications={() => setView({ name: "notifications" })} unreadCount={unreadNotifs} blockedIds={blocked.map((b) => b.id)}
              onCreate={() => setView({ name: "create" })} onCreateRakip={() => setView({ name: "create", preset: "rakip" })} onBringTeam={() => setView({ name: "create", preset: "ekip" })} loading={loading} offline={offline}
              sponsors={sponsors} leagues={leagues} onLeagueApply={ligBasvur} onLeagueOpen={ligAc} onLeagueSeen={ligGoruldu} slots={slots} onTakeSlot={bosSaatAl}
              onSponsor={(sp) => { api.sponsorClick(sp.id).catch(() => {}); Linking.openURL(sp.url).catch(() => showToast(t("Bağlantı açılamadı"))); }}
              market={market} onOpenPlayer={(p) => p.userId === "me" ? setTab("profile") : openProfile({ id: p.userId, name: p.name })}
              onEditListing={() => setView({ name: "editProfile" })} onEditProfile={() => setView({ name: "editProfile", bolum: "kimlik" })}
              key={homeKind} initialKind={homeKind} onMatches={() => setView({ name: "maclarim" })} onOpenShowcase={() => { setTab("search"); vitrinAtolyeAc(); }}
              onOfferPlayer={teklifGonder} />
          )}
          {tab === "search" && !ustEkran && (
            <SearchScreen key={searchSeed ? "seed-" + searchSeed.n : "arama"} seed={searchSeed} onSearchUsers={searchUsers} onSearchEvents={searchEvents} suggestions={suggestions}
              onCommentsPost={acYorumlar}
              onEditPost={(p) => openPrompt({ title: t("Düzenle"), message: t("Açıklamayı güncelle"), fields: [{ key: "caption", multiline: true, maxLength: 300, counter: true, initial: p.caption || "" }], onSubmit: async ({ caption }) => { try { await api.updatePostCaption(p.id, caption); refreshPosts(); showToast(t("Kaydedildi ✓")); } catch (e) { hata(e); throw new Error(friendly(e)); } } })}
              onArchivePost={async (p) => { try { await api.archivePost(p.id); refreshPosts(); showToast(t("Arşivlendi 🗄")); } catch (e) { hata(e); showToast(friendly(e), "hata"); } }}
              onReportPost={(p) => setIcerikSikayet({ kind: "post", id: p.id, userId: p.userId, name: p.name })}
              onBlockPost={(p) => icerikEngelle({ id: p.userId, name: p.name, avatar: p.avatar })}
              recent={recentSearches} onAddRecent={addRecent} onOpenUser={openProfile} onOpenEvent={openSearchedEvent}
              district={(me && me.district) || ""} posts={engelliSuz(posts, blocked.map((b) => b.id))} onLikePost={likePost} onDeletePost={removePost} onCompose={vitrinAtolyeAc} onOfferPost={teklifGonder} onMessagePost={async (p) => { try { const id = await api.openDirectChat(meId, p.userId); await refreshChats(); openChat(id); } catch (e) { fail(e); } }} cityName={user.city} />
          )}
          {tab === "chats" && !ustEkran && view.name !== "chat" && <ChatsScreen chats={chats} onOpen={openChat}
            onNew={() => Alert.alert(t("Yeni sohbet"), "", [
              { text: "👤 " + t("Yeni kişi sohbeti"), onPress: () => setYeniSohbet("kisi") },
              { text: "👥 " + t("Yeni grup"), onPress: () => setYeniSohbet("grup") },
              { text: t("Vazgeç"), style: "cancel" }])}
            onMute={(c) => sohbetAyar(c, { is_muted: !c.muted }, c.muted ? t("Ses açıldı 🔔") : t("Sessize alındı 🔕"))}
            onArchive={(c) => sohbetAyar(c, { archived: !c.archived }, c.archived ? t("Arşivden çıktı 📤") : t("Arşivlendi 🗄"))}
            onHide={(c) => sohbetAyar(c, { hidden_at: new Date().toISOString() }, t("Sohbet kaldırıldı 🗑"))} />}
          {tab === "chats" && view.name === "chat" && activeChat && (
            <ChatRoomScreen chat={activeChat} apps={apps} rules={rulesFor(activeChat)} onCall={() => startCall(activeChat)}
              onSendVoice={async (cid, uri, sec) => { try { await api.sendVoiceMessage(meId, cid, uri, sec); } catch (e) { fail(e); } }}
              onResolveFile={api.chatDosyaUrl}
              onInfo={() => openInfo(activeChat)}
              onLineup={() => setView({ name: "lineup", id: activeChat.id })}
              onCreatePoll={createPoll} onVote={vote} onClosePoll={closePoll} onCopy={copyToClipboard} onReact={reactToMessage}
              onPin={pinMessage} canPin={canPinIn(activeChat)} onSendImage={sendImage} onLoadOlder={loadOlder} loadingOlder={loadingOlder} onBack={() => setView({ name: "root" })} onSend={sendMessage}
              onConfirmJoin={confirmJoin} onGoChat={openChat} />
          )}
          {view.name === "bosSaat" && (
            <View style={StyleSheet.absoluteFill}>
              <BosSaatScreen user={user} onBack={() => setView({ name: "root" })} onList={() => api.mySlots(meId)}
                onCreate={async (f) => { try { await api.createSlot(me, f); olay("bos_saat_ilan"); showToast(t("Boş saat yayında 🏟️")); refreshSlots(); } catch (e) { fail(e); throw e; } }}
                onCancel={async (id) => { try { await api.cancelSlot(id); refreshSlots(); } catch (e) { fail(e); } }} />
            </View>
          )}
          {tab === "profile" && !ustEkran && view.name !== "settings" && view.name !== "bosSaat" && (
            <ProfileScreen user={user} settings={settings} pendingRate={pendingRatings[0] || null} onRate={(id) => { setTab("home"); setView({ name: "rate", id }); }}
              events={events} onOpenEvent={(id) => { setTab("home"); setView({ name: "event", id }); }}
              onPositionsChange={async (list) => { setMe((m) => ({ ...m, positions: list })); try { await api.updatePositions(meId, list); } catch (e) { fail(e); } }}
              marketMine={myListing} onMarket={() => setView({ name: "editProfile" })}
              onEdit={() => setView({ name: "editProfile", bolum: "kimlik" })} onBringTeam={() => setView({ name: "create", preset: "ekip" })}
              onSettings={() => setView({ name: "settings" })} onInvite={inviteFriends} onAvatar={changeAvatar} onLogout={logout} onBosSaat={() => setView({ name: "bosSaat" })}
              comments={myComments}
              onReportReview={(c) => setIcerikSikayet({ kind: "rating", id: c.id, userId: c.fromId, name: c.from })}
              onBlockReviewer={(c) => icerikEngelle({ id: c.fromId, name: c.from, avatar: c.avatar })} />
          )}

          {macKart && !disAcik && (
            <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}>
              <MacDurumKarti tip={macKart.tip === "ac" ? "yukleniyor" : macKart.tip} ev={disYukleme && disYukleme.ev} sehir={(me && me.city) || "Ankara"}
                benzer={disYukleme && disYukleme.ev ? benzerMaclar(disYukleme.ev, events) : []}
                geriMetni={view.kaynak === "bildirim" ? t("Bildirimlere dön") : t("Ana sayfaya dön")}
                onBack={macGeri} onRetry={macTekrarDene} onOpenAnyway={macYineDeAc}
                onOpenEvent={(id) => openEventSafe(id, "event", view.kaynak)} />
            </View>
          )}

          {activeEvent && (
            <View style={StyleSheet.absoluteFill}>
              <EventDetailScreen onPinVenue={(e2) => { setHubCat(e2.cat); setVenueSeed(e2.venue || ""); setVenueHub(true); }} ev={activeEvent} apps={apps} myApp={myAppFor(activeEvent.id)} roster={activeEvent.ended ? rosterFor(activeEvent) : []}
                onAttendance={(id) => setView({ name: "attendance", id })} onDispute={disputeAttendance} onShare={shareEvent}
                onEdit={(id) => setView({ name: "create", id })} onCancel={cancelEvent} onLeave={leaveEvent}
                onRate={(id) => setView({ name: "rate", id })} rated={ratedEvents.includes(activeEvent.id)}
                onOrganizer={(org) => openProfile(org)}
                onAcceptInvite={confirmJoin} onDeclineInvite={declineInvite}
                availability={availabilityFor(activeEvent)} onAskAvailability={askAvailability} onApplySuggested={applySuggested} onAnswer={answerAvailability}
                onRecordScore={recordScore} myMvpVote={mvpVotes[activeEvent.id] || null}
                onClaimPayment={claimPayment} onConfirmPayment={confirmPayment} onSendIban={sendIban} onRemindPayments={remindPayments} onCopyIban={copyIbanFor}
                onPay={(ev) => setOdemeEv(ev)} onOpenProof={dekontAc} onRebalance={yenidenBol}
                me={me} onGorevAl={gorevAl} onGorevBirak={gorevBirak} onOpenUser={(k) => openProfile({ id: k.id, name: k.name, username: k.username || "-", avatar: k.avatar, rating: 0, count: 0, rel: 100 })}
                paymentDetails={paymentDetails} onSaveIban={saveIban}
                onCalendar={calendarFor} onDirections={directionsFor} onAddGuest={addGuest} onUpdateNeeds={async (id, needs) => { try { await api.updateEventNeeds(id, needs); await refreshEvents(); showToast(t("İhtiyaç güncellendi \u2713")); } catch (e) { fail(e); } }}
                onStopSeries={async (id) => { try { await api.stopSeries(id); await refreshEvents(); showToast(t("Seri durduruldu — bu hafta son \u23F9")); } catch (e) { fail(e); } }}
                onUpdateDesc={async (id, d) => { try { await api.updateEventDesc(id, d); await refreshEvents(); showToast(t("Kaydedildi \u2713")); } catch (e) { fail(e); return false; } }} onAddGuests={async (evId, list) => { const e = evBul(evId); if (!e) return; try { for (const p of list) await api.addGuest(meId, e, p.name); await refreshEvents(); } catch (er) { fail(er); } }} onRepeat={(ev) => setView({ name: "create", repeat: true, initial: cloneForRepeat(ev) })} onRemoveGuest={removeGuest} onToggleGuest={toggleGuest}
                onCheckIn={checkIn} disputes={disputes[activeEvent.id] || []} onFixAttendance={fixAttendance} onConfirmAllPayments={confirmAllPayments}
                statRoster={rosterWithGuests(activeEvent)} onSetStat={setStat} onShareSummary={shareSummary}
                checkinCode={checkinCodes[activeEvent.id] || null} onOpenCode={openCode} onCheckInWithCode={checkInWithCode}
                onJoinWaitlist={(id) => setWaitEvent(evBul(id) || null)} onLeaveWaitlist={leaveWaitlist}
                onConfirmJoin={(appId) => confirmJoin(appId, { inline: true })} onWithdraw={(ev2) => withdrawApp(ev2)}
                onSetGunDurumu={gunDurumuYaz} onYerineBul={yerineBirini} onSonCagri={sonCagriYap}
                onWebVarimListe={api.webVarimListesi}
                onWebVarimKarar={async (id, k) => { try { await api.webVarimKarar(id, k); if (k === "al") { olay("web_varim_alindi"); showToast(t("Kadroya misafir olarak eklendi")); } await refreshEvents(); } catch (e) { fail(e); throw e; } }}
                onSwapToWaitlist={(ev2) => withdrawApp(ev2, { baslik: "Yer doldu", mesaj: "Başvurun geri çekilip yedek listesine yazılacaksın. Yer açılınca 2 saatlik onay teklifi gelir.", dugme: "Yedek ol", sonra: () => setWaitEvent(ev2) })}
                similarEvents={benzerMaclar(activeEvent, events)} onSimilar={(ev2) => {
                  // İlçe varsa Arama ilçe + branşla açılır; ilçesiz maçta şehir adı metin aramasında eşleşmez → şehrin maç akışı (Ana sayfa)
                  if (ev2.district) { setSearchSeed({ q: ev2.district, cat: ev2.cat, n: Date.now() }); setTab("search"); }
                  else setTab("home");
                  setView({ name: "root" });
                }}
                onBack={() => setView({ name: "root" })} onApply={() => setView({ name: "apply", id: activeEvent.id })}
                onApprove={approveApp} onApproveMany={approveMany} onReject={rejectApp} onGoChat={(id) => { if (chats.some((c) => c.id === id)) { openChat(id); return; } const g = groupFor(activeEvent); openChat(g ? g.id : id); }} />
            </View>
          )}
          {view.name === "create" && (
            <View style={StyleSheet.absoluteFill}>
              <CreateScreen user={user} preset={view.preset || null} offline={offline} backRef={createBackRef} lastPrice={view.id ? null : lastOwnPrice(events)} initial={view.id ? evBul(view.id) : (view.initial || null)} repeat={!!view.repeat}
                onBack={() => { slotRef.current = null; setView(view.id ? { name: "event", id: view.id } : { name: "root" }); }}
                onCreate={(f) => (view.id ? updateEvent(view.id, f) : createEvent(f))} onAudience={(id) => api.eventUpdateAudience(id)}
                onReach={view.id ? null : (f) => api.alarmErisim(f)}
                onListVenues={(city, cat, q) => api.listVenues(city, cat, q)}
                onAddVenue={(city, cat, name, lat, lng) => api.addVenue(meId, city, cat, name, lat, lng)} />
            </View>
          )}
          {view.name === "hub" && <HubScreen user={user} onGo={hubGo} rozetler={{ maclarim: maclarimBolumleri(events, apps).bekleyenSayi }} />}
          {view.name === "penalti" && <PenaltyScreen onBack={() => setView({ name: "hub" })} />}
          {view.name === "basket" && <BasketScreen onBack={() => setView({ name: "hub" })} />}
          {view.name === "arena" && <ArenaScreen onBack={() => setView({ name: "hub" })} />}
          {view.name === "takim" && <TakimScreen team={myTeamRow} members={takimUyeler} meId={meId}
            onTeamChat={() => { const c = chats.find((x) => x.teamId === (myTeamRow && myTeamRow.id)); if (c) { setTab("chats"); setView({ name: "chat", id: c.id }); } else showToast(t("Takım grubu hazırlanıyor — SQL çalıştırıldı mı?")); }}
            onBack={() => setView({ name: "hub" })}
            onSave={async (f) => { try { await api.updateTeam(myTeamRow.id, f); await refreshTakim(); showToast(t("Takım güncellendi 🛡")); } catch (e) { fail(e); } }}
            onRemove={async (uid) => { try { await api.removeTeamMember(myTeamRow.id, uid); await refreshTakim(); } catch (e) { fail(e); } }}
            onLeave={async () => { try { await api.removeTeamMember(myTeamRow.id, meId); await refreshTakim(); setView({ name: "hub" }); } catch (e) { fail(e); } }}
            onCreateTeam={() => setTeamKur({ sonra: () => refreshTakim() })}
            onGoMarket={() => { setTab("search"); setView({ name: "root" }); }}
            onGoClub={() => { refreshClub(); setView({ name: "kulup" }); }}
            onOpenUser={(id, name) => openProfile({ id, name })}
            onLogoPick={async () => { try { const uri = await pickPhoto(); if (!uri) return null; return await api.uploadTeamLogo(meId, myTeamRow.id, uri); } catch (e) { fail(e); return null; } }}
            onAddGuest={async (ad) => { try { await api.updateTeam(myTeamRow.id, { misafirler: [...(myTeamRow.misafirler || []), ad] }); await refreshTakim(); } catch (e) { fail(e); } }}
            onRemoveGuest={async (i) => { try { const y = [...(myTeamRow.misafirler || [])]; y.splice(i, 1); await api.updateTeam(myTeamRow.id, { misafirler: y }); await refreshTakim(); } catch (e) { fail(e); } }} />}
          {view.name === "teklifler" && <OffersScreen offers={offers} onBack={() => setView({ name: "hub" })}
            onDecide={async (id, st2, karsi) => { try {
              await api.decideOffer(id, st2); await refreshOffers();
              if (st2 === "kabul" && karsi) {
                const conv = await api.openDirectChat(meId, karsi);
                await api.sendMessage(meId, conv.id, t("✅ Davetini kabul ettim — detayları konuşalım!"));
                await refreshChats();
                showToast(t("✅ Kabul edildi — sohbet açıldı, Sohbet sekmesinde"));
              } else if (st2 === "kabul") showToast(t("Kadroya işlendi ✅"));
            } catch (e) { fail(e); } }}
            onCancel={async (id) => { try { await api.decideOffer(id, "iptal"); await refreshOffers(); } catch (e) { fail(e); } }}
            onOpenUser={(id, name) => openProfile({ id, name })} />}
          {view.name === "kulup" && <ClubBoardScreen rows={clubRows} meId={meId} myTeam={myTeamRow}
            rakipRows={events.filter((e) => e.kind === "rakip")} onOpenRakip={(e) => openSearchedEvent(e)}
            appliedIds={offers.filter((o) => o.yon === "giden" && o.kind === "kulup" && o.status === "bekliyor").map((o) => o.kisiId)}
            myBio={(clubRows.find((r) => myTeamRow && r.teamId === myTeamRow.id) || {}).bio || ""}
            onBack={() => setView({ name: "hub" })}
            onApply={async (r) => { try { await api.createOffer(meId, { kind: "kulup", toUser: r.ownerId, teamId: r.teamId, message: t("🙋 Takımınıza katılmak istiyorum!") }); await refreshOffers(); showToast(t("Başvurun iletildi 🙋")); } catch (e) { fail(e); } }}
            onPublish={async (f) => { try { await api.upsertClubListing(myTeamRow.id, { ...f, active: true }); await refreshClub(); showToast(t("İlan yayında 📣")); } catch (e) { fail(e); } }}
            onCloseListing={async () => { try { await api.upsertClubListing(myTeamRow.id, { active: false }); await refreshClub(); } catch (e) { fail(e); } }}
            onCreateTeam={() => setTeamKur({ sonra: () => refreshClub() })} />}
          {view.name === "voleybol" && <VolleyScreen onBack={() => setView({ name: "hub" })} />}
          {view.name === "tenis" && <TennisScreen onBack={() => setView({ name: "hub" })} />}
          {view.name === "maclarim" && <MaclarimScreen events={events} apps={apps} ratedIds={ratedEvents} onBack={() => setView({ name: "hub" })} onOpen={(id) => { setTab("home"); setView({ name: "event", id }); }}
            onAcceptInvite={confirmJoin} onDeclineInvite={declineInvite} onBrowse={() => { setHomeKind("oyuncu"); setTab("home"); setView({ name: "root" }); }} onCreate={() => setView({ name: "create" })} offline={offline} onRefresh={() => { refreshApps().catch(() => {}); refreshEvents().catch(() => {}); }} />}
          {view.name === "oyunlar" && <OyunSalonuScreen onBack={() => setView({ name: "hub" })} onGo={hubGo} />}
          {view.name === "kadroDene" && <KadroDeneScreen onSearch={(q) => api.searchUsers(q)} meName={me && me.name} onBack={() => setView({ name: "hub" })} />}
          {view.name === "settings" && (
            <View style={StyleSheet.absoluteFill}>
              <SettingsScreen settings={settings} onChange={changeSettings} onBack={() => setView({ name: "root" })} onDeleteAccount={deleteAccount} onDeleted={afterDelete} onDeletePreview={api.accountDeletionSummary}
                blockedCount={blocked.length} onBlocked={() => setView({ name: "blocked" })} paymentDetails={paymentDetails} onSaveIban={saveIban} onTheme={saveTheme} onLang={saveLang} bildirimDurumu={bildirimDurumu} bildirimCanAskAgain={pushIzin.canAskAgain} onBildirimSor={bildirimSor} onBildirimAyarlari={bildirimAyarlari} onBildirimTekrar={pushYenile} onBildirimDeneme={bildirimDeneme} onAyarTekrar={ayarlariYenile}
                authEmail={emailState.email} pendingEmail={emailState.pending} onChangePassword={changePassword} onChangeEmail={changeEmail} onVerifyEmail={verifyEmail} />
            </View>
          )}
          {rateEvent && (
            <View style={StyleSheet.absoluteFill}>
              <RateScreen event={rateEvent} people={peopleFor(rateEvent)} myMvpVote={mvpVotes[rateEvent.id] || null} mvpHaric={mvpHaric[rateEvent.id] || []} onBack={() => setView({ name: "event", id: rateEvent.id })} onSubmit={(r, mvpId) => submitRatings(rateEvent.id, r, mvpId)} />
            </View>
          )}
          {view.name === "profile" && profile && (
            <View style={StyleSheet.absoluteFill}>
              <UserProfileScreen user={profile.user} comments={profile.comments} loading={profile.loading}
                listing={profile.extras && profile.extras.listing} posts={(profile.extras && profile.extras.posts) || []}
                onOffer={profile.user ? () => teklifGonder({ userId: profile.user.id, name: profile.user.name }) : null}
                onTeamInvite={profile.user ? () => (myTeamRow ? takimDaveti(profile.user, myTeamRow) : setTeamKur({ sonra: (tk) => takimDaveti(profile.user, tk) })) : null}
                rules={rulesForMember(profile.user)} blocked={isBlocked(profile.user.id)}
                onBack={() => setView({ name: "root" })} onMessage={messageMember} onCall={callMember}
                onBlock={toggleBlock} onReport={(m) => setReportTarget(m)} meId={meId}
                onReportReview={(c) => setIcerikSikayet({ kind: "rating", id: c.id, userId: c.fromId, name: c.from })}
                onBlockReviewer={(c) => icerikEngelle({ id: c.fromId, name: c.from, avatar: c.avatar })}
                onInvite={myOpenEvents.length ? (m) => setInviteTarget(m) : undefined} />
            </View>
          )}
          {view.name === "editProfile" && (
            <View style={StyleSheet.absoluteFill}>
              <EditProfileScreen bolum={view.bolum || "hepsi"} onSaveIdentity={async (f) => { try { await await api.updateIdentity(meId, f); setMe((u) => (u ? { ...u, favCats: f.favCats, positions: f.positions, catLevels: f.levels || {} } : u)); showToast(t("Kaydedildi \u2713")); } catch (e) { fail(e); } }} user={me} busy={profileBusy} error={profileError} marketMine={myListing} onSaveListing={saveListing} onDropListing={dropListing} onAvatar={changeAvatar} onBack={() => setView({ name: "root" })}
                onSave={async (f) => { setProfileBusy(true); setProfileError(null); try { await api.updateProfileInfo(meId, f); await loadProfile(meId); setView({ name: "root" }); showToast(t("Profilin güncellendi")); } catch (e) { setProfileError(friendly(e)); } finally { setProfileBusy(false); } }} />
            </View>
          )}
          {view.name === "blocked" && (
            <View style={StyleSheet.absoluteFill}>
              <BlockedScreen blocked={blocked} onBack={() => setView({ name: "settings" })} onUnblock={toggleBlock} />
            </View>
          )}
          {lineupChat && (
            <View style={StyleSheet.absoluteFill}>
              <LineupScreen
                title={lineupChat.title}
                players={[...(lineupChat.members || []).map((m) => (m.id === "me" ? { ...me, id: "me", role: m.role, positions: (me.positions || []) } : m)), ...guestPlayers(evBul(lineupChat.eventId) || {})]}
                onBack={() => setView({ name: "groupInfo", id: lineupChat.id })}
                onSend={(text) => { sendMessage(lineupChat.id, text); showToast(t("Kura gruba gönderildi ⚽")); setView({ name: "chat", id: lineupChat.id }); }}
              />
            </View>
          )}
          {view.name === "notifications" && (
            <View style={StyleSheet.absoluteFill}>
              <NotificationsScreen kapaliMi={(n) => bildirimKapali(bildirimEvId(n), events, disMac)} attendance={events.filter((e) => e.mine && e.ended && e.status !== "tamamlandi")} onAttendance={(id) => setView({ name: "attendance", id })} notifications={notifs} onBack={() => setView({ name: "root" })} onOpen={openNotif} onReadAll={readAllNotifs} onSettings={() => setView({ name: "settings" })}
                bildirimDurumu={bildirimDurumu} bildirimCanAskAgain={pushIzin.canAskAgain} onBildirimSor={bildirimSor} onBildirimAyarlari={bildirimAyarlari}
                answerFor={notifAnswer} onRespond={respondNotif} onSeriAc={(n) => { setNotifs((ns) => ns.map((x) => (x.id === n.id ? { ...x, read: true } : x))); if (n.dbId) api.markNotifRead(n.dbId); seriAc(n); }} onRefresh={refreshNotifs} loading={notifsLoading} error={notifsError} onRetry={() => refreshNotifs().catch(() => {})}
                onFindMatch={() => { setTab("search"); setView({ name: "root" }); }} />
            </View>
          )}
          {attendanceEvent && (
            <View style={StyleSheet.absoluteFill}>
              <AttendanceScreen event={attendanceEvent} roster={rosterWithGuests(attendanceEvent)} onBack={() => setView({ name: "event", id: attendanceEvent.id })} onSave={(marks) => saveAttendance(attendanceEvent.id, marks)} />
            </View>
          )}
          {infoChat && (
            <View style={StyleSheet.absoluteFill}>
              <GroupInfoScreen chat={infoChat} event={infoChat.eventId ? evBul(infoChat.eventId) : null} me={{ ...me, id: "me" }}
                onBack={() => setView({ name: "chat", id: infoChat.id })} onOpenEvent={(id) => { setTab("home"); setView({ name: "event", id }); }}
                onSelectMember={(member) => setMemberSheet({ member, chatId: infoChat.id })}
                onLineup={() => setView({ name: "lineup", id: infoChat.id })}
                guests={(evBul(infoChat.eventId) || {}).guests || []}
                onMute={muteChat} season={seasons[infoChat.id] || null} />
            </View>
          )}
          {vitrinOniz && (
            <Modal visible animationType="slide" onRequestClose={() => setVitrinOniz(null)}>
              <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.chalk }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <View style={{ backgroundColor: C.turf, paddingTop: 56, paddingBottom: 11, alignItems: "center" }}>
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 13, letterSpacing: 1 }}>{"\u{1F3AF} "}{t("VİTRİN GÖNDERİN — ÖNİZLEME")}</Text>
                </View>
                <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
                  <View style={{ backgroundColor: C.surface, borderRadius: 20, padding: 16, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <Avatar name={me.name} uri={me.avatar} size={54} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: "900", fontSize: 18, color: C.ink }}>{me.name}</Text>
                        <TouchableOpacity onPress={() => setIlceSecici(true)} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                          <Text style={{ fontSize: 12.5, color: C.faint }}>{"\u{1F4CD} "}{user.city} · </Text>
                          <Text style={{ fontSize: 12.5, fontWeight: "800", color: vitrinIlce ? C.turfText : C.kit }}>{vitrinIlce || t("İlçe seç")}</Text>
                          <Ionicons name="chevron-down" size={12} color={C.faint} />
                        </TouchableOpacity>
                      </View>
                      <Text style={{ fontSize: 30 }}>{(CATEGORIES.find((k) => k.id === vitrinCat) || {}).icon || "\u26BD"}</Text>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }} contentContainerStyle={{ gap: 7 }}>
                      {CATEGORIES.map((k) => (
                        <TouchableOpacity key={k.id} onPress={() => { setVitrinCat(k.id); const g2 = new Set((POSITIONS[k.id] || []).map((p2) => p2.id)); setVitrinPos((eski) => eski.filter((x) => g2.has(x))); setVitrinSeviye((me.catLevels && me.catLevels[k.id]) || "Farketmez"); }}
                          style={{ borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: vitrinCat === k.id ? C.turf : C.chalk, borderWidth: 1, borderColor: vitrinCat === k.id ? C.turf : C.line }}>
                          <Text style={{ fontSize: 12, fontWeight: "800", color: vitrinCat === k.id ? "#fff" : C.ink }}>{k.icon} {t(k.name)}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                      {(POSITIONS[vitrinCat] || []).map((p2) => {
                        const sec = vitrinPos.includes(p2.id);
                        return (
                          <TouchableOpacity key={p2.id} onPress={() => setVitrinPos((l) => sec ? l.filter((x) => x !== p2.id) : [...l, p2.id])}
                            style={{ backgroundColor: sec ? C.turf : C.pitchSoft, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 }}>
                            <Text style={{ fontSize: 12.5, fontWeight: "800", color: sec ? "#fff" : C.turfText }}>{p2.icon} {t(p2.label)}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12, alignItems: "center" }}>
                      <Text style={{ fontSize: 12.5, color: C.faint }}>{"\u{1F3C5} "}{t("Seviye")}:</Text>
                      {LEVELS.map((lv) => {
                        const sec = vitrinSeviye === lv;
                        return (
                          <TouchableOpacity key={lv} onPress={() => setVitrinSeviye(lv)}
                            style={{ backgroundColor: sec ? C.kit : C.chalk, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: sec ? C.kit : C.line }}>
                            <Text style={{ fontSize: 11.5, fontWeight: "800", color: sec ? "#fff" : C.ink }}>{t(lv)}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12, alignItems: "center" }}>
                      <Text style={{ fontSize: 12.5, color: C.faint }}>{"\u{1F4C5} "}{t("Müsait")}:</Text>
                      {[1, 2, 3, 4, 5, 6, 0].map((i3) => { const g3 = GUNLER[i3];
                        const sec = vitrinGun.includes(i3);
                        return (
                          <TouchableOpacity key={g3} onPress={() => setVitrinGun((l) => sec ? l.filter((x) => x !== i3) : [...l, i3].sort())}
                            style={{ backgroundColor: sec ? C.turfText : C.chalk, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: sec ? C.turfText : C.line }}>
                            <Text style={{ fontSize: 11.5, fontWeight: "800", color: sec ? (C.isDark ? C.turf : "#fff") : C.ink }}>{g3}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {vitrinMedya ? (
                      <View style={{ marginTop: 12, borderRadius: 14, overflow: "hidden" }}>
                        {vitrinMedya.video ? (
                          <View style={{ height: 160, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
                            <Text style={{ fontSize: 34 }}>{"\u{1F3AC}"}</Text>
                            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800", marginTop: 4 }}>{t("Video eklendi")}</Text>
                          </View>
                        ) : (
                          <Image source={{ uri: vitrinMedya.uri }} style={{ height: 200, width: "100%" }} resizeMode="cover" />
                        )}
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Kapat")} onPress={() => setVitrinMedya(null)} style={{ position: "absolute", top: 8, right: 8, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 999, padding: 6 }}>
                          <Ionicons name="close" size={16} color="#fff" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity onPress={vitrinMedyaSec} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12, backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line, borderStyle: "dashed", borderRadius: 14, paddingVertical: 14 }}>
                        <Ionicons name="image-outline" size={19} color={C.turfText} />
                        <Text style={{ fontSize: 13, fontWeight: "800", color: C.turfText }}>{t("Fotoğraf ya da video ekle")}</Text>
                      </TouchableOpacity>
                    )}
                    <TextInput value={vitrinYazi} onChangeText={setVitrinYazi} multiline maxLength={200}
                      placeholder={t("🎯 Vitrindeyim — kadronda eksik varsa hazırım!")} placeholderTextColor={C.placeholder}
                      style={{ marginTop: 12, minHeight: 84, textAlignVertical: "top", backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, fontSize: 14.5, color: C.ink, lineHeight: 21 }} />
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
                      <Text style={{ fontSize: 17 }}>{"\u{1F4B0}"}</Text>
                      <TextInput value={vitrinUcret} onChangeText={(x) => setVitrinUcret(x.replace(/[^0-9]/g, ""))} keyboardType="number-pad" maxLength={5}
                        placeholder={t("Ücret beklentin (\u20BA, opsiyonel)")} placeholderTextColor={C.placeholder}
                        style={{ flex: 1, backgroundColor: C.chalk, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: C.ink }} />
                      {!!vitrinUcret && <Text style={{ fontSize: 13, fontWeight: "900", color: C.ink }}>{t("Maç başı")} {vitrinUcret}{"\u20BA"}</Text>}
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, backgroundColor: C.pitchSoft, borderRadius: 12, padding: 10 }}>
                      <Text style={{ fontSize: 15 }}>{"\u{1F48C}"}</Text>
                      <Text style={{ flex: 1, fontSize: 12, color: C.turfText, fontWeight: "700" }}>{t("İnsanlar bu karttan sana transfer teklifi atabilir — kabul edersen sohbet açılır.")}</Text>
                    </View>
                  </View>
                </ScrollView>
                <View style={{ flexDirection: "row", gap: 9, padding: 14, paddingBottom: 30, backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line }}>
                  <TouchableOpacity onPress={() => setVitrinOniz(null)} style={{ flex: 1, backgroundColor: C.chalk, borderRadius: 14, paddingVertical: 13, alignItems: "center" }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "800", color: C.faint }}>{t("Vazgeç")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={vitrinPaylas} style={{ flex: 1.4, backgroundColor: C.kit, borderRadius: 14, paddingVertical: 13, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 6 }}>
                    <Text style={{ fontSize: 14 }}>{"\u{1F4E3}"}</Text>
                    <Text style={{ fontSize: 13.5, fontWeight: "900", color: "#fff" }}>{t("Keşfette paylaş")}</Text>
                  </TouchableOpacity>
                </View>
              </KeyboardAvoidingView>
              <PickerSheet visible={ilceSecici} title={t("İlçe seç")} items={ilceleri(user.city)} value={vitrinIlce}
                onSelect={(x) => { setVitrinIlce(typeof x === "string" ? x : x.label); setIlceSecici(false); }} onClose={() => setIlceSecici(false)} />
            </Modal>
          )}
          <OfferSheet visible={!!teklifKisi} kisi={teklifKisi} onClose={() => setTeklifKisi(null)} onSend={teklifYolla} myEvents={events.filter((e) => e.mine && !e.ended && e.status !== "iptal" && e.status !== "tamamlandi")} />
          {call && (<Modal visible animationType="fade" onRequestClose={() => {}}><CallScreen call={call} onEnd={endCall} onAnswer={call.status === "gelen" ? async () => { try { await api.answerCall(call.callId); setCall((c) => c && { ...c, status: "bağlandı" }); } catch (e) { fail(e); } } : null} /></Modal>)}

          {memberSheet && (
            <MemberSheet member={memberSheet.member} rules={rulesForMember(memberSheet.member)}
              canRemove={!!memberSheet.chatId && memberSheet.member.id !== "me" && memberSheet.member.role !== "organizator" &&
                !!chats.find((c) => c.id === memberSheet.chatId && c.members && c.members.some((m) => m.id === "me" && m.role === "organizator"))}
              onClose={() => setMemberSheet(null)} onMessage={messageMember} onCall={callMember}
              onRemove={(member) => removeMember(memberSheet.chatId, member)}
              blocked={isBlocked(memberSheet.member.id)} onBlock={toggleBlock} onReport={(member) => setReportTarget(member)} onProfile={openProfile}
              onInvite={myOpenEvents.length ? (m) => { setMemberSheet(null); setInviteTarget(m); } : undefined} />
          )}
          <PickerSheet visible={!!inviteTarget} title={inviteTarget ? `${inviteTarget.name.split(" ")[0]} — hangi kadroya davet edelim?` : "Davet"}
            items={myOpenEvents.map((e) => ({ label: `${e.title} · ${e.date}`, sub: `${e.needed - e.filled} eksik` }))} value={null}
            onSelect={(label) => { const ev = myOpenEvents.find((e) => `${e.title} · ${e.date}` === label); if (ev && inviteTarget) inviteTo(inviteTarget, ev); }}
            onClose={() => setInviteTarget(null)} placeholder={t("Etkinlik ara…")} />
          <PickerSheet visible={!!reportTarget} title={reportTarget ? `${reportTarget.name.split(" ")[0]} için şikayet nedeni` : "Şikayet"}
            items={REPORT_REASONS.map((r) => r.label)} value={null} onSelect={submitReport} onClose={() => setReportTarget(null)} placeholder={t("Neden ara…")} />
          <PickerSheet visible={!!icerikSikayet} title={icerikSikayet ? (icerikSikayet.kind === "post" ? t("Gönderiyi neden şikayet ediyorsun?") : t("Yorumu neden şikayet ediyorsun?")) : t("Şikayet")}
            items={CONTENT_REPORT_REASONS.map((r) => r.label)} value={null} onSelect={submitIcerikSikayet} onClose={() => setIcerikSikayet(null)} placeholder={t("Neden ara…")} />

          <VenueSheet key={"hub" + hubCat} cat={hubCat} onCat={setHubCat} visible={venueHub} onClose={() => { setVenueHub(false); setVenueSeed(""); }} initialQ={venueSeed} cityName={user.city}
            categoryName={(CATEGORIES.find((c) => c.id === hubCat) || {}).name || ""}
            onList={(q) => api.listVenues(user.city, hubCat, q)}
            onAdd={(name, lat, lng) => api.addVenue(meId, user.city, hubCat, name, lat, lng)}
            favoriler={favSahalar} onFav={favDegistir}
            onPick={(v) => { setVenueHub(false); yolSec(v.name, v.lat, v.lng, `${v.name} ${user.city}`); }} />
          {teamKur && (
            <TeamKurModal onClose={() => setTeamKur(null)}
              onCreate={async (ad) => { try { const tk = await api.createTeam(meId, user, ad); setMyTeamRow(tk); const sonra = teamKur.sonra; setTeamKur(null); showToast(t("Takım kuruldu! 🛡")); if (sonra) sonra(tk); } catch (e) { fail(e); } }} />
          )}
          {yeniSohbet && (
            <NewChatModal mode={yeniSohbet} busy={sohbetBusy}
              onClose={() => setYeniSohbet(null)}
              onSearch={(q) => api.searchUsers(q)}
              onCreateDirect={async (u) => { try { setSohbetBusy(true); const cid = await api.openDirectChat(meId, u.id); await refreshChats(); setYeniSohbet(null); setTab("chats"); setView({ name: "chat", id: cid }); } catch (e) { fail(e); } finally { setSohbetBusy(false); } }}
              onCreateGroup={async (ad, users) => { try { setSohbetBusy(true); const { id: cid, eklenemeyen } = await api.createGroupChat(ad, users.map((u) => u.id)); await refreshChats(); setYeniSohbet(null); setTab("chats"); setView({ name: "chat", id: cid }); showToast(eklenemeyen > 0 ? t("Grup kuruldu 👥 · {p0} kişi gizlilik ayarı nedeniyle eklenemedi", { p0: eklenemeyen }) : t("Grup kuruldu 👥")); } catch (e) { fail(e); } finally { setSohbetBusy(false); } }} />
          )}
          {yorumlar && (
            <CommentsSheet post={yorumlar.post} rows={engelliSuz(yorumlar.rows, blocked.map((b) => b.id))} meId={meId} busy={yorumlar.busy}
              onClose={() => setYorumlar(null)}
              onReport={(row) => setIcerikSikayet({ kind: "comment", id: row.id, userId: row.userId, name: row.name })}
              onBlock={(row) => icerikEngelle({ id: row.userId, name: row.name, avatar: row.avatar })}
              onSend={async (b) => { try { setYorumlar((y) => ({ ...y, busy: true })); await api.addComment(meId, yorumlar.post.id, b);
                const rows = await api.listComments(yorumlar.post.id); setYorumlar((y) => y ? { ...y, rows, busy: false } : y); refreshPosts(); } catch (e) { setYorumlar((y) => y ? { ...y, busy: false } : y); fail(e); } }}
              onDelete={async (id) => { try { await api.deleteComment(id); const rows = await api.listComments(yorumlar.post.id); setYorumlar((y) => y ? { ...y, rows } : y); refreshPosts(); } catch (e) { fail(e); } }} />
          )}
          <PostComposer visible={composer} onClose={() => setComposer(false)} busy={postBusy}
            hasListing={!!(myListing && myListing.active)} onShare={sharePost} />
          <OdemeSheet visible={!!odemeEv} ev={odemeEv} amount={odemeEv && odemeEv.myPayment ? odemeEv.myPayment.amount : 0}
            onClose={() => setOdemeEv(null)} loadIban={api.organizerIban}
            onCopy={(v) => copyText(v)} onPickProof={pickPhoto} onClaim={odemeOnayla}
            onAskGroup={() => { const g = odemeEv && groupFor(odemeEv); setOdemeEv(null); if (g) openChat(g.id); else showToast(friendly({ message: "grup_yok" })); }} />
          {promptEl}
          <Toast text={toast} ton={toastTon} />

          {!hideTabs && (
            <View style={st.tabbar}>
              <TouchableOpacity style={st.tabBtn} onPress={() => { setTab("home"); setView({ name: "root" }); }}>
                <Ionicons name={tab === "home" ? "home" : "home-outline"} size={22} color={tab === "home" ? C.turfText : C.gray} />
                <Text style={[st.tabLabel, { color: tab === "home" ? C.turfText : C.gray }]}>{t("tab.home")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={st.tabBtn} onPress={() => { setTab("search"); setView({ name: "root" }); }}>
                <Ionicons name={tab === "search" ? "search" : "search-outline"} size={22} color={tab === "search" ? C.turfText : C.gray} />
                <Text style={[st.tabLabel, { color: tab === "search" ? C.turfText : C.gray }]}>{t("tab.search")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[st.fab, { overflow: "hidden", backgroundColor: "#123B26" }]} onPress={() => setView({ name: view.name === "hub" ? "root" : "hub" })}>
                <Image source={require("../../assets/logo.png")} style={{ width: "132%", height: "132%" }} resizeMode="cover" />
              </TouchableOpacity>
              <TouchableOpacity style={st.tabBtn} onPress={() => { setTab("chats"); setView({ name: "root" }); }}>
                <View>
                  <Ionicons name={tab === "chats" ? "chatbubble-ellipses" : "chatbubble-ellipses-outline"} size={22} color={tab === "chats" ? C.turfText : C.gray} />
                  {totalUnread > 0 && (<View style={st.tabBadge}><Text style={{ color: "#fff", fontSize: 9, fontWeight: "900" }}>{totalUnread}</Text></View>)}
                </View>
                <Text style={[st.tabLabel, { color: tab === "chats" ? C.turfText : C.gray }]}>{t("tab.chats")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={st.tabBtn} onPress={() => { setTab("profile"); setView({ name: "root" }); }}>
                <Ionicons name={tab === "profile" ? "person" : "person-outline"} size={22} color={tab === "profile" ? C.turfText : C.gray} />
                <Text style={[st.tabLabel, { color: tab === "profile" ? C.turfText : C.gray }]}>{t("tab.profile")}</Text>
              </TouchableOpacity>
            </View>
          )}

          <ApplySheet visible={!!waitEvent} ev={waitEvent} mode="yedek" myPositions={me.positions || []}
            onClose={() => setWaitEvent(null)} onSend={(note, position) => waitEvent && joinWaitlist(waitEvent, position)} />
          <ApplySheet visible={view.name === "apply"} ev={applyEvent}
            onClose={() => applyEvent && setView({ name: "event", id: applyEvent.id })}
            myPositions={me.positions || []} me={me}
            onYedek={(ev) => { setView({ name: "event", id: ev.id }); setWaitEvent(ev); }}
            onSend={(note, position) => applyEvent && applyToEvent(applyEvent, note, position)} />
        </View>
      </SafeAreaView>
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  tabbar: {
    position: "absolute", bottom: 0, left: 0, right: 0, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around",
    backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, paddingBottom: 10, paddingHorizontal: 8,
  },
  tabBtn: { alignItems: "center", gap: 2, paddingHorizontal: 8 },
  tabLabel: { fontSize: 10, fontWeight: "800" },
  fab: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.kit, alignItems: "center", justifyContent: "center", marginTop: -30, elevation: 6, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  tabBadge: { position: "absolute", top: -4, right: -8, backgroundColor: C.pitch, borderRadius: 8, minWidth: 16, height: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
