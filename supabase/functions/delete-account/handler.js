// Eksik Var — delete-account işleyicisi (saf mantık; Deno/Supabase bağımlılığı yok → node ile test edilir).
// Sıra (her adım tekrar denenebilir; biri hata verirse sonraki adıma geçilmez, uygulama "Tekrar dene" gösterir):
//   1) JWT'den kullanıcı (uid istekten ALINMAZ; yalnız doğrulanmış oturumdan)
//   2) Kullanıcının kendi JWT'siyle delete_own_account() — yaklaşan maçlar iptal + haber, gönderi/yorum/mesaj silinir,
//      profil 'Ayrılan üye' olur (hesap-silme-gercek.sql)
//   3) Kovalar: avatars/{uid}/…, posts/{uid}/…, chat/{uid}/… altındaki bütün dosyalar (alt klasörler dahil)
//   4) auth.admin.deleteUser(uid) — telefon numarası ve giriş kimliği gider; aynı numarayla yeni hesap açılabilir

export const KOVALAR = ["avatars", "posts", "chat"];
const SAYFA = 1000;   // storage list sınırı
const PARCA = 100;    // tek remove çağrısında en çok yol

const yanit = (body, status = 200) => ({ status, body: JSON.stringify(body) });

/** Bir kovada önek altındaki bütün dosya yolları (klasörlerin içine iner; id'si olmayan girdi klasördür) */
export async function dosyalar(d, kova, onek, derinlik = 0) {
  if (derinlik > 5) return [];
  const yollar = [];
  for (let offset = 0; ; offset += SAYFA) {
    const liste = await d.listele(kova, onek, { limit: SAYFA, offset });
    for (const g of liste) {
      const yol = `${onek}/${g.name}`;
      if (g.id) yollar.push(yol);
      else yollar.push(...(await dosyalar(d, kova, yol, derinlik + 1)));
    }
    if (liste.length < SAYFA) break;
  }
  return yollar;
}

/** Kullanıcının üç kovadaki bütün dosyalarını siler; silinen dosya sayısını döner */
export async function dosyalariSil(d, uid) {
  let n = 0;
  for (const kova of KOVALAR) {
    const yollar = await dosyalar(d, kova, uid);
    for (let i = 0; i < yollar.length; i += PARCA) {
      await d.sil(kova, yollar.slice(i, i + PARCA));
      n += Math.min(PARCA, yollar.length - i);
    }
  }
  return n;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param {{ method: string, authHeader?: string|null }} istek
 * @param {{
 *   kullanici: (authHeader: string) => Promise<string|null>,      // JWT → uid (geçersizse null)
 *   hesabiKapat: (authHeader: string) => Promise<void>,           // delete_own_account RPC (kullanıcının JWT'siyle)
 *   listele: (kova: string, onek: string, s: {limit:number, offset:number}) => Promise<Array<{name:string,id?:string|null}>>,
 *   sil: (kova: string, yollar: string[]) => Promise<void>,
 *   authSil: (uid: string) => Promise<void>,
 * }} d
 */
export async function hesapSil(istek, d) {
  if (istek.method === "OPTIONS") return { status: 204, body: "" };
  if (istek.method !== "POST") return yanit({ ok: false, hata: "yontem" }, 405);
  const auth = istek.authHeader || "";
  if (!/^Bearer\s+\S+/.test(auth)) return yanit({ ok: false, hata: "oturum_yok" }, 401);
  let uid = null;
  try { uid = await d.kullanici(auth); } catch { uid = null; }
  if (!uid || !UUID.test(uid)) return yanit({ ok: false, hata: "oturum_yok" }, 401);

  try { await d.hesabiKapat(auth); }
  catch { return yanit({ ok: false, hata: "kapatilamadi" }, 500); }

  let dosya = 0;
  try { dosya = await dosyalariSil(d, uid); }
  catch { return yanit({ ok: false, hata: "dosyalar_silinemedi" }, 500); }

  try { await d.authSil(uid); }
  catch { return yanit({ ok: false, hata: "giris_kaydi_silinemedi" }, 500); }

  return yanit({ ok: true, dosya });
}
