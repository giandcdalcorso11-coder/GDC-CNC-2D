# I cavi, il box del circuito e gli alloggiamenti

Progetto aperto il **2026-10-27**, su richiesta dell'utente: i fili dei motori e
del servo strisciano sul piano, e non deve succedere. Dietro a quella richiesta
ce ne sono altre due — il circuito a vista dentro a un box col coperchio
trasparente, e un alloggiamento a sinistra per fogli, penne e moduli — e
conviene trattarle insieme, perché si contendono lo stesso spazio.

I numeri vengono dal CAD letto il 2026-10-22 (`cad-assieme.md`) e dalle corse
misurate sulla macchina. Quelli che **mancano** sono segnati come tali: non si
disegna un box attorno a una scheda di cui non si conosce l'ingombro.

---

## Lo spazio che c'è davvero

La tavola è **700 × 600**, faccia superiore Z 0. La zona di disegno sta in
X −206,20 … 47,03 e Y −217,91 … 20,15. Da lì in poi:

| Striscia | Larghezza | Che cosa c'è sopra |
|---|---|---|
| **sinistra, X −493,74 … −353,70** | **140,0 mm** | **niente**: la trave finisce a X −353,70, quindi qui l'altezza è libera |
| sinistra, X −353,70 … −206,20 | 147,5 mm | la trave ci passa sopra: **soffitto a Z 104,18** |
| destra, X 47,03 … 206,26 | 159,2 mm | la cremagliera dell'asse Y occupa X 78,28 … 116,94 |
| davanti, Y < −217,91 | 32,8 mm | il lato stretto: non ci si mette niente |
| dietro, Y > 20,15 | 329 mm | libero |

**Il numero che decide il progetto del box è 140,04.** A sinistra ci sono due
strisce, non una: la prima è libera in altezza, la seconda ha un soffitto di
104 mm perché la trave del portale ci spazza sopra a ogni movimento dell'asse Y.
Un box alto 120 mm messo nel posto sbagliato viene preso in pieno dalla trave.

> **Da verificare col metro prima di tagliare qualsiasi cosa.** Le quote del CAD
> sono prese dai vertici del STEP, ma la posizione dei blocchi di homing è
> dedotta dalla geometria e vale ±2 mm (vedi `cad-assieme.md`). I 140 mm di
> striscia libera sono il numero da confermare per primo.

---

## I cavi

### Che cosa deve viaggiare

> **Corretto il 2026-11-26.** La tabella qui sotto diceva che il motore
> dell'asse Y è fisso e che quello dell'asse X sta sul portale. È falso, e il
> CAD lo dimostra da solo: `cremagliera Y` (= asse X) è lunga **297 mm** e fissa
> sotto la trave, `cremagliera X dx` (= asse Y) è lunga **283 mm** e fissa sulla
> rotaia. Una cremagliera fissa lunga quanto la corsa vuol dire **pignone
> mobile**, cioè motore che viaggia. Entrambi i motori si muovono.

| Da | A | Fili | Si muove con |
|---|---|---|---|
| controller | motore asse Y | 4 | il portale (asse Y): il pignone è sul carrello Y |
| controller | motore asse X | 4 | il portale **e** il carrello (assi Y e X) |
| controller | servo del pen-lift | 3 | il portale **e** il carrello (assi Y e X) |

Sulla trave viaggiano **7 fili** (motore X + servo) e arrivano tutti fino al
carrello, non solo i 3 del servo. Sulla rotaia destra ne viaggiano **11**
(motore Y + motore X + servo).

**Conseguenza sulla scelta del 27 ottobre.** La proposta «cavo piatto sulla X»
si reggeva su due premesse, e tutt'e due erano sbagliate: che sul carrello
arrivassero 3 fili sottili, e che il carrello fosse leggero. Il carrello porta
un NEMA17. Un cavo piatto che deve portare la corrente di un passo-passo è
molto meno attraente, e il peso di una catena su una massa già di quell'ordine
non è più l'argomento che era.

### I due percorsi, e perché non sono simmetrici

