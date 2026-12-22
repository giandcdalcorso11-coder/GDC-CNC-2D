# -*- coding: utf-8 -*-
"""Tassellare una forma e averne la mesh in numpy."""
import numpy as np
import maglia
from OCP.BRepMesh import BRepMesh_IncrementalMesh


def mesh_di(shape, qualita=0.25):
    """(V, F) di una forma OCC. `shape` e' un TopoDS_Shape: chi ha in mano un
    oggetto cadQuery passi `.val().wrapped` o `.wrapped`."""
    sh = getattr(shape, 'wrapped', shape)
    BRepMesh_IncrementalMesh(sh, qualita, False, 0.5, True)
    P, T = maglia.punti(sh)
    return np.asarray(P, float), np.asarray(T, int)
