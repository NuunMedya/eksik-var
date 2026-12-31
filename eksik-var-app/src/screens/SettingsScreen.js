import React from "react";
import { View, Text, TouchableOpacity, ScrollView, Switch, Alert, Linking, TextInput, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { C, onThemeChange } from "../theme";
import { Chip, BACK_ICON, IconButton } from "../components";
import { isValidIban, formatIban } from "../data";
import { t } from "../i18n";
import { getThemeMode } from "../theme";
import { ARAMA_AKTIF } from "../config";
import { BildirimKarti } from "./BildirimDurumu";
import { anahtarlarSoluk } from "../bildirimIzni";
import { HAFTA_ICI_SAAT, HAFTA_SONU_SAAT, haftaSonuPenceresi } from "../sonCagri";

const MODES = [
  { id: "ikisi", title: "Mesaj ve arama", desc: "Sana hem yazılabilir hem de uygulama içinden aranabilirsin.", icons: ["chatbubble-outline", "call-outline"] },
  { id: "mesaj", title: "Yalnızca mesaj", desc: "Sadece yazılı mesaj alırsın; kimse seni arayamaz.", icons: ["chatbubble-outline"] },
  { id: "arama", title: "Yalnızca arama", desc: "Birebir mesaj almazsın; işi kısa tutmak isteyenler için.", icons: ["call-outline"] },
];

const SCOPES = [
  { id: "herkes", title: "Herkes", desc: "Uygulamadaki herkes sana ulaşabilir." },
  { id: "kadro", title: "Sadece kadromdakiler", desc: "Yalnızca aynı etkinlikte onaylandığın kişiler. Başvuru sohbetleri her zaman açık kalır." },
];

const STARTS = ["21:00", "22:00", "23:00", "00:00"];
const ENDS = ["07:00", "08:00", "09:00", "10:00"];

// Onay penceresi metni: sunucudaki silmeyle birebir (supabase/functions/delete-account + supabase/hesap-silme-gercek.sql)
export function deleteMessage(ozet) {
  const satirlar = [t("Telefon numaran ve giriş kaydın, profil bilgilerin ve fotoğrafın silinecek.")];
  if (ozet && ozet.organized > 0) satirlar.push(t("Düzenlediğin {p0} yaklaşan maç iptal edilecek ve oyunculara haber verilecek.", { p0: ozet.organized }));
  else if (!ozet) satirlar.push(t("Düzenlediğin yaklaşan maçlar iptal edilecek ve oyunculara haber verilecek."));
  if (ozet && ozet.joined > 0) satirlar.push(t("Kadrosunda olduğun {p0} yaklaşan maçtaki yerin boşaltılacak.", { p0: ozet.joined }));
  satirlar.push(t("Keşfet gönderilerin, yorumların, mesajların ve sohbette paylaştığın dosyalar silinir. Geçmiş maç kadroları ve verdiğin puanlar \"Ayrılan üye\" adıyla, yorumsuz kalır."));
  satirlar.push(t("Bu işlem geri alınamaz. Aynı numarayla istediğin zaman yeniden kayıt olabilirsin."));
  return satirlar.join("\n\n");
}

// Silme hatası → ekranda gösterilen metin (ağ yoksa ayrı)
export function deleteErrorText(e) {
  const m = String((e && e.message) || "");
  if ((e && e.ag) || m.includes("Network request failed")) return t("İnternet bağlantısı gerekli");
  return t("Silinemedi · Tekrar dene");
}

function DeletedScreen({ onDone }) {
  return (
    <View testID="hesap-silindi" style={{ flex: 1, backgroundColor: C.chalk, alignItems: "center", justifyContent: "center", padding: 28 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
        <Ionicons name="checkmark-circle" size={40} color={C.pitch} />
      </View>
      <Text accessibilityRole="header" style={{ fontWeight: "900", fontSize: 20, color: C.ink, textAlign: "center" }}>{t("Hesabın silindi")}</Text>
      <Text style={{ fontSize: 14, color: C.faint, textAlign: "center", lineHeight: 20, marginTop: 10 }}>
        {t("Telefon numaran, giriş kaydın, gönderilerin, mesajların ve fotoğrafların silindi. Aynı numarayla istediğin zaman yeniden kayıt olabilirsin.")}
      </Text>
      <TouchableOpacity testID="hesap-silindi-tamam" onPress={onDone} accessibilityRole="button" style={{ marginTop: 26, backgroundColor: C.pitchBtn, borderRadius: 999, paddingHorizontal: 28, paddingVertical: 12 }}>
        <Text style={{ color: C.pitchBtnText, fontWeight: "800", fontSize: 15 }}>{t("Tamam")}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Option({ selected, title, desc, icons, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={[st.option, selected && st.optionOn]}>
      <View style={{ flexDirection: "row", gap: 4, width: 44 }}>
        {(icons || []).map((n) => (
          <Ionicons key={n} name={n} size={18} color={selected ? C.pitch : C.faint} />
        ))}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: "800", fontSize: 14, color: C.ink }}>{title}</Text>
        <Text style={{ fontSize: 12, color: C.faint, marginTop: 2, lineHeight: 17 }}>{desc}</Text>
      </View>
      <Ionicons
        name={selected ? "checkmark-circle" : "ellipse-outline"}
        size={22}
        color={selected ? C.pitch : C.line}
      />
    </TouchableOpacity>
  );
}

// soluk: cihazda bildirim izni yok → anahtar %45 soluk ve dokunulamaz; kayıtlı tercih değişmez, yalnız gösterim
function Row({ icon, title, desc, value, onChange, soluk = false, testID }) {
  return (
    <View style={st.row} testID={testID}>
      <View style={[{ flexDirection: "row", alignItems: "center", flex: 1 }, soluk && { opacity: 0.45 }]}>
        <Ionicons name={icon} size={18} color={C.turfText} style={{ width: 26 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "700", fontSize: 14, color: C.ink }}>{title}</Text>
          {desc ? <Text style={{ fontSize: 12, color: C.faint, marginTop: 1 }}>{desc}</Text> : null}
        </View>
      </View>
      {soluk ? <Text style={st.cihazdaKapali}>{t("cihazda kapalı")}</Text> : null}
      <Switch
        style={soluk ? { opacity: 0.45 } : null}
        disabled={soluk}
        accessibilityState={{ disabled: soluk }}
        value={soluk ? false : value}
        onValueChange={onChange}
        trackColor={{ false: C.line, true: C.pitch }}
        thumbColor="#fff"
      />
    </View>
  );
}

// Ayarlar yüklenemedi bandı: 'Tekrar dene' yalnız gizli alanları yeniden okur
function AyarHata({ onTekrar }) {
  const [busy, setBusy] = React.useState(false);
  const dene = async () => {
    if (!onTekrar || busy) return;
    setBusy(true);
    try { await onTekrar(); } finally { setBusy(false); }
  };
  return (
    <View style={[st.card, { flexDirection: "row", alignItems: "center", padding: 14, borderWidth: 1, borderColor: C.danger }]} testID="ayar-yuklenemedi" accessibilityRole="alert">
      <Ionicons name="alert-circle-outline" size={18} color={C.danger} style={{ width: 26 }} />
      <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: C.danger }}>{t("Ayarlar yüklenemedi")}</Text>
      {onTekrar ? (
        <TouchableOpacity onPress={dene} disabled={busy} accessibilityRole="button" testID="ayar-tekrar-dene" style={{ paddingVertical: 8, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" }}>
          {busy ? <ActivityIndicator size="small" color={C.danger} /> : <Text style={{ fontSize: 13, fontWeight: "800", color: C.danger }}>{t("Tekrar dene")}</Text>}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function GuvenlikBolumu({ authEmail, pendingEmail, onChangePassword, onChangeEmail, onVerifyEmail }) {
  const [acik, setAcik] = React.useState(null); // "sifre" | "eposta" | null
  const [mevcut, setMevcut] = React.useState(""); const [yeni, setYeni] = React.useState(""); const [yeni2, setYeni2] = React.useState("");
  const [mail, setMail] = React.useState(authEmail || ""); const [mesaj, setMesaj] = React.useState(null); const [busy, setBusy] = React.useState(false);
  const [kod, setKod] = React.useState(""); const [bekleyen, setBekleyen] = React.useState(pendingEmail || null);
  React.useEffect(() => { setMail(authEmail || ""); }, [authEmail]);
  React.useEffect(() => { setBekleyen(pendingEmail || null); }, [pendingEmail]);
  const kodDogrula = async () => {
    setMesaj(null);
    if (kod.trim().length < 6) return setMesaj({ hata: true, m: "E-postana gelen kodu eksiksiz gir" });
    setBusy(true);
    try { await onVerifyEmail(bekleyen, kod); setKod(""); setBekleyen(null); setMesaj({ m: "E-posta doğrulandı ✓ Artık şifreni bununla sıfırlayabilirsin" }); setAcik(null); }
    catch { setMesaj({ hata: true, m: "Kod hatalı ya da süresi dolmuş" }); }
    finally { setBusy(false); }
  };
  const gizliKutu = (ph, v, set) => (
    <TextInput placeholder={ph} placeholderTextColor={C.placeholder} secureTextEntry autoCapitalize="none" value={v} onChangeText={set} style={st.input} />
  );
  const sifreKaydet = async () => {
    setMesaj(null);
    if (!mevcut) return setMesaj({ hata: true, m: "Mevcut şifreni gir" });
    if (yeni.length < 6) return setMesaj({ hata: true, m: "Yeni şifre en az 6 karakter olmalı" });
    if (yeni !== yeni2) return setMesaj({ hata: true, m: "Yeni şifreler birbirini tutmuyor" });
    setBusy(true);
    try { await onChangePassword({ current: mevcut, next: yeni }); setMevcut(""); setYeni(""); setYeni2(""); setMesaj({ m: "Şifren güncellendi ✓" }); setAcik(null); }
    catch (e) { setMesaj({ hata: true, m: e && e.message === "MEVCUT_SIFRE_YANLIS" ? "Mevcut şifre yanlış" : "Şifre güncellenemedi, tekrar dene" }); }
    finally { setBusy(false); }
  };
  const mailKaydet = async () => {
    setMesaj(null);
    const m = mail.trim();
    if (m && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) return setMesaj({ hata: true, m: "Geçerli bir e-posta adresi gir" });
    setBusy(true);
    try { await onChangeEmail(m); if (m) { setBekleyen(m); setKod(""); setMesaj({ m: `${m} adresine 6 haneli doğrulama kodu gönderdik` }); } else { setMesaj({ m: "E-posta kaldırıldı" }); setAcik(null); } }
    catch { setMesaj({ hata: true, m: "E-posta kaydedilemedi, tekrar dene" }); }
    finally { setBusy(false); }
  };
  return (
    <>
      <Text style={st.section}>{t("Hesap güvenliği")}</Text>
      <View style={st.card}>
        <TouchableOpacity onPress={() => { setAcik(acik === "sifre" ? null : "sifre"); setMesaj(null); }} style={st.row}>
          <Ionicons name="key-outline" size={18} color={C.turfText} style={{ width: 26 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "700", fontSize: 14, color: C.ink }}>{t("Şifre değiştir")}</Text>
            <Text style={{ fontSize: 12, color: C.faint, marginTop: 1 }}>{t("Mevcut şifrenle doğrula, yenisini belirle")}</Text>
          </View>
          <Ionicons name={acik === "sifre" ? "chevron-up" : "chevron-forward"} size={16} color={C.faint} />
        </TouchableOpacity>
        {acik === "sifre" && (
          <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
            {gizliKutu("Mevcut şifre", mevcut, setMevcut)}
            {gizliKutu("Yeni şifre (en az 6 karakter)", yeni, setYeni)}
            {gizliKutu("Yeni şifre (tekrar)", yeni2, setYeni2)}
            <TouchableOpacity onPress={sifreKaydet} disabled={busy} style={[st.btn, busy && { opacity: 0.6 }]}><Text style={st.btnText}>{busy ? "Kaydediliyor…" : "Şifreyi güncelle"}</Text></TouchableOpacity>
          </View>
        )}
        <TouchableOpacity onPress={() => { setAcik(acik === "eposta" ? null : "eposta"); setMesaj(null); }} style={[st.row, { borderTopWidth: 1, borderTopColor: C.line }]}>
          <Ionicons name="mail-outline" size={18} color={C.turfText} style={{ width: 26 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "700", fontSize: 14, color: C.ink }}>{t("Kurtarma e-postası")}</Text>
            <Text style={{ fontSize: 12, color: authEmail ? C.faint : C.kit, marginTop: 1 }}>
              {bekleyen ? `${bekleyen} · doğrulama bekliyor` : authEmail ? `${authEmail} · doğrulandı ✓` : t("Ekli değil — şifreni unutursan sıfırlayamazsın")}
            </Text>
          </View>
          <Ionicons name={acik === "eposta" ? "chevron-up" : "chevron-forward"} size={16} color={C.faint} />
        </TouchableOpacity>
        {acik === "eposta" && (
          <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
            {bekleyen ? (
              <>
                <Text style={{ fontSize: 12, color: C.faint }}>{bekleyen} adresine gelen kodu gir (spam klasörünü de kontrol et):</Text>
                <TextInput placeholder="• • • • • •" placeholderTextColor={C.placeholder} keyboardType="number-pad" textContentType="oneTimeCode" value={kod} onChangeText={(v) => setKod(v.replace(/\D/g, "").slice(0, 10))} style={[st.input, { textAlign: "center", letterSpacing: 4, fontSize: 18, fontWeight: "700" }]} />
                <TouchableOpacity onPress={kodDogrula} disabled={busy} style={[st.btn, busy && { opacity: 0.6 }]}><Text style={st.btnText}>{busy ? "Doğrulanıyor…" : "Doğrula"}</Text></TouchableOpacity>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <TouchableOpacity onPress={() => { setMail(bekleyen); mailKaydet(); }} disabled={busy}><Text style={{ fontSize: 12, fontWeight: "700", color: C.pitch }}>Kodu tekrar gönder</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => { setBekleyen(null); setMail(""); }}><Text style={{ fontSize: 12, fontWeight: "700", color: C.faint }}>Adresi değiştir</Text></TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <TextInput placeholder="ornek@mail.com" placeholderTextColor={C.placeholder} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} value={mail} onChangeText={setMail} style={st.input} />
                <TouchableOpacity onPress={mailKaydet} disabled={busy} style={[st.btn, busy && { opacity: 0.6 }]}><Text style={st.btnText}>{busy ? "Gönderiliyor…" : "Doğrulama kodu gönder"}</Text></TouchableOpacity>
              </>
            )}
          </View>
        )}
        {mesaj ? <Text style={{ paddingHorizontal: 14, paddingBottom: 12, fontSize: 12, fontWeight: "700", color: mesaj.hata ? C.danger : C.pitch }}>{mesaj.m}</Text> : null}
      </View>
    </>
  );
}

export default function SettingsScreen({ settings, onChange, onBack, onDeleteAccount, onDeleted = () => {}, blockedCount = 0, onBlocked, paymentDetails = null, onSaveIban = () => {}, onTheme = () => {}, onLang = () => {}, authEmail = null, pendingEmail = null, onChangePassword = null, onChangeEmail = null, onVerifyEmail = null, onDeletePreview = null,
  bildirimDurumu = null, bildirimCanAskAgain = true, onBildirimSor = () => {}, onBildirimAyarlari = () => {}, onBildirimTekrar = () => {}, onBildirimDeneme = null, onAyarTekrar = null }) {
  const soluk = anahtarlarSoluk(bildirimDurumu);
  const themeMode = getThemeMode(); const [iban, setIban] = React.useState(paymentDetails ? paymentDetails.iban : "");
  const [holder, setHolder] = React.useState(paymentDetails ? paymentDetails.holder : "");
  const ibanOk = isValidIban(iban);
  const { contact, notif } = settings;
  // Kendi gizli alanlarım (me_hesap) okunamadı: anahtarlar varsayılana dönmez, kayıtlı hâlleriyle soluk ve kilitli kalır
  const kilitli = !!settings.yuklenemedi;
  const kilit = kilitli ? { opacity: 0.45, pointerEvents: "none" } : null;
  const kilitProps = kilitli ? { accessibilityState: { disabled: true } } : {};
  const open = (url) => Linking.openURL(url).catch(() => {});
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState(null);
  const [deleted, setDeleted] = React.useState(false);
  const runDelete = async () => {
    setDeleting(true); setDeleteError(null);
    try { await onDeleteAccount(); setDeleted(true); }
    catch (e) { setDeleteError(deleteErrorText(e)); }
    finally { setDeleting(false); }
  };
  const confirmDelete = async () => {
    if (deleting) return;
    let ozet = null;
    if (onDeletePreview) { try { ozet = await onDeletePreview(); } catch { ozet = null; } }
    Alert.alert(t("Hesabımı sil"), deleteMessage(ozet),
      [{ text: t("Vazgeç"), style: "cancel" }, { text: t("Hesabımı sil"), style: "destructive", onPress: runDelete }]);
  };
  const setContact = (patch) => onChange({ ...settings, contact: { ...contact, ...patch } });
  const setQuiet = (patch) => setContact({ quiet: { ...contact.quiet, ...patch } });
  const setNotif = (patch) => onChange({ ...settings, notif: { ...notif, ...patch } });

  if (deleted) return <DeletedScreen onDone={onDeleted} />;
  return (
    <View style={{ flex: 1, backgroundColor: C.chalk }} pointerEvents={deleting ? "none" : "auto"}>
      <View style={st.header}>
        <IconButton icon={BACK_ICON} label={t("Geri")} onPress={deleting ? () => {} : onBack} size={24} bleed style={{ marginRight: 8 }} />
        <View>
          <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>{t("Ayarlar")}</Text>
          <Text style={{ color: C.mist, fontSize: 11 }}>{t("Değişiklikler anında uygulanır")}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 60 }}>
        <Text style={st.section}>{t("settings.notifications")}</Text>
        {kilitli ? <AyarHata onTekrar={onAyarTekrar} /> : null}
        <BildirimKarti durum={bildirimDurumu} canAskAgain={bildirimCanAskAgain} onSor={onBildirimSor} onAyarlar={onBildirimAyarlari} onTekrar={onBildirimTekrar} onDeneme={onBildirimDeneme} />
        <View style={[st.card, kilit]} {...kilitProps}>
          <Row icon="person-add-outline" title={t("Başvurular")} desc={t("Etkinliğine biri başvurunca")} value={notif.basvuru} onChange={(v) => setNotif({ basvuru: v })} soluk={soluk} testID="bildirim-anahtar-basvuru" />
          <Row icon="chatbubble-ellipses-outline" title={t("Mesajlar")} desc={t("Birebir ve grup mesajları")} value={notif.mesaj} onChange={(v) => setNotif({ mesaj: v })} soluk={soluk} testID="bildirim-anahtar-mesaj" />
          <Row icon="alarm-outline" title={t("Maç hatırlatmaları")} desc={t("Etkinlikten 2 saat önce")} value={notif.hatirlatma} onChange={(v) => setNotif({ hatirlatma: v })} soluk={soluk} testID="bildirim-anahtar-hatirlatma" />
          <Row icon="flash-outline" title={t("Eksik Alarmı")} desc={t("İlçende, branşına ve mevkine uygun ilan açılınca anında haber ver (günde en fazla 2)")} value={notif.yakin !== false} onChange={(v) => setNotif({ yakin: v })} soluk={soluk} testID="bildirim-anahtar-yakin" />
          {notif.yakin !== false && !soluk && (() => {
            const al = notif.alarm || { gunler: [0, 1, 2, 3, 4, 5, 6], bas: 17, bit: 24, tumIl: false };
            const setAl = (patch) => setNotif({ alarm: { ...al, ...patch } });
            const GUN = [[1, "Pzt"], [2, "Sal"], [3, "Çar"], [4, "Per"], [5, "Cum"], [6, "Cmt"], [0, "Paz"]];
            const hs = haftaSonuPenceresi(al);   // null: sunucuda hafta sonu penceresi yok → tek satır (eski davranış)
            return (
              <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 10 }}>
                <View>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: C.faint, marginBottom: 6 }}>{t("HANGİ GÜNLER")}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {GUN.map(([g, ad]) => <Chip key={g} label={ad} active={al.gunler.includes(g)} onPress={() => setAl({ gunler: al.gunler.includes(g) ? al.gunler.filter((x) => x !== g) : [...al.gunler, g] })} />)}
                  </View>
                </View>
                <View testID="alarm-saatler">
                  <Text style={{ fontSize: 11, fontWeight: "800", color: C.faint }}>{t("HANGİ SAATLERDEKİ MAÇLAR GELSİN?")}</Text>
                  <Text style={{ fontSize: 11.5, color: C.faint, marginTop: 2, marginBottom: 8 }}>{t("Maçın başlama saatine göre")}</Text>
                  {hs ? <Text style={st.alarmAlt}>{t("Hafta içi")}</Text> : null}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {HAFTA_ICI_SAAT.map(([b1, b2, ad]) => <Chip key={ad} label={t(ad)} active={al.bas === b1 && al.bit === b2} onPress={() => setAl({ bas: b1, bit: b2 })} testID={`alarm-hi-${b1}-${b2}`} />)}
                  </View>
                  {hs ? (<>
                    <Text style={[st.alarmAlt, { marginTop: 10 }]}>{t("Hafta sonu (Cmt–Paz)")}</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {HAFTA_SONU_SAAT.map(([b1, b2, ad]) => <Chip key={ad} label={t(ad)} active={hs.bas === b1 && hs.bit === b2} onPress={() => setAl({ hs: { bas: b1, bit: b2 } })} testID={`alarm-hs-${b1}-${b2}`} />)}
                    </View>
                  </>) : null}
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Chip label={t("📍 Yalnız ilçem")} active={!al.tumIl} onPress={() => setAl({ tumIl: false })} />
                  <Chip label={t("🏙️ Tüm il")} active={!!al.tumIl} onPress={() => setAl({ tumIl: true })} />
                </View>
              </View>
            );
          })()}
        </View>

        {ARAMA_AKTIF && (<>
        <Text style={st.section}>{t("SANA NASIL ULAŞILSIN?")}</Text>
        <View style={[st.card, kilit]} {...kilitProps}>
          {MODES.map((m) => (
            <Option
              key={m.id}
              selected={contact.mode === m.id}
              title={m.title}
              desc={m.desc}
              icons={m.icons}
              onPress={() => setContact({ mode: m.id })}
            />
          ))}
          <Text style={st.note}>
            {t("Grup sohbetleri bu ayardan etkilenmez — kadro koordinasyonu her zaman açık.")}
          </Text>
        </View>
        </>)}

        <Text style={st.section}>{t("KİMLER ULAŞABİLİR?")}</Text>
        <View style={[st.card, kilit]} {...kilitProps}>
          {SCOPES.map((s) => (
            <Option
              key={s.id}
              selected={contact.scope === s.id}
              title={s.title}
              desc={s.desc}
              icons={[s.id === "herkes" ? "globe-outline" : "people-outline"]}
              onPress={() => setContact({ scope: s.id })}
            />
          ))}
        </View>

        <Text style={st.section}>{t("SESSİZ SAATLER")}</Text>
        <View style={[st.card, kilit]} {...kilitProps}>
          <Row
            icon="moon-outline"
            title={t("Sessiz saatleri aç")}
            desc={ARAMA_AKTIF ? t("Bu aralıkta arama alma; mesajlar sessizce gelir.") : t("Bu aralıkta mesajlar sessizce gelir.")}
            value={contact.quiet.enabled}
            onChange={(v) => setQuiet({ enabled: v })}
          />
          {contact.quiet.enabled && (
            <View style={{ paddingTop: 10 }}>
              <Text style={st.label}>{t("Başlangıç")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8, marginBottom: 10 }}>
                {STARTS.map((tm) => (
                  <Chip key={tm} label={tm} active={contact.quiet.start === tm} onPress={() => setQuiet({ start: tm })} />
                ))}
              </View>
              <Text style={st.label}>{t("Bitiş")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
                {ENDS.map((tm) => (
                  <Chip key={tm} label={tm} active={contact.quiet.end === tm} onPress={() => setQuiet({ end: tm })} />
                ))}
              </View>
            </View>
          )}
        </View>

        <Text style={st.section}>{t("GİZLİLİK")}</Text>
        <View style={st.card}>
          <View style={st.row}>
            <Ionicons name="shield-checkmark-outline" size={18} color={C.pitch} style={{ width: 26 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "700", fontSize: 14, color: C.ink }}>{t("Numaran gizli")}</Text>
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 1, lineHeight: 17 }}>
                Aramalar uygulama içinden yapılır; telefon numaran hiç kimseyle paylaşılmaz.
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onBlocked} style={[st.row, { borderTopWidth: 1, borderTopColor: C.line }]}>
            <Ionicons name="ban-outline" size={18} color={C.turfText} style={{ width: 26 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "700", fontSize: 14, color: C.ink }}>{t("Engellenenler")}</Text>
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 1 }}>{t("Engellediğin kişi ne yazabilir ne arayabilir.")}</Text>
            </View>
            <Text style={{ fontSize: 12, fontWeight: "800", color: blockedCount ? C.kit : C.faint }}>{blockedCount} kişi</Text>
            <Ionicons name="chevron-forward" size={16} color={C.gray} style={{ marginLeft: 6 }} />
          </TouchableOpacity>
        </View>

        <Text style={st.section}>{t("settings.appearance")}</Text>
        <View style={[st.card, { padding: 14 }]}>
          <Text style={{ fontSize: 12, fontWeight: "800", color: C.faint, marginBottom: 6 }}>{t("settings.theme")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
            {[["system", t("settings.theme.system")], ["light", t("settings.theme.light")], ["dark", t("settings.theme.dark")]].map(([id, label]) => (
              <Chip key={id} label={label} active={themeMode === id} onPress={() => onTheme(id)} />
            ))}
          </View>
        </View>

        <Text style={st.section}>{t("settings.payment")}</Text>
        <View style={[st.card, { padding: 14 }]}>
          <Text style={{ fontSize: 12, color: C.faint, marginBottom: 8, lineHeight: 17 }}>
            Organizatörsen IBAN'ını bir kez yaz; etkinlikte tek dokunuşla gruba gönderirsin. Yalnızca sen görürsün, paylaştığın gruplar dışında kimseye gösterilmez.
          </Text>
          <TextInput value={iban} onChangeText={(v) => setIban(formatIban(v))} maxLength={32} placeholder={t("TR00 0000 0000 0000 0000 0000 00")} placeholderTextColor={C.placeholder} autoCapitalize="characters" style={st.input} />
          <TextInput value={holder} onChangeText={setHolder} maxLength={60} placeholder={t("Hesap sahibi adı")} placeholderTextColor={C.placeholder} style={[st.input, { marginTop: 8 }]} />
          <TouchableOpacity disabled={!ibanOk} onPress={() => onSaveIban({ iban: iban.replace(/\s/g, ""), holder: holder.trim() })} style={[st.saveBtn, !ibanOk && { opacity: 0.4 }]}>
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 13 }}>{paymentDetails ? "Güncelle" : "Kaydet"}</Text>
          </TouchableOpacity>
          {iban.length > 0 && !ibanOk && <Text style={{ fontSize: 11, color: C.kit, marginTop: 6 }}>{t("IBAN \"TR\" ile başlayıp 26 karakter olmalı.")}</Text>}
        </View>

        {onChangePassword ? <GuvenlikBolumu authEmail={authEmail} pendingEmail={pendingEmail} onChangePassword={onChangePassword} onChangeEmail={onChangeEmail} onVerifyEmail={onVerifyEmail} /> : null}

        <Text style={st.section}>{t("settings.legal")}</Text>
        <View style={st.card}>
          {[["Gizlilik Politikası", "https://eksikvarapp.com/gizlilik.html"], ["KVKK Aydınlatma Metni", "https://eksikvarapp.com/kvkk.html"], ["Kullanım Koşulları", "https://eksikvarapp.com/kullanim-sartlari.html"], ["Hesap silme", "https://eksikvarapp.com/hesap-silme.html"]].map(([ad, u]) => (
            <TouchableOpacity key={ad} onPress={() => open(u)} style={st.row}>
              <Ionicons name="document-text-outline" size={18} color={C.turfText} style={{ width: 26 }} />
              <Text style={{ flex: 1, fontWeight: "700", fontSize: 14, color: C.ink }}>{ad}</Text>
              <Ionicons name="open-outline" size={16} color={C.faint} />
            </TouchableOpacity>
          ))}
          <TouchableOpacity testID="hesap-sil" onPress={confirmDelete} disabled={deleting} accessibilityRole="button" accessibilityState={{ busy: deleting, disabled: deleting }} style={[st.row, { borderTopWidth: 1, borderTopColor: C.line }, deleting && { opacity: 0.6 }]}>
            {deleting ? <ActivityIndicator size="small" color={C.danger} style={{ width: 26 }} /> : <Ionicons name="trash-outline" size={18} color={C.danger} style={{ width: 26 }} />}
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "800", fontSize: 14, color: C.danger }}>{deleting ? t("Siliniyor…") : t("Hesabımı sil")}</Text>
              <Text style={{ fontSize: 12, color: C.faint, marginTop: 1 }}>{t("Telefon numaran, giriş kaydın, gönderilerin ve mesajların silinir; yaklaşan maçların iptal edilip oyunculara haber verilir. Geri alınamaz.")}</Text>
            </View>
          </TouchableOpacity>
          {deleteError ? (
            <TouchableOpacity testID="hesap-sil-hata" onPress={confirmDelete} accessibilityRole="button" style={st.deleteError}>
              <Ionicons name="alert-circle" size={16} color={C.danger} />
              <Text style={{ flex: 1, fontSize: 12, fontWeight: "700", color: C.danger }}>{deleteError}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  alarmAlt: { fontSize: 12, fontWeight: "800", color: C.ink, marginBottom: 6 },
  btn: { backgroundColor: C.pitch, borderRadius: 10, alignItems: "center", paddingVertical: 11, marginTop: 2 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  header: {
    backgroundColor: C.turf, flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 12,
  },
  section: {
    fontSize: 11, fontWeight: "900", letterSpacing: 0.8, color: C.turfText,
    marginTop: 14, marginBottom: 6, marginLeft: 4,
  },
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 10, borderWidth: 1, borderColor: C.line },
  option: {
    flexDirection: "row", alignItems: "center", gap: 10,
    padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "transparent", marginBottom: 4,
  },
  optionOn: { backgroundColor: C.pitchSoft, borderColor: C.pitch },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: C.ink, backgroundColor: C.surface },
  saveBtn: { backgroundColor: C.turf, borderRadius: 10, alignItems: "center", paddingVertical: 10, marginTop: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 4 },
  label: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6, color: C.faint, marginBottom: 6 },
  note: { fontSize: 11, color: C.faint, marginTop: 4, marginHorizontal: 8, marginBottom: 4, lineHeight: 16 },
  cihazdaKapali: { fontSize: 11, fontWeight: "800", color: C.danger, backgroundColor: C.danger + "1A", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: "hidden" },
  deleteError: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: C.danger, backgroundColor: C.surface },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
