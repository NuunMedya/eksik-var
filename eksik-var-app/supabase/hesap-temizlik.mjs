// EKSİK VAR — Daha önce "Hesabımı sil" ile 'kapali' yapılmış ama auth kaydı ve kova dosyaları kalmış hesapların
// tek seferlik temizliği (hesap-silme-gercek.sql ve delete-account fonksiyonu yayına çıktıktan SONRA, bir kez).
//
//   cd eksik-var-app
//   SUPABASE_URL=https://<proje>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<panelden> node supabase/hesap-temizlik.mjs           # kuru: yalnız sayar
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node supabase/hesap-temizlik.mjs --uygula                                     # siler
//
// Anahtar yalnız ortam değişkeninden okunur; dosyaya, depoya ya da kabuk geçmişine yazmayın.
// Her hesap için delete-account ile aynı adımlar (handler.js): içerik (_hesap_icerik_sil) → üç kova → auth kaydı.
// Anonim 'Ayrılan üye' profili geçmiş maç/puan kayıtları için kalır.
import { createClient } from "@supabase/supabase-js";
import { dosyalariSil } from "../../supabase/functions/delete-account/handler.js";

const URL = process.env.SUPABASE_URL; const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const UYGULA = process.argv.includes("--uygula");
if (!URL || !KEY) { console.error("SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY ortam değişkenleri gerekli"); process.exit(2); }
const admin = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const kapali = new Set();
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin.from("users").select("id").eq("status", "kapali").range(from, from + 999);
  if (error) throw error;
  data.forEach((r) => kapali.add(r.id));
  if (data.length < 1000) break;
}
const hedef = [];
for (let page = 1; ; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  for (const u of data.users) if (kapali.has(u.id)) hedef.push(u.id);
  if (data.users.length < 1000) break;
}
console.log(`'kapali' profil: ${kapali.size} · auth kaydı duran: ${hedef.length}`);
if (!UYGULA) { console.log("Kuru çalıştırma: hiçbir şey silinmedi. Silmek için --uygula ekleyin."); process.exit(0); }

const d = {
  listele: async (kova, onek, s) => { const { data, error } = await admin.storage.from(kova).list(onek, s); if (error) throw error; return data ?? []; },
  sil: async (kova, yollar) => { const { error } = await admin.storage.from(kova).remove(yollar); if (error) throw error; },
};
let tamam = 0, dosya = 0; const hatali = [];
for (const uid of hedef) {
  try {
    const { error } = await admin.rpc("_hesap_icerik_sil", { p_uid: uid });
    if (error) throw error;
    dosya += await dosyalariSil(d, uid);
    const { error: e2 } = await admin.auth.admin.deleteUser(uid);
    if (e2 && e2.status !== 404) throw e2;
    tamam++;
  } catch (e) { hatali.push(uid); console.error("✗", uid.slice(0, 8), e.message || e); }
}
console.log(`✓ ${tamam}/${hedef.length} hesabın auth kaydı silindi · ${dosya} dosya silindi${hatali.length ? ` · ${hatali.length} hata (yeniden çalıştırın)` : ""}`);
process.exit(hatali.length ? 1 : 0);
