import sys, os, datetime, time
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Keşfet düzenle/arşivle + MVP oyu kadro içi — supabase/posts-guncelle-mvp.sql uygulanmış olmalı.
# A gönderi sahibi ve organizatör, B kadroda, C maçta yok.

print("1) Geçici hesaplar + A'nın gönderisi")
aT, aId = kayit(None, "Test Paylaşan", "kma")
bT, bId = kayit(None, "Test Oyuncu", "kmb")
cT, cId = kayit(None, "Test Yabancı", "kmc")
s, d = req("POST", "/rest/v1/posts", {"user_id": aId, "city_id": TEST_IL, "caption": "e2e gönderi"}, aT, "return=representation")
check(f"gönderi açıldı ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
pid = d[0]["id"]

print("2) Sahibi düzenler ve arşivler → satır gerçekten değişir (istemci ?select=id ile satır bekler)")
s, r = req("PATCH", f"/rest/v1/posts?id=eq.{pid}&select=id", {"caption": "e2e düzenlendi"}, aT, "return=representation")
check(f"A düzenledi, satır döndü ({s}, {len(r) if isinstance(r, list) else r})", s == 200 and isinstance(r, list) and len(r) == 1)
s, r = req("PATCH", f"/rest/v1/posts?id=eq.{pid}&select=id", {"caption": "ele geçirildi", "archived": True}, bT, "return=representation")
check(f"B başkasının gönderisinde 0 satır ({s}, {r})", s == 200 and r == [])
s, r = req("PATCH", f"/rest/v1/posts?id=eq.{pid}&select=id", {"archived": True}, aT, "return=representation")
check(f"A arşivledi ({s})", s == 200 and isinstance(r, list) and len(r) == 1)
s, r = req("GET", f"/rest/v1/posts?id=eq.{pid}&select=caption,archived", None, bT)
check("arşivlenen gönderi B'ye görünmüyor", s == 200 and r == [])
s, r = req("GET", f"/rest/v1/posts?id=eq.{pid}&select=caption,archived", None, aT)
check("A'da açıklama değişti ve arşivde", s == 200 and r and r[0]["caption"] == "e2e düzenlendi" and r[0]["archived"] is True)
s, r = req("PATCH", f"/rest/v1/posts?id=eq.{pid}&select=id", {"archived": False}, aT, "return=representation")
check(f"sahibi arşivden çıkaramaz ({s}, {str(r)[:60]})", s >= 400 and "yetki_yok" in str(r))
req("DELETE", f"/rest/v1/posts?id=eq.{pid}", None, aT, "return=minimal")

print("3) Tamamlanan maçta MVP: kadro dışına oy yetki_yok, takım arkadaşına serbest")
saat = (datetime.datetime.now(datetime.UTC) + datetime.timedelta(seconds=45)).replace(microsecond=0).isoformat().replace("+00:00", "Z")
s, d = req("POST", "/rest/v1/events", {"organizer_id": aId, "category_id": 1, "city_id": TEST_IL, "title": "E2E MVP", "venue_name": "Test Saha", "event_date": saat, "total_capacity": 10, "needed_count": 3, "price_per_person": 0, "skill_level": "farketmez", "kind": "oyuncu"}, aT, "return=representation")
check(f"maç açıldı ({s})", s == 201)
if s != 201: print(d); sys.exit(1)
ev = d[0]["id"]
s, a = req("POST", "/rest/v1/applications", {"event_id": ev, "applicant_id": bId, "message": "e2e"}, bT, "return=representation")
app = a[0]["id"] if s == 201 else None
req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"organizer_approved": True}, aT, "return=minimal")
req("PATCH", f"/rest/v1/applications?id=eq.{app}", {"applicant_approved": True}, bT, "return=minimal")
print("   maç saatinin geçmesi bekleniyor (~60 sn)…"); time.sleep(60)
s, r = req("POST", "/rest/v1/rpc/complete_event", {"p_event": ev}, aT)
check(f"maç tamamlandı ({s}, {str(r)[:120]})", s == 200)
s, r = req("POST", "/rest/v1/mvp_votes", {"event_id": ev, "voter_id": bId, "voted_id": cId}, bT, "return=minimal")
check(f"B → C (kadro dışı) reddedildi ({s}, {str(r)[:60]})", s >= 400 and "yetki_yok" in str(r))
s, r = req("POST", "/rest/v1/mvp_votes", {"event_id": ev, "voter_id": bId, "voted_id": aId}, bT, "return=minimal")
check(f"B → A (organizatör) kabul ({s})", s == 201)
s, r = req("POST", "/rest/v1/mvp_votes", {"event_id": ev, "voter_id": aId, "voted_id": bId}, aT, "return=minimal")
check(f"A → B (kadro) kabul ({s})", s == 201)

print("4) Temizlik")
req("DELETE", f"/rest/v1/events?id=eq.{ev}", None, aT, "return=minimal")
bitir("Keşfet düzenle/arşivle + MVP kadro içi")
