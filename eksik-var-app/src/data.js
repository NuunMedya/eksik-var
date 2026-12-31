// Eksik Var — örnek veriler + yardımcılar
import { C } from "./theme";
import { t } from "./i18n";
import { ARAMA_AKTIF } from "./config";
// Not: Supabase bağlantısı yapılana kadar uygulama bu verilerle çalışır.

export const CITIES = ["Ankara", "İstanbul", "İzmir", "Bursa"];

export const LEVELS = ["Farketmez", "Başlangıç", "Orta", "İleri"];
export const CATEGORIES = [
  { id: 1, name: "Halı Saha", icon: "⚽" },
  { id: 2, name: "Basketbol", icon: "🏀" },
  { id: 3, name: "Voleybol", icon: "🏐" },
  { id: 4, name: "Tenis", icon: "🎾" },
];

// İletişim tercihleri: mode = ikisi | mesaj | arama, scope = herkes | kadro
export const DEFAULT_CONTACT = {
  mode: "ikisi", scope: "herkes",
  quiet: { enabled: false, start: "22:00", end: "08:00" },
};
export const DEFAULT_SETTINGS = {
  contact: DEFAULT_CONTACT,
  notif: { basvuru: true, mesaj: true, hatirlatma: true, yakin: true },
};
export const MODE_LABEL = { ikisi: "Mesaj ve arama açık", mesaj: "Yalnızca mesaj", arama: "Yalnızca arama" };

export const ORGS = {
  ali:    { id: "ali",    name: "Ali Yılmaz",    username: "ali_kaptan", rating: 4.8, count: 34, rel: 96, joined: 48, noShow: 2, teamName: "Çankaya Yıldızları", teamMatches: 12,
            contact: { mode: "ikisi", scope: "herkes", quiet: { enabled: false, start: "22:00", end: "08:00" } } },
  zeynep: { id: "zeynep", name: "Zeynep Arslan", username: "zeynepa",    rating: 4.9, count: 51, rel: 98, joined: 61, noShow: 1,
            contact: { mode: "mesaj", scope: "herkes", quiet: { enabled: false, start: "22:00", end: "08:00" } } },
  murat:  { id: "murat",  name: "Murat Şahin",   username: "murat07",    rating: 4.2, count: 9,  rel: 78, joined: 7, noShow: 2, teamName: "Etimesgut Boğaları", teamMatches: 2,
            contact: { mode: "ikisi", scope: "kadro",  quiet: { enabled: true,  start: "23:00", end: "08:00" } } },
  ozan:   { id: "ozan",   name: "Ozan Demir",    username: "ozandmr",    rating: 4.5, count: 21, rel: 90, joined: 27, noShow: 3,
            contact: { mode: "arama", scope: "herkes", quiet: { enabled: false, start: "22:00", end: "08:00" } } },
};

export const SEED_EVENTS = [
  {
    id: "e0", title: "Salı Halı Saha", cat: 1, city: "Ankara", district: "Çankaya", format: "6v6",
    venue: "Yıldız Halı Saha, Çankaya", date: "Dün · 21:00", price: 150,
    capacity: 12, needed: 2, filled: 2, level: "Orta", status: "doldu",
    org: null, joined: false, mine: true, ended: true, attendance: null,
    guests: [{ id: "g3", name: "Hasan Kara", available: true, attendance: "bekleniyor", payment: "bekliyor" }], checkedIns: ["ozan", "murat"],
    desc: "Dün oynandı. Yoklamayı alıp maçı tamamla; gelmeyenleri işaretle.",
  },
  {
    id: "e8", title: "Cuma Halı Saha", cat: 1, city: "Ankara", district: "Çankaya", format: "7v7",
    venue: "GoldSaha, Kızılay", date: "Geçen Cuma · 22:00", price: 150,
    capacity: 14, needed: 2, filled: 2, level: "Orta", status: "tamamlandi",
    org: ORGS.zeynep, joined: true, mine: false, ended: true,
    myAttendance: "katildi", attendance: { me: "katildi" },
    score: { home: 5, away: 4, label: "Yelekliler – Yeleksizler" }, mvp: { id: "zeynep", name: "Zeynep Arslan", votes: 6, final: true },
    myPayment: { amount: 150, status: "bekliyor" },
    stats: [{ id: "zeynep", name: "Zeynep Arslan", goals: 3, assists: 1 }, { id: "me", name: "Emre Kaya", goals: 1, assists: 2 }, { id: "u-kerem", name: "Kerem Aydın", goals: 1, assists: 0 }],
    desc: "Tamamlandı. Zeynep yoklamayı aldı; katıldın olarak işaretlendin.",
  },
  {
    id: "e1", title: "Çarşamba Halı Saha", cat: 1, city: "Ankara", district: "Çankaya", format: "7v7",
    venue: "Yıldız Halı Saha, Çankaya", date: "Çar · 21:00", price: 150,
    capacity: 14, needed: 3, filled: 2, level: "Orta", status: "acik",
    org: ORGS.ali, joined: false, mine: false, needs: { kaleci: 1, defans: 1, orta: 1 }, filledPos: { defans: 1, orta: 1 },
    desc: "Her hafta oynayan sıkı bir ekibiz, bu hafta 3 kişi eksiğiz. Kaleci öncelikli! Saha ücreti çıkışta bölüşülür.",
  },
  {
    id: "e2", title: "Pazar Ligi Maçı", cat: 1, city: "Ankara", district: "Keçiören", format: "6v6",
    venue: "Arena Spor Tesisleri, Keçiören", date: "Paz · 18:00", price: 120,
    capacity: 12, needed: 2, filled: 0, level: "Farketmez", status: "acik",
    org: null, joined: false, mine: true,
    recurrence: "haftalik", seriesId: "e2", weekday: 0, time: "18:00", recurrenceUntil: null, needs: { defans: 1, orta: 1 }, filledPos: {}, offlineRegulars: 0, availabilityAsked: true,
    guests: [{ id: "g1", name: "Hasan Kara", available: true, attendance: "bekleniyor", payment: "bekliyor" }, { id: "g2", name: "Mehmet Aydın", available: false, attendance: "bekleniyor", payment: "bekliyor" }],
    desc: "Pazar ligimizin bu haftaki maçı için 2 oyuncu arıyoruz. Stoper ve orta saha eksik.",
  },
  {
    id: "e3", title: "3x3 Sokak Basketbolu", cat: 2, city: "İstanbul", district: "Maltepe", format: "3x3",
    venue: "Maltepe Sahil Sahası", date: "Cmt · 16:00", price: 0,
    capacity: 6, needed: 2, filled: 1, level: "Başlangıç", status: "acik",
    org: ORGS.zeynep, joined: false, mine: false,
    desc: "Rahat tempolu 3x3 maçı, yeni başlayanlar da gelebilir. Top bizden.",
  },
  {
    id: "e4", title: "Karışık Voleybol Akşamı", cat: 3, city: "İzmir", district: "Karşıyaka", format: "6v6",
    venue: "Bostanlı Spor Salonu", date: "Per · 20:00", price: 80,
    capacity: 12, needed: 4, filled: 1, level: "Orta", status: "acik",
    org: ORGS.ozan, joined: false, mine: false, needs: { libero: 1 }, filledPos: { smacor: 1 },
    desc: "Karışık takım, file boyu standart. Salona uygun spor ayakkabı zorunlu.",
  },
  {
    id: "e5", title: "Tenis Eşleşmesi", cat: 4, city: "Bursa", district: "Nilüfer", format: "1v1",
    venue: "Nilüfer Kort 2", date: "Cum · 19:00", price: 200,
    capacity: 2, needed: 1, filled: 0, level: "İleri", status: "acik",
    org: ORGS.zeynep, joined: false, mine: false,
    desc: "Tek maç için rakip arıyorum, ileri seviye. Kort ücreti yarı yarıya.",
  },
  {
    id: "e9", title: "Kızılay Akşam Basketi", cat: 2, city: "Ankara", district: "Çankaya", format: "5v5",
    venue: "Kurtuluş Parkı Sahası", date: "Per · 20:00", price: 0,
    capacity: 10, needed: 3, filled: 1, level: "Orta", status: "acik",
    org: ORGS.ozan, joined: false, mine: false, needs: { guard: 1 }, filledPos: { pivot: 1 },
    desc: "Açık hava 5x5, top bizden. Yağmur yağarsa ertelenir.",
  },
  {
    id: "e10", title: "Etimesgut Halı Saha", cat: 1, city: "Ankara", district: "Etimesgut", format: "7v7",
    venue: "Eryaman Spor Kompleksi", date: "Cmt · 19:00", price: 130,
    capacity: 14, needed: 2, filled: 0, level: "Başlangıç", status: "acik",
    org: ORGS.murat, joined: false, mine: false,
    desc: "Rahat tempolu maç, yeni başlayanlar da gelsin.",
  },
  {
    id: "e11", title: "Çankaya Cuma Maçı", cat: 1, city: "Ankara", district: "Çankaya", format: "7v7",
    venue: "Ayrancı Halı Saha", date: "Cum · 21:30", price: 160,
    capacity: 14, needed: 1, filled: 0, level: "İleri", status: "acik",
    org: ORGS.ali, joined: false, mine: false, needs: { defans: 1 }, filledPos: {},
    desc: "Sıkı bir maç, bir stoper arıyoruz.",
  },
  {
    id: "e12", title: "Cumartesi Halı Saha", cat: 1, city: "Ankara", district: "Çankaya",
    venue: "Bilkent Spor Sahası", date: "Cmt · 20:00", price: 140,
    capacity: 14, needed: 2, filled: 2, level: "Orta", status: "doldu",
    org: ORGS.ozan, joined: false, mine: false, needs: { kaleci: 1 }, filledPos: { kaleci: 1, forvet: 1 },
    waitlistCount: 1, myWaitlist: false,
    desc: "Kadro doldu ama ayrılan olursa yedekten çağırırız. Yedek listesine gir!",
  },
  {
    id: "r1", kind: "rakip", title: "7v7 rakip · Cumartesi 20:00", cat: 1, city: "Ankara", district: "Çankaya",
    venue: "Yıldız Halı Saha", date: "Cmt · 20:00", price: 0, teamName: "Çankaya Yıldızları", format: "7v7", venueMode: "bizde", costMode: "yari_yariya",
    capacity: 7, needed: 1, filled: 0, level: "Orta", status: "acik", org: ORGS.ali, joined: false, mine: false,
    desc: "Her hafta oynayan sıkı ekibiz, bu Cumartesi rakibimiz yok. Saha bizde, ücret yarı yarıya, sertliğe gelemeyen gelmesin :)",
  },
  {
    id: "r2", kind: "rakip", title: "6v6 rakip · Pazar 21:00", cat: 1, city: "Ankara", district: "Etimesgut",
    venue: "", date: "Paz · 21:00", price: 0, teamName: "Etimesgut Boğaları", format: "6v6", venueMode: "sizde", costMode: "yari_yariya",
    capacity: 6, needed: 1, filled: 0, level: "Başlangıç", status: "acik", org: ORGS.murat, joined: false, mine: false,
    desc: "Yeni kurulan ekibiz, rahat tempolu maç istiyoruz. Sahayı siz ayarlarsanız geliriz.",
  },
  {
    id: "r3", kind: "rakip", title: "7v7 rakip · Cuma 22:00", cat: 1, city: "Ankara", district: "Keçiören",
    venue: "Arena Spor Tesisleri", date: "Cum · 22:00", price: 0, teamName: "Keçiören Kartalları", format: "7v7", venueMode: "bizde", costMode: "yari_yariya",
    capacity: 7, needed: 1, filled: 0, level: "Orta", status: "acik", org: null, joined: false, mine: true,
    desc: "Cuma gecesi rakip arıyoruz, saha bizde, ücret yarı yarıya.",
  },
  {
    id: "e6", title: "Cuma Akşam Maçı", cat: 1, city: "İstanbul", district: "Kadıköy", format: "7v7",
    venue: "GoldSaha, Kadıköy", date: "Cum · 22:00", price: 170,
    capacity: 14, needed: 2, filled: 2, level: "Orta", status: "doldu",
    org: ORGS.ali, joined: false, mine: false, waitlistCount: 3,
    desc: "Kadro tamamlandı, iyi maçlar!",
  },
];

