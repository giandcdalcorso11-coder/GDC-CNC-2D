#!/usr/bin/env python3
"""Portachiavi (palla + catenina + anello) in stile Layer geometrico.

Le fette sono tagliate davvero a quota costante sulla mesh (non ricavate da una
mappa di profondita': quella, sulla calotta, riempiva di rumore le fette vicino
al polo), proiettate da una vista inclinata e ripulite delle parti nascoste.
Catenina e anello non sono nel .3mf: sono disegnati qui, con le misure della foto.

  python3 -B portachiavi.py modello.3mf uscita.svg [--scala 2.7] [--rx 20]
                            [--livelli 20] [--foglio 148x210]
"""
import argparse
import importlib.util
import os
import re
import sys
import zipfile

import numpy as np

QUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('figli', os.path.join(QUI, '..', 'webui', 'tools', 'figli-sagome.py'))
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)

NERO, GRIGIO = '#111111', '#8a8a8a'


# ------------------------------------------------------------------ modello

def carica(percorso, escludi=('other',)):
    """Parti del .3mf (con le loro trasformazioni), tranne quelle 'other' (modificatori)."""
    z = zipfile.ZipFile(percorso)
    radice = z.read('3D/3dmodel.model').decode('utf-8')
    oggetti = {}
    VV, TT, n = [], [], 0
    for m in re.finditer(r'<component ([^>]*)/>', radice):
        a = m.group(1)
        pth = re.search(r'p:path="/?([^"]+)"', a).group(1)
        oid = re.search(r'objectid="(\d+)"', a).group(1)
        tr = np.array(re.search(r'transform="([^"]+)"', a).group(1).split(), float)
        if pth not in oggetti:
            oggetti[pth] = z.read(pth).decode('utf-8')
        testo = oggetti[pth]
        mm = re.search(r'<object id="%s"[^>]*type="(\w+)"' % oid, testo)
        if mm and mm.group(1) in escludi:
            continue
        corpo = re.search(r'<object id="%s"[^>]*>(.*?)</object>' % oid, testo, re.S).group(1)
        V = np.array(S.NUM.findall(corpo[corpo.index('<vertices>'):corpo.index('</vertices>')]), float).reshape(-1, 3)
        T = np.array(S.TRI.findall(corpo[corpo.index('<triangles>'):corpo.index('</triangles>')]), np.int64)
        VV.append(V @ tr[:9].reshape(3, 3) + tr[9:])
        TT.append(T + n)
        n += len(V)
    if not VV:
        sys.exit('nessuna parte nel modello')
    V, T = np.vstack(VV), np.vstack(TT)
    V[:, :2] -= (V[:, :2].min(axis=0) + V[:, :2].max(axis=0)) / 2
    return V, T


def ruota_x(V, rx):
    b = np.radians(rx)
    R = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    return V @ R.T


# ------------------------------------------------------------- fette di quota

def fette(V, T, z):
    """Polilinee 3D dell'intersezione della mesh col piano z = costante."""
    d = V[T, 2] - z
    sopra = d > 0
    n = sopra.sum(axis=1)
    sel = np.nonzero((n == 1) | (n == 2))[0]
    seg = []
    for i in sel:
        p = V[T[i]]
        dd = d[i]
        pt = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            if (dd[a] > 0) != (dd[b] > 0):
                t = dd[a] / (dd[a] - dd[b])
                pt.append(p[a] + t * (p[b] - p[a]))
        if len(pt) == 2:
            seg.append((pt[0][0], pt[0][1], pt[1][0], pt[1][1]))
    return [[(x, y, z) for x, y in poly] for poly in S.cuci(seg, tol=1e-3)]


class Visibilita:
    """Mappa di profondita' della vista: un punto e' visibile se non e' dietro la superficie."""

    def __init__(self, Vr, T, alt_px=760):
        P = S.profondita(Vr, T, alt_px)
        P[~np.isfinite(P)] = np.nan
        P = S.mediana3(S.mediana3(P))
        self.mask = S.riempi_buchi(np.isfinite(P))
        P[~self.mask] = np.nan
        self.P = np.where(self.mask, P, np.inf)
        self.H, self.W = self.P.shape
        u, v = Vr[:, 0], Vr[:, 2]
        self.u0, self.v0 = u.min(), v.min()
        self.k = (alt_px - 4) / (v.max() - v.min())

    def vede(self, q, tol=0.3):
        ix = np.clip(((q[:, 0] - self.u0) * self.k + 2).astype(int), 0, self.W - 1)
        iy = np.clip((self.H - 1 - ((q[:, 2] - self.v0) * self.k + 2)).astype(int), 0, self.H - 1)
        # vicino alla sagoma una cella vuota non deve nascondere: si guarda il minimo del vicinato
        pm = self.P[iy, ix]
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                pm = np.minimum(pm, self.P[np.clip(iy + dy, 0, self.H - 1), np.clip(ix + dx, 0, self.W - 1)])
        return q[:, 1] <= pm + tol

    def sagoma(self, passo_mm=0.08):
        out = []
        for p in S.contorni(self.mask.astype(float), 0.5, salta_nan=False):
            q = S.dirada([(x0, y0) for x0, y0 in p], 0.6)
            if len(q) > 3 and S.lunghezza(q) > 40:
                out.append([((x - 2) / self.k + self.u0, (self.H - 1 - y - 2) / self.k + self.v0) for x, y in q])
        return out


