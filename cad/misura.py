# -*- coding: utf-8 -*-
"""Leggere un assieme STEP e girarne l'albero.

IL DOCUMENTO VA TENUTO VIVO. Lasciandolo andare, le etichette che descrivono
l'assieme muoiono con lui e l'albero risulta VUOTO, senza un errore e senza
un'eccezione: si vede solo una lista di zero pezzi e si perde mezz'ora a
cercare il difetto altrove. Ci sono cascato una volta, il 28 novembre.
"""
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_LabelSequence, TDF_Label
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib

_VIVI = []          # vedi sopra: i documenti non si lasciano morire


def carica(path):
    doc = TDocStd_Document(TCollection_ExtendedString("d"))
    r = STEPCAFControl_Reader()
    r.SetNameMode(True)
    r.ReadFile(path)
    r.Transfer(doc)
    _VIVI.append((doc, r))
    return XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())


def nome(lab):
    a = TDataStd_Name()
    if lab.FindAttribute(TDataStd_Name.GetID_s(), a):
        return a.Get().ToExtString()
    return '?'


def foglie(st):
    """Tutti i pezzi dell'assieme, gia' portati al loro posto: [(nome, shape)].

    Si usa `Moved` e non BRepBuilderAPI_Transform: con quest'ultimo le forme
    prese dal PROTOTIPO tornavano all'origine senza dire niente, e l'assieme
    risultava tutto ammucchiato nell'angolo.
    """
    out = []

    def giro(lab, loc):
        tot = loc.Multiplied(st.GetLocation_s(lab))
        rif = TDF_Label()
        bersaglio = rif if st.GetReferredShape_s(lab, rif) else lab
        if st.IsAssembly_s(bersaglio):
            figli = TDF_LabelSequence()
            st.GetComponents_s(bersaglio, figli)
            for i in range(1, figli.Length() + 1):
                giro(figli.Value(i), tot)
            return
        sh = st.GetShape_s(bersaglio)
        if sh is None or sh.IsNull():
            return
        out.append((nome(lab), sh.Moved(tot)))

    free = TDF_LabelSequence()
    st.GetFreeShapes(free)
    for i in range(1, free.Length() + 1):
        giro(free.Value(i), TopLoc_Location())
    return out


def ing(sh):
    """L'ingombro: (xmin, ymin, zmin, xmax, ymax, zmax)."""
    b = Bnd_Box()
    BRepBndLib.Add_s(sh, b, True)
    return b.Get()