/* ---------- kadro üyeleri ---------- */
const NAME_POOL = ["Burak Çelik", "Kerem Aydın", "Serkan Öz", "Tolga Kılıç", "Can Yıldırım", "Mert Doğan",
  "Halil Koç", "Yusuf Akın", "Barış Erdem", "Onur Taş", "Emir Sarı", "Deniz Kurt", "Furkan Aslan",
  "Kaan Polat", "Eren Güneş", "Umut Bulut", "Arda Şen", "Cem Yavuz", "Hakan Tekin", "Selim Ateş"];
const slug = (name) => name.toLowerCase().replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i")
  .replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u").replace(/\s+/g, "_");
const hash = (str) => { let h = 7; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

// ORGS kaydından üye nesnesi (role: organizator | uye · via: ekip | uygulama)
export const memberFromOrg = (o, role = "uye", via = "ekip") =>
  ({ id: o.id, name: o.name, username: o.username, rating: o.rating, count: o.count, rel: o.rel, joined: o.joined, noShow: o.noShow, teamName: o.teamName, teamMatches: o.teamMatches, role, via });

// Mevcut ekip için deterministik örnek üyeler (aynı seed → aynı isimler)
export function genMembers(n, seed, via = "ekip") {
  const out = [];
  const start = hash(seed) % NAME_POOL.length;
  for (let i = 0; i < Math.max(0, n); i++) {
    const name = NAME_POOL[(start + i) % NAME_POOL.length];
    const h = hash(seed + name + i);
    out.push({
      id: `u-${slug(name)}-${i}-${h % 97}`, name, username: slug(name) + (10 + (h % 90)),
      rating: +(3.9 + (h % 12) / 10).toFixed(1), count: 5 + (h % 40), joined: 3 + ((h * 7) % 28), noShow: (h % 5 === 0 ? 2 : h % 3), rel: 82 + (h % 18), role: "uye", via,
    });
  }
  return out;
}

const E2_TEAM = [memberFromOrg(ORGS.ozan), ...genMembers(9, "e2")];
export const SEED_CHATS = [
  {
    id: "g-r3", type: "grup", eventId: "r3", title: "Keçiören Kartalları · kaptanlar", sub: "1 üye",
    unread: 0, lastTime: "Dün", members: [{ id: "me", role: "organizator", via: "ekip" }],
    msgs: [{ id: "s1", from: "sys", text: "Kaptanlar sohbeti · Rakip takımın kaptanı kabul edilince buraya eklenir", time: "Dün" }],
  },
  {
    id: "g-e0", type: "grup", eventId: "e0", title: "Salı Halı Saha", sub: "12 üye",
    unread: 0, lastTime: "Dün",
    members: [{ id: "me", role: "organizator", via: "ekip" }, memberFromOrg(ORGS.murat, "uye", "uygulama"),
              memberFromOrg(ORGS.ozan, "uye", "uygulama"), ...genMembers(9, "e0")],
    msgs: [
      { id: "s1", from: "sys", text: "Maç dün 21:00'de oynandı · Yoklama bekleniyor", time: "Dün" },
      { id: "m1", from: "ozan", name: "Ozan Demir", text: "İyi maçtı, haftaya aynı saat mi?", time: "Dün" },
    ],
  },
  {
    id: "g-e2", type: "grup", eventId: "e2", seriesId: "e2", title: "Pazar Ligi Maçı", sub: "11 üye",
    unread: 0, lastTime: "14:06", pinned: { id: "pin1", text: "📍 Saha: Arena Spor Tesisleri, Keçiören · Kapı 2 · Otopark var" },
    members: [{ id: "me", role: "organizator", via: "ekip" }, ...E2_TEAM],
    msgs: [
      { id: "s1", from: "sys", text: "Grubu oluşturdun · Onaylanan oyuncular buraya eklenir", time: "12:40" },
      { id: "m1", from: "ozan", name: "Ozan Demir", text: "Bu hafta forma beyaz mı hocam?", time: "13:58" },
      { id: "pv", from: "me", text: "📊 Bu hafta var mısın? · Paz 18:00", time: "13:40",
        poll: { id: "poll-varmisin-e2", kind: "varmisin", eventId: "e2", question: "Bu hafta var mısın? · Paz 18:00", multiple: false, closed: false, createdBy: "me",
                options: [{ id: "varim", text: "Varım ✅" }, { id: "yokum", text: "Yokum ❌" }, { id: "belirsiz", text: "Belli değil 🤔" }],
                votes: { varim: E2_TEAM.slice(0, 8).map((m) => ({ id: m.id, name: m.name })), yokum: [{ id: E2_TEAM[8].id, name: E2_TEAM[8].name }], belirsiz: [] } } },
      { id: "p1", from: "me", text: "📊 Pazar 18:00 mi 19:00 mu?", time: "14:05",
        poll: { id: "poll-1", question: "Pazar 18:00 mi 19:00 mu?", multiple: false, closed: false, createdBy: "me",
                options: [{ id: "a", text: "18:00" }, { id: "b", text: "19:00" }],
                votes: { a: [{ id: "ozan", name: "Ozan Demir" }], b: [{ id: "u-burak", name: "Burak Çelik" }, { id: "u-kerem", name: "Kerem Aydın" }] } } },
      { id: "m2", from: "me", text: "Beyaz getirin, rakip koyu giyiyor", time: "14:02",
        reactions: { "👍": [{ id: "ozan", name: "Ozan Demir" }, { id: E2_TEAM[1].id, name: E2_TEAM[1].name }] } },
      { id: "m3", from: "ozan", name: "Ozan Demir", text: "Tamamdır, herkese yazıyorum 👕", time: "14:06",
        replyTo: { id: "m2", name: null, text: "Beyaz getirin, rakip koyu giyiyor" } },
    ],
  },
  {
    id: "g-old", type: "grup", eventId: null, title: "Salı Basketbol Ekibi", sub: "8 üye",
    unread: 2, lastTime: "Dün",
    members: [{ id: "me", role: "uye", via: "uygulama" }, memberFromOrg(ORGS.zeynep, "organizator"),
              memberFromOrg(ORGS.ozan), ...genMembers(5, "old")],
    msgs: [
      { id: "s1", from: "sys", text: "Zeynep Arslan kadroya katıldı", time: "Dün" },
      { id: "m1", from: "zeynep", name: "Zeynep Arslan", text: "Salı 20:00 kesinleşti mi?", time: "Dün" },
      { id: "m2", from: "ozan", name: "Ozan Demir", text: "Kesin, salon onaylandı 👍", time: "Dün" },
    ],
  },
  {
    id: "dm-e11", type: "birebir", eventId: "e11", otherId: "ali", title: "Ali Yılmaz", sub: "\"Çankaya Cuma Maçı\" daveti",
    unread: 1, lastTime: "15:20",
    msgs: [
      { id: "s1", from: "sys", text: "Ali Yılmaz seni \"Çankaya Cuma Maçı\" kadrosuna davet etti. Kabul edersen yerin kesinleşir.", time: "15:20" },
      { id: "m1", from: "ali", name: "Ali Yılmaz", text: "Cuma stoper lazım, gelir misin? 🙏", time: "15:20" },
      { id: "ap", from: "approval", appId: "app-e11" },
    ],
  },
  {
    id: "dm-zeynep", type: "birebir", eventId: null, otherId: "zeynep", title: "Zeynep Arslan", sub: "",
    unread: 0, lastTime: "Cts",
    msgs: [
      { id: "m1", from: "zeynep", name: "Zeynep Arslan", text: "Geçen maç için tekrar teşekkürler 🙌", time: "Cts" },
      { id: "m2", from: "me", text: "Ben teşekkür ederim, yine bekleriz!", time: "Cts" },
    ],
  },
];

export const SEED_APPS = [
  { id: "a1", eventId: "e2", who: ORGS.murat, note: "Stoper oynarım hocam, ben varım", status: "beklemede", position: "defans" },
  { id: "app-e11", eventId: "e11", who: "me", note: "", status: "orgBekliyor", invited: true, position: "defans" },
  { id: "a-r3", eventId: "r3", who: { ...ORGS.ozan, teamName: "Kızılay Gücü" }, note: "7 kişiyiz, saha sizde olur, ücrete varız", status: "beklemede" },
];

export const MY_COMMENTS = [
  { from: "Ali Yılmaz", stars: 5, text: "Dakik ve centilmen, her maça alırım 👏" },
  { from: "Zeynep Arslan", stars: 5, text: "Takım oyununa katkısı süper" },
  { from: "Ozan Demir", stars: 4, text: "İyi maçtı, yine bekleriz" },
];

/* ---------- yardımcılar ---------- */
export const nowTime = () =>
  new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

export const uid = () => Math.random().toString(36).slice(2, 9);

export const initials = (name) =>
  (name || "?").trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toLocaleUpperCase("tr");

const AVATAR_BG = ["#0B3D2E", "#1D5FBF", "#7C3AED", "#B4232A", "#B45309"];
export const avatarBg = (name) =>
  AVATAR_BG[((name || "?").charCodeAt(0) || 0) % AVATAR_BG.length];

const SENDER_COLOR = ["#0B6B3A", "#1D5FBF", "#7C3AED", "#B4232A", "#B45309"];
export const senderColor = (id) =>
  SENDER_COLOR[((id || "?").charCodeAt(0) || 0) % SENDER_COLOR.length];

/* ---------- iletişim izinleri ---------- */
export function inQuietHours(quiet, now = new Date()) {
  if (!quiet || !quiet.enabled) return false;
  const [sh, sm] = quiet.start.split(":").map(Number);
  const [eh, em] = quiet.end.split(":").map(Number);
  const cur = now.getHours() * 60 + now.getMinutes();
  const s = sh * 60 + sm, e = eh * 60 + em;
  return s <= e ? cur >= s && cur < e : cur >= s || cur < e; // gece yarısını aşan aralık
}

/* other: karşı tarafın kaydı · sharesSquad: aynı kadroda mıyız
   applicationChat: başvuru sohbeti mi (bunlar kapsam kısıtından muaf) */
export function contactRules(other, sharesSquad, applicationChat = false) {
  const c = (other && other.contact) || DEFAULT_CONTACT;
  const first = ((other && other.name) || "Bu kişi").split(" ")[0];
  const r = { canMessage: true, canCall: true, messageReason: null, callReason: null };
  // Arama kapalıyken "yalnızca arama" seçmiş kişiye de yazılabilir (yoksa kimse ulaşamazdı); arama hiç sunulmaz.
  if (!ARAMA_AKTIF) {
    if (c.scope === "kadro" && !sharesSquad && !applicationChat) { r.canMessage = false; r.messageReason = `${first} yalnızca kadrosundakilerden mesaj alıyor`; }
    return { ...r, canCall: false, callReason: null };
  }
  if (c.mode === "arama") { r.canMessage = false; r.messageReason = `${first} yalnızca arama kabul ediyor`; }
  if (c.mode === "mesaj") { r.canCall = false; r.callReason = `${first} aramaları kapatmış`; }
  if (c.scope === "kadro" && !sharesSquad) {
    if (r.canCall) { r.canCall = false; r.callReason = `${first} yalnızca kadrosundakilerden arama alıyor`; }
    if (r.canMessage && !applicationChat) { r.canMessage = false; r.messageReason = `${first} yalnızca kadrosundakilerden mesaj alıyor`; }
  }
  if (r.canCall && inQuietHours(c.quiet)) {
    r.canCall = false; r.callReason = `${first} şu an sessiz saatlerde (${c.quiet.start}–${c.quiet.end})`;
  }
  return r;
}

/* ---------- yoklama & güvenilirlik ---------- */
// Örnek veri: 20 maçlık geçmiş varsayımıyla yeni yüzdeyi hesaplar (sunucuda gerçek sayaçlar kullanılır)
export const relAfterShow   = (rel) => Math.min(100, Math.round((((rel || 90) * 20) / 100 + 1) * 100 / 21));
export const relAfterNoShow = (rel) => Math.round(((rel || 90) * 20) / 21);

export const MY_ATTENDANCE = [
  { title: "Cuma Halı Saha",     date: "Geçen Cuma",    status: "katildi" },
  { title: "Salı Basketbol",     date: "2 hafta önce",  status: "katildi" },
  { title: "Perşembe Halı Saha", date: "3 hafta önce",  status: "gelmedi" },
  { title: "Pazar Ligi Maçı",    date: "1 ay önce",     status: "katildi" },
  { title: "Cuma Halı Saha",     date: "1 ay önce",     status: "katildi" },
];

/* ---------- tarih & tekrar yardımcıları ---------- */
export const GUNLER = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
export const GUNLER_UZUN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
export const AYLAR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

const pad = (n) => String(n).padStart(2, "0");
// Maç saati geçti mi? (önbellekten gelen ya da uygulama açıkken saati geçen ilanlar için)
export const isPastEvent = (e) => !!e && (!!e.ended || (!!e.dateISO && !!e.time && new Date(`${e.dateISO}T${e.time}:00`) < new Date()));
export const toDateISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return toDateISO(d); };
// Tekrarla: aynı haftanın günü, bugünden sonraki ilk tarih
export const nextSameWeekday = (iso) => {
  const bugun = toDateISO(new Date());
  let d = iso;
  do { d = addDays(d, 7); } while (d <= bugun);
  return d;
};
export const cloneForRepeat = (ev) => ({ ...ev, id: undefined, dateISO: nextSameWeekday(ev.dateISO), recurrence: "yok" });

