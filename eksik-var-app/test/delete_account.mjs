// delete-account işleyici testleri (sahte auth + sahte depolama): node test/delete_account.mjs
import assert from "node:assert/strict";
import { hesapSil, dosyalar, KOVALAR } from "../../supabase/functions/delete-account/handler.js";

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log("✓", name); };
const ALI = "11111111-2222-4333-8444-555555555555";
const BERK = "99999999-2222-4333-8444-555555555555";
const JWT = "Bearer ali.jwt";

// Sahte dünya: kovalarda Ali'nin ve Berk'in dosyaları; Ali'nin posts klasöründe alt klasör ve 1000'den fazla dosya
function dunya({ rpcHata = false, silHata = false, authHata = false } = {}) {
  const kovalar = { avatars: new Set([`${ALI}/avatar-1.jpg`, `${BERK}/avatar-2.jpg`]), posts: new Set(), chat: new Set([`${ALI}/ses/1.m4a`, `${ALI}/dekont.jpg`, `${BERK}/x.jpg`]) };
  for (let i = 0; i < 1203; i++) kovalar.posts.add(`${ALI}/${i}.jpg`);
  kovalar.posts.add(`${ALI}/video/klip.mp4`); kovalar.posts.add(`${BERK}/b.jpg`);
  const auth = new Set([ALI, BERK]); const log = [];
  const d = {
    kullanici: async (h) => (h === JWT && auth.has(ALI) ? ALI : null),
    hesabiKapat: async (h) => { log.push(["rpc", h]); if (rpcHata) throw new Error("rpc"); },
    listele: async (kova, onek, { limit, offset }) => {
      const alt = new Map();
      for (const yol of kovalar[kova]) {
        if (!yol.startsWith(onek + "/")) continue;
        const kalan = yol.slice(onek.length + 1); const [bas, ...geri] = kalan.split("/");
        alt.set(bas, geri.length ? { name: bas, id: null } : { name: bas, id: "id-" + bas });
      }
      return [...alt.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(offset, offset + limit);
    },
    sil: async (kova, yollar) => { if (silHata) throw new Error("sil"); assert.ok(yollar.length <= 100); log.push(["sil", kova, yollar.length]); yollar.forEach((y) => kovalar[kova].delete(y)); },
    authSil: async (uid) => { if (authHata) throw new Error("auth"); log.push(["auth", uid]); auth.delete(uid); },
  };
  return { d, kovalar, auth, log };
}
const POST = (authHeader = JWT) => ({ method: "POST", authHeader });

await t("oturum yoksa ya da JWT geçersizse 401, hiçbir şey silinmez", async () => {
  const { d, log } = dunya();
  assert.equal((await hesapSil(POST(null), d)).status, 401);
  assert.equal((await hesapSil(POST("Bearer sahte"), d)).status, 401);
  assert.equal((await hesapSil(POST("ali.jwt"), d)).status, 401);
  assert.equal(log.length, 0);
});
await t("yalnız POST (OPTIONS 204, GET 405)", async () => {
  const { d, log } = dunya();
  assert.equal((await hesapSil({ method: "OPTIONS" }, d)).status, 204);
  assert.equal((await hesapSil({ method: "GET", authHeader: JWT }, d)).status, 405);
  assert.equal(log.length, 0);
});
await t("başarılı silme: RPC (kullanıcının JWT'si) → üç kova → auth, bu sırayla", async () => {
  const { d, kovalar, auth, log } = dunya();
  const r = await hesapSil(POST(), d);
  assert.equal(r.status, 200);
  const body = JSON.parse(r.body); assert.equal(body.ok, true); assert.equal(body.dosya, 1 + 1204 + 2);
  assert.deepEqual(log[0], ["rpc", JWT]);
  assert.deepEqual(log.at(-1), ["auth", ALI]);
  for (const k of KOVALAR) for (const y of kovalar[k]) assert.ok(!y.startsWith(ALI), `${k}/${y} kaldı`);
  assert.ok(kovalar.avatars.has(`${BERK}/avatar-2.jpg`) && kovalar.posts.has(`${BERK}/b.jpg`) && kovalar.chat.has(`${BERK}/x.jpg`));
  assert.ok(!auth.has(ALI) && auth.has(BERK));
});
await t("alt klasör ve 1000'den fazla dosya sayfalanarak listelenir", async () => {
  const { d } = dunya();
  const yollar = await dosyalar(d, "posts", ALI);
  assert.equal(yollar.length, 1204); assert.ok(yollar.includes(`${ALI}/video/klip.mp4`));
});
await t("RPC hata verirse dosya ve auth silinmez (500)", async () => {
  const { d, log, auth } = dunya({ rpcHata: true });
  const r = await hesapSil(POST(), d);
  assert.equal(r.status, 500); assert.equal(JSON.parse(r.body).hata, "kapatilamadi");
  assert.ok(!log.some((l) => l[0] !== "rpc")); assert.ok(auth.has(ALI));
});
await t("dosya silinemezse auth kaydı kalır (tekrar denenebilir)", async () => {
  const { d, auth } = dunya({ silHata: true });
  const r = await hesapSil(POST(), d);
  assert.equal(r.status, 500); assert.equal(JSON.parse(r.body).hata, "dosyalar_silinemedi"); assert.ok(auth.has(ALI));
});
await t("auth silinemezse 500 ve ok:false (uygulama 'Silinemedi' gösterir)", async () => {
  const { d } = dunya({ authHata: true });
  const r = await hesapSil(POST(), d);
  assert.equal(r.status, 500); assert.equal(JSON.parse(r.body).ok, false);
});
await t("uid istekten alınmaz: gövdede başka uid olsa da yalnız JWT sahibinin dosyaları gider", async () => {
  const { d, kovalar } = dunya();
  await hesapSil({ method: "POST", authHeader: JWT, body: { uid: BERK } }, d);
  assert.ok(kovalar.posts.has(`${BERK}/b.jpg`));
});
console.log(`\n${n} delete-account testi geçti`);
