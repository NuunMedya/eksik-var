import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Puan yorumu koruması — supabase/puan-yorum-koruma.sql uygulanmış olmalı.
# (Tamamlanmış maç ve gerçek puan gerektiren senaryolar yerel SQL testinde: supabase/test/puan_yorum_testleri.sql)

print("1) Profil yorumları RPC'den gelir; girişsiz çağrılamaz")
aT, aId = kayit(None, "Test Puanlanan", "pya")
bT, bId = kayit(None, "Test Okuyan", "pyb")
s, d = req("POST", "/rest/v1/rpc/public_reviews", {"p_user": aId}, bT)
check(f"B, A'nın profil yorumlarını alır ({s})", s == 200 and isinstance(d, list))
s, d = req("POST", "/rest/v1/rpc/public_reviews", {"p_user": aId})
check(f"anon public_reviews çağıramaz ({s})", s in (401, 403, 404))
s, d = req("POST", "/rest/v1/rpc/my_rated_event_ids", {}, bT)
check(f"B kendi puanladığı maçları alır ({s}, {d})", s == 200 and d == [])

print("2) Puan yorumu şikayeti: olmayan puan reddedilir, şikayet edilen istemciden seçilemez")
s, d = req("POST", "/rest/v1/reports", {"reporter_id": bId, "reported_user_id": aId, "reason": "hakaret", "rating_id": 999999999}, bT, "return=minimal")
check(f"olmayan puan yorumu şikayet edilemez ({s}, {str(d)[:80]})", s in (400, 409) and ("bulunamadi" in str(d) or "foreign key" in str(d) or "23503" in str(d)))

bitir("Puan yorumu koruması")
