# -*- coding: utf-8 -*-
"""Fette orizzontali del v2: il fondo, il setto centrale, le guance."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, inter
S = '/tmp/claude-0/s/448124370697/scratchpad'
V = np.load(S+'/v2V.npy'); F = np.load(S+'/v2F.npy')
xs = np.arange(142.0, 178.4, 1.03)
ys = np.arange(-111.0, -64.5, 1.07)
for zq in (37.3, 39.1, 40.7, 42.3, 45.1, 47.3, 50.3, 55.1, 58.7):
    Xg, Yg = np.meshgrid(xs, ys, indexing='ij')
    Q = np.stack([Xg.ravel(), Yg.ravel(), np.full(Xg.size, zq)], 1)
    d = inter.dentro(V, F, Q).reshape(Xg.shape)
    print('\n--- Z = %.1f ---  righe = X da 178 a 142, colonne = Y da -111 a -65' % zq)
    for i in range(len(xs)-1, -1, -1):
        print('  X%6.1f ' % xs[i] + ''.join('#' if d[i,j] else '.' for j in range(len(ys))))
