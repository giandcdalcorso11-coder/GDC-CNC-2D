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
    global OCCHIELLO
    OCCHIELLO = None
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
        W_ = V @ tr[:9].reshape(3, 3) + tr[9:]
        if OCCHIELLO is None or W_[:, 2].max() > OCCHIELLO[:, 2].max():
            OCCHIELLO = W_
        VV.append(W_)
        TT.append(T + n)
        n += len(V)
    if not VV:
        sys.exit('nessuna parte nel modello')
    V, T = np.vstack(VV), np.vstack(TT)
    centro = (V[:, :2].min(axis=0) + V[:, :2].max(axis=0)) / 2
    OCCHIELLO[:, :2] -= centro
    return V, T


def ruota(V, rz, rx):
    a, b = np.radians(rz), np.radians(rx)
    Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    Rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    return V @ Rz.T @ Rx.T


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


# ------------------------------------------------- versione "in movimento"

def rot2(pts, ang, c=(0.0, 0.0)):
    a = np.radians(ang)
    R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    P = np.asarray(pts, float)
    return (P - c) @ R.T + c


def bezier(P0, P1, P2, P3, n=600):
    t = np.linspace(0, 1, n)[:, None]
    P0, P1, P2, P3 = (np.array(p, float) for p in (P0, P1, P2, P3))
    pts = (1 - t) ** 3 * P0 + 3 * (1 - t) ** 2 * t * P1 + 3 * (1 - t) * t ** 2 * P2 + t ** 3 * P3
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    return pts, L


def sul_percorso(pts, L, s):
    i = min(np.searchsorted(L, s), len(L) - 1)
    j = max(i - 1, 0)
    k = min(i + 1, len(L) - 1)
    d = pts[k] - pts[j]
    return pts[i], d / (np.linalg.norm(d) or 1)


def quasi_dritto(q, soglia=0.02):
    """Tratto rettilineo: nelle fette gli archi sono sempre curvi, un tratto dritto e' un artefatto."""
    P = np.array(q)
    d = P[-1] - P[0]
    L = np.linalg.norm(d)
    if L < 1e-9:
        return False
    n = np.array([-d[1], d[0]]) / L
    return np.abs((P - P[0]) @ n).max() / S.lunghezza(q) < soglia


def palla_vista(V, T, rz, rx, livelli):
    """Fette e sagoma della palla nella vista (u, v), e il punto del foro dell'occhiello."""
    Vr = ruota(V, rz, rx)
    vis = Visibilita(Vr, T)
    zmin, zmax = V[:, 2].min(), V[:, 2].max()
    passo = (zmax - zmin) / livelli
    grigio, nero = [], []
    for k in range(1, livelli):
        for poly in fette(V, T, zmin + k * passo):
            if len(poly) < 3:
                continue
            Pr = ruota(ricampiona(poly, 0.12), rz, rx)
            for tr in tratti_visibili(Pr, vis.vede(Pr)):
                q = [(p[0], p[2]) for p in tr]
                if S.lunghezza(q) > 4.5 and not quasi_dritto(q):
                    grigio.append(q)
    nero.extend(vis.sagoma())
    for poly in fette(V, T, zmin + 0.05):
        Pr = ruota(ricampiona(poly, 0.12), rz, rx)
        for tr in tratti_visibili(Pr, vis.vede(Pr, tol=0.6)):
            q = [(p[0], p[2]) for p in tr]
            if S.lunghezza(q) > 6:
                nero.append(q)
    oc = OCCHIELLO
    alto = oc[:, 2].max()
    c = oc[oc[:, 2] > alto - 1.0][:, :2].mean(axis=0)
    foro = ruota(np.array([[c[0], c[1], alto - 2.0]]), rz, rx)[0]
    return grigio, nero, (foro[0], foro[2])


def maglia(c, ang, w, L, filo):
    """Una maglia: ovale esterno (e interno se e' abbastanza larga), ruotata di `ang` gradi."""
    est = rot2(ovale(0, 0, w, L, 48), ang) + c
    linee = [est]
    if w - 2 * filo > 0.7:
        linee.append(rot2(ovale(0, 0, w - 2 * filo, L - 2 * filo, 48), ang) + c)
    return linee, est