// Önümüzdeki n gün: [{ iso, label, weekday }] — bugün ve yarın özel etiketli
export function nextDates(n = 14) {
  const out = [];
  const today = new Date();
  for (let i = 0; i < n; i++) {
    const d = new Date(today); d.setDate(today.getDate() + i);
    const label = i === 0 ? "Bugün" : i === 1 ? "Yarın" : `${GUNLER[d.getDay()]} ${d.getDate()}`;
    out.push({ iso: toDateISO(d), label, weekday: d.getDay() });
  }
  return out;
}

// Seçilebilir saatler: 08:00–23:30, ardından gece yarısı sonrası seanslar 00:00–01:30
export const TIMES = [];
for (let h = 8; h <= 23; h++) { TIMES.push(`${pad(h)}:00`); TIMES.push(`${pad(h)}:30`); }
for (let h = 0; h <= 1; h++) { TIMES.push(`${pad(h)}:00`); TIMES.push(`${pad(h)}:30`); }

// Saat dilimi segmentleri ("Ne zaman?" kartı)
const between = (a, b) => TIMES.filter((tm) => tm >= a && tm < b);
export const TIME_SLOTS = [
  { id: "gunduz", label: "Gündüz", times: between("08:00", "18:00") },
  { id: "aksam", label: "Akşam 18–21", times: between("18:00", "21:00") },
  { id: "gece", label: "Gece 21–24", times: between("21:00", "24:00") },
  { id: "geceyarisi", label: "00–02", times: between("00:00", "02:00") },
];
export const slotOfTime = (time) => (TIME_SLOTS.find((s) => s.times.includes(time)) || { id: "gece" }).id;

// Gece yarısından sonraki seans (00:00–05:59) seçilen günün gecesine aittir; maç ertesi güne yazılır.
export const isAfterMidnight = (time) => !!time && Number(String(time).slice(0, 2)) < 6;
// Takvimde seçilen gün + saat → maçın gerçek tarihi (tek kaydırma noktası)
export const matchDateISO = (dayISO, time) => (isAfterMidnight(time) ? addDays(dayISO, 1) : dayISO);
// Gerçek tarih + saat → takvimde işaretlenecek gün (düzenlemede geri çevirmek için)
export const pickerDayISO = (dateISO, time) => (isAfterMidnight(time) ? addDays(dateISO, -1) : dateISO);
// Seçilen gün + saat geçmişte mi? (gerçek tarihe göre)
export const isPastSlot = (dayISO, time, now = new Date()) =>
  !!dayISO && !!time && new Date(`${matchDateISO(dayISO, time)}T${time}:00`) <= now;
// "Perşembe 10 Ara · 21:00"
export const fmtLongDate = (iso, time) => {
  const d = new Date(iso + "T12:00:00");
  return `${GUNLER_UZUN[d.getDay()]} ${d.getDate()} ${AYLAR[d.getMonth()]}${time ? ` · ${time}` : ""}`;
};

