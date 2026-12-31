// Kendi gizli alanlarım (status_reason, suspended_until, quiet_*, notif_*): başkalarına kapalı sütunlar
// (supabase/kullanici-gizli-alanlar.sql). Yalnız me_hesap() RPC'siyle okunur; RPC kurulu değilse (eski sunucu,
// göç henüz çalışmadı) kişinin kendi satırından okunur. Okunamazsa null döner: çağıran ayarları kilitli gösterir,
// varsayılan değerlerle kayıtlı tercihlerin üzerine yazılmaz. Bağımlılık yok (test/gizli-alanlar.mjs).
export const OZEL_COLS = "status_reason, suspended_until, quiet_enabled, quiet_start, quiet_end, notif_basvuru, notif_mesaj, notif_hatirlatma, notif_yakin";

const rpcYok = (e) => !!e && (e.code === "PGRST202" || e.code === "42883");

export async function hesapOzelOku(client, uid) {
  try {
    const { data, error } = await client.rpc("me_hesap");
    if (!error) return data && typeof data === "object" ? data : {};
    if (!rpcYok(error)) return null;
    const r = await client.from("users").select(OZEL_COLS).eq("id", uid).maybeSingle();
    return r.error ? null : (r.data || {});
  } catch {
    return null;
  }
}

// Profil satırı + gizli alanlar → mapUser'a verilecek ham satır ve "ayarlar yüklenemedi" bayrağı
export const hesapBirlestir = (satir, ozel) => ({ satir: { ...satir, ...(ozel || {}) }, yuklenemedi: !ozel });
