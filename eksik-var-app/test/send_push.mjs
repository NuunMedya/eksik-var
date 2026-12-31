// send-push işleyici testleri (sahte veritabanı + sahte Expo ucu): node test/send_push.mjs
import assert from "node:assert/strict";
import { handlePush, esit } from "../../supabase/functions/send-push/handler.js";

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log("✓", name); };
const SIR = "x".repeat(40);
const TOK_B = "ExponentPushToken[bCihazi]";

// Sahte dünya: A çıkış yaptı, aynı telefonda B'nin belirteci; A'ya ait gerçek bir bildirim
function dunya() {
  const giden = [];
  const db = {
    notifications: { 7: { id: 7, user_id: "A", type: "odeme", title: "Ödeme onaylandı", body: "350₺ · Salı maçı", data: { event: "e1" }, is_read: false, created_at: "t1" } },
    tokens: { A: null, B: TOK_B },
  };
  const d = {
    getNotification: async (id) => db.notifications[id] ?? null,
    pushAllowed: async () => true,
    getToken: async (u) => db.tokens[u] ?? null,
    clearToken: async (u) => { db.tokens[u] = null; },
    sendExpo: async (m) => { giden.push(m); return { data: { status: "ok" } }; },
  };
  return { db, d, giden };
}
const ins = (record) => ({ type: "INSERT", record });

await t("WEBHOOK_SECRET yoksa 500 (fail-closed), push yok", async () => {
  const { d, giden } = dunya();
  const r = await handlePush({ secret: undefined, header: null, payload: ins({ id: 7 }) }, d);
  assert.equal(r.status, 500); assert.equal(giden.length, 0);
  const r2 = await handlePush({ secret: "", header: "", payload: ins({ id: 7 }) }, d);
  assert.equal(r2.status, 500); assert.equal(giden.length, 0);
});
await t("yanlış / eksik başlık → 401", async () => {
  const { d, giden } = dunya();
  assert.equal((await handlePush({ secret: SIR, header: null, payload: ins({ id: 7 }) }, d)).status, 401);
  assert.equal((await handlePush({ secret: SIR, header: SIR + "y", payload: ins({ id: 7 }) }, d)).status, 401);
  assert.equal(giden.length, 0);
});
await t("sahte record (tabloda yok) push üretmez", async () => {
  const { d, giden } = dunya();
  const r = await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 999, user_id: "B", type: "mesaj", title: "Eksik Var: hesabın kapanıyor", body: "tıkla" }) }, d);
  assert.equal(r.status, 404); assert.equal(giden.length, 0);
});
await t("başlık/gövde istekten değil tablodan alınır", async () => {
  const { d, giden, db } = dunya();
  db.tokens.A = "ExponentPushToken[aCihazi]";
  await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 7, user_id: "B", title: "SAHTE", body: "SAHTE" }) }, d);
  assert.equal(giden.length, 1);
  assert.equal(giden[0].to, "ExponentPushToken[aCihazi]");
  assert.equal(giden[0].title, "Ödeme onaylandı"); assert.equal(giden[0].body, "350₺ · Salı maçı");
  assert.deepEqual(giden[0].data, { event: "e1", type: "odeme", notification_id: 7 });
});
await t("A çıkış → B giriş → A'ya bildirim: B'nin cihazına push gitmez", async () => {
  const { d, giden } = dunya();
  const r = await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 7 }) }, d);
  assert.equal(r.body, "belirteç yok"); assert.equal(giden.length, 0);
});
await t("UPDATE: yalnız okunmamış mesaj ve zaman değiştiyse", async () => {
  const { d, giden, db } = dunya();
  db.tokens.A = "ExponentPushToken[aCihazi]";
  db.notifications[8] = { id: 8, user_id: "A", type: "mesaj", title: "Mesaj", body: "selam", is_read: false, created_at: "t2" };
  assert.equal((await handlePush({ secret: SIR, header: SIR, payload: { type: "UPDATE", record: { id: 8 }, old_record: { created_at: "t2" } } }, d)).body, "atlandı");
  assert.equal((await handlePush({ secret: SIR, header: SIR, payload: { type: "UPDATE", record: { id: 7 }, old_record: { created_at: "t0" } } }, d)).body, "atlandı");
  await handlePush({ secret: SIR, header: SIR, payload: { type: "UPDATE", record: { id: 8 }, old_record: { created_at: "t1" } } }, d);
  assert.equal(giden.length, 1);
});
await t("tercih kapalı → push yok; DeviceNotRegistered → belirteç silinir", async () => {
  const { d, giden, db } = dunya();
  db.tokens.A = "ExponentPushToken[aCihazi]";
  const kapali = { ...d, pushAllowed: async () => false };
  assert.equal((await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 7 }) }, kapali)).body, "tercih kapalı / sessiz saat");
  assert.equal(giden.length, 0);
  const olu = { ...d, sendExpo: async () => ({ data: { status: "error", details: { error: "DeviceNotRegistered" } } }) };
  await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 7 }) }, olu);
  assert.equal(db.tokens.A, null);
});
await t("mac_gunu kategorisi categoryId olarak gider; bilinmeyen kategori gitmez", async () => {
  const { d, giden, db } = dunya();
  db.tokens.A = "ExponentPushToken[aCihazi]";
  db.notifications[8] = { id: 8, user_id: "A", type: "hatirlatma", title: "Maç 2 saat sonra", body: "x", data: { eventId: "e1", kategori: "mac_gunu" }, is_read: false, created_at: "t2" };
  db.notifications[9] = { id: 9, user_id: "A", type: "hatirlatma", title: "Maç", body: "x", data: { kategori: "uydurma" }, is_read: false, created_at: "t3" };
  await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 8 }) }, d);
  await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 9 }) }, d);
  assert.equal(giden[0].categoryId, "mac_gunu");
  assert.equal(giden[1].categoryId, undefined);
  await handlePush({ secret: SIR, header: SIR, payload: ins({ id: 7 }) }, d);
  assert.equal(giden[2].categoryId, undefined);
});
await t("esit: sabit süreli karşılaştırma", async () => {
  assert.equal(esit("abc", "abc"), true); assert.equal(esit("abc", "abd"), false);
  assert.equal(esit("abc", "abcd"), false); assert.equal(esit(undefined, "a"), false);
});
console.log(`\n━━━ ${n} send-push testi geçti ━━━`);