// Pazartesiden başlayan 7 sütunlu gün ızgarası: bu haftanın pazartesisinden en az `days` gün sonrasını
// (ve verilirse `includeISO` gününü) kapsayan haftalar. { iso, day, weekday, today, past, selectable }
export function calendarWeeks(days = 14, includeISO = null, now = new Date()) {
  const todayISO = toDateISO(now);
  const lastISO = addDays(todayISO, days - 1);
  const end = includeISO && includeISO > lastISO ? includeISO : lastISO;
  // Gece yarısından sonra dünün gecesindeki (00–02) seanslar hâlâ gelecekteyse dün de seçilebilir
  const yesterdayISO = addDays(todayISO, -1);
  const lastNight = TIME_SLOTS.find((s) => s.id === "geceyarisi").times;
  const firstISO = isPastSlot(yesterdayISO, lastNight[lastNight.length - 1], now) ? todayISO : yesterdayISO;
  const dow = (new Date(firstISO + "T12:00:00").getDay() + 6) % 7; // pazartesi = 0
  let iso = addDays(firstISO, -dow);
  const weeks = [];
  while (iso <= end) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(iso + "T12:00:00");
      week.push({ iso, day: d.getDate(), weekday: d.getDay(), today: iso === todayISO, past: iso < firstISO, selectable: iso >= firstISO && (iso <= lastISO || iso === includeISO) });
      iso = addDays(iso, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

// "Bugün · 21:00", "Yarın · 21:00", "Çar · 21:00" (7 gün içinde), "Çar 3 Eyl · 21:00"
export function fmtEventDate(iso, time) {
  const d = new Date(iso + "T12:00:00");
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const diff = Math.round((d - today) / 86400000);
  const day = diff === 0 ? "Bugün" : diff === 1 ? "Yarın" : `${GUNLER[d.getDay()]} ${d.getDate()} ${AYLAR[d.getMonth()]}`;
  return `${day} · ${time}`;
}

/* ---------- paylaşım ---------- */
// Paylaşım linkleri eksikvarapp.com/e/<id> → site "uygulamada aç" sayfası (docs/404.html) → eksikvar://e/<id>
// ?d= parametresi daveti kimin attığını taşır.
export const APP_LINK = "https://eksikvarapp.com";

export function buildShareText(ev, user) {
  const cat = CATEGORIES.find((c) => c.id === ev.cat);
  if (ev.kind === "rakip") {
    return [
      `🆚 Rakip arıyoruz · ${ev.teamName}`,
      `${cat ? cat.icon : "⚽"} ${ev.format} · ${ev.level} · ${ev.date}`,
      `📍 ${ev.venue || "Saha konuşulur"} · ${venueModeLabel(ev.venueMode)} · ${costModeLabel(ev.costMode)} · ${ev.district || ev.city}`,
      ``,
      `Teklif vermek için: ${APP_LINK}/e/${ev.id}?d=${user.username}`,
      ``,
      `Eksik Var · kadron eksik kalmasın`,
    ].join("\n");
  }
  const remaining = Math.max(0, ev.needed - ev.filled);
  const price = ev.price === 0 ? "Ücretsiz" : `${ev.price}₺/kişi`;
  const lines = [
    `${cat ? cat.icon : "⚽"} ${ev.title}`,
    `📍 ${ev.venue} · ${ev.city}`,
    `🗓 ${ev.date} · ${price}${ev.format ? ` · ${formatLabel(ev.cat, ev.format)}` : ""}`,
    ev.recurrence === "haftalik" ? `🔁 Her ${GUNLER_UZUN[ev.weekday]}` : null,
    ``,
    remaining > 0 ? `👥 ${remaining} EKSİK VAR! Kadro ${ev.capacity} kişi, ${ev.capacity - remaining} hazır.` : `👥 Kadro tamam.`,
    remaining > 0 ? `🙋 Gelecek misin? Linke dokun, "Varım" de (uygulama gerekmez):` : `Maça göz at:`,
    `${APP_LINK}/e/${ev.id}?d=${user.username}`,
    ``,
    `Eksik Var · kadron eksik kalmasın`,
  ];
  return lines.filter((l) => l !== null).join("\n");
}

export function buildInviteText(user) {
  return [
    `Selam! Halı saha / basket / voleybol için kadro tamamlama uygulaması kullanıyorum: Eksik Var.`,
    `"Bir kişi eksiğiz" mesajı yerine talep açıyorsun, gelenler başvuruyor, organizatör onaylayınca kadro doluyor; kim güvenilir kim gelmiyor puanla belli.`,
    ``,
    `İndir: ${APP_LINK}/d/${user.username}`,
  ].join("\n");
}

/* ---------- ilçe sıralaması: en çok açık etkinliği olan önde, sonra alfabetik ---------- */
export function districtCounts(events, city) {
  const counts = {};
  events.forEach((e) => {
    if (e.city === city && e.status === "acik" && !e.ended && e.district) counts[e.district] = (counts[e.district] || 0) + 1;
  });
  return counts;
}
export function sortDistricts(districts, counts) {
  return [...districts].sort((a, b) => (counts[b] || 0) - (counts[a] || 0) || districts.indexOf(a) - districts.indexOf(b));
}

/* ---------- bildirimler ---------- */
export const NOTIF_META = {
  basvuru:    { icon: "person-add",          color: "kit",     bg: "kitSoft" },
  web_varim:  { icon: "hand-left",           color: "pitch",   bg: "pitchSoft" },
  web_varim_alindi: { icon: "checkmark-circle", color: "pitch", bg: "pitchSoft" },
  web_varim_bagli:  { icon: "football",      color: "pitch",   bg: "pitchSoft" },
  onay:       { icon: "checkmark-circle",    color: "pitch",   bg: "pitchSoft" },
  kadro:      { icon: "people",              color: "pitch",   bg: "pitchSoft" },
  doldu:      { icon: "trophy",              color: "turf",    bg: "pitchSoft" },
  mesaj:      { icon: "chatbubble-ellipses", color: "#1D5FBF", bg: "#E8F0FF" },
  hatirlatma: { icon: "alarm",               color: "kit",     bg: "kitSoft" },
  gun_durumu: { icon: "person-remove",       color: "kit",     bg: "kitSoft" },
  yoklama:    { icon: "clipboard",           color: "kit",     bg: "kitSoft" },
  puanlama:   { icon: "star",                color: "star", bg: "kitSoft" },
  tekrar:     { icon: "repeat",              color: "turf",    bg: "pitchSoft" },
  red:        { icon: "close-circle",        color: "faint",   bg: "line" },
  davet:      { icon: "mail-open",           color: "pitch",   bg: "pitchSoft" },
  varmisin:   { icon: "hand-right",          color: "pitch",   bg: "pitchSoft" },
  mvp:        { icon: "trophy",              color: "star", bg: "kitSoft" },
  odeme:      { icon: "cash",                color: "turf",    bg: "pitchSoft" },
  yakin:      { icon: "location",            color: "kit",     bg: "kitSoft" },
  ozet:       { icon: "newspaper",           color: "turf",    bg: "pitchSoft" },
  itiraz:     { icon: "alert-circle",        color: "kit",     bg: "kitSoft" },
  yedek:      { icon: "hourglass",           color: "kit",     bg: "kitSoft" },
  etkinlik_iptal: { icon: "close-circle",    color: "kit",     bg: "kitSoft" },
  seri_acilamadi: { icon: "repeat",          color: "kit",     bg: "kitSoft" },
};

export const SEED_NOTIFS = [
  { id: "nw", type: "ozet", title: "Haftalık özetin hazır 📬", body: "Geçen hafta 2 maç oynadın — rozet ilerlemen ve bu haftanın programı içeride", time: "Pzt", read: false, data: { summary: true } },
  { id: "ny", type: "yakin", title: "Yakınında maç açıldı ⚽", body: "Ayrancı Halı Saha · Cum 21:30 · 🛡️ defans arıyorlar", time: "16:10", read: false, data: { eventId: "e11" } },
  { id: "n0", type: "davet", title: "Ali seni kadroya davet etti", body: "Çankaya Cuma Maçı · Cum 21:30 · Defans", time: "15:20", read: false, data: { eventId: "e11", chatId: "dm-e11" } },
  { id: "n1", type: "basvuru", title: "Yeni başvuru", body: "Murat Şahin, Pazar Ligi Maçı için başvurdu: \"Stoper oynarım hocam, ben varım\"", time: "14:05", read: false, data: { eventId: "e2" } },
  { id: "n2", type: "yoklama", title: "Yoklama bekliyor", body: "Salı Halı Saha dün oynandı — gelmeyenleri işaretle, maçı tamamla", time: "09:00", read: false, data: { attendanceId: "e0" } },
  { id: "n3", type: "puanlama", title: "Cuma Halı Saha tamamlandı", body: "Zeynep Arslan'ı ve takım arkadaşlarını puanla", time: "Cts", read: false, data: { rate: true, eventId: "e8" } },
  { id: "n4", type: "hatirlatma", title: "Maç 2 saat sonra", body: "Cuma Halı Saha · GoldSaha, Kızılay · 22:00", time: "Cum", read: true, data: { eventId: "e8" } },
  { id: "n5", type: "mesaj", title: "Ozan Demir · Pazar Ligi Maçı", body: "Bu hafta forma beyaz mı hocam?", time: "Cum", read: true, data: { chatId: "g-e2" } },
];

/* ---------- şikayet & puanlama ---------- */
export const REPORT_REASONS = [
  { label: "Taciz veya hakaret", id: "taciz" },
  { label: "Sahte etkinlik / yanlış bilgi", id: "sahte_etkinlik" },
  { label: "Sürekli gelmiyor", id: "gelmedi" },
  { label: "Dolandırıcılık / para", id: "dolandiricilik" },
  { label: "Diğer", id: "diger" },
];
// Keşfet gönderisi / yorum şikayeti nedenleri (Apple 1.2)
export const CONTENT_REPORT_REASONS = [
  { label: "Spam veya reklam", id: "spam" },
  { label: "Hakaret veya taciz", id: "hakaret" },
  { label: "Uygunsuz görsel", id: "uygunsuz_gorsel" },
  { label: "Diğer", id: "diger" },
];
// Engellenen kişilerin içeriğini ayıkla (sunucu kuralı da süzer; eski şema ya da önbellek için istemci güvencesi)
export const engelliSuz = (rows, blockedIds) => {
  const set = new Set(blockedIds || []);
  return set.size ? (rows || []).filter((r) => !set.has(r.userId)) : (rows || []);
};
// yeni puanla güncellenen ortalama (ekranda gösterim için)
export const applyRating = (m, stars) => {
  const count = (m.count || 0) + 1;
  const rating = +((((m.rating || 0) * (m.count || 0)) + stars) / count).toFixed(1);
  return { ...m, rating, count };
};
// maça kaç saat kaldı (tarih bilinmiyorsa null)
export const hoursUntil = (ev) => {
  if (!ev.dateISO || !ev.time) return null;
  return (new Date(`${ev.dateISO}T${ev.time}:00`) - new Date()) / 3600000;
};

/* ---------- telefon numarası ---------- */
// "0532 123 45 67", "532...", "+90 532..." → "+905321234567" (Türkiye cep); geçersizse null
export function normalizePhone(input) {
  let d = String(input || "").replace(/\D/g, "");
  if (d.startsWith("0090")) d = d.slice(4);
  else if (d.startsWith("90") && d.length === 12) d = d.slice(2);
  else if (d.startsWith("0") && d.length === 11) d = d.slice(1);
  if (d.length !== 10 || d[0] !== "5") return null;
  return "+90" + d;
}
export const formatPhone = (e164) => {
  const d = String(e164 || "").replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : e164;
};

/* ---------- başkalarının aldığı yorumlar (örnek) ---------- */
const CURATED_COMMENTS = {
  ali:    [{ from: "Zeynep Arslan", stars: 5, text: "Organizasyonu tıkır tıkır, saha hep hazır", event: "Çarşamba Halı Saha" },
           { from: "Ozan Demir", stars: 5, text: "Kadro dağılmıyor, her hafta aynı saat", event: "Çarşamba Halı Saha" },
           { from: "Kerem Aydın", stars: 4, text: "Ücreti çıkışta topluyor, düzenli", event: "Cuma Akşam Maçı" }],
  zeynep: [{ from: "Ali Yılmaz", stars: 5, text: "Dakik ve centilmen, her maça alırım", event: "Cuma Halı Saha" },
           { from: "Deniz Kurt", stars: 5, text: "Takım oyununa katkısı süper", event: "Salı Basketbol" },
           { from: "Burak Çelik", stars: 5, text: "Hakem gibi adil", event: "Cuma Halı Saha" }],
  murat:  [{ from: "Ali Yılmaz", stars: 3, text: "Son dakika iptal etti, kadro açık kaldı", event: "Pazar Ligi Maçı" },
           { from: "Serkan Öz", stars: 5, text: "İyi stoper, sert ama temiz", event: "Etimesgut Halı Saha" }],
  ozan:   [{ from: "Emre Kaya", stars: 4, text: "İyi maçtı, yine bekleriz", event: "Pazar Ligi Maçı" },
           { from: "Zeynep Arslan", stars: 5, text: "Pozitif enerji, moral kaynağı", event: "Salı Basketbol" }],
};
const COMMENT_POOL = ["Dakik, sahaya ilk gelen", "İyi paslaşıyor, bencil değil", "Bir kez geç kaldı ama haber verdi", "Sert oyuncu, dikkat",
  "Kaleye geçmeyi kabul etti, eyvallah", "Her hafta gelen güvenilir isim", "Ücreti geç ödedi", "Sakin, hakemle tartışmıyor"];
export function commentsFor(member) {
  if (!member) return [];
  if (CURATED_COMMENTS[member.id]) return CURATED_COMMENTS[member.id];
  const h = hash(member.id); const n = 1 + (h % 3); const out = [];
  for (let i = 0; i < n; i++) {
    const k = (h + i * 7) % COMMENT_POOL.length;
    out.push({ from: NAME_POOL[(h + i * 3) % NAME_POOL.length], stars: 3 + ((h + i) % 3), text: COMMENT_POOL[k], event: i % 2 ? "Salı Halı Saha" : "Pazar Ligi Maçı" });
  }
  return out;
}

/* ---------- mevkiler ---------- */
/* ---------- keşfet ---------- */
// "3 dk önce" biçiminde göreli zaman
export function timeAgo(iso, now = Date.now()) {
  const fark = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (fark < 60) return t("şimdi");
  if (fark < 3600) return Math.floor(fark / 60) + " " + t("dk önce");
  if (fark < 86400) return Math.floor(fark / 3600) + " " + t("sa önce");
  if (fark < 604800) return Math.floor(fark / 86400) + " " + t("gün önce");
  return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}
export const SEED_POSTS = [
  { id: "po1", userId: "zeynep", name: "Zeynep Arslan", createdAt: new Date(Date.now() - 35 * 60000).toISOString(),
    caption: "Bu sezon yeni takım arıyorum — pas kalitesine güvenim tam. Vitrinim aşağıda 👇",
    image: null, likes: ["ozan", "murat"], attach: true,
    listing: { cat: 3, positions: ["pasor"], rating: 4.9, rel: 98 } },
  { id: "po2", userId: "ozan", name: "Ozan Demir", createdAt: new Date(Date.now() - 5 * 3600000).toISOString(),
    caption: "Dün akşamki maçtan sonra üçlük çalışması 🏀 Hafta içi akşam açığım, gelen olursa yazsın.",
    image: null, likes: ["zeynep"], attach: false, listing: null },
  { id: "po3", userId: "murat", name: "Murat Şahin", createdAt: new Date(Date.now() - 26 * 3600000).toISOString(),
    caption: "İlk 10 maçım doldu, sıradaki hedef 50 🎯", image: null, likes: [], attach: false, listing: null },
];

/* ---------- transfer pazarı ---------- */
// Oyuncu arz ilanları: kişi kendini vitrine çıkarır; puan/istatistik profilden otomatik gelir.
export const SEED_MARKET = [
  { id: "pl1", userId: "murat", name: "Murat Şahin", rating: 4.2, count: 9, rel: 78,
    cat: 1, positions: ["forvet"], days: [4, 6], district: "Etimesgut",
    bio: "Hızlıyım, bitiriciyim. Perşembe-Cumartesi akşamları müsaidim." },
  { id: "pl2", userId: "zeynep", name: "Zeynep Arslan", rating: 4.9, count: 51, rel: 98,
    cat: 3, positions: ["pasor"], days: [2, 4], district: "Çankaya",
    bio: "Lig tecrübem var, düzenli takım arıyorum." },
  { id: "pl3", userId: "ozan", name: "Ozan Demir", rating: 4.5, count: 21, rel: 90,
    cat: 2, positions: ["guard"], days: [0, 3, 5], district: "Keçiören",
    bio: "Şutum iyidir, savunmada koşarım. Hafta içi akşam uygunum." },
];
export function marketFilter(list, { cat = 0, district = "Tümü", q = "" } = {}) {
  const n = String(q || "").toLocaleLowerCase("tr").trim();
  return (list || []).filter((p) =>
    (!cat || p.cat === cat) &&
    (district === "Tümü" || p.district === district) &&
    (!n || p.name.toLocaleLowerCase("tr").includes(n) || String(p.bio || "").toLocaleLowerCase("tr").includes(n)));
}

export const POSITIONS = {
  1: [{ id: "kaleci", label: "Kaleci", icon: "🧤" }, { id: "defans", label: "Defans", icon: "🛡️" }, { id: "orta", label: "Orta saha", icon: "🔁" }, { id: "forvet", label: "Forvet", icon: "🎯" }],
  2: [{ id: "guard", label: "Guard", icon: "🏀" }, { id: "forvet_b", label: "Forvet", icon: "🏀" }, { id: "pivot", label: "Pivot", icon: "🏀" }],
  3: [{ id: "pasor", label: "Pasör", icon: "🏐" }, { id: "smacor", label: "Smaçör", icon: "🏐" }, { id: "orta_v", label: "Orta oyuncu", icon: "🏐" }, { id: "libero", label: "Libero", icon: "🏐" }],
};
export const ALL_POSITIONS = Object.values(POSITIONS).flat();
export const posLabel = (id) => t(id === "farketmez" ? "Farketmez" : (ALL_POSITIONS.find((p) => p.id === id) || { label: id }).label);
export const posIcon = (id) => (ALL_POSITIONS.find((p) => p.id === id) || { icon: "•" }).icon;

// ev.needs = {mevki: kota}, ev.filledPos = {mevki: dolu}; serbest kontenjan = needed - kotalar
export function positionSlots(ev) {
  const needs = ev.needs || {}; const filledPos = ev.filledPos || {};
  const specified = Object.values(needs).reduce((a, b) => a + Number(b), 0);
  const free = Math.max(0, (ev.needed || 0) - specified);
  const freeUsed = Object.entries(filledPos).filter(([p]) => !(p in needs)).reduce((a, [, v]) => a + Number(v), 0);
  const slots = Object.entries(needs).map(([id, quota]) => ({ id, label: posLabel(id), icon: posIcon(id), quota: Number(quota), filled: Number(filledPos[id] || 0) }));
  if (free > 0) slots.push({ id: "farketmez", label: "Farketmez", icon: "•", quota: free, filled: freeUsed });
  return slots;
}
export const openPositions = (ev) => positionSlots(ev).filter((s) => s.filled < s.quota);
/* Hızlı katılım (sunucu: supabase/hizli-katilim.sql — aynı kural): en az 5 maç ve yumuşatılmış güvenilirlik
   (katıldı + 4) / (toplam + 4) ≥ %85. Yeni oyuncu (<5 maç) normal başvuruya düşer. */
export const HIZLI_ESIK = 85;
export function hizliUygun(u) {
  const j = Number((u && u.joined) || 0), n = Number((u && u.noShow) || 0), total = j + n;
  return total >= 5 && ((j + 4) * 100) / (total + 4) >= HIZLI_ESIK;
}
// Bu oyuncu bu ilana onay beklemeden girer mi? Rakip ilanı, dolu maç ve dolu mevki kotası → hayır.
// position: seçilen mevki (null = "farketmez"); verilmezse (undefined) herhangi bir açık yer yeter (maç detayı düğmesi).
export function hizliKatilim(ev, u, position) {
  if (!ev || !ev.hizli || ev.kind === "rakip" || (ev.status && ev.status !== "acik")) return false;
  if ((ev.filled || 0) >= (ev.needed || 0) || !hizliUygun(u)) return false;
  const slots = positionSlots(ev);
  if (slots.length === 0) return true;
  // filledPos (v_event_position_fill) mevkisiz katılımcıyı saymaz; sunucu (mevki_yer_var) sayar. Serbest yer doluluğunu
  // toplam kadrodan kotalı mevkileri düşerek hesapla ki "Katıl · yerim kesin" boş görünen ama dolu yere söz vermesin.
  const needs = ev.needs || {}, fp = ev.filledPos || {};
  const kotali = Object.keys(needs).reduce((a, k) => a + Number(fp[k] || 0), 0);
  const serbestDolu = Math.max(0, (ev.filled || 0) - kotali);
  const acik = (s) => s.filled < s.quota && (s.id !== "farketmez" || serbestDolu < s.quota);
  if (position === undefined) return slots.some(acik);
  const slot = position && needs[position] != null ? position : "farketmez";
  return slots.some((s) => s.id === slot && acik(s));
}
export function needsSummary(ev) {
  const open = openPositions(ev).filter((s) => s.id !== "farketmez");
  return open.length ? open.map((s) => `${s.icon} ${s.quota - s.filled} ${s.label.toLowerCase()}`).join(" · ") : null;
}
/* "Önizle ve yayınla" (CreateScreen 3. adım): formdan, oyuncuların akışta göreceği kartın verisi.
   Kart Ana sayfadaki EventCard'ın kendisidir (components/AkisKart.js); burada yalnız veri kurulur.
   mine:false → oyuncunun gözünden ("SENİN" etiketi yok, organizatör adı ve güven rozeti görünür). */
export function onizlemeEv(f, user) {
  const rakip = f.kind === "rakip";
  const price = f.priceMode === "ucretsiz" ? 0 : Number(f.price) || 0;
  return {
    id: "onizleme", kind: rakip ? "rakip" : "oyuncu", status: "acik",
    title: (f.title || "").trim() || (rakip ? "" : "Başlıksız ilan"), teamName: f.teamName || "",
    cat: Number(f.cat), format: f.format || null, level: f.level || "Farketmez",
    city: f.city, district: f.district || null, venue: f.venue || "", venueMode: f.venueMode || null, costMode: f.costMode || null,
    dateISO: f.dateISO, time: f.time, weekday: f.weekday, date: f.time ? fmtEventDate(f.dateISO, f.time) : "",
    recurrence: rakip ? "yok" : f.recurrence || "yok",
    capacity: Number(f.capacity) || 0, needed: rakip ? 1 : Number(f.needed) || 0, filled: 0,
    needs: rakip ? {} : f.needs || {}, filledPos: {}, price,
    gorev: { hakem: !!f.gorevHakem, medya: !!f.gorevMedya }, hizli: !!f.hizli,
    mine: false, joined: false, org: user || null,
  };
}
/* Eksik Alarmı erişim tahmini (supabase/alarm-erisim.sql → alarm_erisim_tahmini): sunucu sayıyı kaba kovaya
   yuvarlar: "0" | "1-4" | "5-9" | "10+" | "50+" | "100+". az = 10'un altı (uyarı + "Tüm şehre aç" önerisi). */
export const ERISIM_KOVALARI = ["0", "1-4", "5-9", "10+", "50+", "100+"];
export function erisimBilgi(kova) {
  if (!ERISIM_KOVALARI.includes(kova)) return null;
  return { kova, sifir: kova === "0", az: kova === "0" || kova === "1-4" || kova === "5-9", metin: kova === "0" ? "0" : `~${kova.replace("-", "–")}` };
}
// İlan başına "tüm şehre aç" ancak sayıyı gerçekten artırıyorsa önerilir
// Türkçe yönelme eki: "İstanbul" → "İstanbul'a", "Ankara" → "Ankara'ya", "İzmir" → "İzmir'e"
export function yonelme(ad) {
  const s = String(ad || "").trim();
  if (!s) return s;
  const unluler = s.toLocaleLowerCase("tr").match(/[aıoueiöü]/g) || [];
  const son = unluler[unluler.length - 1] || "e";
  const ek = "aıou".includes(son) ? "a" : "e";
  return /[aıoueiöüAIOUEİÖÜ]$/.test(s) ? `${s}'y${ek}` : `${s}'${ek}`;
}
// Demo kipi (sunucusuz): sabah maçında az erişim, akşam maçında daha çok — önizleme ekranı denenebilsin
export function demoErisim(f) {
  const saat = Number(String((f && f.time) || "21").split(":")[0]);
  return saat < 17 ? { ilce: "5-9", il: "50+" } : { ilce: "10+", il: "50+" };
}
export const erisimArtar = (ilce, il) => ERISIM_KOVALARI.indexOf(il) > ERISIM_KOVALARI.indexOf(ilce);
export const matchesMyPositions = (ev, mine) => openPositions(ev).some((s) => s.id === "farketmez" || (mine || []).includes(s.id));

/* Akış kartı uygunluk satırı (Ana sayfa): oyuncu kartı açmadan "bana yer var mı?" sorusunun cevabını görür.
   eslesen: oyuncunun mevkilerinden açık kotası olanlar (etiket) · hizli: onay beklemeden girer (hizliKatilim)
   mevkiDolu: oyuncunun mevkisi var ama ne mevki kotası ne serbest yer açık · uygun: "Bana uygun" süzgecine girer */
export function akisUygunluk(ev, u) {
  const bos = { eslesen: [], hizli: false, mevkiDolu: false, uygun: false };
  if (!ev || ev.kind === "rakip" || ev.mine || ev.joined || ev.status === "doldu" || ev.status === "iptal") return bos;
  const mine = (u && u.positions) || [];
  const acik = openPositions(ev);
  const eslesen = acik.filter((s) => s.id !== "farketmez" && mine.includes(s.id)).map((s) => s.label);
  const hizli = hizliKatilim(ev, u);
  // Serbest yer: filledPos mevkisiz katılımcıyı saymaz; toplam kadrodan kotalı mevkileri düşerek say (hizliKatilim / sunucu mevki_yer_var ile aynı)
  const needs = ev.needs || {}, fp = ev.filledPos || {};
  const serbestDolu = Math.max(0, (ev.filled || 0) - Object.keys(needs).reduce((a, k) => a + Number(fp[k] || 0), 0));
  const serbest = acik.some((s) => s.id === "farketmez" && serbestDolu < s.quota);
  const mevkiDolu = mine.length > 0 && eslesen.length === 0 && !serbest && acik.some((s) => s.id !== "farketmez");
  return { eslesen, hizli, mevkiDolu, uygun: mine.length > 0 && (eslesen.length > 0 || serbest || hizli) };
}
/* Akış sırası: başlıklı gruplar içinde oyuncunun mevkisi aranan maçlar öne; grup içindeki saat sırası korunur (kararlı). */
export function uygunlariOneAl(gruplu, u) {
  const out = []; let tampon = [];
  const bosalt = () => {
    const on = tampon.filter((e) => akisUygunluk(e, u).eslesen.length > 0);
    out.push(...on, ...tampon.filter((e) => !on.includes(e))); tampon = [];
  };
  (gruplu || []).forEach((x) => { if (x && x.kind === "baslik") { bosalt(); out.push(x); } else tampon.push(x); });
  bosalt();
  return out;
}
/* Öne çıkan lig kartı ve boş saat satırı akışta 3. maç kartından sonra; daha az kart varsa sona.
   Hiç maç kartı yoksa liste boş kalır (boş durum görünür), ekler ayrıca alt bilgide gösterilir. */
export function akisaEkle(gruplu, ekler, sonra = 3) {
  const eklenecek = (ekler || []).filter(Boolean);
  if (!eklenecek.length) return gruplu;
  const out = []; let kart = 0, kondu = false;
  (gruplu || []).forEach((x) => {
    out.push(x);
    if (x && x.kind !== "baslik" && x.kind !== "lig") { kart++; if (kart === sonra && !kondu) { out.push(...eklenecek); kondu = true; } }
  });
  if (!kondu && kart > 0) out.push(...eklenecek);
  return out;
}
// Misafir eklerken mevki çipleri: branşın mevkileri + kaç kişi eksik (ev.needs − ev.filledPos).
// missing > 0 → sarı rozet; ihtiyaçta olup dolmuş → full (soluk ama seçilebilir).
export function guestPositionOptions(ev) {
  const needs = ev.needs || {}; const filledPos = ev.filledPos || {};
  return (POSITIONS[ev.cat] || []).map((p) => {
    const quota = Number(needs[p.id] || 0);
    const missing = Math.max(0, quota - Number(filledPos[p.id] || 0));
    return { id: p.id, label: p.label, icon: p.icon, missing, full: quota > 0 && missing === 0 };
  });
}
export const positionAvailable = (ev, pos) => { const s = positionSlots(ev).find((x) => x.id === (pos || "farketmez")); return s ? s.filled < s.quota : openPositions(ev).some((x) => x.id === "farketmez"); };

/* ---------- rakip bul ---------- */
export const FORMATS = ["5v5", "6v6", "7v7", "8v8", "11v11"];
export const VENUE_MODES = [["bizde", "Saha bizde"], ["sizde", "Saha sizde"], ["farketmez", "Farketmez"]];
export const COST_MODES = [["yari_yariya", "Ücret yarı yarıya"], ["biz", "Biz karşılarız"], ["siz", "Siz karşılarsınız"], ["ucretsiz", "Ücretsiz"]];
// Oyuncu ilanında ücret biçimi: organizatör bilerek seçer (varsayılan yok)
export const PRICE_MODES = [["ucretsiz", "Ücretsiz"], ["kisi", "Kişi başı ₺"], ["bol", "Toplamı böl"]];
// Düzenleme/tekrarda mevcut ilandan biçim çıkarılır; yeni ilanda null (seçilmemiş)
export const priceModeOf = (ev) => {
  if (!ev) return null;
  if (Number(ev.totalCost) > 0) return "bol";
  if (ev.price == null || ev.price === "") return null;   // ücret bilinmiyor (ör. boş saat şablonu) → organizatör seçer
  return Number(ev.price) > 0 ? "kisi" : "ucretsiz";
};
// Ücret eksik mi? Biçim seçilmemiş ya da seçilen biçimin tutarı girilmemiş
export const priceMissing = (f) => {
  if (!f || !f.priceMode) return true;
  if (f.priceMode === "kisi") return !(Number(f.price) > 0);
  if (f.priceMode === "bol") return !(Number(f.totalCost) > 0);
  return false;
};
// Organizatörün en son açtığı oyuncu ilanının kişi başı ücreti (öneri çipi için); yoksa null
export const lastOwnPrice = (events) => {
  const own = (events || []).filter((e) => e && e.mine && (e.kind || "oyuncu") !== "rakip" && e.dateISO);
  if (!own.length) return null;
  const last = own.reduce((a, b) => (`${b.dateISO} ${b.time || ""}` > `${a.dateISO} ${a.time || ""}` ? b : a));
  return Number(last.price) > 0 ? Number(last.price) : null;
};
export const venueModeLabel = (m) => t((VENUE_MODES.find(([id]) => id === m) || [null, "Saha konuşulur"])[1]);
export const costModeLabel = (m) => t((COST_MODES.find(([id]) => id === m) || [null, "Ücret konuşulur"])[1]);
export const isRakip = (ev) => ev.kind === "rakip";

/* ---------- maç detayı: üst bilgi şeridi ve Saha kartı ---------- */
// Şerit sütunları [ikon, etiket, metin]; etiket ve içerik aynı dizide durur ki kaymasın.
// Oyuncu ilanı: TARİH · FORMAT · SEVİYE. Rakip ilanı: TARİH · FORMAT · MASRAF. Ücret Saha kartında.
export function bilgiSeridi(ev) {
  const fmt = ev.format ? formatLabel(ev.cat, ev.format) : "";
  if (ev.kind === "rakip") {
    return [
      ["calendar-outline", "TARİH", ev.date || "—"],
      ["people-outline", "FORMAT", [fmt, ev.level].filter(Boolean).join(" · ") || "—"],
      ["cash-outline", "MASRAF", costModeLabel(ev.costMode)],
    ];
  }
  return [
    ["calendar-outline", "TARİH", ev.date || "—"],
    ["people-outline", "FORMAT", fmt || "—"],
    ["trophy-outline", "SEVİYE", ev.level || "—"],
  ];
}
// Sahanın haritada iğnesi var mı (Türkiye enlem aralığı; boş ya da 0 koordinat iğnesiz sayılır)
export const sahaIgneli = (ev) => !!ev && ev.venueLat > 35 && ev.venueLat < 43 && ev.venueLng != null;
// Saha kartının hali: bos (saha yok) | igneli | ignesiz; pasif: iptal/oynanmış maçta kart soluk, 'Yol tarifi' gizli
export function sahaKarti(ev) {
  const bos = !String(ev.venue || "").trim();
  const pasif = ev.status === "iptal" || ev.status === "tamamlandi" || !!ev.ended;
  const yer = [ev.district, ev.city].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", ");
  const ucret = ev.kind === "rakip" ? costModeLabel(ev.costMode) : Number(ev.price) > 0 ? `${ev.price}₺/${t("kişi")}` : t("Ücretsiz");
  return {
    hal: bos ? "bos" : sahaIgneli(ev) ? "igneli" : "ignesiz",
    pasif, yer, ucret,
    yolTarifi: !bos && !pasif,
  };
}
export const teamLabel = (who) => (who && (who.teamName || who.name)) || "Takım";

/* ---------- sohbet+: tepkiler ve yanıtlar ---------- */
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "⚽", "🔥"];
// Kullanıcı başına tek tepki: aynı emojiye ikinci dokunuş kaldırır, farklı emoji taşır
export function toggleReaction(reactions, emoji, user) {
  const out = {};
  let removedSame = false;
  for (const [e, list] of Object.entries(reactions || {})) {
    const filtered = list.filter((v) => v.id !== user.id);
    if (list.length !== filtered.length && e === emoji) removedSame = true;
    if (filtered.length) out[e] = filtered;
  }
  if (!removedSame) out[emoji] = [...(out[emoji] || []), { id: user.id, name: user.name }];
  return out;
}
export function myReaction(reactions, meId = "me") {
  for (const [e, list] of Object.entries(reactions || {})) if (list.some((v) => v.id === meId)) return e;
  return null;
}
// Görünüm sırası: çok olan önde, eşitse emoji listesindeki sıra
export const reactionList = (reactions) =>
  Object.entries(reactions || {}).filter(([, l]) => l && l.length)
    .sort((a, b) => b[1].length - a[1].length || REACTION_EMOJIS.indexOf(a[0]) - REACTION_EMOJIS.indexOf(b[0]));
