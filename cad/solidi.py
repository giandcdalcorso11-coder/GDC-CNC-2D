# -*- coding: utf-8 -*-
"""Da una mesh (punti + triangoli) a un solido OCC vero.

Serve perche' le maglie della catena nel CAD sono mesh importate: per
intersecarle con un pezzo disegnato, o per tenerne un pezzo, devono prima
diventare solidi.

SI CUCE, non si costruisce un guscio a mano. `BRepBuilderAPI_Sewing` con
tolleranza 1e-4 rimette insieme i triangoli in un guscio chiuso; da li'
`MakeSolid`. Se il volume viene NEGATIVO il guscio e' rovesciato -- capita, e
non da' nessun errore -- e si inverte: un solido rovesciato si comporta come
il complemento dell'universo, e ogni intersezione successiva dice bugie.
"""
import cadquery as cq
from OCP.BRepBuilderAPI import (BRepBuilderAPI_MakePolygon,
                                BRepBuilderAPI_MakeFace,
                                BRepBuilderAPI_Sewing,
                                BRepBuilderAPI_MakeSolid)
from OCP.TopoDS import TopoDS, TopoDS_Shell
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SHELL
from OCP.gp import gp_Pnt
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp


def da_punti(P, T, tol=1e-4):
    cuci = BRepBuilderAPI_Sewing(tol)
    for (a, b, c) in T:
        pa, pb, pc = P[a], P[b], P[c]
        poly = BRepBuilderAPI_MakePolygon(gp_Pnt(*pa), gp_Pnt(*pb), gp_Pnt(*pc), True)
        if not poly.IsDone():
            continue
        f = BRepBuilderAPI_MakeFace(poly.Wire())
        if f.IsDone():
            cuci.Add(f.Face())
    cuci.Perform()
    cucito = cuci.SewedShape()

    ex = TopExp_Explorer(cucito, TopAbs_SHELL)
    if not ex.More():
        raise ValueError('la cucitura non ha prodotto nessun guscio')
    shell = TopoDS.Shell_s(ex.Current())
    ms = BRepBuilderAPI_MakeSolid(shell)
    sol = ms.Solid()

    g = GProp_GProps()
    BRepGProp.VolumeProperties_s(sol, g)
    if g.Mass() < 0:                      # guscio rovesciato: vedi sopra
        sol = TopoDS.Solid_s(sol.Reversed())
    return sol


def volume(w):
    g = GProp_GProps()
    BRepGProp.VolumeProperties_s(w.val().wrapped if hasattr(w, 'val') else w, g)
    return abs(g.Mass())
