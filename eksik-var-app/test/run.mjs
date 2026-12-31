// Saf mantık testleri: node test/run.mjs  (bağımlılık yok)
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
const here = path.dirname(fileURLToPath(import.meta.url));
// data.js "./theme" içe aktarımını ESM'de çözebilmek için geçici kopya
const tmp = path.join(here, "_data.mjs");
fs.writeFileSync(tmp, fs.readFileSync(path.join(here, "../src/data.js"), "utf8").replace('from "./theme"', 'from "../src/theme.js"').replace('from "./i18n"', 'from "../src/i18n.js"').replace('from "./config"', 'from "../src/config.js"'));
const d = await import(tmp); fs.unlinkSync(tmp);
const lineup = await import("../src/lineup.js");
const jr = await import("../src/journey.js");
const arm = await import("../src/aramaDurum.js");
let n = 0; const t = (name, fn) => { fn(); n++; console.log("✓", name); };

t("NOTIF_META: seri_acilamadi bildirimi simgeli", () => { assert.ok(d.NOTIF_META.seri_acilamadi.icon); });
t("normalizePhone: Türkiye cep biçimleri", () => {
  for (const x of ["0532 123 45 67", "532 123 45 67", "+90 532 123 45 67", "905321234567"]) assert.equal(d.normalizePhone(x), "+905321234567");
  assert.equal(d.normalizePhone("0212 555 66 77"), null); assert.equal(d.normalizePhone("abc"), null);
});
t("formatIban / isValidIban / extractIban", () => {
  assert.equal(d.isValidIban("TR12 0006 4000 0011 2345 6789 01"), true); assert.equal(d.isValidIban("TR12"), false);
  assert.equal(d.extractIban("💳 Saha ücreti 150₺ · IBAN: TR12 0006 4000 0011 2345 6789 01 (Ali)").raw, "TR120006400000112345678901");
  assert.equal(d.extractIban("merhaba"), null);
});
t("relInfo: yeni oyuncu ve yumuşatma", () => {
  assert.equal(d.relInfo({ joined: 0, noShow: 1 }).isNew, true);
  assert.equal(d.relInfo({ joined: 4, noShow: 0 }).text, "Yeni · 4 maç");
  const r = d.relInfo({ joined: 5, noShow: 1 }); assert.equal(r.isNew, false); assert.ok(r.pct >= 85 && r.pct <= 95, "yumuşatılmış: " + r.pct);
  assert.equal(d.relInfo({ rel: 92 }).text, "%92");
});
t("positionSlots / matchesMyPositions", () => {
  const ev = { needed: 3, needs: { kaleci: 1, defans: 1 }, filledPos: { defans: 1 } };
  const slots = d.positionSlots(ev);
  assert.deepEqual(slots.map((s) => [s.id, s.filled, s.quota]), [["kaleci", 0, 1], ["defans", 1, 1], ["farketmez", 0, 1]]);
  assert.equal(d.matchesMyPositions(ev, ["forvet"]), true);      // serbest yer var
  assert.equal(d.matchesMyPositions({ needed: 1, needs: { kaleci: 1 }, filledPos: {} }, ["forvet"]), false);
});
t("guestPositionOptions: misafir mevki çipleri ve eksik rozetleri", () => {
  const ev = { cat: 1, needed: 3, needs: { kaleci: 1, defans: 1, forvet: 1 }, filledPos: { defans: 1 } };
  const o = d.guestPositionOptions(ev);
  assert.deepEqual(o.map((x) => x.id), ["kaleci", "defans", "orta", "forvet"]);   // futbolun 4 mevkisi de seçilebilir (Alert'teki 3 düğme sınırı yok)
  assert.deepEqual(o.map((x) => [x.missing, x.full]), [[1, false], [0, true], [0, false], [1, false]]);
  assert.equal(d.guestPositionOptions({ cat: 3, needs: { libero: 2 }, filledPos: { libero: 1 } }).find((x) => x.id === "libero").missing, 1);
  assert.deepEqual(d.guestPositionOptions({ cat: 99 }), []);                       // mevkisiz branş → satır gizlenir
  assert.equal(d.guestPositionOptions({ cat: 1 }).every((x) => x.missing === 0 && !x.full), true);
});
t("sportFormats / inferFormat", () => {
  assert.equal(d.formatPlayers(4, "1v1"), 2); assert.equal(d.formatPlayers(2, "3x3"), 6);
  assert.equal(d.inferFormat(1, 14), "7v7"); assert.equal(d.inferFormat(4, 2), "1v1");
});
t("fmtEventDate: bugün / yarın / tam tarih", () => {
  const days = d.nextDates(3);
  assert.ok(d.fmtEventDate(days[0].iso, "21:00").startsWith("Bugün"));
  assert.ok(d.fmtEventDate(days[1].iso, "21:00").startsWith("Yarın"));
  assert.match(d.fmtEventDate(days[2].iso, "21:00"), /^[A-ZÇŞİĞÜÖ][a-zçşığüö]{2} \d{1,2} [A-ZÇŞİĞÜÖ][a-zçşığüö]{2} · 21:00$/);
});
t("eventPhase", () => {
  assert.equal(d.eventPhase({ status: "iptal" }), "iptal");
  assert.equal(d.eventPhase({ status: "tamamlandi" }), "tamamlandi");
  assert.equal(d.eventPhase({ status: "acik", ended: true }), "oynandi");
  assert.equal(d.eventPhase({ status: "doldu", dateISO: "2000-01-01" }), "dolu");
});
t("makeTeams: kaleciler ayrı, mevki dengeli, boyut farkı ≤ 1", () => {
  const P = Array.from({ length: 13 }, (_, i) => ({ id: "p" + i, name: "O" + i, rating: 3.5 + (i % 5) * 0.3, positions: i < 2 ? ["kaleci"] : i < 6 ? ["defans"] : i < 10 ? ["orta"] : ["forvet"] }));
  for (let k = 0; k < 50; k++) {
    const { A, B } = lineup.makeTeams(P, "dengeli");
    const c = (T, pos) => T.filter((p) => p.positions.includes(pos)).length;
    assert.equal(c(A, "kaleci"), 1); assert.equal(c(B, "kaleci"), 1);
    assert.ok(Math.abs(c(A, "defans") - c(B, "defans")) <= 1); assert.ok(Math.abs(A.length - B.length) <= 1);
    assert.ok(Math.abs(lineup.avg(A) - lineup.avg(B)) < 0.6);
  }
});
t("paymentSummary / buildMatchSummary", () => {
  const sm = d.paymentSummary([{ amount: 150, status: "odendi" }, { amount: 150, status: "bekliyor" }, { amount: 150, status: "muaf" }]);
  assert.deepEqual(sm, { total: 3, paid: 2, pending: 150 });
  const txt = d.buildMatchSummary({ title: "Cuma", date: "Cum 5 Eyl · 22:00", score: { home: 5, away: 4, label: "A – B" }, mvp: { name: "Zeynep Arslan", votes: 6, final: true } }, { stats: [{ name: "Zeynep A", goals: 3, assists: 0 }] });
  assert.ok(txt.includes("5 – 4") && txt.includes("MVP: Zeynep") && txt.includes("Goller: Zeynep 3"));
});
t("availabilityFor: örnek seride öneri", () => {
  const e2 = d.SEED_EVENTS.find((e) => e.id === "e2"); const a = d.availabilityFor(e2, d.SEED_CHATS);
  assert.equal(a.varim, 8); assert.equal(a.yokum, 1); assert.equal(a.cevapsiz, 1); assert.equal(a.suggested, 3);
});
const team = await import("../src/team.js");
const badges = await import("../src/badges.js");

