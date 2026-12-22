# -*- coding: utf-8 -*-
"""Elenca i pezzi di un assieme STEP, col loro ingombro.
Uso:  python3 guarda.py <file.step> [filtro-nome]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import misura

st = misura.carica(sys.argv[1])
filtro = sys.argv[2].lower() if len(sys.argv) > 2 else None
righe = []
for n, sh in misura.foglie(st):
    if filtro and filtro not in n.lower():
        continue
    xa, ya, za, xb, yb, zb = misura.ing(sh)
    righe.append((za, n, xa, xb, ya, yb, za, zb))
righe.sort()
print('%-34s %18s %20s %18s' % ('nome', 'X', 'Y', 'Z'))
for za, n, xa, xb, ya, yb, za2, zb in righe:
    print('%-34s %8.2f..%8.2f %9.2f..%9.2f %8.2f..%8.2f'
          % (n[:34], xa, xb, ya, yb, za2, zb))
print('\n%d pezzi' % len(righe))
