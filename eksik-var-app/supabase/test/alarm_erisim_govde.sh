#!/usr/bin/env bash
# EKSİK VAR · Eksik Alarmı tek kural denetimi: trg_event_alarm / eksik_alarm_yay gövdeleri eski dosyalarda
# alarm-erisim.sql'dekiyle BİREBİR aynı olmalı (eski dosya yeniden çalışınca göç ezilmesin) ve eşleşme kuralı
# (WHERE) yalnız alarm_alicilari()'de bulunmalı.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -I - <<'PY'
import re, sys
def govde(dosya, ad):
    s = open(dosya, encoding="utf-8").read()
    i = s.index(f"create or replace function public.{ad}")
    j = s.index("end $$;", i)
    return s[i:j]
hata = []
ana = {ad: govde("alarm-erisim.sql", ad) for ad in ("trg_event_alarm", "eksik_alarm_yay")}
for dosya, ad in [("eksik-alarmi.sql", "trg_event_alarm"), ("mac-gunu.sql", "eksik_alarm_yay"), ("setup.sql", "eksik_alarm_yay")]:
    if govde(dosya, ad) != ana[ad]:
        hata.append(f"{dosya}: {ad} gövdesi alarm-erisim.sql'dekinden farklı")
for dosya in ("alarm-erisim.sql", "eksik-alarmi.sql", "mac-gunu.sql", "setup.sql"):
    s = open(dosya, encoding="utf-8").read()
    if s.count("saat >= u.alarm_saat_bas") > (1 if dosya == "alarm-erisim.sql" else 0):
        hata.append(f"{dosya}: alarm eşleşme kuralı alarm_alicilari() dışında da yazılmış")
if hata:
    print("\n".join("✗ " + h for h in hata)); sys.exit(1)
print("✓ Eksik Alarmı kuralı tek yerde (alarm_alicilari); tetikleyici ve yeniden yayın gövdeleri eşit")
PY
