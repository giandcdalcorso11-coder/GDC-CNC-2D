# -*- coding: utf-8 -*-
"""STAFFA FRA IL CARRELLO Y E LA CATENA PORTACAVI — CNC 2D.  v3

v3 NASCE DA QUATTRO RILIEVI DELL'UTENTE SULLA v2, e tutti e quattro
aggiungono materiale dove il pezzo si piega.

PRIMA PERO' UNA CORREZIONE MIA. Sulla v2 avevo scritto che «il fondo della
maglia e' un piano pieno da 37 mm, quindi piede e forcella si saldano per
tutta la larghezza». E' FALSO, e misurandolo si vede subito: quel piano
pieno ce l'ha il pezzo di INIZIO catena, non la maglia. La maglia e' fatta
di due guance spesse 2 mm, un tetto e un setto centrale lungo 5,9 mm, e
sotto, in mezzo, e' aperta. Quindi piede e forcella si toccavano davvero
solo sulle due guance -- i due ponticelli che lui aveva cerchiato in rosso.
Aveva ragione lui e il numero era mio.

LE QUATTRO MODIFICHE:

  1. LISCIARE LE PARTI ESTERNE. Sulla faccia esterna di ogni guancia, fra
     Y -91,8 e -87,5 e fra Z 41,4 e 46,6, c'e' una tasca: e' l'incastro con
     cui una maglia vera si accoppia con la precedente. Qui la precedente
     non c'e' -- il pezzo la sostituisce -- quindi e' solo una parete
     sottile. Si riempie.
  2. ALLUNGARE IL SETTO CENTRALE. Nella maglia e' lungo 5,9 mm (Y -87,5 a
     -81,6). Qui corre dal piede fino a dove comincia a passare la catena.
  3. UNA BASE CHE COLLEGHI ANCHE IL CENTRO, SOTTO. E' la modifica che conta
     di piu': da due fiancate il pezzo diventa una scatola.
  4. RINFORZI IN DIAGONALE, sui fianchi e al centro, nel passaggio fra piede
     e forcella -- che e' dove il momento del tiro si concentra.

FIN DOVE SI PUO' ARRIVARE, E PERCHE' NON SI INDOVINA. Tutto quello che si
aggiunge sta nel volume in cui la catena si muove, quindi il limite non e'
il disegno: e' dove la PRIMA MAGLIA arriva ruotando. Misurato sulla maglia
vera, fatta girare da -37 a +6 gradi (le battute della catena): nella fascia
centrale, sotto Z 46, non tocca niente fino a Y -71,4. Ci si ferma a -73,5,
due millimetri prima.

LA MAGLIA VERA VIENE DAL 3MF dei pezzi singoli (`object_14`, 37x40x23) e la
sua posa non e' stata indovinata: si sono provate le otto orientazioni e gli
scorrimenti in Y, e si e' tenuta quella in cui la forcella del v2 sta DENTRO
alla maglia intera. Viene capovolta in Z (e' salvata nella posa di stampa) e
con il perno a Y -94,98: il mio vecchio valore era -95,00.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import cadquery as cq
import misura, solidi

# ----------------------------------------------------------- la macchina
Z_PIASTRA = 36.93      # faccia alta della piastra del carrello: il fondo del pezzo
Z_RAIL    = 31.20
Y_BORDO   = -95.77     # bordo di dietro del carrello
VITI_X    = (152.5, 167.5)
VITE_Y    = -105.87

# ----------------------------------------------------------- il pezzo v2
X0, X1    = 141.50, 178.50       # larghezza della catena
Y_PIEDE0  = -111.50
Y_FORC    = -92.80               # fine del piede, inizio della forcella
Z_PIEDE1  =  46.63               # faccia alta del piede
Z_CIMA    =  59.75               # cima della catena

# ----------------------------------------------------------- quel che si aggiunge
# FIN DOVE ARRIVA IL MATERIALE NUOVO, e sono DUE limiti e non uno: il fondo
# e il setto li ferma la maglia in due momenti opposti del suo giro.
#   - scendendo a -37 gradi la maglia tuffa il muso: tocca il FONDO a -73,5
#     (52 mm3) e a -76 (4,9), ed e' libera da -78 in giu';
#   - salendo a +3 e +6 la sua schiena tocca il SETTO a -73,5 (1,9 e 5,5),
#     ed e' libera da -76.
# Misurati sulla maglia vera del 3MF, non stimati. Si tiene un millimetro di
# margine su tutti e due.
Y_PAV     = -79.00               # il fondo si ferma qui
Y_SETTO   = -77.00               # il setto, un po' piu' in la'
PAV_X     = (144.00, 176.00)     # il fondo nuovo, sovrapposto alle guance
PAV_Z1    =  40.93               # 4 mm di spessore
SETTO_X   = (158.50, 161.50)
GUANCIA   = 2.50                 # fascia esterna in cui si riempie la tasca
RAMPA_Y   = -85.00               # dove la rampa centrale arriva al fondo
DIAG_Y    = -85.30               # dove ricomincia la guancia, piu' in alto
DIAG_Z    =  54.10               # cima del rinforzo diagonale sui fianchi


def scatola(x0, x1, y0, y1, z0, z1):
    return cq.Workplane(obj=cq.Solid.makeBox(x1-x0, y1-y0, z1-z0,
                                             cq.Vector(x0, y0, z0)))


def profilo(punti, x0, x1):
    """Un prisma da un profilo nel piano Y-Z, esteso da x0 a x1."""
    return (cq.Workplane('YZ', origin=(x0, 0, 0))
            .polyline(punti).close().extrude(x1 - x0))


def v2(path):
    """Il pezzo v2 come solido cadQuery.

    `cq.Workplane(obj=...)` vuole una forma CADQUERY, non un TopoDS grezzo:
    dandogli quello crudo l'unione successiva usciva col solo materiale
    AGGIUNTO -- un pezzo da 19 mm invece che da 47 -- senza nessun errore.
    `cq.Shape.cast` e' la traduzione che mancava."""
    st = misura.carica(path)
    sh = [s for n, s in misura.foglie(st)][0]
    w = cq.Workplane(obj=cq.Shape.cast(sh))
    if not w.val().Solids():
        raise ValueError('il v2 non si e\' caricato come solido')
    return w


