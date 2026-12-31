import sys, os, datetime
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Maç günü durumu — supabase/mac-gunu.sql uygulanmış olmalı.
# Organizatör A, kadrodan B, yabancı C. Maç 2 saat sonra (maç günü penceresi içinde).

def katil(evId, oT, pT, pId):
    s, d = req("POST", "/rest/v1/applications", {"event_id": evId, "applicant_id": pId, "message": "e2e"}, pT, "return=representation")
    app = d[0]["id"] if s == 201 else None
    req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"organizer_approved": True}, oT, "return=minimal")
    req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"applicant_approved": True}, pT, "return=minimal")

print("1) Geçici hesaplar + 2 saat sonraki maç; B kadroda")
aT, aId = kayit(None, "Test Organizatör", "mga")
bT, bId = kayit(None, "Test Oyuncu", "mgb")
cT, cId = kayit(None, "Test Yabancı", "mgc")
saat = (datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=2)).replace(microsecond=0).isoformat().replace("+00:00", "Z")
s, d = req("POST", "/rest/v1/events", {"organizer_id": aId, "category_id": 1, "city_id": TEST_IL, "title": "E2E Maç Günü", "venue_name": "Test Saha", "event_date": saat, "total_capacity": 10, "needed_count": 3, "price_per_person": 0, "skill_level": "farketmez", "kind": "oyuncu"}, aT, "return=representation")
check(f"maç açıldı ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
ev = d[0]["id"]
katil(ev, aT, bT, bId)
s, r = req("GET", f"/rest/v1/participants?event_id=eq.{ev}&user_id=eq.{bId}&select=user_id", None, bT)
check("B kadroda", s == 200 and isinstance(r, list) and len(r) == 1)

print("2) Kadro dışı kişi durum yazamaz; istemci sütunu doğrudan yazamaz")
s, d = req("POST", "/rest/v1/rpc/set_match_day_status", {"p_event": ev, "p_durum": "geliyor"}, cT)
check(f"C → reddedildi ({s}, {str(d)[:60]})", s >= 400 and "yetki_yok" in str(d))
s, _ = req("PATCH", f"/rest/v1/participants?event_id=eq.{ev}&user_id=eq.{bId}", {"gun_durumu": "gelemiyor"}, bT, "return=minimal")
check(f"B: doğrudan PATCH reddedildi ({s})", s in (401, 403))

print("3) B önce 'geç', sonra 'gelemiyor' der → organizatöre bir bildirim")
s, d = req("POST", "/rest/v1/rpc/set_match_day_status", {"p_event": ev, "p_durum": "gec", "p_gecikme": 10}, bT)
check(f"B geç ({s})", s == 200 and isinstance(d, dict) and d.get("gecikme") == 10)
for _ in range(2):
    s, d = req("POST", "/rest/v1/rpc/set_match_day_status", {"p_event": ev, "p_durum": "gelemiyor"}, bT)
check(f"B gelemiyor ({s})", s == 200)
s, r = req("GET", f"/rest/v1/notifications?type=eq.gun_durumu&select=title,data", None, aT)
bunlar = [x for x in (r or []) if isinstance(x, dict) and (x.get("data") or {}).get("eventId") == ev]
check(f"A'ya tek 'gelemiyor' bildirimi ({len(bunlar)})", len(bunlar) == 1 and "gelemiyor" in bunlar[0]["title"])
s, r = req("GET", f"/rest/v1/participants?event_id=eq.{ev}&select=user_id,gun_durumu", None, aT)
check("A, B'nin durumunu görür", s == 200 and any(x.get("user_id") == bId and x.get("gun_durumu") == "gelemiyor" for x in (r or [])))

print("4) Yerine birini bul: yalnız organizatör, eksik +1, ikinci dokunuş etkisiz")
s, d = req("POST", "/rest/v1/rpc/yerine_birini_bul", {"p_event": ev, "p_user": bId}, cT)
check(f"C → reddedildi ({s})", s >= 400)
s, d = req("POST", "/rest/v1/rpc/yerine_birini_bul", {"p_event": ev, "p_user": bId}, aT)
check(f"A → eksik 4 ({s}, {d})", s == 200 and isinstance(d, dict) and d.get("needed") == 4)
s, d = req("POST", "/rest/v1/rpc/yerine_birini_bul", {"p_event": ev, "p_user": bId}, aT)
check(f"ikinci dokunuş: zaten ({s})", s == 200 and isinstance(d, dict) and d.get("zaten") is True)
s, r = req("GET", f"/rest/v1/events?id=eq.{ev}&select=needed_count", None, aT)
check("eksik sayısı 4'te kaldı", s == 200 and r and r[0]["needed_count"] == 4)

print("5) Temizlik")
req("DELETE", f"/rest/v1/events?id=eq.{ev}", None, aT, "return=minimal")
bitir("Maç günü durumu")
