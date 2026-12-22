# Il banco CAD

I moduli con cui si disegnano e si verificano i pezzi stampati della
macchina: l'attacco della catena sul carrello X, la staffa della catena Y, e
quello che verrà.

**Stanno qui e non in una cartella temporanea, e c'è un motivo.** Fino al
21 dicembre 2026 vivevano nello scratchpad della sessione. Il 22 il
contenitore è stato sostituito e sono spariti tutti insieme, con le mesh in
cache e i render: una giornata di banco buttata, e i pezzi già consegnati
salvi solo perché erano stati mandati in chat. Quello che serve a rifare un
pezzo deve stare dove sta il progetto.

## I moduli

| File | Che cosa fa |
|---|---|
| `misura.py` | legge un assieme STEP e ne gira l'albero, pezzo per pezzo |
| `maglia.py` | i triangoli di una forma già tassellata, in coordinate del mondo |
| `verifica.py` | tassella una forma e ne dà la mesh in numpy |
| `inter.py` | «questo punto sta dentro?» e il volume in comune fra due mesh |
| `solidi.py` | da una mesh a un solido OCC vero (cucitura + guscio) |
| `rasterizza.py` | disegna una scena di mesh in un PNG, proiezione ortogonale |

Dipendenze: `cadquery`, `numpy`, `pillow`.

## Le tre cose che è facile sbagliare

**Il documento STEP va tenuto vivo.** Lasciandolo andare, le etichette che
descrivono l'assieme muoiono con lui e l'albero risulta **vuoto**, senza un
errore. `misura._VIVI` esiste per questo.

**Il passo della griglia non deve mai essere tondo.** Con 0,25 o 0,5 i punti
di campionamento cadono *esatti* sulle facce che si toccano, e la regola
della parità delle traversate lì risponde a caso: due falsi allarmi da 20 e
da 175 mm³ su casi che con 0,17 o 0,31 danno zero. Vale per qualunque prova
futura, ed è scritto anche in `misure/cad-assieme.md`.

**Le maglie della catena, nel CAD, sono mesh e non solidi.** Le quote
nominali del giunto non esistono da nessuna parte: si misurano. Da qui la
scelta di verificare tutto per campionamento invece che con booleane.

## Come si prova che un controllo vale

Rompendo il codice di proposito, come per lo slicer: un controllo che non si
accende quando il pezzo è sbagliato non è un controllo, è una decorazione.