def ricampiona(poly, passo):
    """Punti ogni `passo` mm lungo la polilinea (per i test di visibilita')."""
    P = np.array(poly, float)
    if len(P) < 2:
        return P
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    L = np.concatenate([[0], np.cumsum(seg)])
    t = np.arange(0, L[-1], passo)
    t = np.append(t, L[-1])
    return np.column_stack([np.interp(t, L, P[:, i]) for i in range(P.shape[1])])


def tratti_visibili(pts, ok, minimo=6, ponte=10):
    """Spezza la polilinea nei tratti in cui ok e' vero; scarta i corti (minimo punti)."""
    ok = np.array(ok, bool).copy()
    # un'interruzione breve fra due tratti visibili e' rumore della mappa: si salda
    i, n = 0, len(ok)
    while i < n:
        if not ok[i]:
            j = i
            while j < n and not ok[j]:
                j += 1
            if 0 < i and j < n and j - i <= ponte:
                ok[i:j] = True
            i = j
        else:
            i += 1
    out, cur = [], []
    for p, v in zip(pts, ok):
        if v:
            cur.append(p)
        else:
            if len(cur) >= minimo:
                out.append(cur)
            cur = []
    if len(cur) >= minimo:
        out.append(cur)
    return out


# -------------------------------------------------------- catenina e anello

