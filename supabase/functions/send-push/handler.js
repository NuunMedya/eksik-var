// Eksik Var — send-push işleyicisi (saf mantık; Deno/Supabase bağımlılığı yok → node ile test edilir).
// Güvenlik:
//   · WEBHOOK_SECRET tanımlı değilse istek REDDEDİLİR (fail-closed). Fonksiyon --no-verify-jwt ile kurulu;
//     anahtarsız açık kalırsa herkes 'Eksik Var' adıyla istediği kişiye bildirim yollayabilirdi.
//   · Başlık/gövde/veri istek gövdesinden ALINMAZ; record.id ile notifications tablosundan yeniden okunur.
//     Tabloda olmayan (sahte) kayıt push üretmez.

/** Sabit sürede karşılaştırma (anahtarı zamanlama ile tahmin etmeyi zorlaştırır) */
export function esit(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  let fark = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) fark |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return fark === 0;
}

const yanit = (body, status = 200) => ({ status, body });

/** Uygulamada setNotificationCategoryAsync ile kayıtlı kategoriler ("Geliyorum / Gelemiyorum" düğmeleri) */
export const KATEGORILER = ["mac_gunu"];

/**
 * @param {{ secret?: string, header?: string|null, payload: any }} istek
 * @param {{
 *   getNotification: (id: any) => Promise<any|null>,
 *   pushAllowed: (userId: string, type: string) => Promise<boolean|null>,
 *   getToken: (userId: string) => Promise<string|null>,
 *   clearToken: (userId: string) => Promise<void>,
 *   sendExpo: (msg: object) => Promise<any>,
 * }} d
 */
export async function handlePush({ secret, header, payload }, d) {
  if (!secret) return yanit("WEBHOOK_SECRET tanımlı değil", 500);
  if (!esit(header ?? "", secret)) return yanit("yetkisiz", 401);

  const rec = payload?.record;
  if (!rec || rec.id == null) return yanit("kayıt yok", 400);
  if (payload.type !== "INSERT" && payload.type !== "UPDATE") return yanit("atlandı");

  // İçerik her zaman veritabanındaki kayıttan
  const n = await d.getNotification(rec.id);
  if (!n) return yanit("bildirim yok", 404);

  // Mesaj bildirimleri aynı satırda güncellenir; güncellemede de push gitsin (okunmamışsa ve zaman değiştiyse)
  if (payload.type === "UPDATE") {
    if (n.type !== "mesaj" || n.is_read || payload.old_record?.created_at === n.created_at) return yanit("atlandı");
  }

  // Kullanıcının bildirim tercihleri + sessiz saatler (public.push_izinli, eksik-alarmi.sql)
  const izin = await d.pushAllowed(n.user_id, n.type);
  if (izin === false) return yanit("tercih kapalı / sessiz saat");
  const token = await d.getToken(n.user_id);
  if (!token) return yanit("belirteç yok");

  const msg = {
    to: token, title: n.title, body: n.body ?? "", sound: "default", channelId: "default",
    data: { ...(n.data || {}), type: n.type, notification_id: n.id },
  };
  // Bildirim düğmeleri: uygulamanın kaydettiği kategori (src/push.js) — yalnız bilinen kategoriler
  const kat = n.data && n.data.kategori;
  if (typeof kat === "string" && KATEGORILER.includes(kat)) msg.categoryId = kat;
  const out = await d.sendExpo(msg);
  const err = out?.data?.details?.error ?? out?.data?.[0]?.details?.error;
  if (err === "DeviceNotRegistered") await d.clearToken(n.user_id);
  return yanit(JSON.stringify(out ?? {}));
}