// Yanıt kutusu için özet (name null → "Sen" olarak gösterilir)
export const replyPreview = (m) => ({
  id: m.id, dbId: m.dbId || null,
  name: m.from === "me" ? null : (m.name || null),
  text: String(m.text || (m.image ? "📷 Fotoğraf" : "")).slice(0, 90),
});

/* ---------- anket ---------- */
export const POLL_TEMPLATES = [
  { label: "📅 Gün seçimi", q: "Bu hafta hangi gün oynayalım?", options: ["Cuma", "Cumartesi", "Pazar"], multiple: false },
  { label: "🕘 Saat seçimi", q: "Hangi saatler uyar?", options: ["20:00", "21:00", "22:00"], multiple: true },
  { label: "🙋 Var mısın?", q: "Bu hafta var mısın?", options: ["Varım", "Yokum", "Belli değil"], multiple: false },
  { label: "👕 Forma", q: "Forma rengi?", options: ["Beyaz", "Koyu", "Yelek dağıtırız"], multiple: false },
];
export const OPTION_IDS = ["a", "b", "c", "d", "e", "f"];
export const pollVoters = (poll) => new Set(Object.values(poll.votes || {}).flat().map((v) => v.id)).size;

/* ---------- var mısın (sabit kadro) ---------- */
export const VARMISIN_OPTIONS = [{ id: "varim", text: "Varım ✅" }, { id: "yokum", text: "Yokum ❌" }, { id: "belirsiz", text: "Belli değil 🤔" }];
// Demo: seri grubundaki var mısın anketinden özet + önerilen eksik
export function availabilityFor(ev, chats) {
  if (!ev.seriesId) return null;
  const g = chats.find((c) => c.type === "grup" && (c.eventId === ev.id || (c.seriesId && c.seriesId === ev.seriesId)));
  const msg = g && g.msgs.find((m) => m.poll && m.poll.kind === "varmisin" && m.poll.eventId === ev.id);
  const poll = msg ? msg.poll : null;
  const members = (g && g.members ? g.members : []).filter((m) => m.role !== "organizator");
  const votes = poll ? poll.votes || {} : {};
  const voters = new Set(Object.values(votes).flat().map((v) => v.id));
  const varim = (votes.varim || []).length, yokum = (votes.yokum || []).length, belirsiz = (votes.belirsiz || []).length;
  const cevapsiz = members.filter((m) => !voters.has(m.id)).length;
  const inSet = new Set(["me", ...(votes.varim || []).map((v) => v.id), ...members.filter((m) => m.via === "uygulama").map((m) => m.id)]);
  const suggested = Math.max(ev.capacity - (ev.offlineRegulars || 0) - inSet.size, ev.filled, 0);
  const mine = Object.entries(votes).find(([, vs]) => vs.some((v) => v.id === "me"));
  return { asked: !!poll || !!ev.availabilityAsked, pollId: poll ? poll.id : null, pollClosed: !!(poll && poll.closed), chatId: g ? g.id : null, varim, yokum, belirsiz, cevapsiz, suggested, myAnswer: mine ? mine[0] : null };
}

