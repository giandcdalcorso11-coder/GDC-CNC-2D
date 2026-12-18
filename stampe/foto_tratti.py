#!/usr/bin/env python3
"""Foto -> disegno a tratti (incisione), a due penne. NON e' lo stile Rilievo.

Il tono diventa tratteggio: dove la foto e' scura, linee fitte e incrociate;
dove e' media, linee rade; dove e' chiara, niente. Penna nera per i toni scuri
e per i contorni delle masse scure, grigia per i mezzi toni.

  python3 -B foto_tratti.py <foto> <uscita.svg> [altezza_mm] [ritaglio=su,giu,sx,dx in px]
"""
import importlib.util
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

QUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    'viste', os.path.join(QUI, 'portaoggetti-feffi', 'viste.py'))
viste = importlib.util.module_from_spec(spec)
spec.loader.exec_module(viste)
S = viste.S

NERO, GRIGIO = '#111', '#8a8a8a'

# soglie sul tono 0 (nero) .. 1 (bianco), dopo la curva che apre le ombre
SOGLIA_GRIGIO = 0.70
SOGLIA_NERO_1 = 0.42
SOGLIA_NERO_2 = 0.26
SOGLIA_CONTORNO = 0.30
PASSO_NERO_MM = 0.85
PASSO_GRIGIO_MM = 1.15


def tono(img, gamma=0.8, levigatura=2.2):
    L = np.asarray(img.convert('L').filter(ImageFilter.GaussianBlur(levigatura))).astype(float) / 255
    # autolivello: la foto e' controluce, la gamma apre un po' le ombre
    lo, hi = np.percentile(L, 1), np.percentile(L, 99)
    L = np.clip((L - lo) / (hi - lo), 0, 1)
    return L ** gamma


def tratti(L, passo_px, soglia, angolo):
    ok = np.ones(L.shape, dtype=bool)
    return viste.tratteggio(L, ok, passo_px, soglia, angolo)


def poly(linee, k):
    return '\n'.join('<polyline points="%s"/>' % ' '.join(
        '%.2f,%.2f' % (x * k, y * k) for x, y in p) for p in linee)


def blur(A, r):
    """Gaussiana separabile su un array di float (PIL non la fa sui float)."""
    n = int(3 * r) + 1
    x = np.arange(-n, n + 1)
    ker = np.exp(-x * x / (2.0 * r * r))
    ker /= ker.sum()
    A = np.asarray(A, dtype=np.float64)
    for ax in (0, 1):
        P = np.pad(A, [(n, n) if i == ax else (0, 0) for i in range(2)], mode='edge')
        out = np.zeros_like(A)
        for i, w in enumerate(ker):
            out += w * (P[i:i + A.shape[0], :] if ax == 0 else P[:, i:i + A.shape[1]])
        A = out
    return A


def locale(L, mask, r=22, forza=3.2):
    """Contrasto locale dentro la maschera: una figura quasi tutta scura ha
    comunque luci e ombre proprie, e sono quelle che il tratteggio racconta."""
    m = mask.astype(float)
    media = blur(L * m, r) / np.maximum(blur(m, r), 1e-3)
    dev = np.sqrt(np.maximum(blur(((L - media) ** 2) * m, r) / np.maximum(blur(m, r), 1e-3), 1e-6))
    return np.clip(0.5 + forza * (L - media) / (dev * 4 + 0.02), 0, 1)


SOGGETTO = None     # maschera data a mano (vedi imposta_soggetto): se c'e', persone() la restituisce
VOLTI = None        # maschera dei volti (ellissi date a mano), con piu' dettaglio
TRAMA = 0.62        # passo del tratteggio sulle figure (mm) quando c'e' un soggetto: piu' alto = meno dettaglio
SFONDO = 0.35       # peso dello sfondo quando c'e' un soggetto: 0 = niente, 1 = come le figure


def imposta_soggetto(rgb, poligono, offset=(0, 0), fuori=()):
    """Il soggetto e' il poligono (px della foto intera) senza il verde della vegetazione.
    Serve quando le persone non si separano dallo sfondo per luminosita': qui lo sfondo
    scuro e' fogliame, e la soglia di persone() lo prenderebbe tutto."""
    global SOGGETTO
    from PIL import ImageDraw
    H, W = rgb.shape[:2]
    im = Image.new('L', (W, H), 0)
    ImageDraw.Draw(im).polygon([(x - offset[0], y - offset[1]) for x, y in poligono], fill=255)
    for buco in fuori:
        ImageDraw.Draw(im).polygon([(x - offset[0], y - offset[1]) for x, y in buco], fill=0)
    m = np.asarray(im) > 0
    R, G, B = (rgb[..., i].astype(float) for i in range(3))
    verde = (G > R + 5) & (G > B + 3)
    m &= ~verde
    m = blur(m.astype(float), 3.0) > 0.5
    SOGGETTO = S.riempi_buchi(m)


