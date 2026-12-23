// Eksik Var — push iletimi. notifications tablosuna bağlı Database Webhook (INSERT + UPDATE) bu fonksiyonu çağırır;
// fonksiyon kaydı tablodan yeniden okuyup kullanıcının Expo push belirtecine iletir. Mantık: handler.js
// Kurulum (sıra önemli — önce sır, sonra fonksiyon, sonra webhook başlığı):
//   1) supabase secrets set WEBHOOK_SECRET=<rastgele, en az 32 karakter>
//   2) supabase functions deploy send-push --no-verify-jwt
//   3) Panel → Database → Webhooks → send-push → HTTP Headers: x-webhook-secret: <aynı değer>
// WEBHOOK_SECRET yoksa fonksiyon her isteği 500 ile reddeder (fail-closed). Ayrıntı: eksik-var-app/supabase/GUVENLIK.md
import { createClient } from "npm:@supabase/supabase-js@2";
import { handlePush } from "./handler.js";

Deno.serve(async (req) => {
  const secret = Deno.env.get("WEBHOOK_SECRET");
  let payload: unknown = null;
  if (secret) payload = await req.json().catch(() => null);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const r = await handlePush({ secret, header: req.headers.get("x-webhook-secret"), payload }, {
    getNotification: async (id) => {
      const { data } = await admin.from("notifications")
        .select("id, user_id, type, title, body, data, is_read, created_at").eq("id", id).maybeSingle();
      return data;
    },
    pushAllowed: async (userId, type) => {
      const { data, error } = await admin.rpc("push_izinli", { p_user: userId, p_type: type });
      return error ? null : data;
    },
    getToken: async (userId) => {
      const { data } = await admin.from("users").select("push_token").eq("id", userId).maybeSingle();
      return data?.push_token ?? null;
    },
    clearToken: async (userId) => {
      await admin.from("users").update({ push_token: null }).eq("id", userId);
    },
    sendExpo: async (msg) => {
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(msg),
      });
      return res.json().catch(() => ({}));
    },
  });
  const json = r.body.startsWith("{");
  return new Response(r.body, { status: r.status, headers: json ? { "Content-Type": "application/json" } : undefined });
});