t("teamRecord / formDots / opponentTable", () => {
  const h = [{ home: 5, away: 4 }, { home: 2, away: 2 }, { home: 1, away: 3 }];
  const r = team.teamRecord(h);
  assert.deepEqual([r.g, r.b, r.m, r.played], [1, 1, 1, 3]);
  assert.equal(r.gf, 8); assert.equal(r.ga, 9); assert.equal(r.diff, -1); assert.equal(r.winPct, 33);
  assert.deepEqual(team.formDots(h), ["g", "b", "m"]);
  const rec = team.teamRecord(team.MY_TEAM.history);
  assert.deepEqual([rec.g, rec.b, rec.m], [3, 1, 2]);
  assert.equal(team.opponentTable(team.MY_TEAM.history)[0].played, 2);   // en çok oynanan rakip önde
});
t("badgesFor: eşikler, ilerleme, sıradaki", () => {
  const u = { joined: 23, mvpCount: 1, organized: 5, totals: { goals: 14 }, founder: true, streak: 7, teamName: "X" };
  const map = Object.fromEntries(badges.badgesFor(u).map((b) => [b.id, b]));
  assert.equal(map.mac10.earned, true); assert.equal(map.mac50.earned, false); assert.equal(map.mac50.value, 23);
  assert.equal(map.org5.earned, true); assert.equal(map.golcu.earned, true); assert.equal(map.kurucu.earned, true);
  assert.equal(map.mvp5.earned, false); assert.equal(map.seri10.value, 7);
  assert.equal(badges.earnedBadges(u).length, 5);
  assert.equal(badges.nextBadge(u).id, "seri10");                        // 7/10 hedefe en yakın
  assert.equal(badges.badgesFor({}).filter((b) => b.earned).length, 0);  // boş kullanıcı güvenli
});
t("buildWeeklyDigest / buildDigestShare", () => {
  const evs = [
    { joined: true, ended: true, stats: [{ id: "me", goals: 1, assists: 2 }], mvp: { id: "zeynep", final: true } },
    { mine: true, ended: true },
    { joined: true, ended: false, status: "acik", id: "x", title: "T", date: "D", venue: "V" },
  ];
  const dg = badges.buildWeeklyDigest({ joined: 23 }, evs);
  assert.equal(dg.matches, 2); assert.equal(dg.goals, 1); assert.equal(dg.assists, 2);
  assert.equal(dg.mvp, false); assert.equal(dg.upcoming.length, 1);
  const txt = badges.buildDigestShare({ username: "emre_k" }, dg, "https://eksikvar.app");
  assert.ok(txt.includes("2 maç · 1 gol · 2 asist") && txt.includes("?d=emre_k"));
});
t("toggleReaction / myReaction / replyPreview", () => {
  const ben = { id: "me", name: "Emre" };
  let r = d.toggleReaction({}, "👍", ben);
  assert.deepEqual(Object.keys(r), ["👍"]);
  r = d.toggleReaction(r, "❤️", ben);                       // farklı emoji: taşınır
  assert.deepEqual(Object.keys(r), ["❤️"]);
  assert.equal(d.myReaction(r), "❤️");
  r = d.toggleReaction(r, "❤️", ben);                       // aynı emoji: kaldırılır
  assert.deepEqual(r, {}); assert.equal(d.myReaction(r), null);
  const iki = d.toggleReaction({ "👍": [{ id: "ozan", name: "Ozan" }] }, "👍", ben);
  assert.equal(iki["👍"].length, 2);
  assert.deepEqual(d.reactionList({ "🔥": [1, 2].map(() => ({ id: "x" })), "👍": [{ id: "y" }] })[0][0], "🔥");
  const p = d.replyPreview({ id: "m1", from: "ozan", name: "Ozan Demir", text: "x".repeat(200) });
  assert.equal(p.name, "Ozan Demir"); assert.equal(p.text.length, 90);
  assert.equal(d.replyPreview({ id: "m2", from: "me", image: "u" }).text, "📷 Fotoğraf");
});
const sp = await import("../src/sponsors.js");
t("injectSponsors: yerleşim ve kısa liste", () => {
  const S = [{ id: "x", url: "https://x", active: true }];
  const L = (k) => Array.from({ length: k }, (_, i) => ({ id: "e" + i }));
  const on = sp.injectSponsors(L(10), S);                 // 2.den sonra + her 7'de bir
  assert.deepEqual(on.map((x) => x.sponsorItem ? "S" : "."), [".", ".", "S", ".", ".", ".", ".", ".", ".", ".", "S", "."]);
  assert.equal(sp.injectSponsors(L(1), S).filter((x) => x.sponsorItem).length, 1);   // kısa listede sona ekler
  assert.deepEqual(sp.injectSponsors(L(3), []), L(3));                                // sponsor yoksa dokunmaz
  assert.equal(sp.injectSponsors([], S).length, 0);                                   // boş akışa karışmaz
});
const vn = await import("../src/venues.js");
t("saha havuzu: süzme ve birleştirme", () => {
  const L = [{ name: "Yıldız Halı Saha", category_id: 1 }, { name: "Arena SPOR", category_id: 1 }];
  assert.equal(vn.filterVenues(L, "yıldız").length, 1);
  assert.equal(vn.filterVenues(L, "").length, 2);
  const m = vn.mergeVenues(L, [{ name: "arena spor", category_id: 1 }, { name: "Kort A", category_id: 4 }]);
  assert.equal(m.length, 3);                                  // arena tekilleşti
  assert.equal(vn.normVenue("  ÇAĞLAYAN  Spor "), "çağlayan spor");
});
const ro = await import("../src/roster.js");
t("whatsapp kadro çözümleyici", () => {
  const m = "Perşembe Halı Saha 21:00 ⚽\n1. Ali Yılmaz ✅\n2- Veli (kaleci)\n3) Hasan 🧤\n• Ozan Demir\nMurat +90 532 111 22 33\n4. Ali Yılmaz\nhttps://x.co\n5.";
  const p = ro.parseRoster(m);
  assert.deepEqual(p.map((x) => x.name), ["Ali Yılmaz", "Veli", "Hasan", "Ozan Demir", "Murat"]);
  assert.deepEqual(p.map((x) => x.gk), [false, true, true, false, false]);
  assert.equal(ro.parseRoster("").length, 0);
});
t("pazar süzgeci", () => {
  const L = d.SEED_MARKET;
  assert.equal(d.marketFilter(L, {}).length, 3);
  assert.equal(d.marketFilter(L, { cat: 2 }).length, 1);
  assert.equal(d.marketFilter(L, { district: "Çankaya" })[0].name, "Zeynep Arslan");
  assert.equal(d.marketFilter(L, { q: "şut" }).length, 1);
});
t("timeAgo göreli zaman", () => {
  const su_an = Date.now();
  const iso = (sn) => new Date(su_an - sn * 1000).toISOString();
  assert.equal(d.timeAgo(iso(20), su_an), "şimdi");
  assert.equal(d.timeAgo(iso(180), su_an), "3 dk önce");
  assert.equal(d.timeAgo(iso(7200), su_an), "2 sa önce");
  assert.equal(d.timeAgo(iso(2 * 86400), su_an), "2 gün önce");
});
const pn = await import("../src/penalti.js");
t("penaltı düello mantığı", () => {
  const H = { sutun: "sol", kat: "alt" };
  assert.equal(pn.basitVurus(H, { sutun: "sol", kat: "alt" }).sonuc, "kurtaris");
  assert.equal(pn.basitVurus(H, { sutun: "sag", kat: "ust" }).sonuc, "gol");
  assert.equal(pn.basitVurus(H, { sutun: "sol", kat: "ust" }, () => 0.3).sonuc, "kurtaris");
  assert.equal(pn.basitVurus(H, { sutun: "sol", kat: "ust" }, () => 0.7).sonuc, "gol");
  assert.equal(pn.bittiMi(3, 3, 5, 5), false);   // eşit → ölüm-kalım
  assert.equal(pn.bittiMi(4, 3, 5, 5), true);
  assert.equal(pn.bittiMi(5, 4, 6, 5), false);   // tur yarım → bekle
  assert.equal(pn.bittiMi(5, 4, 6, 6), true);
});
const bk = await import("../src/basket.js");
t("basket yağmuru mantığı", () => {
  assert.equal(bk.ileriSar(0, 1, 0.1, 100, 100).x, 10);                    // düz ilerleme
  const y = bk.ileriSar(90, 1, 0.1, 300, 100);                              // sınırdan yansıma
  assert.equal(y.x, 80); assert.equal(y.yon, -1);
  assert.equal(bk.isabet(10, 20), true);
  assert.equal(bk.isabet(-25, 20), false);
  assert.equal(bk.seriCarpan(2), 1); assert.equal(bk.seriCarpan(4), 2); assert.equal(bk.seriCarpan(7), 3);
  assert.ok(bk.turAyari(0).hiz < bk.turAyari(10).hiz);
  assert.ok(bk.turAyari(0).tolerans > bk.turAyari(10).tolerans);
});
const vl = await import("../src/voleybol.js");
t("libero mantığı", () => {
  assert.ok(vl.spawnAyar(20).aralik < vl.spawnAyar(0).aralik);
  assert.ok(vl.spawnAyar(20).hiz > vl.spawnAyar(0).hiz);
  assert.equal(vl.kurtardiMi(100, 90, 30), true);
  assert.equal(vl.kurtardiMi(100, 60, 30), false);
  const s = vl.servisUret(300, vl.spawnAyar(0), () => 0.5);
  assert.ok(s.x0 >= 30 && s.x0 <= 270);
  assert.ok(vl.inisSuresi(400, 0.2) === 2000);
});
const tn = await import("../src/tenis.js");
t("duvar rallisi fiziği", () => {
  const s1 = tn.sonrakiSegment(50, 50, 0.1, -0.1, 200, 400);   // üst duvara
  assert.equal(s1.tip, "ust"); assert.equal(s1.y2, 0); assert.ok(s1.vy > 0);
  const s2 = tn.sonrakiSegment(190, 50, 0.2, 0.05, 200, 400);  // yan duvara
  assert.equal(s2.tip, "yan"); assert.ok(s2.vx < 0);
  assert.equal(tn.karsiladiMi(100, 90, 30), true);
  assert.equal(tn.karsiladiMi(100, 60, 30), false);
  const sk = tn.sekme(0.1, 0.2, 120, 100, 40, tn.hizKademe(5));
  assert.ok(sk.vy < 0);                                        // yukarı döner
  assert.ok(tn.hizKademe(10) > tn.hizKademe(0));               // merdiven yukarı
  assert.ok(Math.abs(Math.hypot(sk.vx, sk.vy) - tn.hizKademe(5)) < 0.01);
});
const ar = await import("../src/arena.js");
t("arena bankası ve mantığı", () => {
  assert.ok(ar.SORULAR.length >= 40);
  ar.SORULAR.forEach((s) => { assert.equal(s.s.length, 4); assert.ok(s.d >= 0 && s.d <= 3); });
  const sec = ar.soruSec(10, () => 0.42);
  assert.equal(sec.length, 10);
  assert.equal(new Set(sec.map((x) => x.q)).size, 10);           // tekrarsız
  assert.equal(ar.dogruMu(ar.SORULAR[0], ar.SORULAR[0].d), true);
  assert.equal(ar.dogruMu(ar.SORULAR[0], (ar.SORULAR[0].d + 1) % 4), false);
});
const bil = await import("../src/bildirim.js");
const th = await import("../src/theme.js");
t("bildirim: gün grupları (created_at ve ekran etiketi)", () => {
  const now = new Date(2026, 11, 11, 10, 0);
  assert.equal(bil.gunGrubu({ at: new Date(2026, 11, 11, 0, 5).toISOString() }, now), "bugun");
  assert.equal(bil.gunGrubu({ at: new Date(2026, 11, 10, 23, 59).toISOString() }, now), "dun");
  assert.equal(bil.gunGrubu({ at: new Date(2026, 11, 6, 12, 0).toISOString() }, now), "hafta");
  assert.equal(bil.gunGrubu({ at: new Date(2026, 11, 4, 12, 0).toISOString() }, now), "eski");
  assert.equal(bil.gunGrubu({ time: "14:05" }, now), "bugun");
  assert.equal(bil.gunGrubu({ time: "Dün" }, now), "dun");
  assert.equal(bil.gunGrubu({ time: "Cmt" }, now), "hafta");
  assert.equal(bil.gunGrubu({ time: "3.12" }, now), "eski");
  const b = bil.bildirimBolumleri([{ id: 1, time: "Cum" }, { id: 2, time: "09:00" }, { id: 3, time: "Cum" }], now);
  assert.deepEqual(b.map((x) => [x.key, x.data.map((n) => n.id)]), [["bugun", [2]], ["hafta", [1, 3]]]);
});
t("bildirim: satır içi Varım/Yokum durumu canlı maça göre", () => {
  const ev = { id: "e1", status: "acik", needed: 2, filled: 0 };
  const vm = { type: "varmisin", data: { event_id: "e1" } }, dv = { type: "davet", data: { event_id: "e1" } };
  assert.equal(bil.yanitDurumu({ type: "mesaj" }, { ev }), null);
  assert.equal(bil.yanitDurumu(vm, { ev: null }), null);
  assert.deepEqual(bil.yanitDurumu(vm, { ev }), { durum: "bekliyor" });
  assert.deepEqual(bil.yanitDurumu(vm, { ev, myAnswer: "belirsiz" }), { durum: "bekliyor" });
  assert.deepEqual(bil.yanitDurumu(vm, { ev, myAnswer: "yokum" }), { durum: "yokum" });
  assert.equal(bil.yanitDurumu(vm, { ev: { ...ev, status: "iptal" } }).durum, "kapali");
  assert.equal(bil.yanitDurumu(vm, { ev: { ...ev, ended: true } }).neden, "Maç oynandı");
  assert.equal(bil.yanitDurumu(dv, { ev }), null);                                   // davet başvurusu yoksa hap yok
  assert.deepEqual(bil.yanitDurumu(dv, { ev, app: { status: "orgBekliyor" } }), { durum: "bekliyor" });
  assert.deepEqual(bil.yanitDurumu(dv, { ev, app: { status: "onaylandi" } }), { durum: "varim" });
  assert.deepEqual(bil.yanitDurumu(dv, { ev, app: { status: "reddedildi" } }), { durum: "yokum" });
  assert.equal(bil.yanitDurumu(dv, { ev: { ...ev, filled: 2 }, app: { status: "orgBekliyor" } }).neden, "Kadro doldu");
  assert.equal(bil.yanitDurumu(vm, { ev: { ...ev, filled: 2 } }).durum, "bekliyor");      // var mısın doluluktan etkilenmez
  assert.equal(bil.yanitDurumu(vm, { ev: { ...ev, status: "iptal" }, myAnswer: "varim" }).neden, "Maç iptal edildi"); // iptal önceki yanıttan önce gelir
  assert.equal(bil.yanitDurumu(dv, { ev: { ...ev, status: "iptal" }, app: { status: "onaylandi" } }).neden, "Maç iptal edildi");
  assert.equal(bil.yanitDurumu(vm, { ev, pollClosed: true }).neden, "Anket kapandı");
  assert.deepEqual(bil.yanitDurumu(vm, { ev, pollClosed: true, myAnswer: "varim" }), { durum: "varim" });
});
t("tema: okunmamış bildirim zemini koyu temada AA kontrast", () => {
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const T of [th.LIGHT, th.DARK]) { assert.ok(ratio(T.ink, T.pitchSoft) >= 4.5, "ink/pitchSoft " + ratio(T.ink, T.pitchSoft)); }
  const src = fs.readFileSync(path.join(here, "../src/screens/NotificationsScreen.js"), "utf8");
  assert.ok(!src.includes("#FBFFFC"), "sabit okunmamış zemini kalmamalı");
});
t("Ne zaman? kartı: gece seansları, tarih kaydırma, geçmiş saat, gün ızgarası", () => {
  assert.ok(d.TIMES.includes("00:00") && d.TIMES.includes("01:30") && !d.TIMES.includes("02:00"));
  assert.equal(d.TIMES.indexOf("08:00"), 0); assert.equal(d.TIMES.length, 36);
  assert.deepEqual(d.TIME_SLOTS.find((s) => s.id === "gece").times, ["21:00", "21:30", "22:00", "22:30", "23:00", "23:30"]);
  assert.deepEqual(d.TIME_SLOTS.find((s) => s.id === "geceyarisi").times, ["00:00", "00:30", "01:00", "01:30"]);
  assert.equal(d.TIME_SLOTS.reduce((a, s) => a + s.times.length, 0), d.TIMES.length);   // her saat tek segmentte
  assert.equal(d.slotOfTime("19:30"), "aksam"); assert.equal(d.slotOfTime(""), "gece");
  assert.equal(d.matchDateISO("2026-12-10", "00:30"), "2026-12-11");
  assert.equal(d.matchDateISO("2026-12-31", "01:00"), "2027-01-01");                      // yıl dönümü
  assert.equal(d.matchDateISO("2026-12-10", "21:00"), "2026-12-10");
  assert.equal(d.pickerDayISO("2026-12-11", "00:30"), "2026-12-10");
  assert.equal(d.pickerDayISO(d.matchDateISO("2026-12-10", "01:30"), "01:30"), "2026-12-10");
  const now = new Date("2026-12-10T22:15:00");
  assert.equal(d.isPastSlot("2026-12-10", "21:00", now), true);
  assert.equal(d.isPastSlot("2026-12-10", "22:30", now), false);
  assert.equal(d.isPastSlot("2026-12-10", "00:30", now), false);                          // ertesi gün 00:30
  assert.equal(d.isPastSlot("2026-12-11", "08:00", now), false);
  assert.equal(d.fmtLongDate("2026-12-10", "21:00"), "Perşembe 10 Ara · 21:00");
  const w = d.calendarWeeks(14, null, new Date("2026-12-10T10:00:00"));                 // perşembe
  assert.equal(w[0][0].iso, "2026-12-07"); assert.equal(w[0][0].weekday, 1);              // pazartesiden başlar
  assert.ok(w.every((r) => r.length === 7));
  const flat = w.flat();
  assert.equal(flat.filter((c) => c.selectable).length, 14);
  assert.equal(flat.find((c) => c.today).iso, "2026-12-10");
  assert.equal(flat.find((c) => c.iso === "2026-12-09").past, true);
  const w2 = d.calendarWeeks(14, "2027-01-08", new Date("2026-12-10T10:00:00"));        // düzenlemede uzak tarih de görünür
  assert.ok(w2.flat().some((c) => c.iso === "2027-01-08" && c.selectable));
  // gece yarısından sonra (Pzt 14 Ara 00:15): dünün 00–02 seansları için Pazar 13 seçilebilir, ızgara önceki haftadan başlar
  const gece = new Date("2026-12-14T00:15:00");
  const w3 = d.calendarWeeks(14, null, gece).flat();
  assert.equal(w3[0].iso, "2026-12-07");
  assert.ok(w3.some((c) => c.iso === "2026-12-13" && c.selectable && !c.today));
  assert.equal(d.isPastSlot("2026-12-13", "00:30", gece), false);               // → 14 Ara 00:30
  assert.equal(d.isPastSlot("2026-12-13", "00:00", gece), true);
  assert.equal(d.isPastSlot("2026-12-13", "21:00", gece), true);
  // 02:00'dan sonra dün kapanır
  const w4 = d.calendarWeeks(14, null, new Date("2026-12-14T02:05:00")).flat();
  assert.ok(!w4.some((c) => c.iso === "2026-12-13" && c.selectable));
  assert.equal(w4[0].iso, "2026-12-14");
});
// Akış zaman süzgeci ve saat bloğu (Perşembe 10 Ara 2026, 19:15 yerel)
const z = await import("../src/zaman.js");
{
  const now = new Date(2026, 11, 10, 19, 15);
  const ev = (dateISO, time) => ({ dateISO, time });
  const aksam = ev("2026-12-10", "20:00"), gece = ev("2026-12-11", "00:30"), yarin = ev("2026-12-11", "21:00"),
        cmt = ev("2026-12-12", "18:00"), paz = ev("2026-12-14", "02:00"), sonra = ev("2026-12-16", "21:00");
  t("oyun günü: 00:00–03:59 maçı önceki geceye sayılır", () => {
    assert.equal(z.oyunGunu(gece), "2026-12-10"); assert.equal(z.oyunGunu(yarin), "2026-12-11");
    assert.equal(z.oyunGunu(paz), "2026-12-13");
  });
  t("segmentler: bugün / yarın / hafta sonu sayıları", () => {
    assert.deepEqual(z.segmentleri(aksam, now), ["bugun"]);
    assert.deepEqual(z.segmentleri(gece, now), ["bugun"]);
    assert.deepEqual(z.segmentleri(cmt, now), ["hsonu"]);
    assert.deepEqual(z.segmentleri(paz, now), ["hsonu"]);        // Pazartesi 02:00 → Pazar gecesi
    const say = z.segmentSayilari([aksam, gece, yarin, cmt, paz, sonra], now);
    assert.deepEqual(say, { bugun: 2, yarin: 1, hsonu: 2, tumu: 6 });
    assert.equal(z.varsayilanSegment(say), "bugun");
    assert.equal(z.varsayilanSegment({ bugun: 0, yarin: 1, hsonu: 0, tumu: 1 }), "tumu");
    assert.equal(z.sonrakiDoluSegment("bugun", { bugun: 0, yarin: 2, hsonu: 0, tumu: 2 }), "yarin");
    assert.equal(z.sonrakiDoluSegment("yarin", { bugun: 0, yarin: 0, hsonu: 0, tumu: 3 }), "tumu");
  });
  t("hafta sonu: Cumartesi günü bugün+yarın, Pazar günü yalnız bugün", () => {
    const cmtNow = new Date(2026, 11, 12, 10, 0), pazNow = new Date(2026, 11, 13, 10, 0);
    assert.deepEqual(z.segmentleri(cmt, cmtNow), ["bugun", "hsonu"]);
    assert.ok(z.segmentleri(ev("2026-12-13", "20:00"), cmtNow).includes("hsonu"));
    assert.ok(!z.segmentleri(ev("2026-12-19", "20:00"), pazNow).includes("hsonu"));
  });
  t("bölümler: Bu akşam, Gece yarısı sonrası, Yarın — başlangıca göre sıralı", () => {
    const g = z.gruplaBasliklarla([yarin, gece, aksam, { title: "tarihsiz" }], now);
    assert.deepEqual(g.map((x) => x.kind === "baslik" ? "#" + x.baslik : x.time || x.title),
      ["#Bu akşam", "20:00", "#Gece yarısı sonrası", "00:30", "#Yarın", "21:00", "tarihsiz"]);
  });
  t("saat bloğu: yaklaşan yeşil, gece takvim günüyle, uzak gün tarihle", () => {
    assert.deepEqual(z.saatBlogu(aksam, now), { ust: "45 dk sonra", saat: "20:00", alt: "Bugün", yaklasan: true });
    assert.deepEqual(z.saatBlogu(ev("2026-12-10", "21:00"), now), { ust: "1 sa 45 dk sonra", saat: "21:00", alt: "Bugün", yaklasan: true });
    assert.deepEqual(z.saatBlogu(ev("2026-12-10", "22:00"), now), { ust: "Bugün", saat: "22:00", alt: "Perş.", yaklasan: false });
    assert.deepEqual(z.saatBlogu(gece, now), { ust: "Cuma", saat: "00:30", alt: "gece", yaklasan: false });
    assert.deepEqual(z.saatBlogu(sonra, now), { ust: "Çar", saat: "21:00", alt: "16 Ara", yaklasan: false });
    assert.equal(z.saatBlogu({ date: "Çar · 21:00" }, now).saat, "21:00");   // demo verisi (dateISO yok)
  });
}
t("journeySteps: faza göre adım durumları", () => {
  const st = (ph, rk) => jr.journeySteps(ph, rk).map((s) => s.state[0]).join("");
  assert.equal(st("acik"), "datt" + "t");
  assert.equal(st("dolu"), "ddatt"); assert.equal(st("bugun"), "ddatt");
  assert.equal(st("oynandi"), "dddat"); assert.equal(st("tamamlandi"), "ddddd");
  assert.equal(st("iptal"), "iiiii");
  assert.equal(jr.journeySteps("acik", true).length, 3);
  assert.equal(st("acik", true), "att"); assert.equal(st("dolu", true), "dda"); assert.equal(st("tamamlandi", true), "ddd");
});
t("primaryActionFor: her eventPhase × rol için tek ana düğme", () => {
  const org = { mine: true, needed: 3, filled: 1, status: "acik" };
  const k = (ev, ctx) => { const a = jr.primaryActionFor(ev, ctx); return a ? a.kind : null; };
  // organizatör
  assert.equal(k(org, { phase: "acik" }), "share");
  assert.equal(jr.primaryActionFor(org, { phase: "acik" }).label, "Eksikleri paylaş");
  assert.equal(k({ ...org, filled: 3 }, { phase: "acik" }), "chat");
  assert.equal(k({ ...org, status: "doldu", filled: 3 }, { phase: "dolu" }), "chat");
  assert.equal(k(org, { phase: "bugun" }), "code");
  assert.equal(k(org, { phase: "oynandi" }), "attendance");
  assert.equal(k(org, { phase: "tamamlandi" }), "rate");
  assert.equal(k(org, { phase: "tamamlandi", rated: true, hasRepeat: true }), "repeat");
  assert.equal(k(org, { phase: "tamamlandi", rated: true }), "rated");
  assert.equal(k(org, { phase: "iptal" }), null);
  assert.equal(k({ ...org, kind: "rakip" }, { phase: "acik" }), "share");
  // oyuncu
  const p = { mine: false, needed: 3, filled: 1, status: "acik", price: 150 };
  assert.equal(k(p, { phase: "acik" }), "apply");
  assert.equal(jr.primaryActionFor(p, { phase: "acik" }).label, "Başvur · 150₺/kişi");
  assert.equal(k({ ...p, kind: "rakip" }, { phase: "acik" }), "apply");
  assert.equal(k({ ...p, status: "doldu" }, { phase: "dolu" }), "waitlist");
  assert.equal(k({ ...p, myWaitlist: true, status: "doldu" }, { phase: "dolu" }), "waitlisted");
  // yedek sırası (gizlilik-sunucu.sql → my_waitlist_rank): oyuncu kendi sırasını görür; RPC yoksa sayıya düşer
  assert.equal(jr.primaryActionFor({ ...p, myWaitlist: true, status: "doldu", waitlistCount: 3, myWaitRank: { sira: 2, toplam: 3 } }, { phase: "dolu" }).label, "Yedek listesindesin ⏳ · sıran 2/3");
  assert.equal(jr.primaryActionFor({ ...p, myWaitlist: true, status: "doldu", waitlistCount: 3 }, { phase: "dolu" }).label, "Yedek listesindesin ⏳ · 3 yedek");
  assert.equal(k(p, { phase: "acik", myApp: { status: "beklemede" } }), "applied");
  assert.equal(k(p, { phase: "acik", myApp: { status: "orgBekliyor", invited: true } }), "invite");
  assert.equal(jr.primaryActionFor(p, { phase: "acik", myApp: { status: "orgBekliyor", invited: true, fromWaitlist: true } }).offer, true);
  const j = { ...p, joined: true };
  assert.equal(k(j, { phase: "acik" }), "chat"); assert.equal(jr.primaryActionFor(j, { phase: "bugun" }).canLeave, true);
  assert.equal(jr.primaryActionFor({ ...j, ended: true }, { phase: "oynandi" }).canLeave, false);
  assert.equal(k(j, { phase: "tamamlandi" }), "rate"); assert.equal(k(j, { phase: "tamamlandi", rated: true }), "rated");
  assert.equal(k(p, { phase: "tamamlandi" }), null); assert.equal(k({ ...p, ended: true }, { phase: "oynandi" }), null);
  assert.equal(k(j, { phase: "iptal" }), null);
});
t("nextStepFor: sıradaki adım metni", () => {
  assert.deepEqual(jr.nextStepFor({ mine: true, needed: 4, filled: 2 }, { phase: "acik" }), { title: "2 kişi eksik", next: "ilanı gruplarda paylaş" });
  assert.equal(jr.nextStepFor({ mine: true, time: "21:00" }, { phase: "bugun" }).title, "Maç bugün 21:00");
  assert.equal(jr.nextStepFor({ mine: true }, { phase: "oynandi" }).next, "yoklama al ve maçı tamamla");
  assert.equal(jr.nextStepFor({ mine: true }, { phase: "iptal" }), null);
  assert.equal(jr.nextStepFor({ joined: true }, { phase: "dolu" }).title, "Kadrodasın");
  assert.equal(jr.nextStepFor({ needed: 2, filled: 2, status: "doldu" }, { phase: "dolu" }).title, "Kadro dolu");
});
t("Başvuru durumu: beklemede / orgBekliyor / reddedildi / iptal ayrı ana düğme ve kart", () => {
  const p = { mine: false, needed: 3, filled: 1, status: "acik", price: 150, district: "Keçiören", city: "Ankara", org: { name: "Mert Kaya" } };
  const a = (ev, status, extra = {}) => jr.primaryActionFor(ev, { phase: "acik", myApp: { status, ...extra } });
  // beklemede: sohbet + geri çek
  assert.equal(a(p, "beklemede").kind, "applied"); assert.equal(a(p, "beklemede").label, "Sohbete git"); assert.equal(a(p, "beklemede").canWithdraw, true);
  // organizatör onayladı: son onay detayda
  assert.equal(a(p, "orgBekliyor").kind, "confirm"); assert.equal(a(p, "orgBekliyor").label, "Onayla ve kadroya katıl"); assert.equal(a(p, "orgBekliyor").canDecline, true);
  assert.equal(a({ ...p, filled: 3, status: "doldu" }, "orgBekliyor").kind, "swapWaitlist");
  assert.equal(a(p, "orgBekliyor", { invited: true }).kind, "invite");       // davet kendi akışında
  // reddedilen "Başvurun iletildi" görmez
  assert.equal(a(p, "reddedildi").kind, "similar"); assert.notEqual(a(p, "reddedildi").label, "Başvurun iletildi · Sohbete git");
  assert.equal(jr.nextStepFor(p, { phase: "acik", myApp: { status: "reddedildi" } }).title, "Bu kadroya alınmadın");
  assert.equal(jr.nextStepFor(p, { phase: "acik", myApp: { status: "orgBekliyor" } }).title, "Mert seni onayladı");
  // geri çekilen başvuru yok sayılır → yeniden başvur
  assert.equal(a(p, "iptal").kind, "apply");
  assert.equal(jr.nextStepFor(p, { phase: "acik", myApp: { status: "iptal" } }).next, "başvur, organizatör onaylasın");
  // kart
  const c = (status, extra = {}, ctx = {}) => jr.applicationCardFor(p, { phase: "acik", myApp: { status, ...extra }, ...ctx });
  assert.equal(c("beklemede").state, "bekliyor"); assert.equal(c("beklemede").title, "Başvurun Mert'te");
  assert.equal(c("orgBekliyor").state, "onaylandi"); assert.equal(c("orgBekliyor").title, "Mert seni onayladı");
  assert.ok(c("orgBekliyor").warn.includes("önce Mert'e yaz"));
  assert.equal(c("reddedildi", {}, { similarCount: 3 }).sub, "Keçiören'de bu hafta 3 maç daha var");
  assert.equal(c("reddedildi").sub, "Başka bir kadroya göz at");
  assert.equal(c("iptal"), null); assert.equal(c("orgBekliyor", { invited: true }), null);
  assert.equal(jr.applicationCardFor({ ...p, joined: true }, { phase: "acik", myApp: { status: "onaylandi" } }), null);
  assert.equal(jr.applicationCardFor(p, { phase: "acik", myApp: null }), null);
  // maç iptal: başvurusu olan (sunucu 'iptal' yaptı) kadro dışı oyuncu "Maç iptal edildi · Benzer maçlara bak" görür
  const ip = (myApp, ctx = {}, ev = p) => jr.applicationCardFor(ev, { phase: "iptal", myApp, ...ctx });
  assert.equal(ip({ status: "iptal" }).state, "iptal"); assert.equal(ip({ status: "iptal" }).title, "Maç iptal edildi");
  assert.equal(ip({ status: "iptal" }).action, "similar"); assert.equal(ip({ status: "iptal" }).sub, "Benzer maçlara bak");
  assert.equal(ip({ status: "beklemede" }, { similarCount: 2 }).sub, "Keçiören'de bu hafta 2 maç daha var");
  assert.equal(ip({ status: "orgBekliyor", invited: true }).state, "iptal");   // davet / yedek teklifi de
  assert.equal(ip(null), null); assert.equal(ip({ status: "iptal" }, {}, { ...p, joined: true }), null);
  assert.equal(ip({ status: "iptal" }, {}, { ...p, mine: true }), null);
});
t("bulunmaEki / yonelmeEki: Türkçe ekler", () => {
  assert.equal(jr.bulunmaEki("Keçiören"), "Keçiören'de"); assert.equal(jr.bulunmaEki("Çankaya"), "Çankaya'da");
  assert.equal(jr.bulunmaEki("Sincan"), "Sincan'da"); assert.equal(jr.bulunmaEki("Mert"), "Mert'te"); assert.equal(jr.bulunmaEki("Burak"), "Burak'ta");
  assert.equal(jr.yonelmeEki("Mert"), "Mert'e"); assert.equal(jr.yonelmeEki("Burak"), "Burak'a");
  assert.equal(jr.yonelmeEki("Ali"), "Ali'ye"); assert.equal(jr.yonelmeEki("Oya"), "Oya'ya");
});
t("benzerMaclar: aynı branş + ilçe, açık, önümüzdeki 7 gün", () => {
  const now = new Date("2026-12-23T12:00:00");
  const ev = { id: "x", cat: 1, district: "Keçiören", city: "Ankara" };
  const e = (id, o = {}) => ({ id, cat: 1, district: "Keçiören", city: "Ankara", status: "acik", dateISO: "2026-12-25", time: "21:00", ...o });
  const list = [e("x"), e("a"), e("b", { dateISO: "2027-01-05" }), e("c", { district: "Çankaya" }), e("d", { cat: 2 }), e("f", { status: "doldu" }),
    e("g", { mine: true }), e("h", { joined: true }), e("i", { dateISO: "2026-12-23", time: "10:00" }), e("j", { dateISO: "2026-12-29", time: "20:00" })];
  assert.deepEqual(jr.benzerMaclar(ev, list, now).map((x) => x.id), ["a", "j"]);
});
t("chatYolu / sesParse: gizli kova yolu eski adresten ve çıplak yoldan çıkar", () => {
  const u = "8c1f5b6e-0000-4000-8000-000000000001";
  assert.equal(d.chatYolu(`https://x.supabase.co/storage/v1/object/public/chat/${u}/1700.jpg`), `${u}/1700.jpg`);
  assert.equal(d.chatYolu(`https://x.supabase.co/storage/v1/object/sign/chat/${u}/ses-5-1.m4a?token=abc`), `${u}/ses-5-1.m4a`);
  assert.equal(d.chatYolu(`${u}/resim-5-1.jpg`), `${u}/resim-5-1.jpg`);
  assert.equal(d.chatYolu("https://picsum.photos/200"), null);           // kova dışı adres
  assert.equal(d.chatYolu("file:///tmp/a.jpg"), null);
  assert.equal(d.chatYolu(`${u}/../x.jpg`), null);
  assert.equal(d.chatYolu(""), null);
  assert.deepEqual(d.sesParse(`\u{1F399}VOICE|${u}/ses-5-1.m4a|7`), { src: `${u}/ses-5-1.m4a`, sec: "7" });
  assert.deepEqual(d.sesParse("\u{1F399}VOICE|https://x.supabase.co/storage/v1/object/public/chat/a/b.m4a|3"), { src: "https://x.supabase.co/storage/v1/object/public/chat/a/b.m4a", sec: "3" });
  assert.equal(d.sesParse("VOICE|merhaba"), null);
  assert.equal(d.sesParse("selam dostum VOICE|a/b|2 diye yazdım"), null);
});
t("kadro çözümleyici: Türkçe başlık satırları (maç, listesi) oyuncu sayılmaz", () => {
  const p = ro.parseRoster("Pazar maç\nMaç günü\nKadro listesi\nYedekler:\n1. Ali ✅\n2- Maçka Veli\n3) Hasan (kaleci)");
  assert.deepEqual(p.map((x) => x.name), ["Ali", "Maçka Veli", "Hasan"]);
});
t("initials: Türkçe büyük harf", () => {
  assert.equal(d.initials("ismail kaya"), "İK"); assert.equal(d.initials("  ılgın  şen "), "IŞ");
});
t("isPastEvent: saati geçen maç", () => {
  assert.equal(d.isPastEvent({ dateISO: "2000-01-01", time: "21:00" }), true);
  assert.equal(d.isPastEvent({ dateISO: d.nextDates(3)[2].iso, time: "21:00" }), false);
  assert.equal(d.isPastEvent({ ended: true }), true);
});
t("IBAN: mod-97, maske ve satır içi hata", () => {
  assert.equal(d.ibanChecksumOk("TR33 0006 1005 1978 6457 8413 26"), true);   // geçerli örnek IBAN
  assert.equal(d.ibanChecksumOk("TR34 0006 1005 1978 6457 8413 26"), false);  // kontrol hanesi bozuk
  assert.equal(d.ibanChecksumOk("GB82WEST12345698765432"), true);             // harfli ülke kodu dönüşümü
  assert.equal(d.maskIban("330006100519786457841326"), "TR33 0006 1005 1978 6457 8413 26");
  assert.equal(d.maskIban("tr33 0006-1005"), "TR33 0006 1005");
  assert.equal(d.maskIban(""), "TR"); assert.equal(d.maskIban("TR" + "1".repeat(40)).replace(/\s/g, "").length, 26);
  assert.equal(d.ibanError("TR"), null); assert.equal(d.ibanError(""), null);
  assert.match(d.ibanError("TR33 0006"), /26 karakter/);
  assert.match(d.ibanError("TR34 0006 1005 1978 6457 8413 26"), /geçersiz/);
  assert.equal(d.ibanError("TR33 0006 1005 1978 6457 8413 26"), null);
});
const lg = await import("../src/ligGorunum.js");
t("lig gösterimi: görünür oran ve görünen lig kartları", () => {
  assert.equal(lg.gorunurOran(0, 200, 0, 800), 1);            // tamamen ekranda
  assert.equal(lg.gorunurOran(700, 200, 0, 800), 0.5);        // yarısı ekranda
  assert.equal(lg.gorunurOran(900, 200, 0, 800), 0);          // ekranın altında, hiç görünmüyor
  assert.equal(lg.gorunurOran(0, 200, 150, 800), 0.25);       // yukarı kaydırılmış
  assert.equal(lg.gorunurOran(0, 200, 0, 0), 0);              // liste ölçülmemiş → sayma
  assert.equal(lg.LIG_GORUNURLUK.itemVisiblePercentThreshold, 50);
  assert.equal(lg.LIG_GORUNURLUK.minimumViewTime, 1000);
  const l = { id: "x" };
  assert.deepEqual(lg.gorunenLigler([{ isViewable: true, item: { kind: "lig", lig: l } }, { isViewable: true, item: { kind: "oyuncu" } }, { isViewable: false, item: { kind: "lig", lig: { id: "y" } } }]), [l]);
});
t("arama: hata, süzgeç boşluğu ve gerçekten sonuç yok ayrışır", () => {
  const ham = [{ id: 1, cat: 1, price: 0, level: "Orta" }, { id: 2, cat: 1, price: 100, level: "İleri" }, { id: 3, cat: 2, price: 50, level: "İleri" }];
  const sz = arm.aktifSuzgecler({ free: true, level: "İleri" });
  const gorunen = arm.suzgecUygula(ham, sz);
  assert.equal(gorunen.length, 0);
  assert.equal(arm.aramaDurumu({ loading: false, hata: "ağ", ham: [], gorunen: [] }), "hata");     // ağ hatası "sonuç yok" değildir
  assert.equal(arm.aramaDurumu({ loading: false, hata: null, ham, gorunen }), "suzgec");
  assert.equal(arm.aramaDurumu({ loading: false, hata: null, ham: [], gorunen: [] }), "bos");
  assert.equal(arm.aramaDurumu({ loading: true, hata: null, ham: [], gorunen: [] }), "yukleniyor");
  assert.equal(arm.aramaDurumu({ loading: true, hata: null, ham, gorunen: ham }), "liste");         // yenilenirken eski liste kalır
  const a = arm.suzgecAnalizi(ham, sz);
  assert.equal(a.toplam, 3); assert.deepEqual([a.enCok.id, a.enCok.elenen], ["free", 2]);
  assert.equal(arm.suzgecUygula(ham, arm.aktifSuzgecler({})).length, 3);                             // temizle → hepsi geri
});
t("arama: belirtme eki ve ilçe önerileri", () => {
  assert.deepEqual(["Ücretsiz", "İleri", "Orta", "Futbol", "Başlangıç", "Tenis", "Voleybol"].map(arm.belirtmeEki), ["i", "yi", "yı", "u", "ı", "i", "u"]);
  const ilceler = ["Ataşehir", "Kadıköy", "Maltepe", "Üsküdar", "Beşiktaş"];
  assert.deepEqual(arm.ilceOnerileri({ ilceler, term: "kadıköy halı saha", kendiIlcem: "Üsküdar", yogunluk: { Maltepe: 4 } }), ["Üsküdar", "Maltepe", "Ataşehir"]);
  assert.equal(arm.ilceyleAra("kadıköy halı saha", ilceler, "Maltepe"), "Maltepe halı saha");
  assert.equal(arm.ilceyleAra("gece maçı", ilceler, "Ataşehir"), "Ataşehir");
  assert.equal(arm.ilceyleAra("ÜSKÜDAR", ilceler, "Ataşehir"), "Ataşehir");
  // Bir ilçe adı ötekinin içinde geçebilir: Denizli'de "Kale" ⊂ "Pamukkale"
  const den = ["Acıpayam", "Kale", "Pamukkale", "Tavas"];
  assert.equal(arm.metindekiIlce("Pamukkale halı saha", den), "Pamukkale");
  assert.equal(arm.ilceyleAra("Pamukkale halı saha", den, "Acıpayam"), "Acıpayam halı saha");
  assert.equal(arm.ilceyleAra("kale maçı", den, "Tavas"), "Tavas maçı");
  assert.ok(arm.ilceOnerileri({ ilceler: den, term: "Pamukkale" }).includes("Kale"));
  assert.equal(arm.metindekiIlce("kaleci lazım", den), null);
});
t("derin bağlantı doğrulama dosyaları app.json ile uyumlu (docs/ canlı, site/ yedek)", () => {
  const app = JSON.parse(fs.readFileSync(path.join(here, "../app.json"), "utf8")).expo;
  const bid = app.ios.bundleIdentifier, pkg = app.android.package;
  const host = app.ios.associatedDomains.find((x) => x.startsWith("applinks:")).slice(9);
  const onekler = app.android.intentFilters.flatMap((f) => f.data).filter((x) => x.host === host).map((x) => x.pathPrefix);
  assert.ok(onekler.includes("/e/") && onekler.includes("/d/"));
  const kok = path.join(here, "../..");
  assert.equal(fs.readFileSync(path.join(kok, "docs/CNAME"), "utf8").trim(), host);
  assert.ok(fs.existsSync(path.join(kok, "docs/.nojekyll")), "GitHub Pages .well-known'ı yayınlasın");
  for (const yer of ["docs", "site"]) {
    const aasa = JSON.parse(fs.readFileSync(path.join(kok, yer, ".well-known/apple-app-site-association"), "utf8"));
    const det = aasa.applinks.details;
    assert.ok(det.length >= 1, yer);
    for (const dd of det) {
      for (const id of [...(dd.appIDs || []), dd.appID].filter(Boolean)) assert.match(id, new RegExp("^[A-Z0-9]{10}\\." + bid.replace(/\./g, "\\.") + "$"), yer + " appID");
      const yollar = (dd.components || []).map((c) => c["/"]);
      for (const o of onekler) { assert.ok(yollar.includes(o + "*"), yer + " components " + o); assert.ok(dd.paths.includes(o + "*"), yer + " paths " + o); }
    }
    const al = JSON.parse(fs.readFileSync(path.join(kok, yer, ".well-known/assetlinks.json"), "utf8"));
    assert.equal(al[0].target.package_name, pkg, yer + " assetlinks paket");
    assert.ok(al[0].relation.includes("delegate_permission/common.handle_all_urls"));
    assert.ok(al[0].target.sha256_cert_fingerprints.length >= 1);
  }
  assert.ok(/^\/d\/\*\s/m.test(fs.readFileSync(path.join(kok, "site/_redirects"), "utf8")), "site/_redirects /d/*");
});
t("hizliUygun: sunucuyla aynı eşik (en az 5 maç, yumuşatılmış %85)", () => {
  assert.equal(d.hizliUygun({ joined: 9, noShow: 1 }), true);    // 13/14 = %93
  assert.equal(d.hizliUygun({ joined: 5, noShow: 3 }), false);    // 9/12 = %75
  assert.equal(d.hizliUygun({ joined: 4, noShow: 0 }), false);    // yeni (<5 maç)
  assert.equal(d.hizliUygun({ joined: 16, noShow: 3 }), true);    // 20/23 = %87
  assert.equal(d.hizliUygun({ joined: 13, noShow: 3 }), true);    // 17/20 = %85 tam sınır
  assert.equal(d.hizliUygun({ joined: 12, noShow: 3 }), false);   // 16/19 = %84,2 (yuvarlanınca 84; sunucu da reddeder)
  assert.equal(d.hizliUygun(null), false);

});
t("hizliKatilim: rakip, dolu maç, mevki kotası, kapalı anahtar", () => {
  const u = { joined: 9, noShow: 1 };
  const ev = { hizli: true, kind: "oyuncu", status: "acik", needed: 2, filled: 0, needs: { kaleci: 1 }, filledPos: {} };
  assert.equal(d.hizliKatilim(ev, u, "kaleci"), true);
  assert.equal(d.hizliKatilim(ev, u, null), true);                                     // serbest 1 yer
  assert.equal(d.hizliKatilim({ ...ev, filled: 1, filledPos: { kaleci: 1 } }, u, "kaleci"), false);   // kota dolu
  assert.equal(d.hizliKatilim({ ...ev, filled: 1, filledPos: { kaleci: 1 } }, u, null), true);
  assert.equal(d.hizliKatilim({ ...ev, needs: { kaleci: 2 } }, u, null), false);      // serbest yer yok
  assert.equal(d.hizliKatilim({ ...ev, needs: { kaleci: 2 } }, u), true);              // maç detayı: herhangi açık yer
  assert.equal(d.hizliKatilim({ ...ev, hizli: false }, u, null), false);
  assert.equal(d.hizliKatilim({ ...ev, kind: "rakip" }, u, null), false);
  assert.equal(d.hizliKatilim({ ...ev, status: "doldu", filled: 2 }, u, null), false);
  assert.equal(d.hizliKatilim(ev, { joined: 2, noShow: 0 }, null), false);
  // mevkisiz katılımcı serbest yeri doldurmuş (filledPos onu saymaz, filled sayar): sunucu gibi hayır
  const mevkisiz = { ...ev, filled: 1, filledPos: {} };
  assert.equal(d.hizliKatilim(mevkisiz, u, null), false);
  assert.equal(d.hizliKatilim(mevkisiz, u, "kaleci"), true);
  assert.equal(d.hizliKatilim(mevkisiz, u), true);                                     // kaleci yeri hâlâ açık
});
t("journey: açık ilan tek onaylı, hızlı katılımda 'Katıl · yerim kesin'", () => {
  const ev = { kind: "oyuncu", status: "acik", needed: 3, filled: 1, price: 150 };
  assert.equal(jr.primaryActionFor(ev, { phase: "acik" }).label, "Başvur · 150₺/kişi");
  const h = jr.primaryActionFor(ev, { phase: "acik", hizli: true });
  assert.equal(h.kind, "apply"); assert.equal(h.label, "Katıl · yerim kesin");
  assert.equal(jr.nextStepFor(ev, { phase: "acik", hizli: true }).next, "katıl, yerin hemen kesinleşir ⚡");
  assert.equal(jr.nextStepFor(ev, { phase: "acik" }).next, "başvur, organizatör onaylasın");
  assert.equal(jr.primaryActionFor({ ...ev, kind: "rakip" }, { phase: "acik", hizli: true }).label, "Rakip ol · teklif gönder");
});
const cfg = await import("../src/config.js");
t("contactRules: arama kapalıyken hiç sunulmaz, 'yalnızca arama' seçeni mesajla ulaşılabilir", () => {
  if (cfg.ARAMA_AKTIF) return;
  const kisi = (contact) => ({ name: "Ali Veli", contact });
  const q = { enabled: false, start: "22:00", end: "08:00" };
  const r1 = d.contactRules(kisi({ mode: "arama", scope: "herkes", quiet: q }), false);
  assert.equal(r1.canCall, false); assert.equal(r1.callReason, null); assert.equal(r1.canMessage, true);
  const r2 = d.contactRules(kisi({ mode: "ikisi", scope: "kadro", quiet: q }), false);
  assert.equal(r2.canMessage, false); assert.match(r2.messageReason, /kadrosundakilerden mesaj/); assert.equal(r2.callReason, null);
  assert.equal(d.contactRules(kisi({ mode: "ikisi", scope: "kadro", quiet: q }), false, true).canMessage, true); // başvuru sohbeti muaf
});

