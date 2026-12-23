import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Yoklama kodu (yoklama-kodu.sql): kod istemciye inmez, aynı kod döner, kod açıkken kodsuz check_in kapalı,
# hatalı denemeler sayılır. Uygulamadaki api.openCheckinCode / api.checkInWithCode / api.checkIn ile aynı istekler.

print("1) Geçici hesaplar + 1 saat sonraki maç + kadroya giriş")
oT, oId = kayit(None, "Test Organizatör", "yko")
pT, pId = kayit(None, "Test Oyuncu", "ykp")
saat = (datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=1)).replace(microsecond=0).isoformat().replace("+00:00", "Z")
s, d = req("POST", "/rest/v1/events?select=id", {"organizer_id": oId, "category_id": 1, "city_id": TEST_IL, "title": "E2E Yoklama Kodu", "venue_name": "Test Saha", "event_date": saat, "total_capacity": 10, "needed_count": 3, "price_per_person": 0, "skill_level": "farketmez", "kind": "oyuncu"}, oT, "return=representation")
check(f"maç açıldı ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
ev = d[0]["id"]
s, d = req("POST", "/rest/v1/applications", {"event_id": ev, "applicant_id": pId, "message": "e2e"}, pT, "return=representation")
app = d[0]["id"] if s == 201 else None
req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"organizer_approved": True}, oT, "return=minimal")
req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"applicant_approved": True}, pT, "return=minimal")

print("2) Organizatör kodu açar: art arda iki çağrı aynı kod")
s, k1 = req("POST", "/rest/v1/rpc/open_checkin_code", {"p_event": ev}, oT)
s2, k2 = req("POST", "/rest/v1/rpc/open_checkin_code", {"p_event": ev}, oT)
check(f"aynı kod döndü ({s}, {s2})", s == 200 and s2 == 200 and isinstance(k1, str) and k1 == k2)

print("3) Kod istemciye inmez")
s, e = req("GET", f"/rest/v1/events?id=eq.{ev}&select=checkin_code,checkin_opened_at", None, pT)
check(f"events.checkin_code boş, 'kod açık' bilgisi var ({s})", s == 200 and e and e[0]["checkin_code"] is None and e[0]["checkin_opened_at"])
s, e = req("GET", f"/rest/v1/events?id=eq.{ev}&select=*", None, pT)
check(f"select * de kodu taşımıyor ({s})", s == 200 and e and e[0].get("checkin_code") is None)
s, _ = req("GET", "/rest/v1/yoklama_kodlari?select=kod", None, pT)
check(f"gizli tablo okunamıyor ({s})", s in (401, 403, 404))

print("4) Kod açıkken kodsuz 'Sahadayım' ve eski fonksiyon kapalı")
s, d = req("POST", "/rest/v1/rpc/check_in", {"p_event": ev}, pT)
check(f"check_in → kod_gerekli ({s})", s == 400 and isinstance(d, dict) and d.get("message") == "kod_gerekli")
s, d = req("POST", "/rest/v1/rpc/check_in_with_code", {"p_event": ev, "p_code": k1}, pT)
check(f"check_in_with_code istemciye kapalı ({s})", s in (401, 403, 404))

print("5) Hatalı deneme sayılır, doğru kod geçer")
yanlis = f"{(int(k1) + 1) % 10000:04d}"
s, d = req("POST", "/rest/v1/rpc/check_in_kodla", {"p_event": ev, "p_code": yanlis}, pT)
check(f"hatalı → kalan 4 ({s}, {d})", s == 200 and isinstance(d, dict) and d.get("sebep") == "kod_hatali" and d.get("kalan") == 4)
s, d = req("POST", "/rest/v1/rpc/check_in_kodla", {"p_event": ev, "p_code": k1}, pT)
check(f"doğru kod → ok ({s}, {d})", s == 200 and isinstance(d, dict) and d.get("ok") is True)
s, d = req("GET", f"/rest/v1/participants?event_id=eq.{ev}&user_id=eq.{pId}&select=checked_in_at,checkin_kodlu", None, oT)
check("organizatör 'kodla' görür", s == 200 and d and d[0]["checked_in_at"] and d[0]["checkin_kodlu"] is True)

print("6) Temizlik")
req("DELETE", f"/rest/v1/events?id=eq.{ev}", None, oT, "return=minimal")
req("POST", "/rest/v1/rpc/delete_own_account", {}, oT)
req("POST", "/rest/v1/rpc/delete_own_account", {}, pT)
bitir("Yoklama kodu")