def costruisci_mosso(V, T, rz, rx, roll, livelli, scala, W, H, margine, maglie=7):
    grigio, nero, pivot = palla_vista(V, T, rz, rx, livelli)
    pivot = np.array(pivot)
    # la palla oscilla: ruota tutta attorno al foro
    grigio = [rot2(l, roll, pivot).tolist() for l in grigio]
    nero = [rot2(l, roll, pivot).tolist() for l in nero]

    # percorso della catenina: una S che parte lungo l'asse della palla ruotata
    su = np.array([-np.sin(np.radians(roll)), np.cos(np.radians(roll))])
    P0 = pivot
    P1 = P0 + 10.0 * su
    P3 = P0 + np.array([12.0, 29.0])
    P2 = P3 + np.array([-11.0, -9.0])
    pts, Ls = bezier(P0, P1, P2, P3)
    L, filo = 7.2, 0.8
    s0, s1 = L / 2 - 0.8, Ls[-1] - (L / 2 - 1.5)
    larghezze = [1.1, 3.8, 1.1, 3.2, 1.1, 3.6, 1.1, 3.0, 1.1][:maglie]
    passo = (s1 - s0) / (maglie - 1)
    linee_m, sagome = [], []
    for i in range(maglie):
        c, d = sul_percorso(pts, Ls, s0 + i * passo)
        ang = np.degrees(np.arctan2(-d[0], d[1]))
        ln, est = maglia(c, ang, larghezze[i], L, filo)
        linee_m.append(ln)
        sagome.append((larghezze[i] < 2.0, est))
    # l'anello, inclinato: ellisse ruotata, il filo sul percorso e' la sua parte piu' vicina
    _, dfin = sul_percorso(pts, Ls, Ls[-1])
    psi = np.degrees(np.arctan2(-dfin[0], dfin[1])) - 90 + 25
    a_, b_ = 13.0, 8.4
    cen_loc = np.array([0.0, b_ - 0.75])
    C = P3 + rot2([cen_loc], psi)[0] * 1.0
    anello = []
    for f in (1.0, 0.885, 0.77):
        t = np.linspace(0, 2 * np.pi, 240)
        e = np.column_stack([a_ * f * np.cos(t), b_ * f * np.sin(t)])
        anello.append(rot2(e, psi) + C)

    def nascondi(linee, coperte):
        out = []
        for ln in linee:
            pp = ricampiona(ln, 0.12)
            ok = np.ones(len(pp), bool)
            for c in coperte:
                ok &= ~dentro(c, pp)
            out.extend(tratti_visibili(pp, ok, 4))
        return out

    strette = [e for stretta, e in sagome if stretta]
    grigio = nascondi(grigio, strette[:1])
    nero = nascondi(nero, strette[:1])
    mag = []
    for i, ln in enumerate(linee_m):
        if sagome[i][0]:
            mag.extend(l.tolist() for l in ln)
        else:
            vicine = [sagome[j][1] for j in (i - 1, i + 1) if 0 <= j < maglie and sagome[j][0]]
            mag.extend(nascondi([l.tolist() for l in ln], vicine))
    anello = nascondi([a.tolist() for a in anello], [sagome[-1][1]] if sagome[-1][0] else [])
    nero += mag + anello

    arr = np.array([p for g in (grigio, nero) for ln in g for p in ln])
    u0, u1, v0, v1 = arr[:, 0].min(), arr[:, 0].max(), arr[:, 1].min(), arr[:, 1].max()
    dw, dh = W - 2 * margine, H - 2 * margine
    s = min(scala or 1e9, dw / (u1 - u0), dh / (v1 - v0))
    ox = (W - (u1 - u0) * s) / 2 - u0 * s
    oy = (H - (v1 - v0) * s) / 2 + v1 * s

    def mm(ln):
        return [(ox + p[0] * s, oy - p[1] * s) for p in ln]
    return [mm(l) for l in grigio], [mm(l) for l in nero], s, (u1 - u0) * s, (v1 - v0) * s, 0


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
    ap.add_argument('--rz', type=float, default=0)
    ap.add_argument('--roll', type=float, default=None, help='oscillazione della palla (gradi): con questo la catenina e\' a S')
    ap.add_argument('--foglio', default='148x210')
    ap.add_argument('--margine', type=float, default=8)
    a = ap.parse_args()
    W, H = (float(x) for x in a.foglio.split('x'))
    V, T = carica(a.modello)
    if a.roll is None:
        g, n, s, w, h, ns = costruisci(V, T, a.rx, a.livelli, a.scala, W, H, a.margine)
    else:
        g, n, s, w, h, ns = costruisci_mosso(V, T, a.rz, a.rx, a.roll, a.livelli, a.scala, W, H, a.margine)
    scrivi(a.uscita, g, n, W, H)
    print('scala %.2f  ingombro %.1f x %.1f mm  fette %d tratti  nero %d tratti' % (s, w, h, len(g), len(n)))
