# -*- coding: utf-8 -*-
"""I pezzi di un assieme STEP dentro a una finestra.
Uso: python3 zona.py <file.step> x0 x1 y0 y1 z0 z1"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import misura
st = misura.carica(sys.argv[1])
x0,x1,y0,y1,z0,z1 = [float(v) for v in sys.argv[2:8]]
righe = []
for n, sh in misura.foglie(st):
    xa,ya,za,xb,yb,zb = misura.ing(sh)
    if xb < x0 or xa > x1 or yb < y0 or ya > y1 or zb < z0 or za > z1:
        continue
    righe.append((ya, n, xa,xb, ya,yb, za,zb))
righe.sort()
print('%-26s %18s %20s %18s   %s' % ('nome','X','Y','Z','misure'))
for _, n, xa,xb, ya,yb, za,zb in righe:
    print('%-26s %8.2f..%8.2f %9.2f..%9.2f %8.2f..%8.2f   %5.1f x %5.1f x %5.1f'
          % (n[:26], xa,xb, ya,yb, za,zb, xb-xa, yb-ya, zb-za))
print('\n%d pezzi nella finestra' % len(righe))