def leggi_soggetto(argv, rgb, offset):
    """Opzioni `soggetto=x,y;x,y;...` (px della foto intera) e `sfondo=0.35`."""
    global SFONDO, VOLTI, TRAMA
    ellissi, fuori, soggetto_pts = [], [], None
    for a in argv:
        if a.startswith('fuori='):
            fuori = [[tuple(float(t) for t in q.split(',')) for q in pol.split(';') if q]
                     for pol in a.split('=', 1)[1].split('|') if pol]
        if a.startswith('volti='):
            ellissi = [tuple(float(t) for t in q.split(',')) for q in a.split('=', 1)[1].split(';') if q]
        if a.startswith('soggetto='):
            pts = [tuple(float(t) for t in q.split(',')) for q in a.split('=', 1)[1].split(';') if q]
            soggetto_pts = pts
        elif a.startswith('sfondo='):
            SFONDO = float(a.split('=')[1])
        elif a.startswith('trama='):
            TRAMA = float(a.split('=')[1])
    if soggetto_pts:
        imposta_soggetto(rgb, soggetto_pts, offset, fuori)
    if ellissi:
        from PIL import ImageDraw
        H, W = rgb.shape[:2]
        im = Image.new('L', (W, H), 0)
        d = ImageDraw.Draw(im)
        for cx, cy, rx, ry in ellissi:
            cx, cy = cx - offset[0], cy - offset[1]
            d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
        VOLTI = (np.asarray(im) > 0) & persone(rgb)


def tono_volto(L, mask):
    """Luminosita' del volto stirata sul suo intervallo vero (5-95 percentile): la pelle e'
    tutta a meta' strada fra chiaro e scuro, e solo cosi' i lineamenti escono dal grigio."""
    v = blur(L, 0.9)
    lo, hi = np.percentile(v[mask], [4, 96])
    return np.clip((v - lo) / (hi - lo + 1e-6), 0, 1) ** 1.15


def tono_uniforme(L, Tb, volti):
    """Un solo tono per tutta la figura: quello del corpo, che sui volti sfuma (non di colpo)
    in quello stirato sul volto. Niente bordo, niente 'lente': cambia solo il tono, non la
    trama."""
    w = blur(volti.astype(float), 10.0)
    v = blur(L, 0.9)
    lo, hi = np.percentile(v[volti], [4, 96])
    Tf = np.clip((v - lo) / (hi - lo + 1e-6), 0, 1) ** 1.15
    return (1 - w) * Tb + w * Tf


def persone(rgb):
    if SOGGETTO is not None:
        return SOGGETTO
    L = np.asarray(Image.fromarray(rgb).convert('L').filter(ImageFilter.GaussianBlur(1.6))).astype(float)
    m = L < SOGLIA_PERSONE
    # via i pezzi piccoli, chiudi i buchi
    tenute = np.zeros_like(m)
    resto = m.copy()
    while resto.any():
        ys, xs = np.nonzero(resto)
        c = componente(resto, (int(xs[0]), int(ys[0])))
        if c.sum() >= 2500:
            tenute |= c
        resto &= ~c
    return S.riempi_buchi(tenute)


def componente(m, seme):
    c = np.zeros_like(m)
    c[seme[1], seme[0]] = True
    while True:
        n = c.copy()
        n[1:, :] |= c[:-1, :]
        n[:-1, :] |= c[1:, :]
        n[:, 1:] |= c[:, :-1]
        n[:, :-1] |= c[:, 1:]
        n &= m
        if n.sum() == c.sum():
            return c
        c = n


SOGLIA_PERSONE = 92