const mac = await import("../src/maclarim.js");
t("maclarim: bölümler, çipler ve bekleyen rozeti", () => {
  const now = new Date(2026, 11, 24, 18, 0);
  const org = { name: "Mert Kaya" };
  const ev = (id, x) => ({ id, title: id, dateISO: "2026-12-26", time: "21:00", status: "acik", needed: 10, filled: 6, org, ...x });
  const events = [
    ev("davet", {}), ev("teklif", { dateISO: "2026-12-25" }), ev("sononay", {}), ev("basvuru", {}),
    ev("kurdum", { mine: true, filled: 8 }), ev("kadro", { joined: true, filled: 10, status: "doldu" }),
    ev("eski", { joined: true, ended: true, status: "tamamlandi", dateISO: "2026-12-20" }),
    ev("reddettim", {}), ev("alinmadim", {}), ev("dolduBasvuru", { filled: 10, status: "doldu" }), ev("ilgisiz", {}),
    ev("geriCektim", {}),
  ];
  const me = (eventId, x) => ({ id: "a-" + eventId, eventId, who: "me", ...x });
  const apps = [
    me("davet", { status: "orgBekliyor", invited: true }),
    me("teklif", { status: "orgBekliyor", invited: true, fromWaitlist: true, offerExpiresAt: "20:00" }),
    me("sononay", { status: "orgBekliyor" }),
    me("basvuru", { status: "beklemede" }),
    me("kadro", { status: "onaylandi" }),
    me("reddettim", { status: "reddedildi", invited: true }),
    me("alinmadim", { status: "reddedildi" }),
    me("dolduBasvuru", { status: "orgBekliyor" }),
    me("geriCektim", { status: "iptal" }),
    { id: "x", eventId: "ilgisiz", who: { id: "u2" }, status: "beklemede" },   // başkasının başvurusu
  ];
  const b = mac.maclarimBolumleri(events, apps, { now });
  const ids = (k) => b[k].map((s) => s.ev.id);
  assert.deepEqual(ids("bekliyor"), ["teklif", "davet", "sononay"]);   // en yakın tarih önce
  assert.deepEqual(ids("basvuru").sort(), ["alinmadim", "basvuru", "dolduBasvuru"]);
  assert.deepEqual(ids("yaklasan").sort(), ["kadro", "kurdum"]);
  assert.deepEqual(ids("gecmis"), ["eski"]);
  assert.equal(b.bekleyenSayi, 3);
  const bul = (k, id) => b[k].find((s) => s.ev.id === id);
  assert.deepEqual(bul("bekliyor", "davet").actions, { accept: "Varım", decline: "Yokum" });
  assert.equal(bul("bekliyor", "davet").chip.text, "Davet");
  assert.equal(bul("bekliyor", "davet").alt, "Mert davet etti");
  assert.deepEqual(bul("bekliyor", "teklif").actions, { accept: "Yeri al", decline: "Geç" });
  assert.equal(bul("bekliyor", "teklif").chip.tone, "warn");
  assert.equal(bul("bekliyor", "teklif").alt, "Yedek sırası açıldı · 20:00'ye kadar");   // ham süre yoksa saat
  const kalanli = mac.maclarimBolumleri(events, apps.map((a) => a.eventId === "teklif" ? { ...a, offerExpiresIso: new Date(2026, 11, 24, 19, 40).toISOString() } : a), { now });
  assert.equal(kalanli.bekliyor[0].alt, "Yedek sırası açıldı · 1 sa 40 dk içinde onayla");
  assert.equal(mac.kalanSure(new Date(2026, 11, 24, 18, 25).toISOString(), now), "25 dk");
  assert.equal(mac.kalanSure(new Date(2026, 11, 24, 20, 0).toISOString(), now), "2 sa");
  assert.equal(mac.kalanSure(new Date(2026, 11, 24, 17, 59).toISOString(), now), "doldu");
  assert.equal(mac.kalanSure(null, now), null);
  assert.equal(bul("bekliyor", "sononay").actions.decline, null);
  assert.equal(bul("basvuru", "basvuru").next.text, "Organizatör bakıyor ⏳");
  assert.equal(bul("basvuru", "dolduBasvuru").chip.text, "Yer doldu");
  assert.equal(bul("yaklasan", "kurdum").chip.text, "2 eksik");
  assert.equal(bul("yaklasan", "kurdum").next.text, "2 kişi eksik · ilanı gruplarda paylaş");
  assert.equal(bul("yaklasan", "kurdum").next.tone, "danger");
  assert.equal(bul("yaklasan", "kadro").chip.text, "Kadroda ✓");
  assert.equal(bul("gecmis", "eski").chip.text, "Puanla");
  assert.equal(mac.maclarimBolumleri(events, apps, { now, ratedIds: ["eski"] }).gecmis[0].chip, null);
});
t("maclarim: süzgeç bölümleri daraltır, rozet süzgeçten bağımsız", () => {
  const now = new Date(2026, 11, 24, 18, 0);
  const events = [
    { id: "o", mine: true, dateISO: "2026-12-26", time: "20:00", status: "acik", needed: 4, filled: 4 },
    { id: "d", dateISO: "2026-12-26", time: "20:00", status: "acik", needed: 4, filled: 1 },
  ];
  const apps = [{ id: "a", eventId: "d", who: "me", status: "orgBekliyor", invited: true }];
  const org = mac.maclarimBolumleri(events, apps, { now, filtre: "organizator" });
  assert.equal(org.bekliyor.length, 0); assert.equal(org.yaklasan.length, 1); assert.equal(org.bekleyenSayi, 1);
  assert.equal(org.yaklasan[0].chip.text, "Kadro tamam");
  const oy = mac.maclarimBolumleri(events, apps, { now, filtre: "oyuncu" });
  assert.equal(oy.bekliyor.length, 1); assert.equal(oy.yaklasan.length, 0);
  // iptal / bitmiş maça davet gösterilmez; boş girdi güvenli
  assert.equal(mac.maclarimBolumleri([{ ...events[1], status: "iptal" }], apps, { now }).bekleyenSayi, 0);
  assert.deepEqual(mac.maclarimBolumleri(undefined, undefined).bekliyor, []);
  assert.equal(mac.macFazi({ dateISO: "2026-12-24", status: "acik" }, now), "bugun");
});
t("tema: Maçlarım durum çipleri iki temada ≥4.5:1", () => {
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const rgba = (s, under) => { const m = s.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/); if (!m) return s; const a = +m[4]; return "#" + [1, 2, 3].map((i, k) => Math.round(+m[i] * a + parseInt(under.slice(1 + k * 2, 3 + k * 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join(""); };
  const oran = (fg, bg) => { const x = lum(fg), y = lum(bg); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const T of [th.LIGHT, th.DARK]) {
    for (const [fg, bg] of [["kitInk", "kitSoft"], ["warn", "warnSoft"], ["dangerInk", "dangerSoft"], ["pitchInk", "pitchSoft"], ["faint", "chalk"]]) {
      const r = oran(T[fg], rgba(T[bg], T.surface));
      assert.ok(r >= 4.5, `${T.isDark ? "koyu" : "açık"} ${fg}/${bg}: ${r.toFixed(2)}`);
    }
  }
});
t("engelliSuz ve içerik şikayeti nedenleri (Apple 1.2)", () => {
  const rows = [{ id: 1, userId: "me" }, { id: 2, userId: "u2" }, { id: 3, userId: "u3" }];
  assert.deepEqual(d.engelliSuz(rows, ["u2"]).map((r) => r.id), [1, 3]);
  assert.equal(d.engelliSuz(rows, []), rows);
  assert.deepEqual(d.engelliSuz(null, ["u2"]), []);
  const ids = d.CONTENT_REPORT_REASONS.map((r) => r.id);
  for (const x of ["spam", "hakaret", "uygunsuz_gorsel", "diger"]) assert.ok(ids.includes(x), x);
  assert.ok(d.CONTENT_REPORT_REASONS.every((r) => r.id.length <= 40), "reports.reason ≤ 40 karakter");
});
const bi = await import("../src/bildirimIzni.js");
t("bildirim izni: izinli / kapalı / sorulmadı ayrımı (iOS geçici izin dahil)", () => {
  assert.equal(bi.izinDurumu({ status: "granted", granted: true, canAskAgain: true }), "izinli");
  assert.equal(bi.izinDurumu({ status: "denied", granted: false, canAskAgain: false }), "kapali");
  assert.equal(bi.izinDurumu({ status: "undetermined", granted: false, canAskAgain: true }), "sorulmadi");
  assert.equal(bi.izinDurumu({ status: "undetermined", granted: false, ios: { status: 3 } }), "izinli"); // provisional
  assert.equal(bi.izinDurumu(null), "sorulmadi");
});
t("bildirim kartı: reddedildi ile kayıt hatası ayrı, web'de desteklenmiyor", () => {
  assert.equal(bi.kartDurumu({ yukleniyor: true }), "yukleniyor");
  assert.equal(bi.kartDurumu({ destek: false, izin: "izinli" }), "desteklenmiyor");
  assert.equal(bi.kartDurumu({ izin: "kapali", kayitHatasi: true }), "kapali");   // izin yoksa kayıt hatası gösterilmez
  assert.equal(bi.kartDurumu({ izin: "izinli", kayitHatasi: true }), "hata");
  assert.equal(bi.kartDurumu({ izin: "izinli" }), "izinli");
  assert.equal(bi.kartDurumu({ izin: "sorulmadi" }), "sorulmadi");
});
t("bildirim kartı birincil eylemi: sistem bir daha soramıyorsa yalnız Ayarlar", () => {
  assert.equal(bi.birincilEylem("sorulmadi", true), "sor");
  assert.equal(bi.birincilEylem("sorulmadi", false), "ayarlar");
  assert.equal(bi.birincilEylem("kapali", false), "ayarlar");
  assert.equal(bi.birincilEylem("kapali", true), "sor");          // Android: ilk retten sonra bir kez daha sorulabilir
  assert.equal(bi.birincilEylem("hata"), "tekrar");
  assert.equal(bi.birincilEylem("izinli"), "deneme");
  assert.equal(bi.anahtarlarSoluk("kapali"), true); assert.equal(bi.anahtarlarSoluk("izinli"), false); assert.equal(bi.anahtarlarSoluk(null), false);
});
t("bildirim şeridi: kapatılınca 7 gün gizli, izinliyken hiç yok", () => {
  const now = 1_800_000_000_000, gun = 24 * 3600 * 1000;
  assert.equal(bi.seritGoster("kapali", null, now), true);
  assert.equal(bi.seritGoster("kapali", String(now - 2 * gun), now), false);
  assert.equal(bi.seritGoster("kapali", String(now - 7 * gun), now), true);
  assert.equal(bi.seritGoster("sorulmadi", "bozuk", now), true);
  assert.equal(bi.seritGoster("izinli", null, now), false);
  assert.equal(bi.seritGoster("hata", null, now), false);
});
const mk = await import("../src/maskele.js");
t("maskele: Sentry olaylarında telefon, e-posta ve IBAN gizlenir", () => {
  for (const tel of ["+90 532 123 45 67", "+905321234567", "0532 123 45 67", "05321234567", "905321234567", "532-123-45-67"]) assert.equal(mk.maskeleMetin(`giriş ${tel} başarısız`), "giriş [telefon] başarısız", tel);
  assert.equal(mk.maskeleMetin("ali.veli+x@ornek.com.tr hata"), "[eposta] hata");
  assert.equal(mk.maskeleMetin("IBAN: TR12 0006 4000 0011 2345 6789 01"), "IBAN: [iban]");
  assert.equal(mk.maskeleMetin("event 1234 için kadro 14/14"), "event 1234 için kadro 14/14");
  const e = mk.maskeleOlay({ message: "otp +905321234567", user: { id: "u-1", phone: "+905321234567", email: "a@b.co" },
    exception: { values: [{ value: "a@b.co bulunamadı" }] }, extra: { phone: "x", body: { tel: "05321234567", n: 3 } },
    request: { url: "https://x.supabase.co/rest/v1/users?phone=eq.%2B905321234567&email=eq.a@b.co" },
    breadcrumbs: [{ message: "sms 0532 123 45 67" }] });
  assert.deepEqual(e.user, { id: "u-1" });
  assert.equal(e.message, "otp [telefon]"); assert.equal(e.exception.values[0].value, "[eposta] bulunamadı");
  assert.equal(e.extra.phone, "[gizli]"); assert.equal(e.extra.body.tel, "[gizli]"); assert.equal(e.extra.body.n, 3);
  assert.ok(!e.request.url.includes("a@b.co")); assert.ok(!e.request.url.includes("5321234567"), e.request.url); assert.equal(e.breadcrumbs[0].message, "sms [telefon]");
  assert.equal(mk.maskeleBreadcrumb({ category: "fetch", data: { url: "/auth/v1/otp", phone: "+905321234567" } }).data.phone, "[gizli]");
  assert.equal(mk.maskeleOlay(null), null);
});
t("Ücret: yeni ilan boş başlar, seçim yapılmadan Devam pasif (priceMissing)", () => {
  const src = fs.readFileSync(path.join(here, "../src/screens/CreateScreen.js"), "utf8");
  assert.doesNotMatch(src, /price: "150"/, "varsayılan 150₺ kaldırılmalı");
  assert.match(src, /price: "", totalCost: "", priceMode: null/);
  assert.equal(d.priceMissing({ price: "", totalCost: "", priceMode: null }), true);   // varsayılan form → Devam pasif
  assert.equal(d.priceMissing({ price: "150", priceMode: null }), true);               // tutar olsa da biçim seçilmeli
  assert.equal(d.priceMissing({ priceMode: "ucretsiz", price: "" }), false);
  assert.equal(d.priceMissing({ priceMode: "kisi", price: "" }), true);
  assert.equal(d.priceMissing({ priceMode: "kisi", price: "120" }), false);
  assert.equal(d.priceMissing({ priceMode: "bol", totalCost: "", price: "" }), true);
  assert.equal(d.priceMissing({ priceMode: "bol", totalCost: "2000", price: "143" }), false);
  assert.deepEqual(d.PRICE_MODES.map(([id]) => id), ["ucretsiz", "kisi", "bol"]);
});
t("Ücret: düzenlemede biçim mevcut ilandan çıkarılır (priceModeOf)", () => {
  assert.equal(d.priceModeOf(null), null);
  assert.equal(d.priceModeOf({ price: 0, totalCost: null }), "ucretsiz");
  assert.equal(d.priceModeOf({ price: 150, totalCost: null }), "kisi");
  assert.equal(d.priceModeOf({ price: 143, totalCost: 2000 }), "bol");
  assert.equal(d.priceModeOf({ price: null, totalCost: null }), null);   // boş saat şablonu: ücret bilinmiyor → seçim zorunlu
});
t("Ücret: 'Geçen sefer' önerisi organizatörün son oyuncu ilanından (lastOwnPrice)", () => {
  assert.equal(d.lastOwnPrice([]), null);
  const evs = [
    { mine: true, kind: "oyuncu", dateISO: "2026-12-01", time: "21:00", price: 120 },
    { mine: true, kind: "oyuncu", dateISO: "2026-12-10", time: "20:00", price: 150 },
    { mine: true, kind: "rakip", dateISO: "2026-12-20", time: "20:00", price: 0 },
    { mine: false, kind: "oyuncu", dateISO: "2026-12-25", time: "20:00", price: 300 },
  ];
  assert.equal(d.lastOwnPrice(evs), 150);
  assert.equal(d.lastOwnPrice([...evs, { mine: true, dateISO: "2026-12-15", time: "19:00", price: 0 }]), null);  // son ilan ücretsizse öneri yok
});
// Başvuru alt sayfası: maç özeti şeridi ve gönderim sonucu (src/basvuru.js)
const bv = await import("../src/basvuru.js");
t("başvuru özeti: saat, gün, saha · ilçe, ücret · format · seviye, eksik", () => {
  const now = new Date(2026, 11, 10, 12, 0);   // Perşembe
  const o = bv.basvuruOzeti({ dateISO: "2026-12-17", time: "21:00", venue: "Ostim Halı Saha", district: "Yenimahalle",
    price: 150, cat: 1, format: "7v7", level: "Orta", needed: 3, filled: 1 }, { now });
  assert.equal(o.saat, "21:00"); assert.equal(o.gun, "PER");
  assert.equal(o.yer, "Ostim Halı Saha · Yenimahalle");
  assert.equal(o.detay, "150₺/kişi · 7v7 · Orta seviye");
  assert.equal(o.eksik, 2);
  const u = bv.basvuruOzeti({ dateISO: "2026-12-17", time: "21:00", title: "Cuma maçı", price: 0, needed: 2, filled: 2 }, { now });
  assert.equal(u.detay, "Ücretsiz"); assert.equal(u.eksik, 0); assert.equal(u.yer, "Cuma maçı");
  assert.equal(bv.basvuruOzeti(null), null);
  // Rakip ilanı: varsayılan price (150) değil ücret paylaşımı gösterilir (Codex bulgusu)
  const r = bv.basvuruOzeti({ kind: "rakip", dateISO: "2026-12-17", time: "21:00", venue: "X", price: 150, costMode: "biz", needed: 1, filled: 0 },
    { now, costModeLabel: (m) => (m === "biz" ? "Biz karşılarız" : "Ücret konuşulur") });
  assert.equal(r.detay, "Biz karşılarız");
});
t("başvuru: organizatör ilk adı ve kaleciye göre hazır cümle", () => {
  assert.equal(bv.orgIlkAd({ org: { name: "Ahmet Yılmaz" } }), "Ahmet");
  assert.equal(bv.orgIlkAd({}), "Organizatör");
  assert.match(bv.hazirCumleler("kaleci")[0], /eldiven/); assert.match(bv.hazirCumleler("defans")[0], /saatinde/);
  assert.equal(bv.hazirCumleler(null).length, 3);
});
t("başvuru gönderim sonucu: başarıda not temizlenir, hatada korunur", () => {
  assert.equal(bv.gonderimSonucu("ok").temizle, true);
  assert.equal(bv.gonderimSonucu(undefined).temizle, true);           // DemoApp / yedek: dönüş yok = başarı
  const ag = bv.gonderimSonucu("ag"); assert.equal(ag.temizle, false); assert.match(ag.hata, /Bağlantı koptu/);
  const d = bv.gonderimSonucu("dolu"); assert.equal(d.temizle, false); assert.equal(d.dolu, true);
  assert.equal(bv.gonderimSonucu("hata").temizle, false);
  assert.deepEqual(bv.gonderimSonucu("mesgul"), { temizle: false, hata: null });
});
const mg = await import("../src/macGunu.js");
t("maç günü: çip satırı yalnız kadrodaki oyuncuya, maçtan 6 saat önce → maç saati", () => {
  const simdi = Date.parse("2026-12-31T15:00:00Z");
  const ev = { joined: true, mine: false, status: "acik", startsAt: "2026-12-31T17:00:00Z" };
  assert.equal(mg.gunDurumuAcik(ev, simdi), true);
  assert.equal(mg.gunDurumuAcik({ ...ev, startsAt: "2026-12-31T22:00:00Z" }, simdi), false);   // 7 sa sonra
  assert.equal(mg.gunDurumuAcik({ ...ev, startsAt: "2026-12-31T14:00:00Z" }, simdi), false);   // geçti
  assert.equal(mg.gunDurumuAcik({ ...ev, mine: true }, simdi), false);
  assert.equal(mg.gunDurumuAcik({ ...ev, joined: false }, simdi), false);
  assert.equal(mg.gunDurumuAcik({ ...ev, status: "iptal" }, simdi), false);
  assert.equal(mg.gunDurumuAcik({ ...ev, checkedIn: true }, simdi), false);
  assert.equal(mg.orgGunKartiAcik({ ...ev, mine: true }, simdi), true);
  assert.equal(mg.orgGunKartiAcik({ ...ev, mine: true, status: "iptal" }, simdi), false);
});
t("maç günü: kadro durum özeti, gelemiyor en üstte, misafir sayılmaz", () => {
  const k = mg.kadroDurumlari([{ id: "a", name: "Ali" }, { id: "b", name: "Can" }, { id: "c", name: "Ece" }, { id: "g:1", name: "Misafir" }],
    { a: { durum: "geliyor" }, c: { durum: "gelemiyor", yerineAcildi: true } });
  assert.deepEqual(k.satirlar.map((x) => x.id), ["c", "a", "b"]);
  assert.equal(k.geliyor, 1); assert.equal(k.gelemiyor, 1); assert.equal(k.bildirmeyen, 1);
  assert.equal(k.satirlar[0].yerineAcildi, true);
  assert.equal(mg.durumEtiketi("gec", 10), "+10 dk geç"); assert.equal(mg.durumEtiketi("gelemiyor"), "Gelemiyorum");
});
t("maç günü: bildirim düğmesi → durum; dokunma ve bilinmeyen eylem yok sayılır", () => {
  assert.equal(mg.eylemDurumu("geliyorum"), "geliyor");
  assert.equal(mg.eylemDurumu("gelemiyorum"), "gelemiyor");
  assert.equal(mg.eylemDurumu("expo.modules.notifications.actions.DEFAULT"), null);
  assert.equal(mg.eylemDurumu("toString"), null);
});
t("bildirim: maç günü hatırlatmasında Geliyorum/Gelemiyorum durumu", () => {
  const n = { type: "hatirlatma", data: { eventId: "e1", kategori: "mac_gunu" } };
  const ev = { id: "e1", status: "acik", joined: true, mine: false };
  assert.equal(bil.yanitlanabilir({ type: "hatirlatma", data: { eventId: "e1" } }), false);   // organizatör hatırlatması: hap yok
  assert.deepEqual(bil.yanitDurumu(n, { ev }), { durum: "bekliyor" });
  assert.deepEqual(bil.yanitDurumu(n, { ev: { ...ev, myGunDurumu: { durum: "gec", gecikme: 10 } } }), { durum: "varim" });
  assert.deepEqual(bil.yanitDurumu(n, { ev: { ...ev, myGunDurumu: { durum: "gelemiyor" } } }), { durum: "yokum" });
  assert.equal(bil.yanitDurumu(n, { ev: { ...ev, status: "iptal" } }).durum, "kapali");
  assert.equal(bil.yanitDurumu(n, { ev: { ...ev, ended: true } }).neden, "Maç oynandı");
  assert.equal(bil.yanitDurumu(n, { ev: { ...ev, joined: false } }), null);
});
t("maç detayı şeridi: etiket ve içerik eşleşir (oyuncu ve rakip ilanı)", () => {
  const oy = d.bilgiSeridi({ cat: 1, date: "Per 2 Oca · 21:00", format: "7v7", level: "Orta", price: 150 });
  assert.deepEqual(oy.map((x) => x[1]), ["TARİH", "FORMAT", "SEVİYE"]);
  assert.deepEqual(oy.map((x) => x[2]), ["Per 2 Oca · 21:00", "7v7", "Orta"]);
  assert.ok(!oy.some((x) => /₺/.test(x[2])), "ücret şeritte değil, Saha kartında");
  const rk = d.bilgiSeridi({ kind: "rakip", cat: 1, date: "Cmt · 20:00", format: "7v7", level: "Orta", costMode: "yari_yariya" });
  assert.deepEqual(rk.map((x) => x[1]), ["TARİH", "FORMAT", "MASRAF"]);
  assert.equal(rk[1][2], "7v7 · Orta"); assert.equal(rk[2][2], "Ücret yarı yarıya");   // eskiden 'ÜCRET' altında format, 'SEVİYE' altında masraf yazıyordu
  assert.equal(d.bilgiSeridi({ cat: 1, date: "Cmt", level: "" })[1][2], "—");
});
t("Saha kartı: iğneli / iğnesiz / boş, pasif maçta yol tarifi gizli", () => {
  const ev = { venue: "Çayyolu Arena", district: "Çankaya", city: "Ankara", venueLat: 39.89, venueLng: 32.69, price: 150, status: "acik" };
  const k = d.sahaKarti(ev);
  assert.equal(k.hal, "igneli"); assert.equal(k.yolTarifi, true); assert.equal(k.yer, "Çankaya, Ankara"); assert.equal(k.ucret, "150₺/kişi");
  assert.equal(d.sahaKarti({ ...ev, venueLat: null, venueLng: null }).hal, "ignesiz");
  assert.equal(d.sahaKarti({ ...ev, venueLat: 0, venueLng: 0 }).hal, "ignesiz");
  const bos = d.sahaKarti({ ...ev, venue: " " }); assert.equal(bos.hal, "bos"); assert.equal(bos.yolTarifi, false);
  assert.equal(d.sahaKarti({ ...ev, status: "iptal" }).yolTarifi, false);
  assert.equal(d.sahaKarti({ ...ev, ended: true }).pasif, true);
  assert.equal(d.sahaKarti({ ...ev, price: 0 }).ucret, "Ücretsiz");
  assert.equal(d.sahaKarti({ ...ev, kind: "rakip", costMode: "biz" }).ucret, "Biz karşılarız");
  assert.equal(d.sahaKarti({ ...ev, district: "Ankara", city: "Ankara" }).yer, "Ankara");
});
t("Gizli alanlar: USER_COLS ve organizatör seçimi status_reason/quiet_*/notif_* istemez (kullanici-gizli-alanlar.sql)", () => {
  const api = fs.readFileSync(path.join(here, "../src/live/api.js"), "utf8");
  const sabit = (ad) => { const m = api.match(new RegExp(`const ${ad} = "([^"]+)"`)); assert.ok(m, ad + " bulunamadı"); return m[1]; };
  const ozel = fs.readFileSync(path.join(here, "../src/live/hesapOzel.js"), "utf8").match(/OZEL_COLS = "([^"]+)"/)[1].split(",").map((x) => x.trim());
  assert.deepEqual(ozel.slice().sort(), ["notif_basvuru", "notif_hatirlatma", "notif_mesaj", "notif_yakin", "quiet_enabled", "quiet_end", "quiet_start", "status_reason", "suspended_until"]);
  const user = sabit("USER_COLS").split(/[,()]/).map((x) => x.trim());
  for (const c of ozel) assert.ok(!user.includes(c), "USER_COLS gizli sütun istiyor: " + c);
  const org = api.match(/organizer:users!organizer_id\(([^)]*)\)/); assert.ok(org, "EVENT_COLS organizatör seçimi bulunamadı");
  for (const c of ozel) assert.ok(!org[1].split(",").map((x) => x.trim()).includes(c), "EVENT_COLS organizatörde gizli sütun: " + c);
  // SQL testi aynı listeyi yetki altında okur: iki liste ayrışmasın
  const sql = fs.readFileSync(path.join(here, "../supabase/test/gizli_alanlar_testleri.sql"), "utf8").match(/user_cols text := '([^']+)'/)[1];
  const duz = sabit("USER_COLS").split(",").map((x) => x.trim()).filter((x) => !x.includes("("));
  assert.deepEqual(sql.split(",").map((x) => x.trim()), duz, "gizli_alanlar_testleri.sql user_cols, api.js USER_COLS ile aynı değil");
  assert.ok(/hesapOzelOku\(supabase, uid\)/.test(api), "getProfile gizli alanları hesapOzelOku ile okumuyor");
});
t("basvuruGuven: profildeki güven puanıyla aynı sayı; yeni oyuncuya yıldız/0 yok", () => {
  const guvenilir = { guven: 92, joined: 17, noShow: 1, rating: 4.7, count: 9 };
  const g = d.basvuruGuven(guvenilir);
  assert.equal(g.tur, "guvenilir"); assert.equal(g.dikkat, false);
  assert.ok(g.text.startsWith(String(d.guvenInfo(guvenilir).puan) + " Çok güvenilir"), g.text);   // ProfileScreen ile aynı kaynak
  assert.ok(g.text.includes("18 maç") && g.text.includes("★4.7"), g.text);
  const yeni = d.basvuruGuven({ guven: null, joined: 1, noShow: 0, rating: 0, count: 0 });
  assert.equal(yeni.tur, "yeni"); assert.equal(yeni.text, "Yeni oyuncu · 1 maç"); assert.ok(!yeni.text.includes("★") && !yeni.text.includes("0 ("));
  const dikkat = d.basvuruGuven({ guven: 64, joined: 7, noShow: 2 });
  assert.equal(dikkat.tur, "dikkat"); assert.equal(dikkat.dikkat, true); assert.equal(dikkat.text, "64 Dikkat · 2 kez gelmedi · 9 maç");
  assert.equal(d.basvuruGuven({ guven: 80, joined: 10, noShow: 0, rating: 0, count: 0 }).text, "80 Güvenilir · 10 maç");   // puansızsa yıldız yok
});
t("seviyeUyumu: branş seviyesi öncelikli, maç farketmezse nötr", () => {
  assert.deepEqual(d.seviyeUyumu({ level: "Orta" }, { cat: 1, level: "Orta" }), { uyumlu: true, text: "Seviye uyumlu · Orta" });
  assert.equal(d.seviyeUyumu({ level: "Orta", catLevels: { 1: "İleri" } }, { cat: 1, level: "Orta" }).text, "Seviye: İleri (maç: Orta)");
  assert.equal(d.seviyeUyumu({ level: "Orta" }, { cat: 1, level: "Farketmez" }).uyumlu, null);
  assert.equal(d.seviyeUyumu({ level: "Farketmez" }, { cat: 1, level: "Orta" }), null);
});
t("basvuruGruplari / onerilenBasvurular: en eski bekleyen önce, ⚠ önerilmez, kalan yer kadar", () => {
  const u = (guven) => ({ guven, joined: 10, noShow: 0 });
  const apps = [
    { id: "c", status: "beklemede", createdAt: "2026-12-31T12:00:00Z", who: u(95) },
    { id: "a", status: "beklemede", createdAt: "2026-12-31T10:00:00Z", who: u(60) },
    { id: "b", status: "beklemede", createdAt: "2026-12-31T11:00:00Z", who: u(88) },
    { id: "k", status: "onaylandi", who: u(90) }, { id: "r", status: "reddedildi", who: u(90) }, { id: "o", status: "orgBekliyor", who: u(90) },
  ];
  const g = d.basvuruGruplari(apps);
  assert.deepEqual(g.bekleyen.map((x) => x.id), ["a", "b", "c"]);
  assert.deepEqual(g.kadroda.map((x) => x.id), ["k"]); assert.deepEqual(g.diger.map((x) => x.id), ["r", "o"]);
  assert.deepEqual(d.onerilenBasvurular(g.bekleyen, 2).map((x) => x.id), ["b", "c"]);
  assert.deepEqual(d.onerilenBasvurular(g.bekleyen, 1).map((x) => x.id), ["b"]);
  assert.deepEqual(d.onerilenBasvurular(g.bekleyen, 0), []);
  assert.equal(d.kalanYer({ needed: 3, filled: 1 }), 2); assert.equal(d.kalanYer({ needed: 2, filled: 3 }), 0);
});
t("akisUygunluk: mevki eşleşmesi, onaysız katıl, mevkin dolu, Bana uygun süzgeci", () => {
  const kaleci = { positions: ["kaleci"], joined: 10, noShow: 0 };
  const ev = { id: "e1", cat: 1, status: "acik", needed: 2, filled: 0, needs: { kaleci: 1, forvet: 1 }, filledPos: {} };
  const u1 = d.akisUygunluk(ev, kaleci);
  assert.deepEqual(u1.eslesen, ["Kaleci"]); assert.equal(u1.hizli, false); assert.equal(u1.uygun, true); assert.equal(u1.mevkiDolu, false);
  assert.equal(d.akisUygunluk({ ...ev, hizli: true }, kaleci).hizli, true);                       // güvenilir oyuncu, açık yer
  assert.equal(d.akisUygunluk({ ...ev, hizli: true }, { positions: ["kaleci"], joined: 1, noShow: 0 }).hizli, false);   // yeni oyuncu
  const dolu = d.akisUygunluk({ ...ev, filled: 1, filledPos: { kaleci: 1 } }, kaleci);
  assert.deepEqual(dolu.eslesen, []); assert.equal(dolu.mevkiDolu, true); assert.equal(dolu.uygun, false);
  const serbest = d.akisUygunluk({ ...ev, needed: 3 }, { positions: ["defans"] });                // farketmez yeri açık
  assert.equal(serbest.uygun, true); assert.equal(serbest.mevkiDolu, false); assert.deepEqual(serbest.eslesen, []);
  assert.equal(d.akisUygunluk(ev, { positions: [] }).uygun, false);                                // mevkisiz: süzgeç yok
  // mevkisiz katılımcı son serbest yeri doldurmuş (filledPos onu saymaz): defansçıya uygun değil, kaleci yeri hâlâ açık
  const sonSerbest = d.akisUygunluk({ ...ev, needed: 2, filled: 1, needs: { kaleci: 1 }, filledPos: {} }, { positions: ["defans"] });
  assert.equal(sonSerbest.uygun, false); assert.equal(sonSerbest.mevkiDolu, true);
  for (const x of [{ ...ev, mine: true }, { ...ev, joined: true }, { ...ev, kind: "rakip" }, { ...ev, status: "doldu" }]) assert.equal(d.akisUygunluk(x, kaleci).eslesen.length, 0);
});
t("uygunlariOneAl: başlık grupları içinde mevkisi arananlar öne, saat sırası korunur", () => {
  const me = { positions: ["kaleci"] };
  const k = (id, needs) => ({ id, cat: 1, status: "acik", needed: 1, filled: 0, needs, filledPos: {} });
  const gruplu = [{ kind: "baslik", id: "b1" }, k("a", { forvet: 1 }), k("b", { kaleci: 1 }), k("c", { forvet: 1 }), k("d", { kaleci: 1 }),
    { kind: "baslik", id: "b2" }, k("e", { forvet: 1 }), k("f", { kaleci: 1 })];
  assert.deepEqual(d.uygunlariOneAl(gruplu, me).map((x) => x.id), ["b1", "b", "d", "a", "c", "b2", "f", "e"]);
  assert.deepEqual(d.uygunlariOneAl(gruplu, { positions: [] }).map((x) => x.id), gruplu.map((x) => x.id));
});
t("akisaEkle: öne çıkan lig ve boş saat 3. maç kartından sonra, az kartta sona, kartsızda eklenmez", () => {
  const lig = { id: "L", kind: "lig" }, bs = { id: "S", kind: "bossaat" };
  const g = [{ kind: "baslik", id: "b" }, { id: "1" }, { id: "2" }, { kind: "baslik", id: "b2" }, { id: "3" }, { id: "4" }];
  assert.deepEqual(d.akisaEkle(g, [lig, bs]).map((x) => x.id), ["b", "1", "2", "b2", "3", "L", "S", "4"]);
  assert.deepEqual(d.akisaEkle(g.slice(0, 3), [lig, false]).map((x) => x.id), ["b", "1", "2", "L"]);
  assert.deepEqual(d.akisaEkle([], [lig]), []);
  assert.equal(d.akisaEkle(g, []), g);
});

