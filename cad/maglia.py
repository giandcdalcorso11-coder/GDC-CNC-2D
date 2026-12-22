# -*- coding: utf-8 -*-
"""I triangoli di una forma gia' tassellata: punti e facce, in coordinate
del mondo.

La tassellatura di una faccia sta nel SUO sistema, e la posizione della
faccia nell'assieme e' nella sua Location: dimenticare di applicarla da' una
mesh giusta nel posto sbagliato, che e' il modo piu' silenzioso di sbagliare.
"""
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location


def punti(shape):
    P, T = [], []
    ex = TopExp_Explorer(shape, TopAbs_FACE)
    while ex.More():
        f = TopoDS.Face_s(ex.Current())
        ex.Next()
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(f, loc)
        if tri is None:
            continue
        tr = loc.Transformation()
        base = len(P)
        for i in range(1, tri.NbNodes() + 1):
            p = tri.Node(i).Transformed(tr)
            P.append((p.X(), p.Y(), p.Z()))
        rovescia = (f.Orientation() == TopAbs_REVERSED)
        for i in range(1, tri.NbTriangles() + 1):
            a, b, c = tri.Triangle(i).Get()
            if rovescia:
                b, c = c, b
            T.append((base + a - 1, base + b - 1, base + c - 1))
    return P, T
