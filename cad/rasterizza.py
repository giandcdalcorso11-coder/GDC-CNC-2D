# -*- coding: utf-8 -*-
"""Disegnare una scena di mesh in un PNG, in proiezione ortogonale.

A COSA SERVE: guardare il pezzo. Non e' un motore di rendering, e' il modo
piu' corto per avere una figura che si puo' controllare -- e piu' di una
volta e' stato lo sguardo, non un numero, a trovare il difetto.

ORTOGONALE e non prospettica: le proporzioni restano misurabili a occhio, e
due viste dello stesso pezzo si confrontano. Pittore all'indietro per le
facce nascoste: ordinate per profondita' e dipinte dalla piu' lontana. Su
diecimila triangoli basta e avanza, e uno z-buffer vero costerebbe dieci
volte tanto per una figura che si guarda dieci secondi.
"""
import math
import numpy as np
from PIL import Image, ImageDraw


def assi(az, el):
    a, e = math.radians(az), math.radians(el)
    occhio = np.array([math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)])
    destra = np.array([-math.sin(a), math.cos(a), 0.0])
    su = np.cross(occhio, destra)
    return occhio, destra, su


def proietta(V, az, el):
    occhio, destra, su = assi(az, el)
    V = np.asarray(V, float)
    return np.stack([V @ destra, V @ su, V @ occhio], axis=1)


def scena(pezzi, nome, L=1400, az=35.0, el=24.0, sfondo=(21, 24, 29)):
    """pezzi: [((V, F), (r,g,b)), ...]. Scrive `nome` e torna (nome, w, h)."""
    luce = np.array([0.42, 0.72, 0.55]); luce /= np.linalg.norm(luce)
    tri, col = [], []
    for (V, F), c in pezzi:
        F = np.asarray(F, int)
        if not len(F):
            continue
        P = proietta(V, az, el)
        T = P[F]
        n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        ln = np.linalg.norm(n, axis=1); ln[ln == 0] = 1
        ombra = np.clip(np.abs((n / ln[:, None]) @ luce), 0, 1) * 0.75 + 0.25
        tri.append(T)
        col.append(np.asarray(c, float)[None, :] * ombra[:, None])
    if not tri:
        raise ValueError('niente da disegnare')
    T = np.concatenate(tri); C = np.concatenate(col)

    x0, y0 = T[:, :, 0].min(), T[:, :, 1].min()
    x1, y1 = T[:, :, 0].max(), T[:, :, 1].max()
    s = (L - 60) / max(x1 - x0, 1e-9)
    H = int((y1 - y0) * s) + 60
    im = Image.new('RGB', (L, H), sfondo)
    dr = ImageDraw.Draw(im)

    # il pittore: dal piu' lontano al piu' vicino
    ordine = np.argsort(T[:, :, 2].mean(axis=1))
    sx = (T[:, :, 0] - x0) * s + 30
    sy = H - 30 - (T[:, :, 1] - y0) * s
    C = np.clip(C, 0, 255).astype(int)
    for i in ordine:
        dr.polygon([(sx[i, 0], sy[i, 0]), (sx[i, 1], sy[i, 1]), (sx[i, 2], sy[i, 2])],
                   fill=tuple(C[i]))
    im.save(nome)
    return nome, L, H
