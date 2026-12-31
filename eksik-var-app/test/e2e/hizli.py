import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Açık ilan başvurusu tek onaylı: oyuncu başvurur, organizatör onaylar → oyuncudan ikinci "son onay" istenmeden kadroda.
# (Ofis: uygulama-20261223-1646-3.) Güvenilir oyuncuya oto-onay (hizli-katilim.sql) yerel testte sınanır:
# canlıda yeni test hesaplarının maç geçmişi olmadığı için %85 eşiğine ulaşamazlar.

print("1) Geçici hesaplar + maç")
oT, oId = kayit(None, "Test Organizatör", "hzo")
pT, pId = kayit(None, "Test Oyuncu", "hzp")
s, d = req("POST", "/rest/v1/events", {"organizer_id": oId, "category_id": 1, "city_id": TEST_IL, "title": "E2E Tek Onay Testi", "venue_name": "Test Saha", "event_date": tarih(), "total_capacity": 10, "needed_count": 2, "price_per_person": 0, "skill_level": "farketmez", "kind": "oyuncu"}, oT, "return=representation")
check(f"maç açıldı ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
ev = d[0]["id"]

print("2) Başvuru: oyuncunun onayı başvuruyla hazır")
s, d = req("POST", "/rest/v1/applications", {"event_id": ev, "applicant_id": pId, "message": "e2e tek onay"}, pT, "return=representation")
check(f"başvuru gönderildi ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
app = d[0]["id"]
check("başvuru beklemede", d[0]["status"] == "beklemede")
check("başvuranın onayı başvuruyla hazır (applicant_approved=true)", d[0]["applicant_approved"] is True)

print("3) Organizatör onaylar → kadroda (ikinci adım yok)")
s, _ = req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"organizer_approved": True}, oT, "return=minimal")
check(f"organizatör onayı ({s})", s == 204)
s, a = req("GET", f"/rest/v1/applications?id=eq.{app}&select=status", None, pT)
check("başvuru onaylandı", s == 200 and a and a[0]["status"] == "onaylandi")
s, p = req("GET", f"/rest/v1/participants?event_id=eq.{ev}&user_id=eq.{pId}&select=user_id", None, pT)
check("oyuncu kadroda", s == 200 and len(p or []) == 1)
s, e = req("GET", f"/rest/v1/events?id=eq.{ev}&select=filled_count", None, oT)
check("sayaç 1", s == 200 and e and e[0]["filled_count"] == 1)
s, n = req("GET", f"/rest/v1/notifications?user_id=eq.{pId}&type=eq.onay&select=title,data", None, pT)
check("oyuncuya 'Kadrodasın' bildirimi gitti", s == 200 and any((x.get("data") or {}).get("eventId") == ev for x in (n or [])))

bitir("Tek onaylı başvuru")
