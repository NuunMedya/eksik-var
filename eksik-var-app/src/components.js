import React, { useState } from "react";
import { View, Text, TouchableOpacity, Pressable, TextInput, Modal, FlatList, Image, StyleSheet, Platform, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { t } from "./i18n";
import { C, onThemeChange } from "./theme";
import { initials, avatarBg, guvenInfo } from "./data";
import { rolBilgi } from "./roller";

/* ---------- Avatar ---------- */
/* Hesap türü rozeti: işletme / organizatör / hakem / medya. Oyuncuda hiçbir şey çizmez.
   light: koyu zemin (profil başlığı) · small: ilan kartı kimlik satırı */
/* Güven rozeti: 🛡️ 96 · Çok güvenilir (kurucu üye ise 🌱) — kartlarda small, profilde tam */
export function GuvenRozeti({ user, small = false, light = false, style }) {
  const g = guvenInfo(user || {});
  const fg = light ? "#fff" : g.renk, bg = light ? "rgba(255,255,255,0.18)" : g.zemin;
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start", backgroundColor: bg, borderRadius: 999, paddingHorizontal: small ? 6 : 10, paddingVertical: small ? 2 : 4 }, style]}>
      <Ionicons name={g.isNew ? "leaf-outline" : "shield-checkmark"} size={small ? 10 : 12} color={fg} />
      <Text style={{ fontSize: small ? 10 : 11.5, fontWeight: "900", color: fg }}>{g.isNew ? t("Yeni") : g.text}</Text>
      {!small && !g.isNew ? <Text style={{ fontSize: 11, fontWeight: "700", color: fg }}>· {t(g.etiket)}</Text> : null}
      {user && user.founder ? <Text style={{ fontSize: small ? 9 : 11 }}>🌱</Text> : null}
    </View>
  );
}

export function RolRozeti({ user, light = false, small = false, style }) {
  const r = rolBilgi(user);
  if (!r) return null;
  const bg = light ? "rgba(255,255,255,0.18)" : r.zemin;
  const fg = light ? "#fff" : r.renk;
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", backgroundColor: bg, borderRadius: 999,
      paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 4, opacity: r.bekliyor ? 0.75 : 1 }, style]}>
      <Ionicons name={r.icon} size={small ? 10 : 12} color={fg} />
      <Text style={{ fontSize: small ? 10 : 11.5, fontWeight: "800", color: fg }}>{small ? r.etiket : r.metin}</Text>
      {r.onayli ? <Ionicons name="checkmark-circle" size={small ? 10 : 12} color={fg} /> : null}
    </View>
  );
}

export function Avatar({ name, uri, size = 40 }) {
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.line }}
      />
    );
  }
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2,
        backgroundColor: avatarBg(name),
        alignItems: "center", justifyContent: "center",
      }}
    >
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.36 }}>
        {initials(name)}
      </Text>
    </View>
  );
}

/* ---------- Düzenlenebilir avatar (profil / kayıt) ---------- */
export const BACK_ICON = Platform.OS === "android" ? "arrow-back" : "chevron-back";

/* ---------- Simge düğmesi (erişilebilir) ----------
   44×44 dokunma kutusu + hitSlop 8, ekran okuyucuda "düğme" rolü ve ZORUNLU `label`.
   tone: "light" koyu başlık üstünde beyaz simge · "ink" açık zeminde tema mürekkebi.
   bleed: kutu yerleşimde yalnız simge kadar yer kaplar (eski 24 pt düzen kaymaz),
   dokunma alanı yine 44×44'tür. */