**Asse X — sopra la trave.** La faccia superiore della trave è a **Z 127,68** e
sopra non c'è niente. Un cavo che corre lì è a 128 mm dalla tavola: più in alto
del foglio, più in alto della penna, più in alto di qualunque cosa si appoggi
sul piano. È il posto giusto, e non per eleganza — è l'unico che toglie il cavo
dal piano invece di spostarlo di qualche centimetro.

**Asse Y — a destra, fuori dalla zona di disegno.** Il portale si muove in Y, e
il suo cavo deve seguirlo. La striscia a destra è larga 159 mm e la cremagliera
ne occupa 39: resta spazio fra X 120 e X 200, che è **fuori dalla zona di
disegno di 73 mm**. Lì un portacavi può stare appoggiato alla tavola senza
toccare mai niente.

A sinistra non si può: quella striscia serve agli alloggiamenti, e il cavo
dell'asse Y dovrebbe comunque arrivare al portale, che è motorizzato a destra.

### Catena portacavi stampata: i numeri

Passo **16 mm**, raggio di curvatura **30 mm** — che vuol dire **30° per
giunto**, un valore normale per una catena stampata; sotto i 20° le maglie
diventano tante e sopra i 40° il perno lavora male.

Il raggio non è scelto a occhio: un cavo a 4 conduttori da Ø4 mm vuole un raggio
di curvatura di almeno 5÷10 volte il proprio diametro, cioè 20÷40 mm. Trenta sta
in mezzo e vale per tutti e due i cavi.

| | Corsa | Lunghezza catena | Maglie | Altezza dell'ansa |
|---|---|---|---|---|
| asse X (carrello sulla trave) | 253,2 mm | **261 mm** | 17 | 84 mm |
| asse Y (portale sulle rotaie) | 238,1 mm | **253 mm** | 16 | 84 mm |

La lunghezza è `corsa / 2 + π · raggio + 40` di margine: metà corsa perché
l'estremo fisso si mette a **metà corsa** e la catena lavora simmetrica, π·R per
il mezzo giro dell'ansa, il margine per gli attacchi.

> **Corretto il 2026-11-26.** La formula giusta è `2·R + h`, non `2·R + 2·h`: i
> due rami hanno gli assi dei perni distanti 2R, e oltre a quelli sporge una
> sola altezza di maglia. Per questa catena l'ansa è **72 mm**, non 84.

**L'ansa è alta 72 mm** (2 × raggio + l'altezza esterna della maglia).

E **a destra il soffitto non è il cielo**, che è il secondo errore di questa
sezione: la trave spazza sopra la rotaia a ogni movimento dell'asse Y, con la
faccia inferiore a **Z 104,18**. Il piano della rotaia è a Z 68,38, quindi
sopra la rotaia ci sono **35,8 mm**, non infiniti. Una catena appoggiata lì
sopra con un'ansa più alta di 36 mm viene presa in pieno dalla trave. Il posto
giusto è **sulla tavola di fianco alla rotaia**, da Z 0.

### Aggiornato il 2026-11-28 — la catena vera è un'altra, ed è sull'asse X

Tutto quello che sta sopra dimensiona una catena **da progettare**. Quella che
sta sulla macchina è **un'altra**: un modello preso da MakerWorld, stampato in
PETG e provato dall'utente, che scorre bene e gli piace. I numeri che contano
adesso sono questi, e dove litigano con quelli sopra vincono questi.

**26 maglie: 24 centrali più la prima e l'ultima, fissate.** Non calcolate —
**misurate provando la corsa sulla macchina.** La prima stima dell'utente era
28 + 2; la prova ne ha tolte quattro.

**L'estremo fisso va al capo destro della trave, e l'ansa penzola libera.**
Non a metà corsa come dice la formula qui sopra. Quella formula vale **solo se
la catena ha una corsia propria**, fuori dalla sagoma spazzata dal carrello:
una mensola o un canale a fianco o sotto, con il carrello che passa accanto al
ramo basso e una staffa che scavalca. Qui la catena corre **sopra al carrello,
nella sua stessa corsia**, e un ancoraggio a metà trave sarebbe un muro contro
cui il carrello sbatte. Costruire la mensola per risparmiare una dozzina di
maglie non vale il pezzo in più.

