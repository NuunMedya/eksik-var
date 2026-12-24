import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Katılım kayıtları gizliliği — supabase/katilim-gizlilik.sql uygulanmış olmalı.
# Organizatör A, katılımcı B, yabancı C, aynı maçtan D.

def katil(evId, oT, pT, pId):
    s, d = req("POST", "/rest/v1/applications", {"event_id": evId, "applicant_id": pId, "message": "e2e"}, pT, "return=representation")
    app = d[0]["id"] if s == 201 else None
    req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"organizer_approved": True}, oT, "return=minimal")
    req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"applicant_approved": True}, pT, "return=minimal")

print("1) Geçici hesaplar + ücretli maç; B ve D kadroda, B dekontla 'ödedim' der")
aT, aId = kayit(None, "Test Organizatör", "kga")
bT, bId = kayit(None, "Test Katılımcı", "kgb")
cT, cId = kayit(None, "Test Yabancı", "kgc")
dT, dId = kayit(None, "Test Arkadaş", "kgd")
s, d = req("POST", "/rest/v1/events", {"organizer_id": aId, "category_id": 1, "city_id": TEST_IL, "title": "E2E Katılım Gizliliği", "venue_name": "Test Saha", "event_date": tarih(), "total_capacity": 10, "needed_count": 3, "price_per_person": 120, "skill_level": "farketmez", "kind": "oyuncu"}, aT, "return=representation")
check(f"maç açıldı ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
ev = d[0]["id"]
katil(ev, aT, bT, bId); katil(ev, aT, dT, dId)
dekont = f"{bId}/dekont-{ev}-e2e.jpg"
s, _ = req("POST", "/rest/v1/rpc/claim_payment_proof", {"p_event": ev, "p_url": dekont}, bT)
check(f"B dekontla 'ödedim' dedi ({s})", s in (200, 204))

print("2) Yabancı C, B'nin satırını okuyamaz")
s, r = req("GET", f"/rest/v1/participants?user_id=eq.{bId}&select=event_id,user_id,attendance", None, cT)
check(f"C → boş dizi ({s}, {len(r) if isinstance(r, list) else r})", s == 200 and r == [])
s, r = req("GET", f"/rest/v1/participants?user_id=eq.{bId}&select=*", None, cT)
check(f"select=* (ödeme sütunlarıyla) reddedildi ({s})", s in (401, 403))

print("3) Organizatör A, B'nin ödemesini ve dekontunu görür")
s, r = req("GET", f"/rest/v1/v_event_payments?event_id=eq.{ev}&user_id=eq.{bId}&select=status,proof_url", None, aT)
row = (r or [{}])[0] if s == 200 and isinstance(r, list) else {}
check("A: durum 'odedim' + dekont", row.get("status") == "odedim" and row.get("proof_url") == dekont)
s, r = req("GET", f"/rest/v1/participants?event_id=eq.{ev}&select=user_id,attendance", None, aT)
check(f"A kadroyu görüyor ({len(r) if isinstance(r, list) else r})", s == 200 and isinstance(r, list) and len(r) == 2)

print("4) Aynı maçtan D: kadroyu görür, B'nin ödemesini/dekontunu görmez")
s, r = req("GET", f"/rest/v1/participants?event_id=eq.{ev}&select=user_id", None, dT)
check(f"D kadroyu görüyor ({len(r) if isinstance(r, list) else r})", s == 200 and isinstance(r, list) and len(r) == 2)
s, r = req("GET", f"/rest/v1/participants?event_id=eq.{ev}&user_id=eq.{bId}&select=payment_proof_url", None, dT)
check(f"D tablodan dekont sütununu okuyamıyor ({s})", s in (401, 403))
s, r = req("GET", f"/rest/v1/v_event_payments?event_id=eq.{ev}&select=user_id,proof_url", None, dT)
check("D ödeme görünümünde yalnız kendi satırı", s == 200 and isinstance(r, list) and [x["user_id"] for x in r] == [dId])

print("5) B kendi ödemesini görür")
s, r = req("GET", f"/rest/v1/v_event_payments?event_id=eq.{ev}&select=user_id,status", None, bT)
check("B yalnız kendi satırı, 'odedim'", s == 200 and isinstance(r, list) and len(r) == 1 and r[0]["status"] == "odedim")

print("6) Mevki doluluğu yabancıya hâlâ açık (görünüm hata vermez)")
s, r = req("GET", f"/rest/v1/v_event_position_fill?event_id=eq.{ev}&select=event_id", None, cT)
check(f"v_event_position_fill → 200 ({s})", s == 200)

print("7) Temizlik")
req("DELETE", f"/rest/v1/events?id=eq.{ev}", None, aT, "return=minimal")
bitir("Katılım gizliliği")
