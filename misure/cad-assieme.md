# L'assieme CAD letto numero per numero

Ricavato dal STEP `Assembly_1_tot_con_modulo_tratto_pen` esportato da Onshape il
**2026-10-22**, il primo che contiene il modulo penna montato. Serve a tre cose:
fissare il sistema di riferimento, dire dove sta la punta, e dire quanta aria
c'è sotto la testina.

I numeri sono letti dai vertici del STEP con le trasformazioni dell'assieme
applicate, non misurati a schermo.

---

## Il sistema di riferimento

**La faccia superiore della tavola è Z = 0.** Tutte le quote verticali di questo
documento sono sopra quella faccia.

| Pezzo | X | Y | Z |
|---|---|---|---|
| `base legno v2` | −493,74 … 206,26 (**700**) | −250,67 … 349,33 (**600**) | −20 … **0** |
| `foglio A4` (riferimento) | −239,62 … 57,38 (297) | −221,74 … −11,74 (210) | 0 … 1 |

Il controllo che dice che la lettura è giusta: il punto più basso del carrello X
esce **Z 46,68**, lo stesso numero registrato il 2026-10-06 e confermato col
metro il 2026-10-15.

---

## Attenzione ai nomi: nel CAD sono scambiati

I nomi dei pezzi sono quelli vecchi e non seguono la convenzione del progetto
(**X** = carrello sulla trave, **Y** = portale sulle rotaie di base):

| Nome nel CAD | Cos'è davvero |
|---|---|
| `blocco  sx asse Y` | il blocco di homing **dell'asse X**, sulla trave |
| `blocco front X` | il blocco di homing **dell'asse Y**, sulla rotaia destra |
| `cremagliera Y` | la cremagliera **dell'asse X**, sotto la trave |
| `cremagliera X dx` | la cremagliera **dell'asse Y**, sulla rotaia |
| `Spur gear (25 teeth)` | il pignone **del pen-lift**, non di un asse |
| `staffa` | la staffa **LL**, la trave del portale |

Le posizioni invece sono giuste: è su quelle che sono presi i numeri qui sotto.

---

## Dove sta la punta della penna

La penna non è modellata — è quella che si infila nei morsetti. La sua **sede**
però sì, ed è una **sede a V** ricavata su `modulo tratto-pen pz2`, con una
seconda V sul morsetto mobile (`attacco 1` e `attacco 2`) che la chiude.

La V di `pz2`: bocca larga 10,00 mm a X −195,18, apice a X −192,18 (profondità
3,00), bisettrice su **Y −215,78**. Un cerchio Ø10 tangente alle due facce ha il
centro a `r / sin θ` dall'apice, con θ = atan(5/3) = 59,04°, cioè 5,831 mm — e i
punti di tangenza cadono **esattamente sulla bocca della V**. La sede è disegnata
per Ø10, che è il diametro del Tratto Pen.

> **Asse della penna: X −198,01 · Y −215,78** (posa del CAD)

La controprova: la V del morsetto ha bocca 10,00 e profondità 3,68, θ = 53,65°,
e anche lì la tangenza cade sulla bocca — un'altra sede per Ø10. Nella posa del
CAD il morsetto è **aperto di 3,46 mm**; stringendolo, la sua V arriva proprio
sull'asse che dà la V di `pz2`.

### Lo sbalzo, che è il numero che conta per l'imbardata

| Da | A | In Y |
|---|---|---|
| mezzeria del carrello X (Y −145,31) | punta | **−70,47 mm** |
| faccia vicina della trave (Y −164,84) | punta | **−50,94 mm** |

In X la punta è a **+7,67 mm** dalla mezzeria del carrello, cioè praticamente
centrata — è la direzione buona. Tutto lo sbalzo è in Y, che è l'asse motorizzato
su un lato solo: l'errore di posizione è l'imbardata del portale moltiplicata per
questo braccio. È la misura che fa la **prova 2** del disegno di collaudo
(diagonali del quadrato).

---

## Quanta aria c'è sotto la testina

| Punto più basso di… | Z |
|---|---|
| `modulo tratto-pen pz2` (stadio flottante) | **26,68** |
| `coprivite 2` | 27,44 |
| `vite2` | 30,91 |
| `attacco 2` (morsetto inferiore) | 31,68 |
| `servomotore` | 41,68 |
| `Spur gear (25 teeth)` (pignone pen-lift) | 43,35 |
| `carrello` X | 46,68 |

Nella posa del CAD la parte più bassa della testina passa a **26,68 mm** sopra la
tavola. Portando lo stadio flottante a fondo corsa in discesa (10,00 mm dalla
posizione modellata, nota del 2026-10-16) si scende a **16,68 mm**.

