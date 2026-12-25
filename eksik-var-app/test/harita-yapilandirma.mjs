// Android Google Maps anahtarı yapılandırma testi: node test/harita-yapilandirma.mjs
// app.config.js, GOOGLE_MAPS_ANDROID_API_KEY ortam değişkenini react-native-maps
// eklentisine (androidGoogleMapsApiKey) vermeli; Expo bunu AndroidManifest'e
// com.google.android.geo.API_KEY meta-data'sı olarak yazar. Anahtar yoksa
// meta-data olmamalı ve uygulama extra.haritaAndroid=false ile liste yedeğine düşmeli.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SAHTE = "TEST_ANAHTAR_harita_123";

function incele(anahtar) {
  const env = { ...process.env, EXPO_NO_TELEMETRY: "1" };
  delete env.GOOGLE_MAPS_ANDROID_API_KEY;
  if (anahtar) env.GOOGLE_MAPS_ANDROID_API_KEY = anahtar;
  const out = execFileSync("npx", ["expo", "config", "--type", "introspect", "--json"], { cwd: kok, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  const cfg = JSON.parse(out);
  const app = cfg._internal?.modResults?.android?.manifest?.manifest?.application?.[0] || {};
  const meta = (app["meta-data"] || []).find((m) => m.$?.["android:name"] === "com.google.android.geo.API_KEY");
  return { cfg, meta: meta ? meta.$["android:value"] : null };
}

let n = 0; const t = (ad, fn) => { fn(); n++; console.log("✓", ad); };

const ile = incele(SAHTE);
t("anahtar verilince AndroidManifest'te com.google.android.geo.API_KEY var", () => {
  assert.equal(ile.meta, SAHTE);
  assert.equal(ile.cfg.extra?.haritaAndroid, true);
  const p = ile.cfg.plugins.find((x) => (Array.isArray(x) ? x[0] : x) === "react-native-maps");
  assert.ok(Array.isArray(p) && p[1].androidGoogleMapsApiKey === SAHTE, "react-native-maps eklentisi anahtarla eklenmeli");
});
t("app.json'daki diğer eklentiler ve kimlikler korunuyor", () => {
  assert.equal(ile.cfg.android.package, "com.nuunmedya.eksikvar");
  assert.equal(ile.cfg.ios.bundleIdentifier, "com.nuunmedya.eksikvar");
  for (const ad of ["expo-audio", "@sentry/react-native", "expo-video"]) assert.ok(ile.cfg.plugins.some((x) => (Array.isArray(x) ? x[0] : x) === ad), ad);
  assert.equal(ile.cfg.plugins.filter((x) => (Array.isArray(x) ? x[0] : x) === "react-native-maps").length, 1);
});
t("anahtar yoksa meta-data yok, uygulama liste yedeğine düşer (extra.haritaAndroid=false)", () => {
  const siz = incele(null);
  assert.equal(siz.meta, null);
  assert.equal(siz.cfg.extra?.haritaAndroid, false);
  assert.ok(!JSON.stringify(siz.cfg).includes(SAHTE));
});
t("anahtar depoya yazılmamış (app.json'da AIza… yok)", () => {
  const ham = JSON.stringify(incele(null).cfg);
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(ham));
});
// haritaDurumu: react-native ve expo-constants içe aktarımları geçici kopyada saplanır
const tmp = path.join(kok, "test", "_harita.mjs");
fs.writeFileSync(tmp, fs.readFileSync(path.join(kok, "src/harita.js"), "utf8")
  .replace('import { Platform } from "react-native";', 'const Platform = { OS: "ios" };')
  .replace('import Constants from "expo-constants";', "const Constants = {};"));
const h = await import(tmp); fs.unlinkSync(tmp);
t("haritaDurumu: iOS ve Expo Go her zaman, Android derlemesi yalnız anahtarla", () => {
  assert.equal(h.haritaDurumu({ os: "ios", sahiplik: null, extra: {} }), true);
  assert.equal(h.haritaDurumu({ os: "web", sahiplik: null, extra: undefined }), true);
  assert.equal(h.haritaDurumu({ os: "android", sahiplik: "expo", extra: {} }), true);
  assert.equal(h.haritaDurumu({ os: "android", sahiplik: null, extra: { haritaAndroid: true } }), true);
  assert.equal(h.haritaDurumu({ os: "android", sahiplik: null, extra: { haritaAndroid: false } }), false);
  assert.equal(h.haritaDurumu({ os: "android", sahiplik: null, extra: undefined }), false);
});
console.log(`\n${n} harita yapılandırma testi geçti`);
