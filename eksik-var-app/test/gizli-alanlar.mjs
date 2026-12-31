// Gizli alanlar istemci testleri: node test/gizli-alanlar.mjs (bağımlılık yok)
// me_hesap() varsa onu kullanır; eski sunucuda (RPC yok) kendi satırına düşer; başka hata olursa null → ayarlar kilitli.
import assert from "node:assert/strict";
import { hesapOzelOku, hesapBirlestir, OZEL_COLS } from "../src/live/hesapOzel.js";

let n = 0; const t = async (ad, fn) => { await fn(); n++; console.log("✓", ad); };
// Sahte supabase istemcisi: çağrıları kaydeder
const sahte = ({ rpc, satir }) => {
  const log = [];
  return {
    log,
    rpc: async (ad) => { log.push(["rpc", ad]); return typeof rpc === "function" ? rpc() : rpc; },
    from: (tablo) => ({ select: (k) => ({ eq: (a, b) => ({ maybeSingle: async () => { log.push(["select", tablo, k, a, b]); return satir; } }) }) }),
  };
};
const OZEL = { status_reason: "Kural ihlali", suspended_until: "2027-01-07T10:00:00+00:00", quiet_enabled: true, quiet_start: "23:00:00", quiet_end: "07:00:00",
  notif_basvuru: false, notif_mesaj: true, notif_hatirlatma: true, notif_yakin: false };

await t("me_hesap varsa yalnız RPC; doğrudan sütun okunmaz", async () => {
  const c = sahte({ rpc: { data: OZEL, error: null } });
  assert.deepEqual(await hesapOzelOku(c, "u1"), OZEL);
  assert.deepEqual(c.log, [["rpc", "me_hesap"]]);
});
await t("eski sunucu (PGRST202): kendi satırından OZEL_COLS okunur", async () => {
  const c = sahte({ rpc: { data: null, error: { code: "PGRST202", message: "Could not find the function public.me_hesap" } }, satir: { data: OZEL, error: null } });
  assert.deepEqual(await hesapOzelOku(c, "u1"), OZEL);
  assert.deepEqual(c.log[1], ["select", "users", OZEL_COLS, "id", "u1"]);
});
await t("RPC hatası (ağ/500) → null, doğrudan okuma denenmez", async () => {
  const c = sahte({ rpc: { data: null, error: { code: "500", message: "upstream" } } });
  assert.equal(await hesapOzelOku(c, "u1"), null);
  assert.equal(c.log.length, 1);
});
await t("yedek yol da 42501 verirse (göç kısmen kurulu) → null", async () => {
  const c = sahte({ rpc: { data: null, error: { code: "PGRST202" } }, satir: { data: null, error: { code: "42501" } } });
  assert.equal(await hesapOzelOku(c, "u1"), null);
});
await t("istisna fırlarsa → null (profil yüklemesi kırılmaz)", async () => {
  const c = sahte({ rpc: () => { throw new Error("Network request failed"); } });
  assert.equal(await hesapOzelOku(c, "u1"), null);
});
await t("hesapBirlestir: gizli alanlar profile eklenir; null ise yüklenemedi bayrağı", async () => {
  const b = hesapBirlestir({ id: "u1", status: "askida" }, OZEL);
  assert.equal(b.satir.status_reason, "Kural ihlali"); assert.equal(b.satir.status, "askida"); assert.equal(b.yuklenemedi, false);
  const h = hesapBirlestir({ id: "u1" }, null);
  assert.equal(h.yuklenemedi, true); assert.equal(h.satir.quiet_enabled, undefined);
});
console.log(`\n${n} gizli alan istemci testi geçti`);