if __name__ == '__main__':
    foto, uscita = sys.argv[1], sys.argv[2]
    alt_mm = float(sys.argv[3]) if len(sys.argv) > 3 else 230.0
    img = Image.open(foto).convert('RGB')
    OFF = (0, 0)
    for a in sys.argv[4:]:
        if a.startswith('ritaglio='):
            su, giu, sx, dx = (int(t) for t in a.split('=')[1].split(','))
            img = img.crop((sx, su, img.width - dx, img.height - giu))
            OFF = (sx, su)
    rgb = np.asarray(img)
    leggi_soggetto(sys.argv[4:], rgb, OFF)
    R, G, B = (rgb[..., i].astype(float) for i in range(3))
    L = np.asarray(img.convert('L')).astype(float)
    H, W = L.shape
    k = alt_mm / H
    px = lambda mm: max(2, int(round(mm / k)))
    yy, xx = np.mgrid[0:H, 0:W]

    M = persone(rgb)
    Ml = locale(blur(L, 1.2) / 255, M)
    if SOGGETTO is not None:
        # figure chiare (camicia, abito): il solo contrasto locale ne amplifica la trama del tessuto.
        # Si mescola la luminosita' vera: dove e' chiaro il tratteggio si calma.
        Ml = np.clip(0.4 * Ml + 0.6 * np.clip((blur(L, 1.5) / 255 - 0.12) / 0.78, 0, 1), 0, 1)
    ok = np.ones(L.shape, dtype=bool)
    volti_det = []
    if VOLTI is not None:
        # trama uniforme su tutta la figura; cambia solo il tono, che sui volti si fa piu' fine
        Ml = tono_uniforme(L, Ml, VOLTI)
        f = TRAMA / 0.62          # 1 = dettagliato; piu' alto: trama piu' rada, meno lineamenti minuti
        nero1 = viste.tratteggio(Ml, M, px(TRAMA), 0.50, 45)
        nero2 = viste.tratteggio(Ml, M, px(TRAMA), 0.30, 135)
        nero2 += viste.tratteggio(Ml, M, px(TRAMA), 0.14, 0) if f < 1.6 else []
        Dkf = np.where(M, blur(Ml, 0.8 * f) - blur(Ml, 3.5 * f), np.nan)
        volti_det = [S.dirada(p, 0.35 * f) for p in S.contorni(Dkf, -0.12 * min(f, 1.6)) if S.lunghezza(p) > 12 * f * f]
    else:
        nero1 = viste.tratteggio(Ml, M, px(0.85), 0.55, 45)
        nero2 = viste.tratteggio(Ml, M, px(0.85), 0.32, 135)
    contorni = [S.dirada(p, 0.7) for p in S.contorni(M.astype(float), 0.5, salta_nan=False)
                if S.lunghezza(p) > 30]
    # dettagli interni: valli scure e sottili dentro le persone (bocca, mani, pieghe)
    Dk = blur(Ml, 1.0) - blur(Ml, 5.0)
    Dk = np.where(M, Dk, np.nan)
    dettagli = [] if VOLTI is not None else [S.dirada(p, 0.7) for p in S.contorni(Dk, -0.14) if S.lunghezza(p) > 40]

    # paesaggio, in grigio
    cielo_nuvole = np.minimum(np.minimum(R, G), B)
    nuvole = [S.dirada(p, 1.0) for p in S.contorni(blur(cielo_nuvole, 2.5), 170.0, salta_nan=False)
              if S.lunghezza(p) > 60]
    colline = (G - B > -14) & (yy < 0.43 * H) & ~M
    colline = S.riempi_buchi(colline)
    cont_col = [S.dirada(p, 0.9) for p in S.contorni(blur(colline.astype(float), 2.0), 0.5, salta_nan=False)
                if S.lunghezza(p) > 80]
    inter = viste.tratteggio(blur(L, 2) / 255, colline, px(1.5), 0.62, 0)
    riva = 0.66 * H - (xx / W) * 0.12 * H           # la battigia, in pendenza
    mare = (yy > 0.36 * H) & (yy < riva) & ~colline & ~M
    onde = viste.tratteggio(blur(L, 3) / 255, mare, px(1.6), 0.70, 0)

    grigi = nuvole + cont_col + inter + onde
    if SOGGETTO is not None:
        # niente paesaggio inventato: lo sfondo e' un tratteggio rado, piu' fitto dove e' piu' scuro
        passo_s = max(2.0, 1.4 / max(SFONDO, 0.1))
        grigi = viste.tratteggio(blur(L, 3) / 255, ~M, px(passo_s), 0.72, 0)

    def g(col, sw, linee):
        return ('<g fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round" '
                'stroke-linejoin="round">\n%s\n</g>' % (col, sw, poly(linee, k)))
    open(uscita, 'w').write('\n'.join([
        '<svg xmlns="http://www.w3.org/2000/svg" width="%.2fmm" height="%.2fmm" viewBox="0 0 %.2f %.2f">'
        % (W * k, H * k, W * k, H * k),
        g(GRIGIO, 0.3, grigi), g(NERO, 0.3, nero1 + nero2), g(NERO, 0.4, contorni + dettagli + volti_det),
        '</svg>', '']))
    print('%d x %d px -> %.0f x %.0f mm; grigio %d, nero %d, contorni+dettagli %d' % (
        W, H, W * k, H * k, len(grigi), len(nero1) + len(nero2), len(contorni) + len(dettagli)))
