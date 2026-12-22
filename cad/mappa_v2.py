# -*- coding: utf-8 -*-
"""Dove c'e' materiale nel pezzo v2, fetta per fetta.
Uso: python3 mappa_v2.py <file.step>"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, misura, verifica, inter

st = misura.carica(sys.argv[1])
sh = [s for n, s in misura.foglie(st)][0]
V, F = verifica.mesh_di(sh, 0.12)
print('v2: X %.2f..%.2f  Y %.2f..%.2f  Z %.2f..%.2f   %d triangoli'
      % (V[:,0].min(),V[:,0].max(),V[:,1].min(),V[:,1].max(),
         V[:,2].min(),V[:,2].max(), len(F)))
np.save('/tmp/claude-0/s/448124370697/scratchpad/v2V.npy', V)
np.save('/tmp/claude-0/s/448124370697/scratchpad/v2F.npy', F)

ys = np.arange(-111.0, -64.5, 1.07)
zs = np.arange(37.3, 59.9, 1.03)
for xq in (142.3, 144.1, 146.7, 160.3, 173.9, 176.3, 178.1):
    Yg, Zg = np.meshgrid(ys, zs, indexing='ij')
    Q = np.stack([np.full(Yg.size, xq), Yg.ravel(), Zg.ravel()], 1)
    d = inter.dentro(V, F, Q).reshape(Yg.shape)
    print('\n--- X = %.1f ---  righe = Z da 59 a 37, colonne = Y da -111 a -65' % xq)
    for j in range(len(zs)-1, -1, -1):
        print('  Z%5.1f ' % zs[j] + ''.join('#' if d[i,j] else '.' for i in range(len(ys))))
