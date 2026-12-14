import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { t } from "../i18n";
import { C } from "../theme";

/* Tek seçimli mevki çipleri. Alert.alert Android'de en fazla 3 düğme gösterdiği için
   mevki seçimi bu satırla yapılır; iOS ve Android aynı.
   options: guestPositionOptions(ev) çıktısı → [{ id, label, icon, missing, full }]
   value: seçili mevki id'si ya da null (Farketmez). disabled: kadro tamamken tüm çipler pasif. */
export default function PositionChips({ options = [], value = null, onChange = () => {}, disabled = false, testIDPrefix = "guest-pos" }) {
  if (!options.length) return null;
  const items = [{ id: null, label: "Farketmez", icon: "", missing: 0, full: false }, ...options];
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map((o) => {
        const sel = value === o.id;
        const soluk = !sel && (o.full || disabled);
        const ad = t(o.label);
        return (
          <TouchableOpacity key={o.id || "farketmez"} testID={testIDPrefix + "-" + (o.id || "farketmez")}
            disabled={disabled} onPress={() => onChange(o.id)} activeOpacity={0.8}
            accessibilityRole="radio" accessibilityState={{ selected: sel, checked: sel, disabled }}
            accessibilityLabel={ad + (o.missing > 0 && !disabled ? ", " + t("{p0} eksik", { p0: o.missing }) : o.full ? ", " + t("tamam") : "")}
            style={{
              minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: 999,
              backgroundColor: sel ? C.pitch : C.surface, borderWidth: 1, borderColor: sel ? C.pitch : C.line,
              opacity: soluk ? 0.45 : 1,
            }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: sel ? C.pitchDark : C.ink }}>
              {o.icon ? o.icon + " " : ""}{ad}
            </Text>
            {o.missing > 0 && !disabled && (
              <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: C.star, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 11.5, fontWeight: "900", color: "#111A26" }}>{o.missing}</Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