export const ICON_BTN = 44;
export function IconButton({ icon, label, onPress, tone = "light", size = 24, color, disabled = false,
  bleed = false, hint, testID, style }) {
  if (!label && typeof __DEV__ !== "undefined" && __DEV__) {
    console.warn(`IconButton: "${icon}" simgesi için label (accessibilityLabel) zorunlu`);
  }
  const fg = color || (tone === "ink" ? C.ink : "#fff");
  const pressBg = tone === "ink" ? C.line : C.turfLight;
  const m = bleed ? -(ICON_BTN - size) / 2 : 0;
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} testID={testID}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [{ width: ICON_BTN, height: ICON_BTN, borderRadius: ICON_BTN / 2, margin: m,
        alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1,
        backgroundColor: pressed && !disabled ? pressBg : "transparent" }, style]}>
      <Ionicons name={icon} size={size} color={fg} />
    </Pressable>
  );
}

export function BackBtn({ onPress, light = false }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      accessibilityRole="button" accessibilityLabel={t("Geri")}
      style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center",
        backgroundColor: light ? "rgba(255,255,255,0.16)" : C.chalk }}>
      <Ionicons name={Platform.OS === "android" ? "arrow-back" : "chevron-back"}
        size={20} color={light ? "#fff" : C.ink} />
    </TouchableOpacity>
  );
}

export function AvatarPicker({ name, uri, size = 76, onPress, light = false }) {
  return (
    <TouchableOpacity onPress={onPress} style={{ alignSelf: "center" }}>
      <Avatar name={name} uri={uri} size={size} />
      <View style={[st.camBadge, light && { backgroundColor: C.surface, borderColor: C.turf }]}>
        <Ionicons name="camera" size={13} color={light ? C.turfText : "#fff"} />
      </View>
    </TouchableOpacity>
  );
}

/* ---------- Yıldızlar ---------- */
export function Stars({ value, size = 13 }) {
  return (
    <View style={{ flexDirection: "row", gap: 1 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={i <= Math.round(value) ? "star" : "star-outline"}
          size={size}
          color={i <= Math.round(value) ? C.star : "#C9C4B8"}
        />
      ))}
    </View>
  );
}

/* Puan yorumu satırındaki "…" (Apple 1.2): yorumu şikayet et / yazanı engelle.
   Kendi yazdığın yorumda, kimliği dönmeyen (yalnız yıldız) satırda ya da işlev verilmemişse çizilmez. */
export function YorumMenu({ yorum, meId, onReport, onBlock }) {
  if (!yorum || !yorum.id || !yorum.fromId || yorum.fromId === meId || (!onReport && !onBlock)) return null;
  const ac = () => {
    const sec = [];
    if (onReport) sec.push({ text: "🚩 " + t("Yorumu şikayet et"), style: "destructive", onPress: () => onReport(yorum) });
    if (onBlock) sec.push({ text: "🚫 " + t("Yazanı engelle"), style: "destructive", onPress: () => onBlock(yorum) });
    sec.push({ text: t("Vazgeç"), style: "cancel" });
    Alert.alert(t("Yorum"), "", sec);
  };
  return (
    <TouchableOpacity testID="yorum-menu" accessibilityRole="button" accessibilityLabel={t("Diğer seçenekler")} onPress={ac}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ paddingHorizontal: 6, paddingVertical: 4, marginLeft: 2 }}>
      <Ionicons name="ellipsis-horizontal" size={16} color={C.faint} />
    </TouchableOpacity>
  );
}

/* ---------- İmza öğe: kadro dizilimi ----------
   koyu: mevcut ekip · yeşil: uygulamadan katılan · kesikli: eksik */
export function SquadDots({ capacity, needed, filled, size = 9 }) {
  const base = capacity - needed;
  const dots = [];
  for (let i = 0; i < capacity; i++) {
    let s;
    if (i < base) s = { backgroundColor: C.turf };
    else if (i < base + filled) s = { backgroundColor: C.pitch };
    else s = { borderWidth: 1.5, borderStyle: "dashed", borderColor: C.kit };
    dots.push(
      <View key={i} style={[{ width: size, height: size, borderRadius: size / 2 }, s]} />
    );
  }
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>{dots}</View>;
}