/* ---------- ödeme takibi ---------- */
export const PAYMENT_LABEL = { bekliyor: "Bekliyor", odedim: "Ödedim (onay bekliyor)", odendi: "Ödendi ✓", muaf: "Muaf" };
export function paymentSummary(list) {
  const total = list.length, paid = list.filter((p) => p.status === "odendi" || p.status === "muaf").length;
  const pending = list.filter((p) => p.status === "bekliyor" || p.status === "odedim").reduce((a, p) => a + Number(p.amount), 0);
  return { total, paid, pending };
}
export const isValidIban = (v) => /^TR\d{24}$/.test(String(v || "").replace(/\s/g, "").toUpperCase());
export const formatIban = (v) => String(v || "").replace(/\s/g, "").toUpperCase().replace(/(.{4})/g, "$1 ").trim();
/* IBAN mod-97 (ISO 13616): ilk 4 karakter sona, harfler A=10…Z=35, kalan 1 olmalı */
export function ibanChecksumOk(v) {
  const raw = String(v || "").replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(raw)) return false;
  const moved = raw.slice(4) + raw.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const n = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of n) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}
/* Giriş sırasında IBAN alanı: "TR" ön eki sabit, yalnız rakam, 4'lü gruplama (en çok 26 karakter) */
export function maskIban(v) {
  const digits = String(v || "").toUpperCase().replace(/^\s*T?R?/, "").replace(/\D/g, "").slice(0, 24);
  return formatIban("TR" + digits);
}
/* Satır içi hata metni (null = geçerli). Boş IBAN ayrıca "zorunlu" kuralıyla ele alınır. */
export function ibanError(v) {
  const raw = String(v || "").replace(/\s/g, "").toUpperCase();
  if (!raw || raw === "TR") return null;
  if (!/^TR\d*$/.test(raw)) return "IBAN TR ile başlamalı ve yalnız rakam içermeli";
  if (raw.length < 26) return `IBAN 26 karakter olmalı (${raw.length}/26)`;
  if (!ibanChecksumOk(raw)) return "IBAN geçersiz — rakamları kontrol et";
  return null;
}

