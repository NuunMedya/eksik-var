import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Gizlilik sunucuda — supabase/gizlilik-sunucu.sql uygulanmış olmalı.
# Organizatör O, kadrodaki K, yedek Y, yabancı X; engel: B, A'yı engeller; G 'Sadece kadromdakiler'.

def katil(evId, oT, pT, pId):
    s, d = req("POST", "/rest/v1/applications", {"event_id": evId, "applicant_id": pId, "message": "e2e"}, pT, "return=representation")
    app = d[0]["id"] if s == 201 else None
    req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"organizer_approved": True}, oT, "return=minimal")
    req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"applicant_approved": True}, pT, "return=minimal")

print("1) Geçici hesaplar + tek kişilik maç dolar, Y yedeğe girer")
oT, oId = kayit(None, "Test Organizatör", "gzo")
kT, kId = kayit(None, "Test Kadro", "gzk")
yT, yId = kayit(None, "Test Yedek", "gzy")
xT, xId = kayit(None, "Test Yabancı", "gzx")
aT, aId = kayit(None, "Test Engellenen", "gza")
bT, bId = kayit(None, "Test Engelleyen", "gzb")
gT, gId = kayit(None, "Test Gizli", "gzg")
s, d = req("POST", "/rest/v1/events", {"organizer_id": oId, "category_id": 1, "city_id": TEST_IL, "title": "E2E Yedek Gizliliği", "venue_name": "Test Saha", "event_date": tarih(), "total_capacity": 10, "needed_count": 1, "price_per_person": 0, "skill_level": "farketmez", "kind": "oyuncu"}, oT, "return=representation")
check(f"maç açıldı ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
ev = d[0]["id"]
katil(ev, oT, kT, kId)
s, _ = req("POST", "/rest/v1/waitlist", {"event_id": ev, "user_id": yId}, yT, "return=minimal")
check(f"Y yedekte ({s})", s == 201)

print("2) Yedek listesi: yabancı boş, organizatör tam liste, sayaç herkese aynı, Y kendi sırasını alır")
s, r = req("GET", f"/rest/v1/waitlist?event_id=eq.{ev}&select=user_id", None, xT)
check(f"X → boş dizi ({s}, {r})", s == 200 and r == [])
s, r = req("GET", f"/rest/v1/waitlist?user_id=eq.{yId}&select=event_id", None, xT)
check(f"X, Y'nin yedek kayıtlarını göremez ({s}, {r})", s == 200 and r == [])
s, r = req("GET", f"/rest/v1/waitlist?event_id=eq.{ev}&select=user_id", None, oT)
check(f"O tam listeyi görür ({r})", s == 200 and isinstance(r, list) and [x["user_id"] for x in r] == [yId])
s, r = req("GET", f"/rest/v1/v_event_waitlist_count?event_id=eq.{ev}&select=waiting", None, xT)
check(f"X sayaçta 1 görür ({r})", s == 200 and r == [{"waiting": 1}])
s, r = req("POST", "/rest/v1/rpc/my_waitlist_rank", {"p_event": ev}, yT)
check(f"Y sırası 1/1 ({r})", s == 200 and isinstance(r, list) and len(r) == 1 and r[0]["sira"] == 1 and r[0]["toplam"] == 1)

print("3) B, A'yı engelledi: A'nın grubuna B eklenmez; X'in grubunda A yazamaz")
s, _ = req("POST", "/rest/v1/blocks", {"blocker_id": bId, "blocked_id": aId}, bT, "return=minimal")
check(f"B, A'yı engelledi ({s})", s == 201)
s, g = req("POST", "/rest/v1/rpc/rpc_create_group", {"p_name": "E2E Grup", "p_members": [bId, xId]}, aT)
check(f"A grup kurdu ({s})", s == 200 and isinstance(g, int))
s, r = req("GET", f"/rest/v1/conversation_members?conversation_id=eq.{g}&select=user_id", None, aT)
uyeler = {x["user_id"] for x in r} if isinstance(r, list) else set()
check("B eklenmedi, X eklendi", bId not in uyeler and xId in uyeler)
s, g2 = req("POST", "/rest/v1/rpc/rpc_create_group", {"p_name": "E2E Karışık", "p_members": [aId, bId]}, xT)
s, _ = req("POST", "/rest/v1/messages", {"conversation_id": g2, "sender_id": aId, "content": "selam"}, aT, "return=minimal")
check(f"A'nın grup mesajı reddedildi ({s})", s in (400, 403))
s, _ = req("POST", "/rest/v1/messages", {"conversation_id": g2, "sender_id": xId, "content": "selam"}, xT, "return=minimal")
check(f"X yazabildi ({s})", s == 201)

print("4) 'Sadece kadromdakiler': yabancı G'yi birebir sohbete ya da gruba ekleyemez")
s, _ = req("PATCH", f"/rest/v1/users?id=eq.{gId}", {"contact_scope": "kadro"}, gT, "return=minimal")
check(f"G kadro ayarını açtı ({s})", s == 204)
s, c = req("POST", "/rest/v1/conversations", {"type": "birebir", "created_by": xId}, xT, "return=representation")
cid = c[0]["id"] if s == 201 else None
s, _ = req("POST", "/rest/v1/conversation_members", [{"conversation_id": cid, "user_id": xId}, {"conversation_id": cid, "user_id": gId}], xT, "return=minimal")
check(f"X → G birebir üye ekleme reddedildi ({s})", s in (401, 403))
s, g3 = req("POST", "/rest/v1/rpc/rpc_create_group", {"p_name": "E2E Gizli", "p_members": [gId]}, xT)
s, r = req("GET", f"/rest/v1/conversation_members?conversation_id=eq.{g3}&select=user_id", None, xT)
check("G gruba eklenmedi", isinstance(r, list) and gId not in {x["user_id"] for x in r})

bitir("Gizlilik sunucuda")
