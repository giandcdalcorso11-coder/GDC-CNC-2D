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
from OCP.TopAbs import TopAbs_COMPOUND
from OCP.TopoDS import TopoDS_Iterator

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

    SI SCENDE ANCHE NEI COMPOUND, e non basta fermarsi a `IsAssembly_s`.
    Il file `tot_macchina_agg.step` del 22 dicembre tiene mezza macchina
    dentro a due rami che XCAF NON dichiara assiemi: fermandosi li' l'elenco
    usciva con tredici pezzi, due dei quali larghi quanto tutta la macchina,
    e gli altri quaranta non si vedevano. Un compound e' una scatola di
    forme: si apre e si guarda dentro, prendendo il nome dal ramo.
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
        sh = sh.Moved(tot)
        n = nome(lab)
        if sh.ShapeType() == TopAbs_COMPOUND:
            k = 0
            it = TopoDS_Iterator(sh)
            while it.More():
                k += 1
                out.append(('%s#%d' % (n, k) if n != '?' else 'pezzo#%d' % k,
                            it.Value()))
                it.Next()
            if k:
                return
        out.append((n, sh))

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
