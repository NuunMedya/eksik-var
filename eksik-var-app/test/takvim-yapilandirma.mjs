// iOS takvim izni ve Sentry derleme yapılandırması testi: node test/takvim-yapilandirma.mjs
// iOS, amaç metni olmayan takvim izni isteğinde uygulamayı kapatır (TCC). ios/ klasörü yok (CNG),
// Info.plist yalnız app.json + eklentilerden üretilir; bu test `expo config --type introspect` ile
// üretilecek Info.plist'i ve AndroidManifest izinlerini denetler.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
function incele(ekEnv = {}) {
  const env = { ...process.env, EXPO_NO_TELEMETRY: "1" };
  for (const k of ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"]) delete env[k];
  Object.assign(env, ekEnv);
  const out = execFileSync("npx", ["expo", "config", "--type", "introspect", "--json"], { cwd: kok, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(out);
}
let n = 0; const t = (ad, fn) => { fn(); n++; console.log("✓", ad); };

const cfg = incele();
const plist = cfg.ios?.infoPlist || {};
t("Info.plist: NSCalendarsUsageDescription ve NSCalendarsFullAccessUsageDescription Türkçe ve amaçlı", () => {
  for (const k of ["NSCalendarsUsageDescription", "NSCalendarsFullAccessUsageDescription"]) {
    assert.ok(typeof plist[k] === "string" && plist[k].length > 20, k + " yok");
    assert.ok(!plist[k].startsWith("Allow "), k + " varsayılan İngilizce metin kalmış");
    assert.match(plist[k], /takvim/i);
  }
});
t("Info.plist: eklentinin eklediği Anımsatıcılar anahtarları da varsayılan İngilizce değil", () => {
  for (const k of ["NSRemindersUsageDescription", "NSRemindersFullAccessUsageDescription"]) assert.ok(plist[k] && !plist[k].startsWith("Allow "), k);
});
t("AndroidManifest: READ_CALENDAR + WRITE_CALENDAR", () => {
  const izin = (cfg._internal?.modResults?.android?.manifest?.manifest?.["uses-permission"] || []).map((x) => x.$["android:name"]);
  for (const p of ["android.permission.READ_CALENDAR", "android.permission.WRITE_CALENDAR"]) assert.ok(izin.includes(p), p);
});
t("calendar.js legacy API ile tam erişim istiyor (write-only yalnız 'next' API'de; plist ile uyumlu)", () => {
  const kod = fs.readFileSync(path.join(kok, "src/calendar.js"), "utf8");
  assert.match(kod, /from "expo-calendar\/legacy"/);
  assert.match(kod, /requestCalendarPermissionsAsync\(\)/);
});
const sentry = (c) => c.plugins.find((p) => (Array.isArray(p) ? p[0] : p) === "@sentry/react-native");
t("Sentry: token yoksa kaynak haritası yüklemesi kapalı (derleme kırılmaz)", () => {
  const s = sentry(cfg); assert.ok(Array.isArray(s)); assert.equal(s[1].disableAutoUpload, true);
  assert.equal(s[1].organization, undefined);
});
t("Sentry: token + kurum/proje ortamdan gelince yükleme açık, token eklenti seçeneğine yazılmıyor", () => {
  const c = incele({ SENTRY_AUTH_TOKEN: "sntrys_TEST_gizli_123", SENTRY_ORG: "nuunmedya", SENTRY_PROJECT: "eksik-var" });
  const s = sentry(c);
  assert.equal(s[1].disableAutoUpload, false); assert.equal(s[1].organization, "nuunmedya"); assert.equal(s[1].project, "eksik-var");
  assert.ok(!JSON.stringify(c).includes("sntrys_TEST_gizli_123"), "token yapılandırmaya sızdı");
});
t("Sentry DSN depoda yok; EXPO_PUBLIC_SENTRY_DSN'den okunuyor", () => {
  const kod = fs.readFileSync(path.join(kok, "src/config.js"), "utf8");
  assert.match(kod, /process\.env\.EXPO_PUBLIC_SENTRY_DSN/);
  assert.ok(!/https:\/\/[0-9a-f]{16,}@[^"]*sentry/.test(kod));
});
console.log(`\n${n} takvim/sentry yapılandırma testi geçti`);