/* ---------- spor formatları (kadro sayısı formattan gelir) ---------- */
export const SPORT_FORMATS = {
  1: [{ id: "5v5", label: "5v5", players: 10 }, { id: "6v6", label: "6v6", players: 12 }, { id: "7v7", label: "7v7", players: 14 }, { id: "8v8", label: "8v8", players: 16 }, { id: "11v11", label: "11v11", players: 22 }],
  2: [{ id: "3x3", label: "3x3", players: 6 }, { id: "5v5", label: "5v5", players: 10 }],
  3: [{ id: "2v2", label: "2v2 · Plaj", players: 4 }, { id: "4v4", label: "4v4", players: 8 }, { id: "6v6", label: "6v6", players: 12 }],
  4: [{ id: "1v1", label: "Tekler · 1v1", players: 2 }, { id: "2v2", label: "Çiftler · 2v2", players: 4 }],
};
export const DEFAULT_FORMAT = { 1: "7v7", 2: "5v5", 3: "6v6", 4: "1v1" };
export const sportFormats = (cat) => SPORT_FORMATS[Number(cat)] || SPORT_FORMATS[1];
export const formatInfo = (cat, id) => sportFormats(cat).find((f) => f.id === id) || null;
export const formatLabel = (cat, id) => { const f = formatInfo(cat, id); return f ? t(f.label) : id || ""; };
export const formatPlayers = (cat, id) => { const f = formatInfo(cat, id); return f ? f.players : null; };
// Kadro sayısından format tahmini (eski kayıtlar için)
export const inferFormat = (cat, capacity) => { const f = sportFormats(cat).find((x) => x.players === Number(capacity)); return f ? f.id : DEFAULT_FORMAT[Number(cat)] || null; };

/* ---------- güvenilirlik gösterimi ---------- */
// 5 maçtan az: "Yeni oyuncu · N maç"; sonrası yumuşatılmış yüzde (ilk maçta gelmeyen %0 görünmesin)
export function relInfo(u) {
  const joined = Number(u.joined || 0), noShow = Number(u.noShow || 0), total = joined + noShow;
  if (u.joined == null && u.noShow == null) return { pct: u.rel == null ? 100 : u.rel, isNew: false, matches: null, text: `%${u.rel == null ? 100 : u.rel}` };
  if (total < 5) return { pct: null, isNew: true, matches: total, text: `Yeni · ${total} maç` };
  const pct = Math.round(((joined + 4) / (total + 4)) * 100);
  return { pct, isNew: false, matches: total, text: `%${pct}` };
}
/* Güven puanı (sunucuda hesaplanır: katılım %60 + ödeme düzeni %25 + oyuncu puanı %15).
   null → henüz yeterli maç yok ("Yeni"). Renk ve etiket tek yerden. */
export function guvenInfo(u) {
  const p = u && u.guven != null ? Number(u.guven) : null;
  if (p == null) { const r = relInfo(u || {}); return { puan: null, etiket: "Yeni", renk: C.faint, zemin: C.chalk, isNew: true, text: r.isNew ? r.text : "Yeni" }; }
  if (p >= 90) return { puan: p, etiket: "Çok güvenilir", renk: C.pitch, zemin: C.pitchSoft, isNew: false, text: `${p}` };
  if (p >= 75) return { puan: p, etiket: "Güvenilir", renk: C.kit, zemin: C.kitSoft, isNew: false, text: `${p}` };
  return { puan: p, etiket: "Dikkat", renk: C.danger, zemin: "rgba(208,74,74,0.12)", isNew: false, text: `${p}` };
}
export const relColor = (u) => { const r = relInfo(u); return r.isNew ? C.faint : r.pct < 85 ? C.kit : C.pitch; };

/* ---------- başvuru kartı (organizatör) ----------
   Tek güven şeridi: profildeki 'Güven puanı' ile aynı sayı (guvenInfo). Puansız oyuncuya yıldız/0 gösterilmez. */
