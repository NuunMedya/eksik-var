#!/usr/bin/env bash
# Tüm uçtan uca testleri koşar; biri bile kalırsa 1 döner.
set -u; cd "$(dirname "$0")"; rc=0
for f in odeme.py bolustur.py alarm.py gorev.py acik.py bossaat.py guven.py davet.py anket.py cikar.py gizli.py yoklama.py hizli.py katilim.py teklif.py gizlilik.py mac.py puan.py hesap_sil.py webvarim.py kesfet_mvp.py gizlialan.py haftasonu.py; do echo "━━━ $f ━━━"; python3 -I "$f" || rc=1; done
exit $rc
