# -*- coding: utf-8 -*-
"""«Questo punto sta dentro a questa mesh?», e da li' il volume in comune fra
due pezzi.

IL METODO e' la parita' delle traversate: da ogni punto si tira un raggio
lungo +X e si contano i triangoli che attraversa. Dispari = dentro. Si fa su
MESH e non su solidi perche' le maglie della catena, nel CAD, sono mesh
importate: un'intersezione booleana su quelle o non finisce o restituisce
schifezze, mentre il campionamento finisce in secondi.

LE CELLE. Senza, ogni punto va confrontato con ogni triangolo: su 60 000
punti e 7 000 triangoli sono quattrocento milioni di confronti, cioe' una
quindicina di secondi per prova -- e le prove sono sessanta, una per grado.
I triangoli si distribuiscono in una griglia sul piano YZ (quello
perpendicolare al raggio) e ogni punto guarda solo quelli della sua cella:
stesso identico risultato in un decimo del tempo.

IL PASSO DELLA GRIGLIA NON DEVE ESSERE TONDO, e non e' una superstizione:
con 0,25 o 0,5 i punti cadono ESATTI sulle facce che si toccano -- il fondo
di una maglia e la cima di un tetto stanno tutti e due a Z 153,20 -- e li'
la parita' non ha una risposta: rispondeva a caso. Due falsi allarmi da 20 e
da 175 mm3 su casi che con 0,17 o 0,31 danno zero. Regola scritta anche in
misure/cad-assieme.md perche' vale per qualunque prova futura.
"""
import numpy as np


def dentro(V, F, Q, cella=2.0):
    V = np.asarray(V, float); F = np.asarray(F, int); Q = np.asarray(Q, float)
    out = np.zeros(len(Q), bool)
    if len(F) == 0 or len(Q) == 0:
        return out

    A, B, C = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    # il triangolo visto dal raggio: solo Y e Z contano per sapere se lo colpisce
    d = ((B[:, 1] - A[:, 1]) * (C[:, 2] - A[:, 2]) -
         (B[:, 2] - A[:, 2]) * (C[:, 1] - A[:, 1]))
    vivi = np.abs(d) > 1e-12               # i degeneri non li colpisce nessun raggio
    idx_tri = np.nonzero(vivi)[0]
    if not len(idx_tri):
        return out

    ymin = np.minimum.reduce([A[:, 1], B[:, 1], C[:, 1]])
    ymax = np.maximum.reduce([A[:, 1], B[:, 1], C[:, 1]])
    zmin = np.minimum.reduce([A[:, 2], B[:, 2], C[:, 2]])
    zmax = np.maximum.reduce([A[:, 2], B[:, 2], C[:, 2]])

    y0, z0 = V[:, 1].min(), V[:, 2].min()
    secchi = {}
    for t in idx_tri:
        for iy in range(int((ymin[t] - y0) // cella), int((ymax[t] - y0) // cella) + 1):
            for iz in range(int((zmin[t] - z0) // cella), int((zmax[t] - z0) // cella) + 1):
                secchi.setdefault((iy, iz), []).append(t)

    qy = ((Q[:, 1] - y0) // cella).astype(int)
    qz = ((Q[:, 2] - z0) // cella).astype(int)
    ordine = np.lexsort((qz, qy))
    chiavi = list(zip(qy[ordine], qz[ordine]))

    i = 0
    while i < len(ordine):
        k = chiavi[i]
        j = i
        while j < len(ordine) and chiavi[j] == k:
            j += 1
        tris = secchi.get(k)
        if tris:
            sel = np.asarray(tris)
            ai, bi, ci, di = A[sel], B[sel], C[sel], d[sel]
            for i0 in range(i, j, 4096):
                fetta = ordine[i0:min(i0 + 4096, j)]
                q = Q[fetta]
                qy1 = q[:, 1][:, None]; qz1 = q[:, 2][:, None]
                l1 = ((bi[:, 1] - qy1) * (ci[:, 2] - qz1) -
                      (bi[:, 2] - qz1) * (ci[:, 1] - qy1)) / di
                l2 = ((ci[:, 1] - qy1) * (ai[:, 2] - qz1) -
                      (ci[:, 2] - qz1) * (ai[:, 1] - qy1)) / di
                l3 = 1.0 - l1 - l2
                ok = (l1 >= 0) & (l2 >= 0) & (l3 >= 0)
                x = l1 * ai[:, 0] + l2 * bi[:, 0] + l3 * ci[:, 0]
                colpi = np.count_nonzero(ok & (x > q[:, 0][:, None]), axis=1)
                out[fetta] = (colpi % 2) == 1
        i = j
    return out


def comune(A, B, g=0.3):
    """Volume in comune fra due mesh (V, F), per campionamento.
    Torna (volume, (angolo basso, angolo alto) della zona in comune)."""
    (Va, Fa), (Vb, Fb) = A, B
    Va = np.asarray(Va, float); Vb = np.asarray(Vb, float)
    lo = np.maximum(Va.min(0), Vb.min(0))
    hi = np.minimum(Va.max(0), Vb.max(0))
    if np.any(hi <= lo + 1e-9):
        return 0.0, None
    assi = [np.arange(lo[i] + g / 2, hi[i], g) for i in range(3)]
    if min(len(a) for a in assi) == 0:
        return 0.0, None
    G = np.stack(np.meshgrid(*assi, indexing='ij'), -1).reshape(-1, 3)
    ia = dentro(Va, Fa, G)
    if not ia.any():
        return 0.0, None
    Q = G[ia]
    ib = dentro(Vb, Fb, Q)
    n = int(ib.sum())
    return n * g ** 3, ((Q[ib].min(0), Q[ib].max(0)) if n else None)
