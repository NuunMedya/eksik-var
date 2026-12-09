import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# chat kovası gizlilik testi — supabase/chat-gizli.sql uygulanmış olmalı.
# Yalnız bu testin açtığı hesapların kendi dosyasıyla çalışır; kovadaki başka dosyaları listelemez/indirmez.

def ham(m, p, veri=None, tok=None, tur="application/json"):
    h = {"apikey": KEY, "Authorization": "Bearer " + (tok or KEY), "Content-Type": tur}
    r = urllib.request.Request(B + p, data=veri, headers=h, method=m)
    try:
        with urllib.request.urlopen(r, timeout=25) as x: return x.status, x.read()
    except urllib.error.HTTPError as e: return e.code, e.read()

print("1) İki hesap; A kendi klasörüne sohbet fotoğrafı yükler")
aT, aId = kayit(None, "Gizli Ali", "gzali")
bT, bId = kayit(None, "Gizli Bora", "gzbora")
yol = f"{aId}/resim-0-{int(time.time())}.jpg"
s, _ = ham("POST", f"/storage/v1/object/chat/{yol}", b"\xff\xd8\xff\xe0test", aT, "image/jpeg")
check(f"A yükleyebildi ({s})", s == 200)

print("2) Girişsiz (anon) erişim kapalı")
s, _ = ham("GET", f"/storage/v1/object/public/chat/{yol}")
check(f"herkese açık adres çalışmıyor ({s})", s in (400, 403, 404))
s, d = ham("POST", "/storage/v1/object/list/chat", json.dumps({"prefix": aId + "/", "limit": 10}).encode())
check(f"anon A'nın klasörünü listeleyemiyor ({s})", s != 200 or json.loads(d or b"[]") == [])
s, _ = ham("POST", f"/storage/v1/object/sign/chat/{yol}", json.dumps({"expiresIn": 60}).encode())
check(f"anon imzalı bağlantı alamıyor ({s})", s in (400, 403, 404))

print("3) Sahibi imzalı bağlantı alır; sohbette olmayan B alamaz")
s, d = ham("POST", f"/storage/v1/object/sign/chat/{yol}", json.dumps({"expiresIn": 60}).encode(), aT)
imzali = (json.loads(d or b"{}").get("signedURL") or "") if s == 200 else ""
check(f"A imzalı bağlantı aldı ({s})", s == 200 and "token=" in imzali)
if imzali:
    s2, _ = ham("GET", "/storage/v1" + imzali)
    check(f"imzalı bağlantıyla dosya iniyor ({s2})", s2 == 200)
s, _ = ham("POST", f"/storage/v1/object/sign/chat/{yol}", json.dumps({"expiresIn": 60}).encode(), bT)
check(f"B (sohbet üyesi değil) imzalı bağlantı alamıyor ({s})", s in (400, 403, 404))
s, _ = ham("GET", f"/storage/v1/object/authenticated/chat/{yol}", None, bT)
check(f"B oturumuyla doğrudan indiremiyor ({s})", s in (400, 403, 404))

print("4) anon security definer fonksiyonları çağıramaz")
s, _ = req("POST", "/rest/v1/rpc/payment_stats", {"p_user": aId})
check(f"anon payment_stats kapalı ({s})", s in (401, 403, 404))
s, _ = req("POST", "/rest/v1/rpc/payment_stats", {"p_user": aId}, bT)
check(f"oturumlu payment_stats açık ({s})", s == 200)

print("5) Temizlik")
ham("DELETE", f"/storage/v1/object/chat/{yol}", None, aT)
req("POST", "/rest/v1/rpc/delete_own_account", {}, aT)
req("POST", "/rest/v1/rpc/delete_own_account", {}, bT)
bitir("Sohbet dosyaları gizliliği")
