import React, { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, Modal, Image, ActivityIndicator, StyleSheet, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "../i18n";
import { C, onThemeChange } from "../theme";

/* "Payını öde" alt sayfası:
   - açılır açılmaz IBAN panoya kopyalanır (tek dokunuş: bankaya geç, yapıştır)
   - tutar ve açıklama hazır; her biri ayrıca kopyalanabilir
   - "Ödedim" → isteğe bağlı dekont fotoğrafı → organizatöre bildirim
   Para uygulamadan geçmez; bu ekran sadece havaleyi 10 saniyeye indirir.
   Durumlar: yükleniyor (iskelet) · hata (ağ: "Bilgiler alınamadı" + Tekrar dene) · IBAN yok (+ Gruba sor) · hazır.
   Ağ hatası "IBAN eklenmemiş" ile karıştırılmaz; organizatör boşuna suçlanmaz. */

const ibanBicim = (iban) => (iban || "").replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim();

const tutarYaz = (n) => `${n} ₺`;

export default function OdemeSheet({ visible, onClose, ev, amount, loadIban, onCopy, onPickProof, onClaim, onAskGroup }) {
  const [bilgi, setBilgi] = useState(null);   // { iban, holder, organizerName }
  const [durum, setDurum] = useState("yukleniyor");   // yukleniyor | hata | hazir
  const [dekont, setDekont] = useState(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [gonderHata, setGonderHata] = useState(null);
  const [kopyalandi, setKopyalandi] = useState(null);
  const [ibanKopyalandi, setIbanKopyalandi] = useState(false);
  const aciklama = ev ? `${ev.title || "Maç"} · ${ev.date || ""}`.trim() : "";

  const istek = useRef(0);   // yalnız son isteğin sonucu ekrana yazılır (eski maçın IBAN'ı karışmaz)
  const yukle = () => {
    if (!ev) return;
    const no = ++istek.current;
    setBilgi(null); setIbanKopyalandi(false); setDurum("yukleniyor");
    Promise.resolve().then(() => loadIban(ev.id)).then(async (b) => {
      if (no !== istek.current) return;
      setBilgi(b || null); setDurum("hazir");
      if (b && b.iban) {
        const ok = await Promise.resolve(onCopy(b.iban)).catch(() => false);
        if (ok !== false) { setKopyalandi("iban"); setIbanKopyalandi(true); }
      }
    }).catch(() => { if (no === istek.current) setDurum("hata"); });
  };
  useEffect(() => {
    if (!visible || !ev) return;
    setDekont(null); setKopyalandi(null); setGonderHata(null);
    yukle();
  }, [visible, ev && ev.id]);

  const kopyala = async (ne, deger) => {
    const ok = await Promise.resolve(onCopy(deger)).catch(() => false);
    if (ok === false) return;
    setKopyalandi(ne); if (ne === "iban") setIbanKopyalandi(true);
    setTimeout(() => setKopyalandi((k) => (k === ne ? null : k)), 1800);
  };
  const dekontSec = async () => { const uri = await onPickProof(); if (uri) setDekont(uri); };
  const odedim = async () => {
    setGonderiliyor(true); setGonderHata(null);
    try { await onClaim(ev.id, dekont); onClose(); }
    catch (e) { setGonderHata((e && e.message) || t("Gönderilemedi, tekrar dene")); }   // dekont seçimi korunur
    finally { setGonderiliyor(false); }
  };
  const yukleniyor = durum === "yukleniyor";

  const Satir = ({ etiket, deger, kopya, anahtar, buyuk }) => (
    <TouchableOpacity onPress={() => kopyala(anahtar, kopya != null ? kopya : deger)} activeOpacity={0.8} style={st.satir}>
      <View style={{ flex: 1 }}>
        <Text style={st.etiket}>{etiket}</Text>
        <Text style={[st.deger, buyuk && { fontSize: 17, letterSpacing: 0.5 }]} numberOfLines={2}>{deger}</Text>
      </View>
      <View style={[st.kopyaRozet, kopyalandi === anahtar && { backgroundColor: C.pitch }]}>
        <Ionicons name={kopyalandi === anahtar ? "checkmark" : "copy-outline"} size={14} color={kopyalandi === anahtar ? "#fff" : C.turfText} />
        <Text style={{ fontSize: 11, fontWeight: "800", color: kopyalandi === anahtar ? "#fff" : C.turfText }}>{kopyalandi === anahtar ? t("Kopyalandı") : t("Kopyala")}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={st.perde} activeOpacity={1} onPress={onClose} />
      <View style={st.sayfa}>
        <View style={st.tutamac} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={st.baslik}>{t("Payını öde")}</Text>
          <View style={st.tutarRozet}><Text style={st.tutarYazi}>{tutarYaz(amount)}</Text></View>
        </View>
        {durum === "hazir" && bilgi && bilgi.iban ? (
          <Text style={st.alt}>
            {ibanKopyalandi ? <Text style={{ color: C.pitch, fontWeight: "800" }}>{t("✓ IBAN kopyalandı")}{". "}</Text> : null}
            {t("Banka uygulamanı aç, FAST ile gönder, sonra \"Ödedim\" de.")}
          </Text>
        ) : null}

        {yukleniyor ? (
          <View style={{ marginTop: 12 }} testID="odeme-iskelet">
            {[0, 1, 2].map((i) => (
              <View key={i} style={st.satir}>
                <View style={{ flex: 1 }}>
                  <View style={[st.iskelet, { width: 70, height: 9 }]} />
                  <View style={[st.iskelet, { width: i === 0 ? "85%" : "45%", height: 13, marginTop: 7 }]} />
                </View>
                <View style={[st.iskelet, { width: 74, height: 26, borderRadius: 999 }]} />
              </View>
            ))}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4 }}>
              <ActivityIndicator size="small" color={C.faint} />
              <Text style={{ fontSize: 12.5, color: C.faint }}>{t("IBAN getiriliyor…")}</Text>
            </View>
          </View>
        ) : durum === "hata" ? (
          <View style={st.hataKart} testID="odeme-hata">
            <Ionicons name="cloud-offline-outline" size={20} color={C.danger} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: C.danger }}>{t("Bilgiler alınamadı")}</Text>
              <Text style={{ fontSize: 12.5, color: C.ink, lineHeight: 17, marginTop: 2 }}>{t("Bağlantını kontrol edip tekrar dene.")}</Text>
            </View>
            <TouchableOpacity onPress={yukle} activeOpacity={0.85} style={st.hataDugme} testID="odeme-tekrar">
              <Ionicons name="refresh" size={14} color={C.danger} />
              <Text style={{ fontSize: 12, fontWeight: "800", color: C.danger }}>{t("Tekrar dene")}</Text>
            </TouchableOpacity>
          </View>
        ) : bilgi && bilgi.iban ? (
          <View style={{ marginTop: 12 }}>
            <Satir etiket={bilgi.holder ? `${t("Alıcı")} · ${bilgi.holder}` : `${t("Alıcı")} · ${bilgi.organizerName || t("Organizatör")}`} deger={ibanBicim(bilgi.iban)} kopya={bilgi.iban} anahtar="iban" buyuk />
            <Satir etiket={t("Tutar")} deger={tutarYaz(amount)} kopya={String(amount)} anahtar="tutar" />
            <Satir etiket={t("Açıklama")} deger={aciklama} anahtar="aciklama" />
          </View>
        ) : (
          <View style={st.uyari} testID="odeme-iban-yok">
            <Ionicons name="alert-circle-outline" size={18} color={C.kit} />
            <Text style={{ flex: 1, fontSize: 13, color: C.ink, lineHeight: 18 }}>
              {t("Organizatör henüz IBAN eklememiş. Ekip grubundan isteyebilir ya da elden ödeyip \"Ödedim\" diyebilirsin.")}
            </Text>
            {onAskGroup ? (
              <TouchableOpacity onPress={onAskGroup} activeOpacity={0.85} style={st.grubaSor} testID="odeme-gruba-sor">
                <Ionicons name="chatbubbles-outline" size={14} color={C.kit} />
                <Text style={{ fontSize: 12, fontWeight: "800", color: C.kit }}>{t("Gruba sor")}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        {!yukleniyor && (
          <>
            <TouchableOpacity onPress={dekontSec} activeOpacity={0.85} style={st.dekont}>
              {dekont ? <Image source={{ uri: dekont }} style={{ width: 44, height: 44, borderRadius: 8 }} /> : <Ionicons name="receipt-outline" size={22} color={C.turfText} />}
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: "800", color: C.ink }}>{dekont ? t("Dekont eklendi") : t("Dekont ekle (isteğe bağlı)")}</Text>
                <Text style={{ fontSize: 11, color: C.faint, marginTop: 1 }}>{t("Organizatör tek bakışta onaylar, tartışma çıkmaz")}</Text>
              </View>
              <Ionicons name={dekont ? "swap-horizontal" : "chevron-forward"} size={16} color={C.faint} />
            </TouchableOpacity>
            <TouchableOpacity onPress={odedim} disabled={gonderiliyor} activeOpacity={0.9} style={[st.odedim, gonderiliyor && { opacity: 0.6 }]} testID="odeme-odedim">
              <Ionicons name="checkmark-circle" size={18} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>{gonderiliyor ? t("Gönderiliyor…") : t("Ödedim")}</Text>
            </TouchableOpacity>
            {gonderHata ? (
              <View style={st.gonderHata} testID="odeme-odedim-hata">
                <Ionicons name="alert-circle" size={15} color={C.danger} />
                <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "700", color: C.danger, lineHeight: 17 }}>{gonderHata}</Text>
              </View>
            ) : null}
            <Text style={[st.alt, { textAlign: "center", marginTop: 10 }]}>{t("Para uygulamadan geçmez; ödemeni doğrudan organizatöre yaparsın.")}</Text>
          </>
        )}
      </View>
    </Modal>
  );
}

