# -*- coding: utf-8 -*-
"""I CONTROLLI SULLA STAFFA Y.
Uso: python3 controlliY.py <v2.step> <assieme.step>

Quello che si prova davvero:
  1. il pezzo non tocca niente della macchina;
  2. la PRIMA MAGLIA VERA ci sta e gira, da una battuta all'altra: e' il
     controllo che il materiale aggiunto non abbia invaso la catena;
  3. le due viti arrivano in fondo alle sedi e il canale e' aperto;
  4. il pezzo si infila (3 mm di lato) senza toccare niente;
  5. i conti che si leggono nel leggimi.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import cadquery as cq
import misura, verifica, inter, staffaY, tremf

S = '/tmp/claude-0/s/448124370697/scratchpad/'
G = 0.31
PASSO, PERNO_Y = 22.2, -94.98
PERNO_Z = staffaY.Z_PIASTRA + 11.5


def M(w, q=0.15):
    sh = w.val().wrapped if hasattr(w, 'val') else getattr(w, 'wrapped', w)
    return verifica.mesh_di(sh, q)


def maglia(k):
    """La maglia k della catena, dal 3MF, posata come misurato."""
    V, T = tremf.leggi(S + 'tremf/3D/Objects/object_14.model')
    W = V * np.array([1.0, 1.0, -1.0])
    W = W - W.min(0) + np.array([staffaY.X0, -104.54 + k * PASSO, staffaY.Z_PIASTRA])
    return W, T


def ruota(V, th):
    t = math.radians(th); c, s = math.cos(t), math.sin(t)
    W = np.asarray(V, float).copy()
    y = W[:, 1] - (PERNO_Y + PASSO); z = W[:, 2] - PERNO_Z
    W[:, 1] = (PERNO_Y + PASSO) + c * y - s * z
    W[:, 2] = PERNO_Z + s * y + c * z
    return W


def main(p_v2, p_ass):
    corpo = staffaY.costruisci(p_v2, scrivi=False)
    P = M(corpo)
    pb = corpo.val().BoundingBox()
    print('pezzo: %d solidi, %d triangoli, %.1f x %.1f x %.1f mm'
          % (len(corpo.val().Solids()), len(P[1]), pb.xlen, pb.ylen, pb.zlen))

    print('\n=== 1. la macchina attorno ===')
    st = misura.carica(p_ass)
    guai = 0
    for n, sh in misura.foglie(st):
        xa, ya, za, xb, yb, zb = misura.ing(sh)
        if xb < pb.xmin-3 or xa > pb.xmax+3: continue
        if yb < pb.ymin-3 or ya > pb.ymax+3: continue
        if zb < pb.zmin-3 or za > pb.zmax+3: continue
        VF = verifica.mesh_di(sh, 0.3)
        v, dove = inter.comune(P, VF, G)
        if v >= 0.3: guai += 1
        print('   %-24s %-10s %8.2f mm3' % (n[:24], 'OK' if v < 0.3 else 'CONFLITTO', v),
              flush=True)
    print('   --> in conflitto: %d' % guai)

    print('\n=== 2. la prima maglia vera, da una battuta all\'altra ===')
    Vm, Tm = maglia(1)
    for th in (-40, -37, -34, -30, -20, -12, -6, 0, 3, 6, 9):
        v, _ = inter.comune(P, (ruota(Vm, th), Tm), 0.33)
        print('   a %+4d gradi: %-8s (%.2f mm3)'
              % (th, 'libera' if v < 0.6 else 'TOCCA', v), flush=True)

    print('\n=== 3. le viti e il canale ===')
    for xv in staffaY.VITI_X:
        for dx, eti in ((0.0, 'sede'), (3.0, 'canale')):
            cil = cq.Solid.makeCylinder(1.5, 16.0,
                    cq.Vector(xv + dx, staffaY.VITE_Y, staffaY.Z_PIASTRA),
                    cq.Vector(0, 0, 1))
            v, _ = inter.comune(P, M(cil, 0.3), G)
            print('   X %5.1f %-7s: %s (%.2f mm3)'
                  % (xv + dx, eti, 'passa' if v < 0.3 else 'NO', v), flush=True)

    print('\n=== 4. nella posizione di montaggio (3 mm di lato) ===')
    Pm = M(corpo.translate((-3.0, 0, 0)))
    guai = 0
    for n, sh in misura.foglie(st):
        xa, ya, za, xb, yb, zb = misura.ing(sh)
        if xb < pb.xmin-6 or xa > pb.xmax: continue
        if yb < pb.ymin-3 or ya > pb.ymax+3: continue
        if zb < pb.zmin-3 or za > pb.zmax+3: continue
        v, _ = inter.comune(Pm, verifica.mesh_di(sh, 0.3), G)
        if v >= 0.3:
            guai += 1; print('   %-24s CONFLITTO %.2f mm3' % (n[:24], v))
    print('   --> in conflitto: %d' % guai)

    print('\n=== 5. i conti ===')
    print('   fondo del pezzo Z %.2f = faccia alta della piastra' % staffaY.Z_PIASTRA)
    print('   sotto il pezzo, fino al binario: %.2f mm'
          % (staffaY.Z_PIASTRA - staffaY.Z_RAIL))
    print('   il fondo nuovo arriva a Y %.1f, il setto a Y %.1f'
          % (staffaY.Y_PAV, staffaY.Y_SETTO))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