// WhatsApp mesajından ilan (src/mesajIlan.js): data.js'i yine geçici kopyayla çöz
const tmpD = path.join(here, "_data_m.mjs"), tmpM = path.join(here, "_mesaj.mjs");
fs.writeFileSync(tmpD, fs.readFileSync(path.join(here, "../src/data.js"), "utf8").replace('from "./theme"', 'from "../src/theme.js"').replace('from "./i18n"', 'from "../src/i18n.js"').replace('from "./config"', 'from "../src/config.js"'));
fs.writeFileSync(tmpM, fs.readFileSync(path.join(here, "../src/mesajIlan.js"), "utf8").replace('from "./data"', 'from "./_data_m.mjs"'));
const mi = await import(tmpM); fs.unlinkSync(tmpM); fs.unlinkSync(tmpD);
const mOpt = { simdi: new Date("2026-12-31T15:00:00"), il: "Ankara", ilceler: ["Çankaya", "Keçiören", "Yenimahalle", "Etimesgut", "Mamak", "Sincan"], iller: ["Ankara", "İstanbul", "İzmir"], ilcelerOf: (il) => (il === "İzmir" ? ["Bornova", "Karşıyaka"] : []) };
const mA = (metin) => mi.mesajdanIlan(metin, mOpt).alanlar;
t("mesajdanIlan: tipik mesaj — gün, saat, ilçe, saha, eksik, mevki, kişi başı", () => {
  const a = mA("Yarın 21:00 Çankaya Yıldız Halı Saha, 2 kişi eksik, 1 kaleci lazım, kişi başı 150 tl");
  assert.equal(a.dateISO, "2027-01-01"); assert.equal(a.time, "21:00"); assert.equal(a.district, "Çankaya"); assert.equal(a.venue, "Yıldız Halı Saha");
  assert.equal(a.needed, "2"); assert.deepEqual(a.needs, { kaleci: 1 }); assert.equal(a.priceMode, "kisi"); assert.equal(a.price, "150");
  assert.equal(a.title, "Cuma 21:00 maçı"); assert.match(a.desc, /Yıldız/);
});
t("mesajdanIlan: 'akşam 9', hafta günü, 7'ye 7, adam başı, ilçe+Arena", () => {
  const a = mA("Arkadaşlar cuma akşam 9 Keçiören Arena'da maç var 3 kişi eksiğiz 7'ye 7 adam başı 175");
  assert.equal(a.time, "21:00"); assert.equal(a.dateISO, "2027-01-01"); assert.equal(a.venue, "Keçiören Arena"); assert.equal(a.format, "7v7"); assert.equal(a.needed, "3"); assert.equal(a.price, "175");
});
t("mesajdanIlan: 'saha 2100' toplamı böl; 'halı saha 150 tl' kişi başı kalır", () => {
  const a = mA("bu akşam 22.30 etimesgut gol park halı saha 1 kaleci lazım saha 2100 bölüşülecek");
  assert.equal(a.priceMode, "bol"); assert.equal(a.totalCost, "2100"); assert.equal(a.venue, "Gol Park Halı Saha"); assert.equal(a.time, "22:30"); assert.equal(a.dateISO, "2026-12-31");
  const b = mA("Yarın 20.30 halı saha 150 tl 2 kişi");
  assert.equal(b.priceMode, "kisi"); assert.equal(b.price, "150"); assert.equal(b.venue, undefined); assert.equal(b.needed, "2");
});
t("mesajdanIlan: mevki sayıları toplam eksiği belirler, ücretsiz", () => {
  const a = mA("Cumartesi saat 23'te Yenimahalle Şampiyon Halısaha'da 2 forvet 1 defans aranıyor ücretsiz");
  assert.deepEqual(a.needs, { defans: 1, forvet: 2 }); assert.equal(a.needed, "3"); assert.equal(a.priceMode, "ucretsiz"); assert.equal(a.venue, "Şampiyon Halısaha");
});
t("mesajdanIlan: gece yarısı seansı ertesi güne yazılır, başlık 'Pazar gecesi'; 6+1 = 7v7", () => {
  const a = mA("Pazar gece 00:30 Mamak Kartal Spor Tesisi bir kişi eksik 6+1 orta seviye 200₺");
  assert.equal(a.time, "00:30"); assert.equal(a.dateISO, "2027-01-04"); assert.equal(a.title, "Pazar gecesi 00:30 maçı");
  assert.equal(a.format, "7v7"); assert.equal(a.needed, "1"); assert.equal(a.level, "Orta"); assert.equal(a.price, "200");
});
t("mesajdanIlan: başka şehir + ay adıyla tarih + basketbol", () => {
  const a = mA("2 Ocak 20:00 İzmir Bornova Ege Arena basket 5v5 2 kişi lazım");
  assert.equal(a.city, "İzmir"); assert.equal(a.district, "Bornova"); assert.equal(a.cat, 2); assert.equal(a.dateISO, "2027-01-02"); assert.equal(a.venue, "Ege Arena"); assert.equal(a.capacity, "10");
});
t("mesajdanIlan: '31.12' tarih, '20.30' saat; boş/anlamsız metin boş döner", () => {
  const a = mA("31.12 20.30 maç 2 eksik"); assert.equal(a.dateISO, "2026-12-31"); assert.equal(a.time, "20:30");
  assert.deepEqual(mi.mesajdanIlan("", mOpt).bulunan, []);
  assert.equal(mi.mesajdanIlan("merhaba nasılsınız", mOpt).alanlar.time, undefined);
});
const dz = await import("../src/degisiklik.js");
const dzEv = { id: "e1", dateISO: "2027-01-07", time: "20:00", venue: "Moda Arena", district: "Kadıköy", price: 150, capacity: 14, needed: 3, level: "Orta", title: "Perşembe maçı", desc: "Detaylar için mesaj atabilirsin." };
const dzForm = (x = {}) => ({ dateISO: "2027-01-07", time: "20:00", venue: "Moda Arena", district: "Kadıköy", price: "150", capacity: "14", needed: "3", level: "Orta", title: "Perşembe maçı", desc: "", ...x });
t("düzenleme farkı: değişiklik yoksa boş, mapEvent varsayılan açıklaması fark sayılmaz", () => {
  assert.deepEqual(dz.formFarki(dzEv, dzForm()), []);
  assert.equal(dz.alicilarMetni({ kadro: 7 }, []), "Değişiklik yok");
});
t("düzenleme farkı: saat aynı gün → 'Saat 20:00 → 21:00', ücret ve saha önemli", () => {
  const f = dz.formFarki(dzEv, dzForm({ time: "21:00", price: "120", venue: "Fenerbahçe Halı Saha" }));
  assert.deepEqual(f.map((r) => [r.etiket, r.eski, r.yeni, r.onemli]), [["Saat", "20:00", "21:00", true], ["Saha", "Moda Arena", "Fenerbahçe Halı Saha", true], ["Ücret", "150₺", "120₺", true]]);
  assert.equal(dz.alicilarMetni({ kadro: 7, bekleyen: 2, yedek: 1 }, f), "Bildirim gidecek: 7 kadro + 2 bekleyen + 1 yedek");
  assert.equal(dz.alicilarMetni({ kadro: 0, bekleyen: 0, yedek: 0 }, f), "Şu an bildirim gidecek kimse yok");
  assert.equal(dz.alicilarMetni(null, f), "Kadroya, bekleyenlere ve yedeklere bildirim gidecek");
});
t("düzenleme farkı: gün değişince tarih satırı; yalnız açıklama/eksik → sessiz kayıt", () => {
  const f = dz.formFarki(dzEv, dzForm({ dateISO: "2027-01-08" }));
  assert.deepEqual([f[0].etiket, f[0].eski, f[0].yeni], ["Tarih", "07.01 20:00", "08.01 20:00"]);
  const s = dz.formFarki(dzEv, dzForm({ desc: "Krampon getirin", needed: "2" }));
  assert.equal(dz.onemliVar(s), false);
  assert.equal(dz.alicilarMetni({ kadro: 7 }, s), "Bildirim gönderilmez · sessiz kayıt");
  assert.equal(dz.formFarki(dzEv, dzForm({ price: "0" }))[0].yeni, "Ücretsiz");
});
t("düzenleme farkı: yalnız hızlı katılım / mevki / hakem değişince de Kaydet açık (sessiz kayıt)", () => {
  const ev = { ...dzEv, cat: 1, city: "İstanbul", format: "7v7", needs: { kaleci: 1, defans: 0 }, gorev: { hakem: false, medya: false }, hizli: false, offlineRegulars: 0, totalCost: null };
  const f0 = dzForm({ cat: 1, city: "İstanbul", format: "7v7", needs: { kaleci: 1 }, gorevHakem: false, gorevMedya: false, hizli: false, offlineRegulars: "0", totalCost: "" });
  assert.deepEqual(dz.formFarki(ev, f0), []);
  for (const x of [{ hizli: true }, { needs: { kaleci: 2 } }, { gorevHakem: true }, { gorevMedya: true }, { offlineRegulars: "2" }, { totalCost: "2000" }]) {
    const r = dz.formFarki(ev, { ...f0, ...x });
    assert.equal(r.length, 1, JSON.stringify(x)); assert.equal(dz.onemliVar(r), false);
    assert.equal(dz.alicilarMetni({ kadro: 3 }, r), "Bildirim gönderilmez · sessiz kayıt");
  }
});
t("düzenleme sonucu: RPC hatasında 'duyuruldu' denmez, tekrar gönder önerilir", () => {
  assert.deepEqual(dz.kayitSonucu({ n: null, hata: { message: "x" } }), { metin: "Kaydedildi ama bildirim gönderilemedi", tekrar: true });
  assert.equal(dz.kayitSonucu({ n: 0, hata: null }).metin, "Kaydedildi · bildirim gönderilmedi");
  assert.equal(dz.kayitSonucu({ n: 10, hata: null }).metin, "Kaydedildi · 10 kişiye duyuruldu");
  assert.equal(dz.kayitSonucu({ n: null, hata: null }).metin, "Değişiklikler kaydedildi · kadroya duyuruldu");   // eski sunucu
  assert.equal(dz.kayitSonucu({ n: 3, hata: null }).metin.includes("duyuruldu"), true);
});
t("'Değişti' rozeti: yalnız son 24 saatte saati/sahası değişen maçlar", () => {
  const now = Date.parse("2027-01-07T12:00:00Z");
  const n = (id, deg, saatOnce) => ({ at: new Date(now - saatOnce * 3600000).toISOString(), data: { kind: "degisiklik", eventId: id, degisiklik: deg } });
  const m = dz.degisenMaclar([
    n("a", { event_date: { eski: 1, yeni: 2 } }, 2),
    n("b", { price_per_person: { eski: 150, yeni: 120 } }, 2),
    n("c", { venue_name: { eski: "x", yeni: "y" } }, 30),
    { at: new Date(now).toISOString(), data: { eventId: "d" } },
  ], now);
  assert.deepEqual(m, { a: true });
});
t("Önizle ve yayınla: önizleme kartı verisi formdan, oyuncunun gözünden", () => {
  const f = { kind: "oyuncu", title: " Cumartesi sabah 7'ye 7 ", cat: 1, format: "7v7", level: "Orta", city: "İstanbul", district: "Kadıköy", venue: "Moda Arena",
    dateISO: "2027-01-02", time: "10:00", weekday: 6, recurrence: "yok", capacity: "14", needed: "2", needs: { kaleci: 1 }, priceMode: "kisi", price: "120" };
  const ev = d.onizlemeEv(f, { name: "Gaye", rating: 0, count: 0 });
  assert.equal(ev.title, "Cumartesi sabah 7'ye 7"); assert.equal(ev.price, 120); assert.equal(ev.needed, 2); assert.equal(ev.filled, 0);
  assert.equal(ev.mine, false); assert.equal(ev.org.name, "Gaye"); assert.equal(ev.status, "acik");
  assert.equal(d.needsSummary(ev), "🧤 1 kaleci");
  assert.equal(d.onizlemeEv({ ...f, priceMode: "ucretsiz", price: "120" }, null).price, 0);
  const r = d.onizlemeEv({ ...f, kind: "rakip", teamName: "Kartallar", needs: { kaleci: 1 } }, null);
  assert.equal(r.kind, "rakip"); assert.equal(r.needed, 1); assert.deepEqual(r.needs, {});
});
t("Erişim tahmini: kova metni, az erişim ve 'tüm şehre aç' önerisi", () => {
  assert.equal(d.erisimBilgi("5-9").metin, "~5–9"); assert.equal(d.erisimBilgi("5-9").az, true);
  assert.equal(d.erisimBilgi("10+").az, false); assert.equal(d.erisimBilgi("10+").metin, "~10+");
  assert.equal(d.erisimBilgi("0").sifir, true); assert.equal(d.erisimBilgi("0").az, true);
  assert.equal(d.erisimBilgi("38"), null); assert.equal(d.erisimBilgi(undefined), null);
  assert.equal(d.erisimArtar("5-9", "50+"), true); assert.equal(d.erisimArtar("10+", "10+"), false);
  assert.deepEqual(d.demoErisim({ time: "10:00" }), { ilce: "5-9", il: "50+" });
  assert.equal(d.erisimBilgi(d.demoErisim({ time: "21:00" }).ilce).az, false);
});
t("yonelme: il adına doğru yönelme eki", () => {
  assert.equal(d.yonelme("İstanbul"), "İstanbul'a"); assert.equal(d.yonelme("Ankara"), "Ankara'ya");
  assert.equal(d.yonelme("İzmir"), "İzmir'e"); assert.equal(d.yonelme("Düzce"), "Düzce'ye"); assert.equal(d.yonelme("Muğla"), "Muğla'ya");
  assert.equal(d.yonelme("Kars"), "Kars'a"); assert.equal(d.yonelme("Bitlis"), "Bitlis'e");
});
const sc = await import("../src/sonCagri.js");
t("son çağrı şeridi: yalnız organizatörün 12 saat içindeki eksik açık ilanı", () => {
  const simdi = Date.parse("2026-12-31T09:00:00Z");
  const ev = { mine: true, sonCagriDestek: true, status: "acik", kind: "oyuncu", needed: 3, filled: 1, startsAt: "2026-12-31T12:00:00Z", sonCagri: { sayisi: 0, at: null } };
  const s = sc.sonCagriSeridi(ev, simdi);
  assert.equal(s.eksik, 2); assert.equal(s.sureMetni, "3 sa"); assert.equal(s.hakKalan, 2); assert.equal(s.duyurulabilir, true); assert.equal(s.sonDuyuru, null);
  assert.equal(sc.sonCagriSeridi({ ...ev, mine: false }, simdi), null);
  assert.equal(sc.sonCagriSeridi({ ...ev, sonCagriDestek: false }, simdi), null);         // göç yok → gizli
  assert.equal(sc.sonCagriSeridi({ ...ev, filled: 3 }, simdi), null);                      // kadro doldu → kaybolur
  assert.equal(sc.sonCagriSeridi({ ...ev, status: "doldu" }, simdi), null);
  assert.equal(sc.sonCagriSeridi({ ...ev, kind: "rakip" }, simdi), null);
  assert.equal(sc.sonCagriSeridi({ ...ev, startsAt: "2026-12-31T22:00:00Z" }, simdi), null);   // 13 sa
  assert.equal(sc.sonCagriSeridi({ ...ev, startsAt: "2026-12-31T08:00:00Z" }, simdi), null);   // geçti
});
t("son çağrı şeridi: hak, 30 dk bekleme ve son duyuru saati", () => {
  const simdi = Date.parse("2026-12-31T09:00:00Z");
  const ev = { mine: true, sonCagriDestek: true, status: "acik", needed: 2, filled: 0, startsAt: "2026-12-31T10:40:00Z" };
  const az = sc.sonCagriSeridi({ ...ev, sonCagri: { sayisi: 1, at: "2026-12-31T08:50:00Z" } }, simdi);
  assert.equal(az.hakKalan, 1); assert.equal(az.duyurulabilir, false); assert.equal(az.bekle, 20 * 60000); assert.equal(az.sureMetni, "1 sa 40 dk");
  assert.match(az.sonDuyuru, /^\d\d:50$/);
  assert.equal(sc.sonCagriSeridi({ ...ev, sonCagri: { sayisi: 1, at: "2026-12-31T08:00:00Z" } }, simdi).duyurulabilir, true);
  const bitti = sc.sonCagriSeridi({ ...ev, sonCagri: { sayisi: 2, at: "2026-12-31T07:00:00Z" } }, simdi);
  assert.equal(bitti.hakKalan, 0); assert.equal(bitti.duyurulabilir, false);
  assert.equal(sc.sureMetni(45 * 60000), "45 dk"); assert.equal(sc.sureMetni(2 * 3600000 + 2 * 60000), "2 sa");
});
t("alarm penceresi: hafta sonu seçenekleri ve göç yokken tek satır", () => {
  assert.equal(sc.haftaSonuPenceresi({ bas: 17, bit: 24 }), null);
  assert.equal(sc.haftaSonuPenceresi({ bas: 17, bit: 24, hs: null }), null);
  assert.deepEqual(sc.haftaSonuPenceresi({ hs: { bas: 8, bit: 24 } }), { bas: 8, bit: 24 });
  assert.ok(sc.HAFTA_SONU_SAAT.some(([b, e]) => b === sc.HAFTA_SONU_VARSAYILAN.bas && e === sc.HAFTA_SONU_VARSAYILAN.bit), "varsayılan seçeneklerde");
  for (const [b, e] of [...sc.HAFTA_ICI_SAAT, ...sc.HAFTA_SONU_SAAT]) assert.ok(b >= 0 && b < e && e <= 24, "sunucu kısıtına uyar");
});
const tsl = await import("../src/taslak.js");
t("taslak: formDegisti boş/yanlış değerleri yok sayar", () => {
  const ilk = { title: "", needs: {}, paylas: undefined, cat: 1 };
  assert.equal(tsl.formDegisti(ilk, { ...ilk, paylas: false, alarmTumIl: false }), false);   // aç-kapa değişiklik sayılmaz
  assert.equal(tsl.formDegisti(ilk, { ...ilk, title: "Os" }), true);
  assert.equal(tsl.formDegisti(ilk, { ...ilk, needs: { kaleci: 1 } }), true);
  assert.equal(tsl.formDegisti({ b: 1, a: 2 }, { a: 2, b: 1 }), false);                       // anahtar sırası önemsiz
});
t("taslak: başlık kuralı 1. adımda (en az 3, en çok 60)", () => {
  assert.deepEqual([tsl.baslikDurumu("").kisa, tsl.baslikDurumu(" ab ").kisa, tsl.baslikDurumu("abc").ok], [true, true, true]);
  assert.equal(tsl.baslikDurumu("ab").metin, "En az 3 harf · 2/60");
  assert.equal(tsl.baslikDurumu("x".repeat(61)).ok, false);
});
t("taslak: paketle / aç, 7 günden eskisi ve bozuk kayıt açılmaz", () => {
  const simdi = Date.parse("2026-12-31T12:00:00Z");
  const p = tsl.taslakPaketle({ title: "Ostim akşam maçı" }, 3, null, simdi);
  assert.equal(tsl.taslakAc(JSON.stringify(p), simdi + 1000).f.title, "Ostim akşam maçı");
  assert.equal(tsl.taslakAc(p, simdi + tsl.TASLAK_OMUR_MS - 1).adim, 3);
  assert.equal(tsl.taslakAc(p, simdi + tsl.TASLAK_OMUR_MS + 1), null);
  assert.equal(tsl.taslakAc("{bozuk", simdi), null);
  assert.equal(tsl.taslakAc({ v: 2, f: {} }, simdi), null);
  assert.equal(tsl.taslakPaketle({}, 9).adim, 3);
});
t("taslak: preset eşleşmesi (oyuncu / ekip / rakip)", () => {
  assert.equal(tsl.taslakUyar({ preset: null }, null), true);
  assert.equal(tsl.taslakUyar({ preset: "rakip" }, null), false);
  assert.equal(tsl.taslakUyar({ preset: "ekip" }, "ekip"), true);
  assert.equal(tsl.taslakUyar(null, null), false);
});
t("taslak: mini özet (saat bloğu, başlık, saha · eksik · adım)", () => {
  const o = tsl.taslakOzeti({ title: "Ostim akşam maçı", venue: "Arena", needed: "2", time: "21:00", dateISO: "2026-12-31" }, 3);
  assert.deepEqual([o.saat, o.gun, o.baslik, o.alt, o.kisa], ["21:00", "PERŞ", "Ostim akşam maçı", "Arena · 2 eksik · 3. adımdasın", "Perş 21:00 Arena"]);
  const r = tsl.taslakOzeti({ kind: "rakip", teamName: "", needed: "1" }, 1);
  assert.deepEqual([r.saat, r.baslik, r.alt], ["--:--", "Rakip ilanı", "1. adımdasın"]);
});
t("taslak: yayın hata metni", () => {
  assert.equal(tsl.yayinHataMetni("", true), "Bağlantı yok — taslağın saklandı");
  assert.equal(tsl.yayinHataMetni("Network request failed"), "Yayınlanamadı · İnternet bağlantısı yok");
  assert.equal(tsl.yayinHataMetni("Bu işlem için yetkin yok"), "Yayınlanamadı · Bu işlem için yetkin yok");
  assert.equal(tsl.yayinHataMetni(""), "Yayınlanamadı · Bir sorun oldu");
});
const md = await import("../src/macDurum.js");
t("macKarti: listede olmayan maç — yükleniyor, hata, bulunamadı", () => {
  assert.equal(md.macKarti({ hedef: "event" }).tip, "yukleniyor");                       // soğuk açılış: henüz çekilmedi
  assert.equal(md.macKarti({ yukleme: { durum: "yukleniyor" } }).tip, "yukleniyor");
  assert.equal(md.macKarti({ yukleme: { durum: "hata" } }).tip, "hata");
  assert.equal(md.macKarti({ yukleme: { durum: "tamam", ev: null } }).tip, "yok");
  assert.equal(md.macKarti({ yukleme: { durum: "tamam", ev: { status: "taslak" } } }).tip, "yok");
});
t("macKarti: iptal maç her bildirim türünde durum kartı", () => {
  for (const hedef of ["event", "attendance", "rate"]) assert.equal(md.macKarti({ hedef, yukleme: { durum: "tamam", ev: { status: "iptal", mine: true } } }).tip, "iptal");
});
t("macKarti: puanlama hatırlatması (48 sa) tamamlanmış maçı açar; puanlandıysa detaya, kadro yoksa 'doldu'", () => {
  const ev = { status: "tamamlandi", joined: true, city: "Ankara" };
  assert.deepEqual(md.macKarti({ hedef: "rate", yukleme: { durum: "tamam", ev } }), { tip: "ac", hedef: "rate" });
  assert.deepEqual(md.macKarti({ hedef: "rate", yukleme: { durum: "tamam", ev }, puanladim: true }), { tip: "ac", hedef: "event" });
  assert.equal(md.macKarti({ hedef: "rate", yukleme: { durum: "tamam", ev }, puanlanacakVar: false }).tip, "doldu");
  assert.deepEqual(md.macKarti({ hedef: "event", yukleme: { durum: "tamam", ev } }), { tip: "ac", hedef: "event" });
});
t("macKarti: açık maçta yoklama/puanlama detaya düşer; başka şehir kartı, görevli ve 'yine de aç'", () => {
  const ac = { status: "acik", city: "İzmir", ended: false };
  assert.deepEqual(md.macKarti({ hedef: "rate", yukleme: { durum: "tamam", ev: { ...ac, joined: true } }, sehir: "Ankara" }), { tip: "ac", hedef: "event" });
  assert.deepEqual(md.macKarti({ hedef: "attendance", yukleme: { durum: "tamam", ev: { ...ac, mine: true, ended: true } } }), { tip: "ac", hedef: "attendance" });
  assert.equal(md.macKarti({ hedef: "event", yukleme: { durum: "tamam", ev: ac }, sehir: "Ankara" }).tip, "sehir");
  assert.equal(md.macKarti({ hedef: "event", yukleme: { durum: "tamam", ev: ac }, sehir: "Ankara", tur: "gorev" }).tip, "ac");
  assert.equal(md.macKarti({ hedef: "event", yukleme: { durum: "tamam", ev: ac }, sehir: "Ankara", zorla: true }).tip, "ac");
  assert.equal(md.macKarti({ hedef: "event", yukleme: { durum: "tamam", ev: ac }, sehir: "İzmir" }).tip, "ac");
});
t("bildirimKapali: iptal ya da bulunamayan maçın bildirim satırı 'Kapandı'", () => {
  const events = [{ id: "a", status: "acik" }, { id: "b", status: "iptal" }];
  assert.equal(md.bildirimKapali("a", events, {}), false);
  assert.equal(md.bildirimKapali("b", events, {}), true);
  assert.equal(md.bildirimKapali("c", events, { c: { durum: "tamam", ev: null } }), true);
  assert.equal(md.bildirimKapali("c", events, { c: { durum: "hata", ev: null } }), false);
  assert.equal(md.bildirimKapali(null, events, {}), false);
  assert.equal(md.bildirimEvId({ data: { eventId: "x" } }), "x");
  assert.equal(md.bildirimEvId({ data: { event_id: "y" } }), "y");
});

