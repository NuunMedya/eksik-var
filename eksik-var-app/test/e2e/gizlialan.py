import sys, os, re, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Kullanıcının gizli alanları — supabase/kullanici-gizli-alanlar.sql (1. aşama) + kullanici-gizli-alanlar-kapat.sql (2. aşama).
# Yeni istemcinin sorguları canlı sunucuda ÜÇ durumda da çalışmalı (yayın sırası: önce istemci, sonra 2. aşama):
#   · göç yok: me_hesap() yok (PGRST202) → istemci kendi satırından okur
#   · 1. aşama: me_hesap() yalnız kendi değerlerini verir; sütunlar henüz açık
#   · 2. aşama: başkasının status_reason/quiet_*/notif_* sütunları 42501
kaynak = open(os.path.join(os.path.dirname(__file__), "../../src/live/api.js"), encoding="utf-8").read()
USER_COLS = re.search(r'const USER_COLS = "([^"]+)"', kaynak).group(1)
OZEL_COLS = re.search(r'OZEL_COLS = "([^"]+)"', open(os.path.join(os.path.dirname(__file__), "../../src/live/hesapOzel.js"), encoding="utf-8").read()).group(1)

print("1) İki geçici hesap; A sessiz saat ve bildirim tercihini yazar")
aT, aId = kayit(None, "Gizli Alan A", "gaa")
bT, bId = kayit(None, "Gizli Alan B", "gab")
s, _ = req("PATCH", f"/rest/v1/users?id=eq.{aId}", {"quiet_enabled": True, "quiet_start": "23:00", "quiet_end": "07:00", "notif_basvuru": False}, aT, "return=minimal")
check(f"A kendi tercihini yazdı ({s})", s in (200, 204))

print("2) Yeni istemcinin USER_COLS ve ilan organizatör seçimi yetki hatası vermez")
s, d = req("GET", f"/rest/v1/users?id=eq.{aId}&select=" + urllib.parse.quote(USER_COLS), None, bT)
check(f"B, A'nın profilini USER_COLS ile okur ({s})", s == 200 and isinstance(d, list) and len(d) == 1)
check("yanıtta gizli sütun yok", s == 200 and not any(k in d[0] for k in [c.strip() for c in OZEL_COLS.split(",")]))
org = re.search(r"organizer:users!organizer_id\(([^)]*)\)", kaynak).group(1)
s, _ = req("GET", f"/rest/v1/users?id=eq.{aId}&select=" + urllib.parse.quote(org), None, bT)
check(f"organizatör seçimi okunur ({s})", s == 200)

print("3) Kendi gizli alanlarım")
s, d = req("POST", "/rest/v1/rpc/me_hesap", {}, aT)
if s == 200:
    check("me_hesap A'nın değerlerini verir", isinstance(d, dict) and d.get("quiet_enabled") is True and d.get("notif_basvuru") is False and str(d.get("quiet_start", "")).startswith("23:00"))
    s, d2 = req("POST", "/rest/v1/rpc/me_hesap", {}, bT)
    check("me_hesap B'ye A'nın değerini vermez", s == 200 and isinstance(d2, dict) and d2.get("notif_basvuru") is True)
    s, _ = req("POST", "/rest/v1/rpc/me_hesap", {})
    check(f"anon me_hesap çağıramaz ({s})", s in (401, 403, 404))
    s, _ = req("GET", f"/rest/v1/users?id=eq.{aId}&select=username,status_reason", None, bT)
    if s == 200:
        print("  ⚠ 2. aşama (kullanici-gizli-alanlar-kapat.sql) canlıda henüz yok: başkasının gizli sütunları hâlâ okunuyor (yayın sırası: önce istemci)")
    else:
        print("4) 2. aşama canlıda: başkasının gizli sütunları kapalı")
        for c in ["status_reason", "suspended_until", "quiet_start", "notif_mesaj"]:
            s, _ = req("GET", f"/rest/v1/users?id=eq.{aId}&select=username,{c}", None, bT)
            check(f"B, A'nın {c} sütununu okuyamaz ({s})", s in (400, 401, 403))
        s, _ = req("GET", "/rest/v1/users?select=username,status_reason,suspended_until&status=neq.aktif", None, bT)
        check(f"askıya alınanlar listesi inmez ({s})", s in (400, 401, 403))
else:
    check(f"me_hesap henüz canlıda yok: PGRST202 ({s}) — istemci yedek yola düşer", s == 404 and isinstance(d, dict) and d.get("code") == "PGRST202")
    s, d = req("GET", f"/rest/v1/users?id=eq.{aId}&select=" + urllib.parse.quote(OZEL_COLS), None, aT)
    check(f"yedek yol: A kendi gizli alanlarını okur ({s})", s == 200 and d and d[0].get("quiet_enabled") is True and d[0].get("notif_basvuru") is False)
    print("  ⚠ kullanici-gizli-alanlar.sql canlıda henüz çalışmadı (me_hesap yok); 2. aşama da yok")
bitir("Gizli alanlar")
