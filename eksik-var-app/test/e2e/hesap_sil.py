import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from _ortak import *
# Hesap silme: uygulamadaki api.deleteAccount() ile aynı istek (functions/delete-account, kullanıcının JWT'siyle).
# Silmeden sonra giriş kaydı yoktur, gönderi gider, aynı numarayla yeni ve aktif bir hesap açılır.
# delete-account fonksiyonu canlıda kurulu değilse senaryo ⚠ yazıp geçer (yayın sırası:
# göç → fonksiyon → istemci); kurulduktan sonra bütün adımlar zorunludur.

def fn(tok):
    h={"apikey":KEY,"Content-Type":"application/json","Authorization":"Bearer "+tok}
    r=urllib.request.Request(B+"/functions/v1/delete-account",data=b"{}",headers=h,method="POST")
    try:
        with urllib.request.urlopen(r,timeout=40) as x: t=x.read().decode(); return x.status,(json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t=e.read().decode()
        try:return e.code,json.loads(t)
        except:return e.code,t

print("0) Kurulum denetimi")
s,_=req("POST","/rest/v1/rpc/_hesap_icerik_sil",{"p_uid":"00000000-0000-0000-0000-000000000000"})
s2,_=fn(KEY)
if s2==404:
    print("  ⚠ delete-account henüz canlıda yok — senaryo yayından sonra koşar"); sys.exit(0)
check(f"içerik yardımcısı anon'a kapalı ({s})", s in (401,403,404))
check("fonksiyon oturumsuz isteği reddeder", s2==401)

print("1) Geçici hesap + Keşfet gönderisi")
tel=yeni_tel()
aT, aId = kayit(tel, "Test Silinen", f"sil_{tel[-5:]}")
s,d=req("POST","/rest/v1/posts",{"user_id":aId,"city_id":TEST_IL,"caption":"e2e silinecek gönderi"},aT,"return=representation")
check(f"gönderi açıldı ({s})", s==201)
post=d[0]["id"] if s==201 else None

print("2) Hesabımı sil")
s,d=fn(aT)
check(f"delete-account 200 ok ({s} {d})", s==200 and isinstance(d,dict) and d.get("ok") is True)
_tokenlar.remove(aT)   # hesap artık yok; e2e_hesap_sil'e gerek yok

print("3) Giriş kaydı ve içerik gitti")
s,d=req("POST","/auth/v1/token?grant_type=password",{"phone":tel,"password":"Test1234!"})
check(f"eski şifreyle giriş olmuyor ({s})", s in (400,401) and not (isinstance(d,dict) and d.get("access_token")))
bT, bId = kayit(tel, "Test Dönen", f"don_{tel[-5:]}")
check("aynı numarayla yeni kimlik", bId!=aId)
s,u=req("GET",f"/rest/v1/users?id=eq.{bId}&select=status",None,bT)
check("yeni profil aktif", s==200 and u and u[0]["status"]=="aktif")
if post:
    s,p=req("GET",f"/rest/v1/posts?id=eq.{post}&select=id",None,bT)
    check("eski gönderi silindi", s==200 and not p)
bitir("Hesap silme")