/* ---------- Eksik rozeti ---------- */
export function EksikBadge({ ev }) {
  const remaining = ev.needed - ev.filled;
  if (ev.kind === "rakip" && ev.status !== "iptal" && ev.status !== "tamamlandi")
    return (
      <View style={[st.badge, { backgroundColor: remaining > 0 ? C.kit : C.pitch }]}>
        <Text style={st.badgeText}>{remaining > 0 ? "🆚 Rakip arıyor" : ev.joined || ev.mine ? "Maç ayarlandı ✓" : "Rakip bulundu"}</Text>
      </View>
    );
  if (ev.status === "iptal")
    return (
      <View style={[st.badge, { backgroundColor: C.gray }]}>
        <Text style={st.badgeText}>{t("İptal edildi")}</Text>
      </View>
    );
  if (ev.status === "tamamlandi")
    return (
      <View style={[st.badge, { backgroundColor: C.turf }]}>
        <Text style={st.badgeText}>{t("Tamamlandı ✓")}</Text>
      </View>
    );
  if (ev.ended)
    return (
      <View style={[st.badge, { backgroundColor: C.kit }]}>
        <Text style={st.badgeText}>{t("Yoklama bekliyor")}</Text>
      </View>
    );
  if (ev.joined)
    return (
      <View style={[st.badge, { backgroundColor: C.pitch }]}>
        <Text style={st.badgeText}>{t("Kadrodasın ✓")}</Text>
      </View>
    );
  if (ev.status === "doldu" || remaining <= 0)
    return (
      <View style={[st.badge, { backgroundColor: C.turf }]}>
        <Text style={st.badgeText}>{t("Kadro tamam")}</Text>
      </View>
    );
  return (
    <View style={[st.badge, { backgroundColor: C.kit, flexDirection: "row", alignItems: "center", gap: 4 }]}>
      <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>{remaining}</Text>
      <Text style={st.badgeText}>{t("eksik")}</Text>
    </View>
  );
}

/* ---------- Filtre çipi ---------- */
// grid: ızgara hücresi (genişliği saran View belirler); disabled: soluk + üstü çizili, dokunulamaz
export function Chip({ active, label, onPress, grid = false, disabled = false, testID }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={{
        paddingHorizontal: 12, paddingVertical: grid ? 10 : 7, borderRadius: 999,
        borderWidth: 1, marginRight: grid ? 0 : 8,
        alignItems: grid ? "center" : undefined,
        backgroundColor: active ? C.turfText : C.surface,
        borderColor: active ? C.turf : C.line,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ fontSize: grid ? 14 : 13, fontWeight: grid ? "800" : "700", color: active ? (C.isDark ? C.turf : "#fff") : disabled ? C.faint : C.ink, textDecorationLine: disabled ? "line-through" : "none" }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/* ---------- Form alanı ---------- */
// error: eksik/hatalı alan — etiket C.danger
export function Field({ label, children, error = false }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={[st.fieldLabel, error && { color: C.danger }]}>{label}</Text>
      {children}
    </View>
  );
}

export function Input(props) {
  return (
    <TextInput
      placeholderTextColor={C.placeholder}
      {...props}
      style={[st.input, props.style]}
    />
  );
}

/* ---------- Türkçe küçük harf (İ→i, I→ı) ---------- */
export const trLower = (str) => String(str || "").replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();

/* ---------- Seçim satırı ("İl: Ankara ▾") ---------- */
export function PickerRow({ label, value, placeholder = "Seç", onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={st.pickerRow}>
      <Text style={{ fontSize: 12, fontWeight: "800", color: C.faint, width: 44 }}>{label}</Text>
      <Text style={{ flex: 1, fontSize: 14, fontWeight: "700", color: value ? C.ink : "#9AA79F" }}>
        {value || placeholder}
      </Text>
      <Ionicons name="chevron-down" size={16} color={C.faint} />
    </TouchableOpacity>
  );
}

/* ---------- Arama kutulu seçici (il / ilçe) ----------
   items: string[] ya da { label, sub }[] */
export function PickerSheet({ visible, title, items, value, onSelect, onClose, placeholder = "Ara…" }) {
  const [q, setQ] = useState("");
  const norm = (it) => (typeof it === "string" ? it : it.label);
  const list = items.filter((it) => trLower(norm(it)).includes(trLower(q)));
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={st.sheet}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <Text style={{ flex: 1, fontSize: 17, fontWeight: "900", color: C.ink }} numberOfLines={1}>{title}</Text>
            <IconButton icon="close" label={t("Kapat")} onPress={onClose} tone="ink" color={C.faint} size={22} bleed />
          </View>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={placeholder}
            placeholderTextColor={C.placeholder}
            autoCorrect={false}
            style={[st.input, { marginBottom: 8 }]}
          />
          <FlatList
            data={list}
            keyExtractor={(it) => norm(it)}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: 380 }}
            renderItem={({ item }) => {
              const label = norm(item);
              const active = label === value;
              return (
                <TouchableOpacity
                  onPress={() => { onSelect(label); setQ(""); }}
                  style={[st.pickerItem, active && { backgroundColor: C.pitchSoft }]}
                >
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: active ? "800" : "600", color: active ? C.turfText : C.ink }}>
                    {label}
                  </Text>
                  {typeof item !== "string" && item.sub ? (
                    <Text style={{ fontSize: 12, fontWeight: "700", color: C.pitch }}>{item.sub}</Text>
                  ) : null}
                  {active && <Ionicons name="checkmark" size={18} color={C.pitch} style={{ marginLeft: 8 }} />}
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={<Text style={{ textAlign: "center", color: C.faint, padding: 20 }}>{t("Sonuç yok")}</Text>}
          />
        </View>
      </View>
    </Modal>
  );
}

