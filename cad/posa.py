# -*- coding: utf-8 -*-
"""Trovare come va posata la maglia del 3MF perche' combaci con la forcella
del pezzo v2.

NON SI INDOVINA: si provano le pose possibili e si misura. La forcella e' un
PEZZO di maglia, quindi nella posa giusta sta tutta DENTRO alla maglia
intera: il volume della forcella che resta fuori deve essere ~0. Nelle pose
sbagliate ne resta parecchio, e il numero lo dice senza discussione."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, tremf, inter

PASSO = 22.2


def posata(V, dx, dy, dz, giro180=False):
    V = np.asarray(V, float).copy()
    if giro180:
        V[:, 0] = -V[:, 0]
        V[:, 1] = -V[:, 1]
    lo = V.min(0)
    return V - lo + np.array([dx, dy, dz])


def prova(Vm, Tm, Vf, Ff, bersaglio, g=0.31):
    """Quanta forcella resta FUORI dalla maglia, per ciascuna delle due pose."""
    out = []
    for giro in (False, True):
        W = posata(Vm, *bersaglio, giro180=giro)
        lo, hi = Vf.min(0), Vf.max(0)
        assi = [np.arange(lo[i] + g/2, hi[i], g) for i in range(3)]
        G = np.stack(np.meshgrid(*assi, indexing='ij'), -1).reshape(-1, 3)
        dentro_f = inter.dentro(Vf, Ff, G)
        Q = G[dentro_f]
        dentro_m = inter.dentro(W, Tm, Q)
        fuori = int((~dentro_m).sum()) * g**3
        out.append((giro, fuori, len(Q) * g**3))
    return out