def ovale(cx, cy, w, h, n=48):
    """Stadio (ovale allungato) di larghezza w e altezza h, centrato in (cx, cy), chiuso."""
    r = w / 2
    c = max(h / 2 - r, 0)
    pts = []
    for i in range(n // 2 + 1):
        a = np.pi * i / (n // 2)
        pts.append((cx + r * np.cos(a), cy + c + r * np.sin(a)))
    for i in range(n // 2 + 1):
        a = np.pi + np.pi * i / (n // 2)
        pts.append((cx + r * np.cos(a), cy - c + r * np.sin(a)))
    pts.append(pts[0])
    return np.array(pts)


def dentro(poly, pts):
    """Test punto-in-poligono (pari-dispari) vettoriale."""
    x, y = pts[:, 0], pts[:, 1]
    inside = np.zeros(len(pts), bool)
    px, py = poly[:, 0], poly[:, 1]
    for i in range(len(poly) - 1):
        x1, y1, x2, y2 = px[i], py[i], px[i + 1], py[i + 1]
        cond = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-12) + x1)
        inside ^= cond
    return inside


def costruisci(V, T, rx, livelli, scala, W, H, margine):
    Vr = ruota_x(V, rx)
    vis = Visibilita(Vr, T)
    zmin, zmax = V[:, 2].min(), V[:, 2].max()
    passo = (zmax - zmin) / livelli
    grigio, nero = [], []

    # fette: proiettate nel piano della vista (u = x, v = z'), tenute dove si vedono
    for k in range(1, livelli):
        z = zmin + k * passo
        for poly in fette(V, T, z):
            if len(poly) < 3:
                continue
            P3 = ricampiona([(x, y, zz) for x, y, zz in poly], 0.12)
            Pr = ruota_x(P3, rx)
            ok = vis.vede(Pr)
            for tr in tratti_visibili(Pr, ok):
                q = [(p[0], p[2]) for p in tr]
                if S.lunghezza(q) > 4.5:
                    grigio.append(q)

    # sagoma nera: contorno della proiezione, e fondo della calotta
    sag = vis.sagoma()
    for s in sag:
        nero.append(s)
    # base piatta: l'ellisse del piano z minimo, davanti
    for poly in fette(V, T, zmin + 0.05):
        P3 = ricampiona([(x, y, zz) for x, y, zz in poly], 0.12)
        Pr = ruota_x(P3, rx)
        ok = vis.vede(Pr, tol=0.6)
        for tr in tratti_visibili(Pr, ok):
            nero.append([(p[0], p[2]) for p in tr])

    cima = Vr[:, 2].max()          # cima dell'occhiello, nel piano della vista
    centro_foro = cima - 2.0       # il foro e' ~2 mm sotto la cima
    # catenina: elementi alternati di taglio / di faccia, passo 5,4 mm
    L, Wl, filo, passo_c = 7.2, 4.0, 0.8, 5.4
    elementi = []
    y0 = centro_foro - 0.8 + L / 2
    for i in range(5):
        elementi.append(('taglio' if i % 2 == 0 else 'faccia', y0 + i * passo_c))
    cima_catena = elementi[-1][1] + L / 2
    R = 13.0                        # anello (raggio esterno)
    cy_anello = cima_catena - 2.4 + R
    sagome_taglio = []
    catena = []
    for tipo, cy in elementi:
        if tipo == 'taglio':
            o = ovale(0, cy, 1.1, L, 40)
            catena.append(o)
            sagome_taglio.append(o)
        else:
            catena.append(ovale(0, cy, Wl, L, 56))
            catena.append(ovale(0, cy, Wl - 2 * filo, L - 2 * filo, 56))
    # anello doppio: tre circonferenze, a passo di filo (1,5 mm)
    anello = []
    for r in (R, R - 1.5, R - 3.0):
        a = np.linspace(0, 2 * np.pi, 200)
        anello.append(np.column_stack([r * np.cos(a), cy_anello + r * np.sin(a)]))

    def nascondi(linee, coperte):
        """Toglie i tratti che cadono dentro le sagome davanti (taglio: piu' vicini)."""
        out = []
        for ln in linee:
            pts = ricampiona(ln, 0.12)
            ok = np.ones(len(pts), bool)
            for c in coperte:
                ok &= ~dentro(c, pts)
            out.extend(tratti_visibili(pts, ok, 4))
        return out

    # gli elementi di taglio stanno davanti: coprono le linee che li attraversano
    grigio = nascondi(grigio, sagome_taglio[:1])
    nero = nascondi(nero, sagome_taglio[:1])
    faccia_nero = []
    for ln in catena[:]:
        faccia_nero.append(ln)
    catena_vis = []
    for i, ln in enumerate(catena):
        if any(ln is s for s in sagome_taglio):
            catena_vis.append(ln.tolist())
        else:
            catena_vis.extend(nascondi([ln.tolist()], sagome_taglio))
    anello_vis = nascondi([a.tolist() for a in anello], sagome_taglio)
    nero += catena_vis + anello_vis

    # impaginazione: tutto in mm di carta, centrato nel foglio
    tutti = [p for g in (grigio, nero) for ln in g for p in ln]
    arr = np.array(tutti)
    u0, u1, v0, v1 = arr[:, 0].min(), arr[:, 0].max(), arr[:, 1].min(), arr[:, 1].max()
    disp_w, disp_h = W - 2 * margine, H - 2 * margine
    s = scala if scala else min(disp_w / (u1 - u0), disp_h / (v1 - v0))
    s = min(s, disp_w / (u1 - u0), disp_h / (v1 - v0))
    ox = (W - (u1 - u0) * s) / 2 - u0 * s
    oy = (H - (v1 - v0) * s) / 2 + v1 * s

    def mm(ln):
        return [(ox + p[0] * s, oy - p[1] * s) for p in ln]

    return [mm(l) for l in grigio], [mm(l) for l in nero], s, (u1 - u0) * s, (v1 - v0) * s, len(sag)


def scrivi(percorso, grigio, nero, W, H):
    def gruppo(linee, col, sp, nome):
        righe = '\n'.join('<polyline points="%s"/>' % ' '.join('%.2f,%.2f' % tuple(p) for p in S.dirada(l, 0.02))
                          for l in linee if len(l) > 1)
        return ('<g fill="none" stroke="%s" stroke-width="%g" stroke-linecap="round" stroke-linejoin="round">'
                '<title>%s</title>\n%s\n</g>\n' % (col, sp, nome, righe))
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="%gmm" height="%gmm" viewBox="0 0 %g %g">\n' % (W, H, W, H)
           + gruppo(grigio, GRIGIO, 0.3, 'fette') + gruppo(nero, NERO, 0.35, 'sagoma, catenina e anello') + '</svg>\n')
    open(percorso, 'w', encoding='utf-8').write(svg)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('modello')
    ap.add_argument('uscita')
    ap.add_argument('--scala', type=float, default=0)
    ap.add_argument('--rx', type=float, default=20)
    ap.add_argument('--livelli', type=int, default=20)
    ap.add_argument('--foglio', default='148x210')
    ap.add_argument('--margine', type=float, default=8)
    a = ap.parse_args()
    W, H = (float(x) for x in a.foglio.split('x'))
    V, T = carica(a.modello)
    g, n, s, w, h, ns = costruisci(V, T, a.rx, a.livelli, a.scala, W, H, a.margine)
    scrivi(a.uscita, g, n, W, H)
    print('scala %.2f  ingombro %.1f x %.1f mm  fette %d tratti  nero %d tratti' % (s, w, h, len(g), len(n)))