/* ---------- Bildirim (toast) ---------- */
// ton="hata": başarısız işlem (kırmızı zemin; açıkta dangerInk + beyaz, koyuda danger + koyu metin → ≥4.5:1)
export function Toast({ text, ton }) {
  if (!text) return null;
  const hataTon = ton === "hata";
  return (
    <View style={st.toastWrap} pointerEvents="none">
      <View style={[st.toast, hataTon && { backgroundColor: C.isDark ? C.danger : C.dangerInk }]}
        accessibilityLiveRegion="polite" accessibilityRole={hataTon ? "alert" : undefined}>
        <Text style={{ color: hataTon && C.isDark ? C.chalk : "#fff", fontWeight: "700", fontSize: 13 }}>{text}</Text>
      </View>
    </View>
  );
}

const mkSt = () => StyleSheet.create({
  badge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5 },
  badgeText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  fieldLabel: {
    fontSize: 11, fontWeight: "800", letterSpacing: 0.6,
    textTransform: "uppercase", color: C.faint, marginBottom: 5,
  },
  input: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.line,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 14, color: C.ink,
  },
  camBadge: {
    position: "absolute", right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13,
    backgroundColor: C.kit, borderWidth: 2, borderColor: "#fff",
    alignItems: "center", justifyContent: "center",
  },
  pickerRow: {
    flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface,
    borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11,
  },
  backdrop: { flex: 1, backgroundColor: "rgba(11,26,20,0.55)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 18, paddingBottom: 30, maxHeight: "80%",
  },
  pickerItem: {
    flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingHorizontal: 10,
    borderRadius: 10, borderBottomWidth: 1, borderBottomColor: C.line,
  },
  toastWrap: {
    position: "absolute", bottom: 96, left: 0, right: 0,
    alignItems: "center", zIndex: 50,
  },
  toast: {
    backgroundColor: C.ink, borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 9,
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 8, elevation: 6,
  },
});
let st = mkSt();
onThemeChange(() => { st = mkSt(); });
