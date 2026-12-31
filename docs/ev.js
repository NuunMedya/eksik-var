/* Eksik Var — herkese açık sayfalar için küçük istemci (giriş yok, yalnızca okuma). */
(function () {
  var URL = "https://rxmngndtwndqbmlljhth.supabase.co";
  var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ4bW5nbmR0d25kcWJtbGxqaHRoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg0MTU1ODksImV4cCI6MjEwMzk5MTU4OX0.ckpunuwIGPFBqil8VQVD3oVfE0Cb_maDfXqfok4AXkc";
  var CATS = { 1: ["⚽", "Halı Saha"], 2: ["🏀", "Basketbol"], 3: ["🏐", "Voleybol"], 4: ["🎾", "Tenis"] };
  var LEVEL = { farketmez: "Her seviye", baslangic: "Başlangıç", orta: "Orta", ileri: "İleri" };
  var POS = { kaleci: "kaleci", defans: "defans", orta: "orta saha", forvet: "forvet", forvet_b: "forvet", guard: "guard", pivot: "pivot", pasor: "pasör", smacor: "smaçör", libero: "libero", orta_v: "orta oyuncu" };
  var GUN = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  var AY = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  var PLAY = "https://play.google.com/store/apps/details?id=com.nuunmedya.eksikvar";
  var IOS = "https://eksikvarapp.com/#indir";

  function rpc(name, args) {
    return fetch(URL + "/rest/v1/rpc/" + name, { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" }, body: JSON.stringify(args || {}) })
      .then(function (r) {
        if (r.ok) return r.json();
        return r.json().catch(function () { return {}; }).then(function (j) { var e = new Error("HTTP " + r.status); e.mesaj = j && j.message; throw e; });
      });
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function tarih(iso) {
    var d = new Date(iso), now = new Date();
    var ayni = function (a, b) { return a.toDateString() === b.toDateString(); };
    var yarin = new Date(now); yarin.setDate(now.getDate() + 1);
    var gun = ayni(d, now) ? "Bugün" : ayni(d, yarin) ? "Yarın" : GUN[d.getDay()] + " " + d.getDate() + " " + AY[d.getMonth()];
    return gun + " · " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function mevkiler(p) {
    var k = Object.keys(p || {});
    if (!k.length) return "";
    return k.map(function (x) { return p[x] + " " + (POS[x] || x); }).join(", ");
  }
  function kart(e) {
    var cat = CATS[e.cat] || ["🏟️", "Spor"];
    var eksik = Math.max(0, (e.needed || 0) - (e.filled || 0));
    var durum = e.status === "doldu" || eksik === 0 ? '<span class="pill ok">Kadro doldu</span>' : '<span class="pill hot">' + eksik + " eksik" + (mevkiler(e.positions) ? " · " + esc(mevkiler(e.positions)) : "") + "</span>";
    var rakip = e.kind === "rakip";
    var ek = "";
    if (e.hakem) ek += '<span class="pill mor">🟣 Hakem aranıyor</span>';
    if (e.medya) ek += '<span class="pill mor">🎥 Kameraman aranıyor</span>';
    return '<a class="ev" href="/e/' + esc(e.id) + '">' +
      '<div class="ev-ico">' + cat[0] + "</div>" +
      '<div class="ev-body"><div class="ev-title">' + esc(rakip ? (e.team || "Takım") + " rakip arıyor" : e.title) + "</div>" +
      '<div class="ev-sub">' + esc(tarih(e.date)) + " · " + esc((e.venue || "").split(",")[0] || cat[1]) + (e.district ? " · " + esc(e.district) : "") + "</div>" +
      '<div class="ev-pills">' + (rakip ? '<span class="pill hot">🆚 Rakip aranıyor</span>' : durum) +
      '<span class="pill">' + (e.price > 0 ? esc(e.price) + "₺/kişi" : "Ücretsiz") + "</span>" +
      (e.level && e.level !== "farketmez" ? '<span class="pill">' + esc(LEVEL[e.level] || e.level) + "</span>" : "") + ek + "</div></div>" +
      '<div class="ev-go">›</div></a>';
  }
  function bos(il, ilce) {
    return '<div class="bos"><div class="bos-ico">🕐</div><div class="bos-t">' + esc(ilce || il) + " için önümüzdeki 14 günde açık ilan yok</div>" +
      '<div class="bos-s">İlk ilanı sen aç: uygulamayı indir, "İlan ver" de — eksik oyuncular sana gelsin.</div></div>';
  }
  function indirDugmeleri() {
    var ua = navigator.userAgent || "";
    var a = /android/i.test(ua), i = /iphone|ipad|ipod/i.test(ua);
    return (i ? "" : '<a class="btn b1" href="' + PLAY + '">Google Play\'den indir</a>') + (a ? "" : '<a class="btn b2" href="' + IOS + '">App Store\'dan indir</a>');
  }


  /* Uygulamasız "Varım": ad + telefon (+ mevki) → organizatöre gider (web-varim.sql). Telefon yalnız organizatöre görünür. */
  function varimAcik(e) { return e.status === "acik" && e.kind !== "rakip" && Math.max(0, (e.needed || 0) - (e.filled || 0)) > 0; }
  function varimFormu(e) {
    var mev = Object.keys(e.positions || {});
    return '<form class="varim" id="varim" novalidate>' +
      '<div class="varim-b">Uygulaman yok mu? Buradan "Varım" de</div>' +
      '<input id="v-ad" name="ad" autocomplete="name" maxlength="40" placeholder="Adın soyadın" required>' +
      '<input id="v-tel" name="tel" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="Telefonun (0532 123 45 67)" required>' +
      (mev.length ? '<div class="varim-m">' + mev.map(function (k) { return '<button type="button" class="mev" data-m="' + esc(k) + '">' + esc((POS[k] || k).charAt(0).toLocaleUpperCase("tr-TR") + (POS[k] || k).slice(1)) + "</button>"; }).join("") + '<button type="button" class="mev" data-m="">Farketmez</button></div>' : "") +
      '<button class="btn b1" id="v-gonder" type="submit">🙋 Varım</button>' +
      '<div class="varim-n">Numaran yalnız bu maçın organizatörüyle paylaşılır; seni arayıp ya da WhatsApp\'tan yazıp kesinleştirir. Maçtan 7 gün sonra silinir. Sonra uygulamayı aynı numarayla indirirsen kaydın hesabına bağlanır.</div>' +
      '<div class="varim-s" id="v-sonuc" role="status"></div></form>';
  }
  function varimBagla(id, el) {
    var f = el.querySelector("#varim"); if (!f) return;
    var mevki = null;
    [].forEach.call(f.querySelectorAll(".mev"), function (b) {
      b.addEventListener("click", function () { [].forEach.call(f.querySelectorAll(".mev"), function (x) { x.classList.remove("on"); }); b.classList.add("on"); mevki = b.getAttribute("data-m") || null; });
    });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var ad = f.querySelector("#v-ad").value.trim(), tel = f.querySelector("#v-tel").value.trim(), out = f.querySelector("#v-sonuc"), btn = f.querySelector("#v-gonder");
      if (ad.length < 2) { out.className = "varim-s hata"; out.textContent = "Adını yaz."; return; }
      if (tel.replace(/\D/g, "").length < 10) { out.className = "varim-s hata"; out.textContent = "Telefon numaranı yaz (ör. 0532 123 45 67)."; return; }
      btn.disabled = true; btn.textContent = "Gönderiliyor…";
      rpc("web_varim_gonder", { p_event: id, p_ad: ad, p_tel: tel, p_mevki: mevki }).then(function (r) {
        f.innerHTML = '<div class="varim-ok">✅ ' + (r && r.durum === "zaten" ? "Bu numarayla zaten \"Varım\" demişsin." : "Organizatöre iletildi!") +
          '<small>Organizatör seni arayıp ya da WhatsApp\'tan yazıp kesinleştirecek.' +
          (r && r.uygulamada ? " Bu numara uygulamada kayıtlı: uygulamadan da takip edebilirsin." : " Uygulamayı indirip aynı numarayla kaydolursan maç seni bekliyor olacak.") + "</small></div>";
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = "🙋 Varım";
        out.className = "varim-s hata";
        out.textContent = (e && e.mesaj) || "Gönderilemedi, biraz sonra yeniden dene.";
      });
    });
  }

  window.EV = {
    feed: function (cityId, districtId, el, il, ilce) {
      el.innerHTML = '<div class="yuk">İlanlar yükleniyor…</div>';
      var saatler = rpc("public_slots", { p_city: cityId, p_district: districtId || null }).catch(function () { return []; });
      Promise.all([rpc("public_feed", { p_city: cityId, p_district: districtId || null }), saatler]).then(function (r) {
        var list = r[0] || [], slots = r[1] || [];
        var ust = slots.length ? '<div class="say">🏟️ Boş saatler · saha sahiplerinden</div>' + slots.map(function (s) {
          return '<a class="ev" href="/#indir"><div class="ev-ico">🏟️</div><div class="ev-body"><div class="ev-title">' + esc(s.venue) + '</div>' +
            '<div class="ev-sub">' + esc(tarih(s.date)) + " · " + esc(s.sure) + " dk" + (s.district ? " · " + esc(s.district) : "") + "</div>" +
            '<div class="ev-pills"><span class="pill hot">Saat boş · ilk alan açar</span>' + (s.price > 0 ? '<span class="pill">' + esc(s.price) + "₺ saha</span>" : "") + (s.note ? '<span class="pill">' + esc(s.note) + "</span>" : "") + "</div></div><div class=\"ev-go\">›</div></a>";
        }).join("") : "";
        if (!list.length && !slots.length) { el.innerHTML = bos(il, ilce); return; }
        el.innerHTML = ust + (list.length ? '<div class="say">' + list.length + " açık ilan · önümüzdeki 14 gün</div>" + list.map(kart).join("") : "");
      }).catch(function () { el.innerHTML = '<div class="bos"><div class="bos-t">İlanlar şu an yüklenemedi</div><div class="bos-s">Biraz sonra tekrar dene ya da uygulamadan bak.</div></div>'; });
    },
    stats: function (cityId, el) {
      rpc("public_stats", { p_city: cityId }).then(function (s) {
        if (!s) return;
        var parca = [];
        if (s.oyuncu > 0) parca.push("<b>" + s.oyuncu + "</b> oyuncu");
        if (s.acik > 0) parca.push("<b>" + s.acik + "</b> açık ilan");
        if (s.ilan30 > 0) parca.push("son 30 günde <b>" + s.ilan30 + "</b> maç");
        el.innerHTML = parca.join(" · ");
      }).catch(function () {});
    },
    event: function (id, el) {
      rpc("public_event", { p_id: id }).then(function (e) {
        if (!e) { el.innerHTML = '<h1>Bu ilan artık yok</h1><p>Kaldırılmış ya da süresi geçmiş olabilir. Uygulamada benzer maçlara bakabilirsin.</p>' + indirDugmeleri(); return; }
        var cat = CATS[e.cat] || ["🏟️", "Spor"];
        var eksik = Math.max(0, (e.needed || 0) - (e.filled || 0));
        var rakip = e.kind === "rakip";
        var basl = rakip ? (e.team || "Bir takım") + " rakip arıyor" : (eksik > 0 ? eksik + " kişi eksik — sen de gel ⚽" : "Kadro doldu, yedek listesine yazıl");
        var iptal = e.status === "iptal";
        document.title = (rakip ? basl : e.title) + " · " + (e.district || e.city || "") + " | Eksik Var";
        el.innerHTML =
          '<div class="ev-hero"><div class="ev-hero-ico">' + cat[0] + "</div><div>" +
          '<div class="ev-hero-k">' + esc(cat[1]) + (e.format ? " · " + esc(e.format) : "") + "</div>" +
          '<h1 class="ev-hero-t">' + esc(rakip ? e.team || e.title : e.title) + "</h1></div></div>" +
          (iptal ? '<div class="uyari">Bu maç iptal edildi.</div>' : "") +
          '<div class="grid">' +
          '<div class="g"><div class="g-k">Ne zaman</div><div class="g-v">' + esc(tarih(e.date)) + "</div></div>" +
          '<div class="g"><div class="g-k">Nerede</div><div class="g-v">' + esc(e.venue || "-") + "<br><small>" + esc([e.district, e.city].filter(Boolean).join(", ")) + "</small></div></div>" +
          '<div class="g"><div class="g-k">Ücret</div><div class="g-v">' + (e.price > 0 ? esc(e.price) + "₺ / kişi" : "Ücretsiz") + "</div></div>" +
          '<div class="g"><div class="g-k">' + (rakip ? "Durum" : "Kadro") + '</div><div class="g-v">' + (rakip ? "Rakip aranıyor" : (e.capacity - eksik) + "/" + e.capacity + (eksik > 0 ? ' · <b class="hot">' + eksik + " eksik</b>" : "")) +
          (mevkiler(e.positions) ? "<br><small>" + esc(mevkiler(e.positions)) + "</small>" : "") + "</div></div>" +
          "</div>" +
          '<div class="ev-pills" style="justify-content:center;margin-top:12px">' +
          '<span class="pill">' + esc(LEVEL[e.level] || "Her seviye") + "</span>" +
          '<span class="pill">Organizatör: ' + esc(e.org) + (e.orgGuven != null ? " · 🛡️ güven " + esc(e.orgGuven) : e.orgRel != null ? " · %" + esc(e.orgRel) + " güvenilir" : "") + (e.orgKurucu ? " 🌱" : "") + "</span>" +
          (e.hakem ? '<span class="pill mor">🟣 Hakem aranıyor</span>' : "") + (e.medya ? '<span class="pill mor">🎥 Kameraman aranıyor</span>' : "") + "</div>" +
          '<p class="ev-cta-t">' + esc(basl) + "</p>" +
          (varimAcik(e) ? varimFormu(e) : "") +
          '<a class="btn ' + (varimAcik(e) ? "b2" : "b1") + '" href="eksikvar://e/' + esc(id) + '">Uygulamada aç ve katıl</a>' + indirDugmeleri() +
          '<div class="meta">Uygulama yüklü değilse önce indir, sonra bu linke tekrar dokun. Başvurun organizatöre gider; onaylanınca grup sohbetine eklenirsin.</div>';
        if (varimAcik(e)) varimBagla(id, el);
      }).catch(function () {
        el.innerHTML = '<h1>Bir maça davet edildin ⚽</h1><p>Detaylar şu an yüklenemedi; uygulamada açabilirsin.</p><a class="btn b1" href="eksikvar://e/' + esc(id) + '">Uygulamada aç</a>' + indirDugmeleri();
      });
    },
    davet: function (kod, el) {
      var derin = "eksikvar://d/" + encodeURIComponent(kod);
      var ua = navigator.userAgent || "";
      rpc("public_davetci", { p_kod: kod }).then(function (d) {
        var ad = d && d.ad ? d.ad : "Bir arkadaşın";
        el.innerHTML =
          '<div class="ev-hero"><div class="ev-hero-ico">🎟️</div><div><div class="ev-hero-k">Davet</div><h1 class="ev-hero-t">' + esc(ad) + " seni Eksik Var'a çağırıyor</h1></div></div>" +
          '<p style="margin-top:14px">"Bir kişi eksiğiz" derdi bitsin: maçını aç, eksik oyuncular gelsin; ya da yakınındaki maçlara tek dokunuşla katıl. Ücretsiz, reklamsız.</p>' +
          (d && (d.sehir || d["maç"] > 0) ? '<div class="ev-pills" style="margin-top:10px">' + (d.sehir ? '<span class="pill">📍 ' + esc(d.sehir) + "</span>" : "") + (d["maç"] > 0 ? '<span class="pill ok">' + esc(d["maç"]) + " maç</span>" : "") + (d.guven != null ? '<span class="pill ok">🛡️ güven ' + esc(d.guven) + "</span>" : "") + "</div>" : "") +
          '<p class="ev-cta-t">Uygulamayı indir, kayıt ol — davet otomatik işlenir</p>' + indirDugmeleri() +
          '<a class="btn b2" href="' + derin + '">Uygulama yüklüyse aç</a>' +
          '<div class="meta">Kayıt olduğunda ' + esc(ad) + " davetin karşılık bulduğunu görecek. 3 davet getiren 🎟️ Davetçi rozeti kazanır.</div>";
        if (/android|iphone|ipad|ipod/i.test(ua)) setTimeout(function () { location.href = derin; }, 1200);
      }).catch(function () {
        el.innerHTML = '<h1>Eksik Var\'a davetlisin ⚽</h1><p>Uygulamayı indir, kayıt ol — davet otomatik işlenir.</p>' + indirDugmeleri();
      });
    },
    kart: kart, indir: indirDugmeleri,
  };
})();
