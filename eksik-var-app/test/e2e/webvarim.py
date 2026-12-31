import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Uygulamasız "Varım" (supabase/web-varim.sql): giriş yapmamış kişi maç linkinden başvurur, organizatör görür ve kadroya alır.

print("1) Organizatör ilan açar (gizli test şehrinde)")
oT, oId = kayit(None, "Web Org", "wvo")
s, ev = req("POST", "/rest/v1/events", {"organizer_id": oId, "category_id": 1, "city_id": TEST_IL, "title": "Web Varım Testi", "venue_name": "Test Saha", "event_date": tarih(), "total_capacity": 14, "needed_count": 2, "needed_positions": {"kaleci": 1}, "price_per_person": 0, "skill_level": "farketmez", "kind": "oyuncu"}, oT, "return=representation")
check(f"ilan açıldı ({s})", s == 201); evId = ev[0]["id"]

print("2) Giriş yapmadan Varım (anon anahtarıyla)")
s, r = req("POST", "/rest/v1/rpc/web_varim_gonder", {"p_event": evId, "p_ad": "Web Deneme", "p_tel": "0532 000 99 88", "p_mevki": "kaleci"})
if s == 404 or (isinstance(r, dict) and r.get("code") == "PGRST202"):
    print("  ⏭  web-varim.sql canlıda henüz kurulu değil; test atlandı"); bitir("Uygulamasız Varım")
check(f"başvuru gitti ({s})", s == 200 and r.get("durum") == "gonderildi")
s, r = req("POST", "/rest/v1/rpc/web_varim_gonder", {"p_event": evId, "p_ad": "Web Deneme", "p_tel": "+905320009988"})
check("aynı numara ikinci kez 'zaten'", s == 200 and r.get("durum") == "zaten")
s, r = req("POST", "/rest/v1/rpc/web_varim_gonder", {"p_event": evId, "p_ad": "Sabit Hat", "p_tel": "0212 555 66 77"})
check(f"sabit hat reddedildi ({s})", s >= 400 and "Telefon" in str(r))
s, r = req("GET", "/rest/v1/web_varim?select=tel", None, None)
check(f"tabloya anonim erişim yok ({s})", s in (401, 403) or (s == 200 and r == []))
s, r = req("POST", "/rest/v1/rpc/web_varim_sayisi", {"p_event": evId})
check("herkese açık sayı 1", s == 200 and r == 1)

print("3) Organizatör listeyi görür, kadroya alır")
s, l = req("POST", "/rest/v1/rpc/web_varim_listesi", {"p_event": evId}, oT)
check("listede telefonla görünüyor", s == 200 and len(l) == 1 and l[0]["tel"] == "+905320009988" and l[0]["mevki"] == "kaleci")
s, n = req("GET", f"/rest/v1/notifications?select=id&user_id=eq.{oId}&type=eq.web_varim", None, oT)
check("organizatöre bildirim gitti", s == 200 and len(n) == 1)
s, r = req("POST", "/rest/v1/rpc/web_varim_karar", {"p_id": l[0]["id"], "p_karar": "al"}, oT)
check(f"kadroya alındı ({s})", s == 200 and r.get("durum") == "alindi")
s, g = req("GET", f"/rest/v1/v_event_guests?select=name,position&event_id=eq.{evId}", None, oT)
check("misafir olarak kadroda", s == 200 and any(x["name"] == "Web Deneme" and x["position"] == "kaleci" for x in g))

print("4) Başka biri listeyi göremez")
pT, pId = kayit(None, "Web Meraklı", "wvm")
s, l2 = req("POST", "/rest/v1/rpc/web_varim_listesi", {"p_event": evId}, pT)
check("başkasına liste boş", s == 200 and l2 == [])

bitir("Uygulamasız Varım")
