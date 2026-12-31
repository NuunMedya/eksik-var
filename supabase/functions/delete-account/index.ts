// Eksik Var — "Hesabımı sil". Uygulama supabase.functions.invoke("delete-account") ile çağırır (kullanıcının JWT'siyle).
// Mantık ve sıra: handler.js. service_role anahtarı YALNIZ burada, Supabase sırlarından (SUPABASE_SERVICE_ROLE_KEY,
// Supabase her fonksiyona kendisi verir); koda ya da uygulamaya yazılmaz.
// Kurulum (sıra önemli):
//   1) SQL Editor: eksik-var-app/supabase/hesap-silme-gercek.sql
//   2) supabase functions deploy delete-account          (JWT doğrulaması AÇIK kalır; --no-verify-jwt KULLANMAYIN)
//   3) Uygulama sürümü (EAS Update) — eski sürüm yalnız RPC'yi çağırır, yeni sürüm bu fonksiyonu
import { createClient } from "npm:@supabase/supabase-js@2";
import { hesapSil } from "./handler.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const r = await hesapSil({ method: req.method, authHeader: req.headers.get("Authorization") }, {
    kullanici: async (auth) => {
      const { data, error } = await admin.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
      return error ? null : data.user?.id ?? null;
    },
    hesabiKapat: async (auth) => {
      const kendi = createClient(url, anon, {
        global: { headers: { Authorization: auth } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await kendi.rpc("delete_own_account");
      if (error) throw error;
    },
    listele: async (kova, onek, s) => {
      const { data, error } = await admin.storage.from(kova).list(onek, { limit: s.limit, offset: s.offset });
      if (error) throw error;
      return data ?? [];
    },
    sil: async (kova, yollar) => {
      const { error } = await admin.storage.from(kova).remove(yollar);
      if (error) throw error;
    },
    authSil: async (uid) => {
      const { error } = await admin.auth.admin.deleteUser(uid);
      if (error && error.status !== 404) throw error;    // zaten silinmişse (tekrar deneme) başarı sayılır
    },
  });
  return new Response(r.body, {
    status: r.status,
    headers: r.body ? { ...CORS, "Content-Type": "application/json" } : CORS,
  });
});
