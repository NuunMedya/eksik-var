// App Store gizlilik bildirimi (privacy manifest) ve şifreleme beyanı testi:
//   node test/gizlilik-bildirimi.mjs
// app.json → ios.privacyManifests, Expo prebuild'de ios/<Ad>/PrivacyInfo.xcprivacy olur;
// ios.config.usesNonExemptEncryption=false, Info.plist'e ITSAppUsesNonExemptEncryption=false
// yazar (her TestFlight yüklemesinde şifreleme sorusu sorulmaz).
// Bu test, node_modules'teki paketlerin kendi PrivacyInfo.xcprivacy dosyalarında beyan
// ettikleri her "required reason" API türü ve gerekçesinin uygulama bildiriminde de
// bulunduğunu denetler: yeni bir paket yeni bir API getirirse test kırılır ve bildirim
// güncellenir (ITMS-91053 uyarısı mağazadan önce yakalanır).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env, EXPO_NO_TELEMETRY: "1" };
const cfg = JSON.parse(execFileSync("npx", ["expo", "config", "--type", "introspect", "--json"], { cwd: kok, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }));
const pm = cfg.ios?.privacyManifests || {};
const infoPlist = cfg._internal?.modResults?.ios?.infoPlist || {};

let n = 0; const t = (ad, fn) => { fn(); n++; console.log("✓", ad); };

t("şifreleme beyanı: Info.plist'te ITSAppUsesNonExemptEncryption=false", () => {
  assert.equal(cfg.ios?.config?.usesNonExemptEncryption, false);
  assert.equal(infoPlist.ITSAppUsesNonExemptEncryption, false);
});

t("izleme yok: NSPrivacyTracking=false, izleme alanı yok, hiçbir veri türü izleme amaçlı değil", () => {
  assert.equal(pm.NSPrivacyTracking, false);
  assert.deepEqual(pm.NSPrivacyTrackingDomains || [], []);
  for (const d of pm.NSPrivacyCollectedDataTypes || []) assert.equal(d.NSPrivacyCollectedDataTypeTracking, false, d.NSPrivacyCollectedDataType);
});

// Paketlerin kendi bildirimleri (örnek uygulamalar ve Google Maps SDK paketi hariç)
function bul(dizin, sonuc = []) {
  let girdiler; try { girdiler = fs.readdirSync(dizin, { withFileTypes: true }); } catch { return sonuc; }
  for (const g of girdiler) {
    const p = path.join(dizin, g.name);
    if (g.isDirectory()) { if (!/^(example|examples|\.bin|android|GoogleMapsPrivacy\.bundle)$/.test(g.name)) bul(p, sonuc); }
    else if (g.name === "PrivacyInfo.xcprivacy") sonuc.push(p);
  }
  return sonuc;
}
// Basit plist okuyucu: yalnız NSPrivacyAccessedAPIType + gerekçe dizileri gerekiyor
function apiTurleri(xml) {
  const out = [];
  const re = /<key>NSPrivacyAccessedAPIType<\/key>\s*<string>([^<]+)<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([\s\S]*?)<\/array>/g;
  let m; while ((m = re.exec(xml))) out.push({ tur: m[1].trim(), gerekce: [...m[2].matchAll(/<string>([^<]+)<\/string>/g)].map((x) => x[1].trim()) });
  return out;
}
const dosyalar = bul(path.join(kok, "node_modules"));

t("paketlerin bildirimleri bulundu (react-native, expo-constants, async-storage …)", () => {
  assert.ok(dosyalar.length >= 5, `yalnız ${dosyalar.length} PrivacyInfo bulundu — önce npm ci`);
  assert.ok(dosyalar.some((f) => f.includes(`${path.sep}react-native${path.sep}`)));
});

t("paketlerin beyan ettiği her required-reason API türü ve gerekçesi uygulama bildiriminde var", () => {
  const bizim = new Map((pm.NSPrivacyAccessedAPITypes || []).map((a) => [a.NSPrivacyAccessedAPIType, new Set(a.NSPrivacyAccessedAPITypeReasons)]));
  const eksik = [];
  for (const f of dosyalar) for (const { tur, gerekce } of apiTurleri(fs.readFileSync(f, "utf8"))) {
    for (const g of gerekce) if (!bizim.get(tur)?.has(g)) eksik.push(`${tur} ${g} (${path.relative(kok, f)})`);
  }
  assert.deepEqual(eksik, [], "app.json → ios.privacyManifests.NSPrivacyAccessedAPITypes'a ekle:\n" + eksik.join("\n"));
});

t("gerekçe kodları biçimsel olarak geçerli, aynı API türü bir kez", () => {
  const turler = (pm.NSPrivacyAccessedAPITypes || []).map((a) => a.NSPrivacyAccessedAPIType);
  assert.equal(new Set(turler).size, turler.length);
  for (const a of pm.NSPrivacyAccessedAPITypes || []) {
    assert.match(a.NSPrivacyAccessedAPIType, /^NSPrivacyAccessedAPICategory[A-Za-z]+$/);
    for (const g of a.NSPrivacyAccessedAPITypeReasons) assert.match(g, /^[0-9A-F]{4}\.[0-9]$/, g);
  }
});

// Toplanan veriler: KVKK aydınlatma metni + kod (AuthScreen telefon/e-posta, avatar foto,
// sohbette mesaj, ses kaydı ve konum paylaşımı, hesaba bağlı Expo push belirteci,
// izleme.js → Sentry/PostHog kullanıcı uuid'iyle)
const BEKLENEN = {
  Name: ["AppFunctionality"], EmailAddress: ["AppFunctionality"], PhoneNumber: ["AppFunctionality"],
  UserID: ["AppFunctionality", "Analytics"], PhotosorVideos: ["AppFunctionality"], AudioData: ["AppFunctionality"],
  PreciseLocation: ["AppFunctionality"], EmailsOrTextMessages: ["AppFunctionality"], OtherUserContent: ["AppFunctionality"], ProductInteraction: ["Analytics"],
  CrashData: ["AppFunctionality"], PerformanceData: ["AppFunctionality"], DeviceID: ["AppFunctionality"],
};
t("toplanan veri türleri uygulamanın gerçek kullanımıyla birebir (izleme/reklam amacı yok)", () => {
  const P = "NSPrivacyCollectedDataType";
  const var_ = Object.fromEntries((pm.NSPrivacyCollectedDataTypes || []).map((d) => [d[P].replace(P, ""), d[`${P}Purposes`].map((x) => x.replace(`${P}Purpose`, ""))]));
  assert.deepEqual(Object.keys(var_).sort(), Object.keys(BEKLENEN).sort());
  for (const [k, v] of Object.entries(BEKLENEN)) assert.deepEqual(var_[k].sort(), [...v].sort(), k);
  for (const d of pm.NSPrivacyCollectedDataTypes) {
    assert.equal(d[`${P}Linked`], true, d[P]);
    assert.ok(!d[`${P}Purposes`].some((x) => /ThirdPartyAdvertising|DeveloperAdvertising/.test(x)), d[P]);
  }
});

t("mevcut iOS izin metinleri ve kimlikler korunuyor", () => {
  for (const k of ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSMicrophoneUsageDescription", "NSLocationWhenInUseUsageDescription"]) assert.ok(infoPlist[k], k);
  assert.equal(cfg.ios.bundleIdentifier, "com.nuunmedya.eksikvar");
});

console.log(`\n${n} test geçti`);