t("buildShareText: eksik varken 'Varım' çağrısı ve link; kadro tamamsa çağrı yok", () => {
  const ev = { id: "e1", cat: 1, title: "Perşembe", venue: "Yıldız", city: "Ankara", date: "Yarın · 21:00", price: 150, needed: 3, filled: 1, capacity: 14, kind: "oyuncu" };
  const x = d.buildShareText(ev, { username: "gaye" });
  assert.match(x, /Varım/); assert.match(x, /uygulama gerekmez/); assert.match(x, /https:\/\/eksikvarapp\.com\/e\/e1\?d=gaye/);
  const y = d.buildShareText({ ...ev, filled: 3 }, { username: "gaye" });
  assert.doesNotMatch(y, /Varım/); assert.match(y, /Kadro tamam/);
});
t("macSonuKarti: skor etiketleri, MVP, gol/asist sırası, kısaltılmış adlar, kadro", () => {
  const ev = { cat: 1, title: "Perşembe Maçı", date: "Per 31 Ara · 21:00", venue: "Yıldız", district: "Çankaya", score: { home: 7, away: 5, label: "Yelekliler – Yeleksizler" }, mvp: { name: "Emre Kaya", votes: 6, final: true } };
  const k = d.macSonuKarti(ev, { stats: [{ name: "Ali Yıldız", goals: 2, assists: 1 }, { name: "Emre Kaya", goals: 3, assists: 0 }, { name: "Can", goals: 0, assists: 2 }], roster: [{ name: "Emre Kaya" }, { name: "Ali Yıldız" }, { name: "Can" }] });
  assert.deepEqual(k.skor, { sol: 7, sag: 5, solEtiket: "Yelekliler", sagEtiket: "Yeleksizler" });
  assert.deepEqual(k.mvp, { ad: "Emre K.", oy: 6, kesin: true });
  assert.deepEqual(k.goller.map((g) => g.ad), ["Emre K.", "Ali Y."]); assert.deepEqual(k.asistler.map((g) => g.ad), ["Can", "Ali Y."]);
  assert.equal(k.kadroSayi, 3); assert.equal(k.kadro[0], "Emre\u00a0K."); assert.equal(k.yer, "Yıldız · Çankaya"); assert.match(k.alt, /eksikvarapp\.com/);
  const r = d.macSonuKarti({ ...ev, kind: "rakip", teamName: "Kartallar", score: { home: 2, away: 1, label: "Kartallar – Rakip" }, mvp: null }, {});
  assert.equal(r.skor.solEtiket, "Kartallar"); assert.equal(r.mvp, null); assert.equal(r.kadroSayi, null);
  assert.equal(d.macSonuKarti({ ...ev, score: null }, {}).skor, null);
});
console.log(`\n${n} test geçti`);