**Quindi la lunghezza si calcola diversamente.** Con l'estremo al capo non è
`corsa / 2 + π·R + 40`, ma:

```
distanza (ancoraggio → attacco sul carrello, col carrello all'estremo PIÙ LONTANO)
  +  π · R  +  margine
```

e quella distanza **non è la corsa**: la trave è lunga ~550 mm per una corsa di
253, quindi fra l'ancoraggio e il fine corsa c'è anche il tratto morto. È il
motivo per cui 26 maglie sono giuste qui e sarebbero il doppio del necessario
in una configurazione a mensola.

**Le maglie di troppo non restano ferme: si aggiungono all'ansa che penzola** e
scendono più in basso a ogni ciclo. Il controllo da fare col carrello
all'estremo destro — il momento in cui pende di più — è che l'ansa non arrivi
sulla rotaia Y, sui cavi o sul foglio.

**Attacco al carrello X: quattro bulloni M3 passanti con dado, non una clip.**
L'ultima maglia è l'unico punto che prende tutta la forza, e la prende
alternata: tira all'andata, spinge al ritorno, migliaia di volte per stampa.
Una clip tiene per precarico elastico e il **PETG scorre a freddo**, quindi il
precarico cala da solo nel giro di settimane: scatta bene oggi ed è lasca fra
un mese, senza che niente lo annunci. In più un braccio di clip carica gli
strati a sbucciatura, che è la direzione debole di una stampa. E se molla, la
catena cade sul foglio a metà stampa.

Regole per la staffa:

- **rondella sotto la testa e sotto il dado.** Senza, la testa affonda nel PETG
  sotto carico e il serraggio se ne va da solo — lo stesso difetto della clip,
  rientrato dalla finestra;
- **i quattro fori a rettangolo, non in fila:** quattro punti allineati non
  oppongono niente alla rotazione;
- **spaziati il più possibile lungo X**, la direzione del tiro: la catena tira
  in orizzontale a un'altezza sopra il piano dei bulloni, e il momento che ne
  nasce cerca di sollevare il bordo lontano della staffa. Più sono distanti in
  quella direzione, meno sollevamento prende ciascuno;
- **la staffa appoggia di piano:** i bulloni serrano e posizionano, è la faccia
  che porta;
- **accesso alle chiavi dopo il montaggio**, altrimenti i dadi non si
  ricontrollano mai;
- **un'asola per la fascetta sulla staffa**, così il cavo è bloccato lì e non
  sull'ultima maglia;
- **perno sfilabile sull'ultima maglia**, per staccare la catena senza smontare
  la staffa e senza rifare l'allineamento.

**Ai due capi, le tre cose che si sbagliano sempre:** fermacavo dentro la
catena a **tutti e due** gli estremi (senza, ogni inversione tira sui
connettori del servo e del motore, e il filo si rompe dove non si vede); i due
attacchi **alla stessa quota e paralleli**, altrimenti l'ansa si svergola e le
maglie strisciano di fianco invece di rotolare; **cavo lento dentro**, perché
un cavo teso viene segato dalle curve.