**Conseguenza per il fissaggio del foglio.** Il vincolo non è più la testina: è
**l'alzata della penna, 2,945 mm**, perché è quello che passa sopra il foglio fra
un tratto e l'altro. Qualunque cosa appoggiata sul foglio più alta di ~2,9 mm
viene presa dalla punta molto prima che dal carrello. Il nastro di carta (0,1 mm)
resta la scelta giusta; una molletta o una calamita no, ma per questo motivo e
non per i 2,5 mm che si erano calcolati quando era prevista la piattaforma.

---

## L'area di disegno sulla tavola

La posa del CAD non è l'home: i carrelli sono fermi a **8,19 mm** dal blocco X e
a **2,13 mm** dal blocco Y. Sottraendoli, e aggiungendo le corse misurate sulla
macchina (**253,232 su X e 238,064 su Y** dall'home, rimisurate il 2026-10-22):

| | punta al punto ai blocchi | fino a |
|---|---|---|
| X | −206,20 | 47,03 |
| Y | −217,91 | 20,15 |

**Margini sul bordo della tavola:** 287 mm a sinistra, 159 a destra, **32,8
davanti**, 329 dietro. Tutta la zona di disegno è sulla tavola, e il lato stretto
è quello davanti — che è esattamente il motivo per cui la cremagliera dell'asse X
è stata spostata.

Questi due numeri dipendono da quali facce toccano i blocchi, dedotte dalla
geometria e non misurate: **vanno presi a ±2 mm** finché non si disegna davvero.
Le corse, invece, sono misurate e certe.

### L'A4 non ci sta, e non è una novità

L'area percorribile è **251,23 × 236,06 mm**. L'A4 chiede 297 in un verso, quindi
non entra in nessun orientamento. Il `foglio A4` nel CAD è un riferimento, non un
formato stampabile: sborda di 33 mm a sinistra, 10 a destra e 3,8 davanti.

| Formato | Entra? |
|---|---|
| A5 210 × 148 | sì, largamente |
| B5 250 × 176 | sì, ma per **1,2 mm** su X: da trattare come non garantito |
| quadrato 236 × 236 | sì, al limite |
| A4 297 × 210 | **no** |

---

## Posizioni da cui ripartire al prossimo CAD

Da confrontare quando arriverà la prossima versione, per vedere cosa si è mosso:

| Pezzo | X | Y | Z |
|---|---|---|---|
| `cremagliera Y` (= asse X) | −226,26 … 71,10 | −127,99 … −99,54 | 81,56 … 126,18 |
| `cremagliera X dx` (= asse Y) | 78,28 … 116,94 | −157,69 … 125,34 | 0 … 68,38 |
| `blocco  sx asse Y` (= blocco X) | −273,70 … −248,90 | −164,84 … −116,84 | 127,68 … 149,68 |
| `blocco front X` (= blocco Y) | 122,50 … 197,20 | −231,00 … −182,00 | 8,00 … 53,20 |
| `staffa` (trave LL) | −353,70 … 196,30 | −164,84 … −97,74 | 104,18 … 127,68 |
| `modulo tratto-pen pz1` | −235,98 … −156,88 | −201,11 … −159,81 | 31,68 … 107,48 |
| `modulo tratto-pen pz2` | −224,08 … −185,48 | −222,88 … −186,38 | 26,68 … 81,68 |

---

## La catena portacavi: cinematica del giunto, misurata — 2026-11-29

Le maglie della catena, nel CAD, sono **mesh importate**: non esistono quote
nominali da nessuna parte, vanno misurate sulla geometria. Questi numeri sono
stati ricavati muovendo una maglia contro una sua copia e cercando il primo
grado (o il primo decimo di millimetro) in cui le due si compenetrano.

| Grandezza | Valore | Come |
|---|---|---|
| ingombro di una maglia | 40 × 37 × 23 | vertici del STEP |
| **passo** | **22,2 mm** | compenetrazione nulla fra 22,0 e 22,5; sotto si schiacciano, sopra 22,8 vanno in battuta. Mezzo millimetro è il lasco del giunto |
| **asse del perno** | X −183,000 Z 166,170, direzione Y | in una fetta Y che taglia la guancia il perno è un disco isolato, e il baricentro di un disco è il suo centro |
| diametro del perno | 5,9 mm | area del disco |
| **battuta in giù** | **−37,0°** | libera fino a lì, poi la compenetrazione cresce di colpo |
| **battuta in su** | **+6,0°** | contatto su tutta la larghezza del canale (Y −151,8 … −120,0) |
| corsa totale | 43° | |
| dove tocca, in giù | X −187,6 Z 154,5 (maglia non ruotata), faccia larga 31 mm | |
| dove tocca, in su | X −190,0 Z 174,5 (maglia non ruotata), faccia larga 32 mm | |

Il verso: **positivo = l'estremo lontano sale**. Dal carrello verso l'ancoraggio
il giunto può solo scendere; verso l'alto va in battuta quasi subito.

### Perché serve saperlo

Il gioco fra la catena e i cuscinetti 608 del carrello (cilindri con l'asse
lungo Y, centro X −178,02 Z 138,68 raggio 11, la coppia che conta a
X −189,02 … −167,02) dipende solo dall'angolo della prima maglia:

| angolo della maglia | gioco dal cuscinetto |
|---|---|
| 0° (orizzontale) | 3,53 mm |
| −11° | 2,07 mm |
| −14° | 1,51 mm |
| −20° | 0,22 mm |
| −22° | tocca |

Da qui l'inclinazione di **26°** della forcella dell'attacco: 26 − 37 = −11, e
a −11° la catena è ancora in aria di 2 mm. Più in basso non può andare perché
il giunto è in battuta.

### Verificato sulla stampa — 2026-11-30: due millimetri non bastavano

Montato il pezzo sulla macchina, la prima maglia **arriva sul cuscinetto**. I
2,07 mm della tabella qui sopra sono un numero nominale: il gioco del perno,
la tolleranza di stampa e il peso della catena appesa se li mangiano. Due
conseguenze da tenere a mente per i prossimi pezzi:

- **sotto i 3 mm, su un accoppiamento stampato, non è un margine.** Qui si è
  risolto alzando di 6 mm la placchetta dell'attacco (v4), che porta il gioco
  a 8,16 mm;
- **la battuta in giù non era una battuta del giunto, era il riempimento.** A
  −11° la maglia non va in battuta sui −37°: si appoggia di striscio sulla
  superficie di riempimento, che è calcolata come inviluppo e quindi la tocca
  tangente. Una battuta tangente non tiene. Nella v4 l'inviluppo è calcolato
  su cinque gradi in meno (−6 invece di −11) e la maglia morde 6 mm³ di
  materiale invece di 1,8.

### Le maglie NON si innestano capovolte — 2026-11-30

Ipotesi venuta dal montaggio, verificata e scartata. Si prende una maglia, le
si mette accanto la successiva e si misura la compenetrazione passo per passo
nelle due ipotesi:

| passo | maglia uguale, traslata | maglia capovolta e traslata |
|---|---|---|
| 21,4 | 20,6 mm³ | 63,3 mm³ |
| 21,8 | **0,0 mm³** | 24,9 mm³ |
| 22,2 | **0,0 mm³** | 15,8 mm³ |
| 22,6 | 1,4 mm³ | 11,8 mm³ |
| 23,0 | 7,2 mm³ | 13,2 mm³ |

Le maglie si susseguono per **pura traslazione**: a passo giusto la
compenetrazione è esattamente zero, nell'altra ipotesi non scende mai sotto i
12 mm³. Quello che si osserva montando — bloccata sopra, libera sotto — non
viene da un verso sbagliato: è la cinematica misurata qui sopra, con la
battuta dura (6°) sopra e i 37° liberi sotto.

### Un avvertimento sul metodo

La prova di compenetrazione si fa a campionamento su griglia, e **il passo
della griglia non deve essere tondo**: con 0,25 o 0,5 i punti cadono esatti
sulle facce che si toccano, dove la regola della parità delle traversate
risponde a caso, e vengono fuori compenetrazioni da 20–175 mm³ che non
esistono. Con 0,17, 0,23, 0,30 o 0,31 lo stesso identico caso dà zero.

---

## Le asole della staffa LL — 2026-11-29

Servono per l'ancoraggio della catena portacavi, ma valgono per qualunque
cosa si voglia avvitare sulla trave.

| | |
|---|---|
| **due file di asole**, assi a | **Y −149,22** e **Y −126,45** |
| **interasse** | **22,77 mm** |
| larghezza dell'asola | **4,60 mm** (una M4 ha tre decimi di gioco per lato: in Y il bullone è di fatto fisso) |
| occhiello tondo | **Ø 8,4**, uno ogni **50 mm** (centri a X 121,5 / 171,5 / …) |
| tratto aperto attorno all'occhiello | 29,4 mm, p.es. da X 156,8 a 186,2 |
| lamiera | **1,48 mm**, faccia superiore **Z 127,68**; sotto l'asola c'è il vuoto, il dado ci sta |
| terza fila, sull'altra ala | asole 4,5 × 9,5 a Y −106,74, passo 25 in X |

Con una M4 × 20 attraverso 3 mm di base stampata più 1,48 di lamiera
restano 15,5 mm per rondella e dado.
