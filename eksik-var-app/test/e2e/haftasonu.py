import sys, os, datetime
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Hafta sonu alarm penceresi + "Son çağrı" — supabase/alarm-hafta-sonu.sql uygulanmış olmalı.
TR = datetime.timezone(datetime.timedelta(hours=3))
def iso(d): return d.astimezone(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
def ilan(tok, uid, baslik, zaman, eksik=2):
    s, d = req("POST", "/rest/v1/events", {"organizer_id": uid, "category_id": 1, "city_id": TEST_IL, "title": baslik, "venue_name": "Test Saha",
               "event_date": iso(zaman), "total_capacity": 10, "needed_count": eksik, "price_per_person": 0, "skill_level": "farketmez", "kind": "oyuncu"}, tok, "return=representation")
    return d[0]["id"] if s == 201 else None

print("1) Hesaplar: organizatör + ayarına dokunmamış oyuncu + yabancı")
oT, oId = kayit(None, "Hafta Org", "hso"); pT, pId = kayit(None, "Hafta Oyuncu", "hsp"); yT, yId = kayit(None, "Hafta Yabanci", "hsy")
s, _ = req("PATCH", f"/rest/v1/users?id=eq.{pId}", {"push_token": "ExponentPushToken[test-" + pId[:6] + "]", "fav_cats": [1]}, pT, "return=minimal")
check(f"oyuncu hazır ({s})", s == 204)
s, me = req("GET", f"/rest/v1/users?id=eq.{pId}&select=alarm_saat_bas,alarm_saat_bit,alarm_hs_bas,alarm_hs_bit", None, pT)
check(f"varsayılan pencereler: hafta içi 17–24, hafta sonu 08–24 ({s}, {me})", s == 200 and me and me[0] == {"alarm_saat_bas": 17, "alarm_saat_bit": 24, "alarm_hs_bas": 8, "alarm_hs_bit": 24})

print("2) Cumartesi 10:00 ilanı → varsayılan oyuncuya alarm gider")
d = datetime.datetime.now(TR) + datetime.timedelta(days=2)
while d.weekday() != 5: d += datetime.timedelta(days=1)
cmt = d.replace(hour=10, minute=0, second=0, microsecond=0)
ev1 = ilan(oT, oId, "Cumartesi Sabah", cmt); check("ilan açıldı", ev1 is not None)
s, n = req("GET", f"/rest/v1/notifications?select=id&user_id=eq.{pId}&type=eq.alarm&data->>eventId=eq.{ev1}", None, pT)
check(f"Cmt 10:00 alarmı geldi ({len(n) if s == 200 else s})", s == 200 and len(n) == 1)

print("3) Hafta sonu penceresi kişiye göre: 17–24 seçilince sabah ilanı gelmez")
s, _ = req("PATCH", f"/rest/v1/users?id=eq.{pId}", {"alarm_hs_bas": 17, "alarm_hs_bit": 24, "push_token": "ExponentPushToken[test-" + pId[:6] + "]"}, pT, "return=minimal")
check(f"hafta sonu penceresi yazıldı ({s})", s == 204)
ev2 = ilan(oT, oId, "Pazar Sabah", cmt + datetime.timedelta(days=1))
s, n = req("GET", f"/rest/v1/notifications?select=id&user_id=eq.{pId}&type=eq.alarm&data->>eventId=eq.{ev2}", None, pT)
check("Pazar 10:00 alarmı gelmedi", s == 200 and len(n) == 0)

print("4) Son çağrı: yalnız organizatör, 12 saat sınırı, hak sayacı")
s, r = req("POST", "/rest/v1/rpc/alarm_son_cagri", {"p_event": ev1}, oT)
check(f"2 gün sonraki maç → son_cagri_erken ({s})", s >= 400 and "son_cagri_erken" in str(r))
ev3 = ilan(oT, oId, "Son Çağrı", datetime.datetime.now(TR) + datetime.timedelta(hours=3))
s, r = req("POST", "/rest/v1/rpc/alarm_son_cagri", {"p_event": ev3}, yT)
check(f"yabancı → yetki_yok ({s})", s >= 400 and "yetki_yok" in str(r))
s, r = req("POST", "/rest/v1/rpc/alarm_son_cagri", {"p_event": ev3}, oT)
check(f"organizatör duyurdu ({s}, {r})", s == 200 and isinstance(r, dict) and r.get("kalan") == 1)
s, r = req("POST", "/rest/v1/rpc/alarm_son_cagri", {"p_event": ev3}, oT)
check(f"hemen ikinci duyuru → son_cagri_bekle ({s})", s >= 400 and "son_cagri_bekle" in str(r))
s, ev = req("GET", f"/rest/v1/events?id=eq.{ev3}&select=son_cagri_sayisi,son_cagri_at", None, oT)
check(f"sayaç okunur ({ev})", s == 200 and ev and ev[0]["son_cagri_sayisi"] == 1 and ev[0]["son_cagri_at"])
s, _ = req("PATCH", f"/rest/v1/events?id=eq.{ev3}", {"son_cagri_sayisi": 0}, oT, "return=minimal")
check(f"istemci sayacı sıfırlayamaz ({s})", s in (401, 403))
s, r = req("POST", "/rest/v1/rpc/son_cagri_tara", {}, oT)
check(f"istemci cron taramasını çağıramaz ({s})", s in (401, 403, 404))
bitir("Hafta sonu alarmı + Son çağrı")
