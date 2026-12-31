import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Teklif koruması — supabase/teklif-koruma.sql uygulanmış olmalı.
# Kaptan K (takım T), saldırgan A, yardımcı B, oyuncu C, başvuran D.

def teklif(tok, govde):
    return req("POST", "/rest/v1/offers", govde, tok, "return=representation")
def uye_mi(tok, takim, uid):
    s, r = req("GET", f"/rest/v1/team_members?team_id=eq.{takim}&user_id=eq.{uid}&select=user_id", None, tok)
    return s == 200 and isinstance(r, list) and len(r) == 1

print("1) Geçici hesaplar + K'nin takımı")
kT, kId = kayit(None, "Test Kaptan", "tkk")
aT, aId = kayit(None, "Test Saldırgan", "tka")
bT, bId = kayit(None, "Test Yardımcı", "tkb")
cT, cId = kayit(None, "Test Oyuncu", "tkc")
dT, dId = kayit(None, "Test Başvuran", "tkd")
s, d = req("POST", "/rest/v1/teams", {"owner_id": kId, "name": "E2E Teklif Spor", "city_id": TEST_IL}, kT, "return=representation")
check(f"takım kuruldu ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
tk = d[0]["id"]

print("2) (a) Başkasının takımıyla yazılan davet reddedilir")
s, d = teklif(aT, {"kind": "takim", "from_user": aId, "to_user": bId, "team_id": tk})
check(f"A → B, T adına davet: reddedildi ({s})", s in (401, 403))
s, d = teklif(aT, {"kind": "kulup", "from_user": aId, "to_user": bId, "team_id": tk})
check(f"kaptan olmayana kulüp başvurusu: reddedildi ({s})", s in (401, 403))

print("3) (b) team_id/kind/from_user değiştiren PATCH reddedilir")
s, d = teklif(bT, {"kind": "oyuncu", "from_user": bId, "to_user": aId, "message": "e2e"})
check(f"B → A oyuncu teklifi ({s})", s == 201)
of = d[0]["id"] if s == 201 else None
s, _ = req("PATCH", f"/rest/v1/offers?id=eq.{of}", {"status": "kabul", "kind": "takim", "team_id": tk}, aT, "return=minimal")
check(f"status+kind+team_id PATCH reddedildi ({s})", s in (401, 403))
s, _ = req("PATCH", f"/rest/v1/offers?id=eq.{of}", {"from_user": kId}, aT, "return=minimal")
check(f"from_user PATCH reddedildi ({s})", s in (401, 403))
check("A takıma girmedi", not uye_mi(kT, tk, aId))
s, r = req("GET", f"/rest/v1/offers?id=eq.{of}&select=kind,team_id,status", None, aT)
check("teklif değişmedi", s == 200 and r == [{"kind": "oyuncu", "team_id": None, "status": "bekliyor"}])
s, _ = req("PATCH", f"/rest/v1/offers?id=eq.{of}", {"status": "ret"}, aT, "return=minimal")
check(f"A yalnız status ile reddedebilir ({s})", s == 204)

print("4) (c) Kaptanın meşru daveti kabulde üyeyi ekler")
s, d = teklif(kT, {"kind": "takim", "from_user": kId, "to_user": cId, "team_id": tk, "message": "gel"})
check(f"K → C davet ({s})", s == 201)
of = d[0]["id"] if s == 201 else None
s, _ = req("PATCH", f"/rest/v1/offers?id=eq.{of}", {"status": "kabul"}, cT, "return=minimal")
check(f"C kabul etti ({s})", s == 204)
check("C takımda", uye_mi(kT, tk, cId))

print("5) (d) Kulüp başvurusu kaptan kabulünde çalışır")
s, d = teklif(dT, {"kind": "kulup", "from_user": dId, "to_user": kId, "team_id": tk, "message": "katılmak istiyorum"})
check(f"D → K başvuru ({s})", s == 201)
of = d[0]["id"] if s == 201 else None
s, _ = req("PATCH", f"/rest/v1/offers?id=eq.{of}", {"status": "kabul"}, kT, "return=minimal")
check(f"K kabul etti ({s})", s == 204)
check("D takımda", uye_mi(kT, tk, dId))

bitir("Teklif koruması")
