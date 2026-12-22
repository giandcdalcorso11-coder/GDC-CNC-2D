# -*- coding: utf-8 -*-
"""Le viste della staffa Y: il pezzo da solo e montato sul carrello.
Uso: python3 rendiY.py <v2.step> <assieme.step>"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, misura, verifica, rasterizza, staffaY, controlliY as C

S = '/tmp/claude-0/s/448124370697/scratchpad/'
corpo = staffaY.costruisci(sys.argv[1], scrivi=False)
P = verifica.mesh_di(corpo.val().wrapped, 0.08)

solo = [(P, (232, 170, 60))]
for n, az, el in (('v3-45.png', 45, 22), ('v3-225.png', 225, 22),
                  ('v3-sotto.png', 320, -30), ('v3-dentro.png', 110, 35)):
    print(rasterizza.scena(solo, S + n, az=az, el=el, L=820, sfondo=(40, 43, 47)),
          flush=True)

pezzi = [(P, (232, 170, 60))]
for k, c in ((1, (120, 126, 136)), (2, (104, 110, 120)), (3, (92, 98, 108))):
    pezzi.append((C.maglia(k), c))
st = misura.carica(sys.argv[2])
for n, sh in misura.foglie(st):
    xa, ya, za, xb, yb, zb = misura.ing(sh)
    if xb < 110 or xa > 215 or yb < -200 or ya > -30 or zb < 0 or za > 80:
        continue
    pezzi.append((verifica.mesh_di(sh, 0.3), (104, 110, 122)))
for n, az, el in (('v3-m45.png', 45, 24), ('v3-m225.png', 225, 20)):
    print(rasterizza.scena(pezzi, S + n, az=az, el=el, L=1000, sfondo=(34, 37, 41)),
          flush=True)