**Pesata il 2026-11-28: 172 g** per 25 pezzi (24 centrali + una di estremità;
manca quella d'attacco al carrello). Fanno **6,9 g a maglia**, e col passo
stimato di 22 mm **0,31 g/mm** — che conferma lo 0,3 kg/m ricavato dal 3MF, e
con esso la stima del passo. Catena completa ~179 g, più staffa, bulloni e
dadi: **~200 g sull'asse X.**

**Quello che di questa catena non è ancora misurato:** il **passo** (va preso
su dieci maglie da perno a perno e diviso per dieci — su una sola l'errore di
lettura è il 5%) e il **raggio** reale. Le altre stime dal 3MF (R ~35, ansa
~93) restano da confermare col calibro sul pezzo stampato.

### Che cosa costano davvero i 172 grammi

**Al motore non arrivano 172 g.** Il ramo fisso sta fermo, l'ansa trasla a metà
velocità, solo il ramo attaccato al carrello si muove alla velocità del
carrello. La massa equivalente da accelerare è `ramo mobile + ansa/4`:

| | |
|---|---|
| ramo mobile, caso peggiore (carrello dal lato dell'ancoraggio) | ~49 g |
| ansa, a metà velocità → conta un quarto | ~9 g |
| maglia d'attacco + staffa + 4 bulloni con dado | ~27 g |
| **massa equivalente aggiunta** | **~85 g** |

Dall'altro capo della corsa scende a ~20 g, perché lì il ramo mobile è corto.

Contro il bilancio già stabilito il 2026-09-27: carrello X **290 g** (→ 375,
+29%), **4,42 N** disponibili al pignone, accelerazione a **200 mm/s²**.
Accelerare 85 g costa **0,017 N**, lo **0,4%** del disponibile; anche a 1000
mm/s² sarebbero 0,085 N. Il tetto di massa mobile è **3410 g** contro i ~1150
della macchina completa: con due catene si va a ~1350. **L'inerzia della catena
non è un vincolo, e non lo è di un fattore cinquanta.**

**Quello che costa è un'altra cosa.** L'attrito del carrello è attrito interno
dei cuscinetti — costante, non proporzionale al carico (2026-09-27) — quindi la
massa in sé non aggiunge nemmeno attrito. La catena però aggiunge una
resistenza **nuova**: le maglie che si flettono e soprattutto il **tiro
orizzontale dell'ansa appesa**. Quella forza **non dipende
dall'accelerazione**, quindi non si addolcisce rallentando, e **cambia lungo la
corsa** perché il ramo appeso cambia lunghezza. Su una macchina senza encoder
non si manifesta come un passo perso secco, ma come **un disegno leggermente
diverso da un lato e dall'altro**. È quello il sintomo da cercare.

**Il momento di beccheggio è tranquillo:** ~0,5 N applicati ~40 mm sopra il
piano dei cuscinetti fanno ~20 N·mm, contro i **324 N·mm** di stallo con cui è
stato dimensionato l'anti-sollevamento (2026-10-01). Sei per cento.

**Conseguenza sulla staffa: non c'è motivo di alleggerirla.** Venticinque
grammi su questo budget non si vedono, mentre una staffa sottile che flette
sotto il tiro costa allineamento. Solida, e bulloni ben spaziati.

**La prova che chiude il discorso:** lo stesso disegno prima e dopo, guardando
**la chiusura** del tracciato. Se cambia, cambia di più dal lato dove il ramo
appeso è lungo — ed è così che si distingue la catena da qualunque altra
causa.

**La massa sul carrello resta il costo da verificare, e non sui cuscinetti.**
I cuscinetti reggono il carico in qualunque direzione; il punto è che il motore
deve **accelerare e fermare** quella massa migliaia di volte, con lo sbalzo di
70,47 mm che la moltiplica sull'imbardata. Il modo in cui si manifesta non è un
cedimento ma un **passo perso**, cioè un disegno che non chiude dove è partito.
Si misura con una prova sola: **lo stesso disegno prima e dopo** aver montato
la catena.

Sezione interna proposta: **10 × 8 mm**, pareti 2 mm, quindi **14 × 12 esterni**.
Dieci millimetri di larghezza bastano per sette fili sottili affiancati; se si
preferisce tenere i due cavi separati, meglio due catene strette che una larga —
i fili che si accavallano dentro a una catena si consumano l'uno contro l'altro.

### Le tre strade, messe a confronto

| | Pro | Contro | Quando |
|---|---|---|---|
| **Catena stampata** | tiene il cavo su un percorso preciso, non si impiglia, si ripara una maglia per volta | 84 mm di ansa, massa in più sull'asse, 33 maglie da stampare | la scelta buona per l'asse Y |
| **Cavo piatto a U** (come le testine delle stampanti 3D) | leggerissimo, niente da stampare, ansa di pochi millimetri | vuole un cavo piatto vero, e va guidato ai due capi | la scelta buona per l'asse X, sopra la trave |
| **Cavo sospeso in alto** | zero attrito, zero massa | serve un sostegno sopra la macchina, e il cavo oscilla | se un giorno la macchina avrà una struttura sopra |

> **Superata il 2026-11-28.** La proposta qui sotto — cavo piatto sull'asse X —
> è archiviata: l'utente ha stampato, provato e scelto la **catena anche
> sull'asse X**. La resta scritta perché il motivo per cui era stata fatta (la
> massa sul carrello) non è sparito: è diventato una cosa da **misurare**
> invece che da temere. Vedi la sezione «Aggiornato il 2026-11-28».

**Proposta:** catena sull'asse Y, cavo piatto sulla trave per l'asse X. Non è
pigrizia: l'asse X porta la penna, e ogni grammo sul carrello è massa che
l'accelerazione deve muovere e che l'imbardata amplifica per lo sbalzo di 70 mm
(vedi `cad-assieme.md`). Una catena da 17 maglie lì è massa messa nel posto
peggiore della macchina.

### Che cosa manca per disegnarla

1. la **sezione della rotaia destra** e dove ci si può avvitare: il CAD ha la
   cremagliera, non la rotaia;
2. **dove sta il controller**, che decide da che parte entra il cavo;
3. il **diametro vero dei cavi** che userai — i 10 mm di larghezza interna sono
   dimensionati su una stima.

---

## Il box del circuito

Coperchio trasparente, circuito a vista: è una scelta di **figura-sfondo**, la
stessa del logo — si mostra il meccanismo invece di nasconderlo.

**Dove.** Nella striscia libera a sinistra, X −493,74 … −353,70: 140 mm di
larghezza e nessun soffitto. È l'unico posto della tavola dove un box può essere
alto quanto serve senza che la trave lo prenda.

**Quanto può essere grande.** 140 mm in X, e in Y quanto si vuole fino a 600.
L'altezza è libera, ma oltre i ~128 mm (la faccia alta della trave) il box
diventa la cosa più alta della macchina e cambia la sagoma dell'oggetto: è una
decisione estetica, non meccanica.

**Che cosa manca:** l'ingombro della scheda FluidNC con i due driver montati,
dell'alimentatore e dei morsetti. Senza quei tre numeri il box non si disegna —
si disegna un contenitore generico, che è un'altra cosa.

---

## Gli alloggiamenti

Nella seconda striscia a sinistra, X −353,70 … −206,20: **147,5 mm di larghezza,
600 di profondità, soffitto a Z 104,18**.

| Cosa | Ingombro | Ci sta? |
|---|---|---|
| fogli A5 in piano (210 × 148) | 210 in Y, 148 in X | **sì**, con 148 contro 147,5 — al pelo, da verificare |
| fogli A5 in piedi in una tasca | 148 in Y, pochi mm in X | sì, largamente |
| penne / pennarelli in piedi | Ø ~15, alti ~140 | **no in piedi**: 140 contro 104 di soffitto. Coricate sì |
| modulo penna di ricambio | 80 × 42 × 76 (da `modulo tratto-pen pz1`) | sì |

**Due numeri che decidono la forma dell'alloggiamento**, e vanno detti subito:

- **i fogli A5 in piano entrano per mezzo millimetro.** 148 di lato corto contro
  147,5 di striscia. Non si progetta niente su mezzo millimetro: o i fogli stanno
  **in piedi in una tasca**, o il vano si allarga sconfinando sotto la trave e
  allora deve essere basso;
- **le penne in piedi non ci stanno.** Un pennarello da 140 mm sotto un soffitto
  di 104 non entra. Vanno coricate in canaline, oppure messe in piedi nella
  striscia libera accanto al box — dove l'altezza non ha limiti.

La conseguenza è che l'alloggiamento **non è un oggetto solo**: è un vano basso
sotto la trave (fogli coricati, moduli) più una rastrelliera alta accanto al box
(penne in piedi). Scoprirlo adesso costa una riga; scoprirlo dopo aver stampato
costa una stampa.

---

## Ordine di lavoro proposto

1. **misurare** i tre numeri che mancano (sezione rotaia, ingombro scheda,
   diametro cavi) e confermare col metro i 140 mm di striscia libera;
2. **cavo piatto sulla trave** per l'asse X: è la metà che toglie subito il filo
   dal piano, e non chiede niente da stampare;
3. **catena sull'asse Y**: 16 maglie, passo 16, raggio 30;
4. **box** e **alloggiamenti**, che sono gli unici due pezzi che si contendono
   la stessa striscia e vanno disegnati insieme.