const mkSt = () => StyleSheet.create({
  perde: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sayfa: { backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10, paddingBottom: Platform.OS === "ios" ? 34 : 22 },
  tutamac: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 14 },
  baslik: { fontSize: 20, fontWeight: "900", color: C.ink },
  alt: { fontSize: 12.5, color: C.faint, lineHeight: 18, marginTop: 6 },
  tutarRozet: { backgroundColor: C.pitchSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  tutarYazi: { fontSize: 16, fontWeight: "900", color: C.pitch },
  satir: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.chalk, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 },
  etiket: { fontSize: 11, fontWeight: "700", color: C.faint, textTransform: "uppercase", letterSpacing: 0.4 },
  deger: { fontSize: 14.5, fontWeight: "800", color: C.ink, marginTop: 2 },
  kopyaRozet: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  uyari: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.kitSoft, borderRadius: 14, padding: 12, marginTop: 12 },
  grubaSor: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7 },
  iskelet: { backgroundColor: C.line, borderRadius: 6 },
  hataKart: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.danger + "1A", borderWidth: 1, borderColor: C.danger + "55", borderRadius: 14, padding: 12, marginTop: 12 },
  hataDugme: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: C.danger, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7 },
  gonderHata: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 8, paddingHorizontal: 2 },
  dekont: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, marginTop: 12 },
  odedim: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.pitch, borderRadius: 14, paddingVertical: 15, marginTop: 12 },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