def costruisci(path_v2, scrivi=True, nome='staffa-catena-carrelloY-v3'):
    corpo = v2(path_v2)
    partenza = solidi.volume(corpo)

    # 3. LA BASE AL CENTRO, SOTTO
    corpo = corpo.union(scatola(PAV_X[0], PAV_X[1], Y_FORC, Y_PAV,
                                Z_PIASTRA, PAV_Z1))

    # 2. IL SETTO CENTRALE, per tutta la lunghezza
    corpo = corpo.union(scatola(SETTO_X[0], SETTO_X[1], Y_FORC, Y_SETTO,
                                PAV_Z1, Z_CIMA))

    # 1 + 4. LE FACCE ESTERNE: tasca riempita e diagonale sopra
    for xa, xb in ((X0, X0 + GUANCIA), (X1 - GUANCIA, X1)):
        corpo = corpo.union(profilo(
            [(Y_FORC, PAV_Z1 - 0.5), (DIAG_Y, PAV_Z1 - 0.5),
             (DIAG_Y, DIAG_Z), (Y_FORC, Z_PIEDE1)], xa, xb))

    # 4. LA RAMPA AL CENTRO: dalla faccia alta del piede giu' sul fondo nuovo
    corpo = corpo.union(profilo(
        [(Y_FORC, PAV_Z1), (RAMPA_Y, PAV_Z1), (Y_FORC, Z_PIEDE1)],
        PAV_X[0] + 2.0, PAV_X[1] - 2.0))

    cresciuto = solidi.volume(corpo)
    print('   v2 %.0f mm3  ->  v3 %.0f mm3   (+%.0f, +%.0f%%)'
          % (partenza, cresciuto, cresciuto - partenza,
             100 * (cresciuto - partenza) / partenza))
    if scrivi:
        cq.exporters.export(corpo, nome + '.step')
        cq.exporters.export(corpo, nome + '.stl',
                            tolerance=0.01, angularTolerance=0.1)
    return corpo


if __name__ == '__main__':
    S = '/tmp/claude-0/s/448124370697/scratchpad/'
    c = costruisci(sys.argv[1], nome=S + 'staffa-catena-carrelloY-v3')
    b = c.val().BoundingBox()
    v = solidi.volume(c)
    print('PEZZO  X %.2f..%.2f  Y %.2f..%.2f  Z %.2f..%.2f'
          % (b.xmin, b.xmax, b.ymin, b.ymax, b.zmin, b.zmax))
    print('       %.1f x %.1f x %.1f mm   %.0f mm3  (~%.1f g in PETG)'
          % (b.xlen, b.ylen, b.zlen, v, v * 1.27 / 1000))
    print('solidi: %d' % len(c.val().Solids()))