export function basvuruGuven(u) {
  const w = u || {};
  const g = guvenInfo(w), r = relInfo(w);
  const mac = r.matches != null ? `${r.matches} ${t("maç")}` : null;
  const gelmedi = Number(w.noShow || 0);
  const gelmediText = gelmedi > 0 ? `${gelmedi} ${t("kez gelmedi")}` : null;
  const yildiz = Number(w.count || 0) > 0 && Number(w.rating || 0) > 0 ? `★${Number(w.rating).toFixed(1)}` : null;
  const parca = (a) => a.filter(Boolean).join(" · ");
  if (g.isNew) return { tur: "yeni", dikkat: false, renk: C.kit, zemin: C.kitSoft, simge: "leaf-outline", text: parca([t("Yeni oyuncu"), mac, gelmediText]) };
  if (g.etiket === "Dikkat") return { tur: "dikkat", dikkat: true, renk: C.danger, zemin: g.zemin, simge: "warning", text: parca([`${g.puan} ${t("Dikkat")}`, gelmediText, mac]) };
  return { tur: "guvenilir", dikkat: false, renk: g.renk, zemin: g.zemin, simge: "shield-checkmark", text: parca([`${g.puan} ${t(g.etiket)}`, mac, yildiz]) };
}
const SEVIYE_SIRA = { "Başlangıç": 1, "Orta": 2, "İleri": 3 };
// Oyuncunun (branşa özel, yoksa genel) seviyesi ile maçın seviyesi. Seviyesi yoksa null.
export function seviyeUyumu(u, ev) {
  const oyuncu = (u && u.catLevels && ev && u.catLevels[ev.cat]) || (u && u.level);
  if (!SEVIYE_SIRA[oyuncu]) return null;
  const mac = ev && ev.level;
  if (!SEVIYE_SIRA[mac]) return { uyumlu: null, text: `${t("Seviye")}: ${t(oyuncu)}` };
  if (oyuncu === mac) return { uyumlu: true, text: `${t("Seviye uyumlu")} · ${t(mac)}` };
  return { uyumlu: false, text: `${t("Seviye")}: ${t(oyuncu)} (${t("maç")}: ${t(mac)})` };
}
export const kalanYer = (ev) => Math.max(0, Number((ev && ev.needed) || 0) - Number((ev && ev.filled) || 0));
// Bekleyen (en eski önce) · Kadroda · Diğer (karşı taraf bekleniyor, reddedildi, geri çekti)
export function basvuruGruplari(apps) {
  const zaman = (a) => (a.createdAt ? new Date(a.createdAt).getTime() : 0);
  const liste = apps || [];
  return {
    bekleyen: liste.filter((a) => a.status === "beklemede").sort((x, y) => zaman(x) - zaman(y)),
    kadroda: liste.filter((a) => a.status === "onaylandi"),
    diger: liste.filter((a) => a.status !== "beklemede" && a.status !== "onaylandi"),
  };
}
// Toplu onay önerisi: en eski bekleyenlerden kalan yer kadar; ⚠ (Dikkat) işaretliler önerilmez
export function onerilenBasvurular(bekleyen, kalan) {
  const n = Math.max(0, Number(kalan) || 0);
  return (bekleyen || []).filter((a) => a.who && typeof a.who === "object" && !basvuruGuven(a.who).dikkat).slice(0, n);
}

export function buildTeamInvite(ev, user) {
  return [
    `⚽ Ekibimizi Eksik Var'a taşıyorum: "${ev.title}"`,
    `🗓 Her ${GUNLER_UZUN[ev.weekday] || ""} ${ev.time || ""}${ev.venue ? ` · 📍 ${ev.venue}` : ""}`,
    ``,
    `Her hafta "kim var?" diye sormak yerine uygulama soruyor; eksik olursa kendisi buluyor, yoklama ve para takibi de içinde.`,
    `Katıl: ${APP_LINK}/e/${ev.id}?d=${user.username}`,
  ].join("\n");
}

// Mesaj metninden IBAN: { display: "TR12 0006 …", raw: "TR120006…" }
export function extractIban(text) {
  const m = String(text || "").match(/IBAN:\s*(TR[0-9 ]{24,40})/i);
  if (!m) return null;
  const raw = m[1].replace(/\s/g, "").toUpperCase().slice(0, 26);
  return raw.length === 26 ? { raw, display: formatIban(raw) } : null;
}

/* ---------- etkinlik aşaması ---------- */
export function eventPhase(ev) {
  if (ev.status === "iptal") return "iptal";
  if (ev.status === "tamamlandi") return "tamamlandi";
  if (ev.ended) return "oynandi";
  if (ev.dateISO && ev.dateISO === toDateISO(new Date())) return "bugun";
  return ev.status === "doldu" ? "dolu" : "acik";
}

/* ---------- misafir (uygulamasız) oyuncular ---------- */
export const guestKey = (g) => "g:" + g.id;
export const isGuestKey = (id) => String(id).startsWith("g:");
export const guestPlayers = (ev) => (ev.guests || []).filter((g) => g.available !== false).map((g) => ({ id: guestKey(g), name: g.name, rating: 4.0, count: 0, positions: g.gk ? ["kaleci"] : [], guest: true, role: "uye", via: "misafir" }));
export function mapsUrl(ev) {
  // Haritadan iğneyle seçilmişse tam koordinata git; yoksa ada göre ara
  if (ev.venueLat != null && ev.venueLng != null) {
    const ad = encodeURIComponent(ev.venue || "Saha");
    return {
      ios: `http://maps.apple.com/?ll=${ev.venueLat},${ev.venueLng}&q=${ad}`,
      android: `geo:${ev.venueLat},${ev.venueLng}?q=${ev.venueLat},${ev.venueLng}(${ad})`,
    };
  }
  const parts = [ev.venue, ev.district, ev.city].filter(Boolean); const q = encodeURIComponent(parts.filter((x, i) => !parts.slice(0, i).some((p) => p.includes(x))).join(", "));
  return { ios: `http://maps.apple.com/?q=${q}`, android: `https://www.google.com/maps/search/?api=1&query=${q}` };
}

/* ---------- maç özeti (WhatsApp köprüsü) ---------- */
export function buildMatchSummary(ev, { stats = [], mine = false } = {}) {
  const lines = [`⚽ ${ev.title} · ${ev.date}`];
  if (ev.score) lines.push(`🏁 ${ev.score.label}: ${ev.score.home} – ${ev.score.away}`);
  if (ev.mvp) lines.push(`⭐ ${ev.mvp.final ? "MVP" : "MVP (önde)"}: ${ev.mvp.name.split(" ")[0]} (${ev.mvp.votes} oy)`);
  const scorers = stats.filter((x) => x.goals > 0).sort((a, b) => b.goals - a.goals);
  if (scorers.length) lines.push(`⚽ Goller: ${scorers.map((x) => `${x.name.split(" ")[0]} ${x.goals}`).join(", ")}`);
  const assists = stats.filter((x) => x.assists > 0).sort((a, b) => b.assists - a.assists);
  if (assists.length) lines.push(`🎯 Asistler: ${assists.map((x) => `${x.name.split(" ")[0]} ${x.assists}`).join(", ")}`);
  if (mine && ev.payments && ev.payments.length) { const sm = paymentSummary(ev.payments); lines.push(`💳 Ödeme: ${sm.paid}/${sm.total} ödendi${sm.pending ? ` · ${sm.pending}₺ bekliyor` : ""}`); }
  lines.push("", "Eksik Var · kadron eksik kalmasın");
  return lines.join("\n");
}
export const statsFor = (ev) => ev.stats || [];

/* Maç sonu paylaşım kartı (MacSonuKart): görsele girecek her şey tek yerde, saf veri.
   Skor yoksa "Maç oynandı", MVP oylama sürüyorsa "önde" etiketi; adlar kısaltılır (Ali Y.). */
const kisaAd = (ad) => { const p = String(ad || "").trim().split(/\s+/).filter(Boolean); return p.length >= 2 ? `${p[0]} ${p[p.length - 1][0]}.` : (p[0] || ""); };
export function macSonuKarti(ev, { stats = [], roster = [] } = {}) {
  const cat = CATEGORIES.find((c) => c.id === ev.cat);
  const goller = stats.filter((x) => x.goals > 0).sort((a, b) => b.goals - a.goals).slice(0, 6).map((x) => ({ ad: kisaAd(x.name), n: x.goals }));
  const asistler = stats.filter((x) => x.assists > 0).sort((a, b) => b.assists - a.assists).slice(0, 4).map((x) => ({ ad: kisaAd(x.name), n: x.assists }));
  const etiket = (ev.score && ev.score.label) || "";
  const [solE, sagE] = etiket.includes(" – ") ? etiket.split(" – ") : etiket.includes(" - ") ? etiket.split(" - ") : [ev.kind === "rakip" ? (ev.teamName || "Biz") : "Yelekliler", ev.kind === "rakip" ? "Rakip" : "Yeleksizler"];
  return {
    ikon: cat ? cat.icon : "⚽",
    baslik: ev.title || "Maç",
    tarih: ev.date || "",
    yer: [ev.venue, ev.district || ev.city].filter(Boolean).join(" · "),
    skor: ev.score ? { sol: ev.score.home, sag: ev.score.away, solEtiket: solE || "", sagEtiket: sagE || "" } : null,
    mvp: ev.mvp ? { ad: kisaAd(ev.mvp.name), oy: ev.mvp.votes, kesin: !!ev.mvp.final } : null,
    goller, asistler,
    kadroSayi: roster.length || null,
    kadro: roster.slice(0, 14).map((m) => kisaAd(m.name).replace(/ /g, "\u00a0")),   // satır sonunda ad bölünmesin
    alt: "Eksik Var ile organize edildi · eksikvarapp.com",
  };
}

/* ---------- sohbet dosyaları (gizli 'chat' kovası) ----------
   Mesajda dosya, kova içi YOL olarak saklanır ("<uid>/resim-<sohbet>-<zaman>.jpg").
   Eski mesajlarda herkese açık adres var; ikisinden de yolu çıkarırız. Başka adres (demo, yerel uri) → null. */
export function chatYolu(src) {
  const s = String(src || "").trim();
  if (!s) return null;
  const m = s.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/chat\/([^?#]+)/);
  if (m) return m[1];
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
  const yol = s.split("?")[0].replace(/^\/+/, "");
  return yol && yol.indexOf("/") > 0 && yol.indexOf("..") === -1 ? yol : null;
}
// "🎙VOICE|<adres ya da yol>|<sn>" → { src, sec } | null
export function sesParse(text) {
  const t0 = String(text || "");
  const k = t0.indexOf("VOICE|");
  if (k === -1 || k > 6) return null;
  const p = t0.slice(k + 6).split("|");
  return p[0] && (p[0].startsWith("http") || chatYolu(p[0])) ? { src: p[0], sec: p[1] || "0" } : null;
}
