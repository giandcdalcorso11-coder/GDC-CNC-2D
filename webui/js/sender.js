/* Invio di un programma alla macchina, riga per riga.
 *
 * PERCHÉ RIGA PER RIGA E NON UN FILE DA FAR ESEGUIRE.
 * La strada «carica il file in memoria e poi `$LocalFS/Run`» esiste e
 * funziona, ma ha un difetto dimostrato: il job si tiene il canale da cui è
 * partito per tutta la durata del disegno, e se quel canale è una connessione
 * HTTP del browser, prima o poi cade e si porta dietro la macchina. Il
 * 2026-10-23 ha ucciso due stampe; il 2026-10-24 la causa è stata confermata.
 *
 * Mandando le righe una per una non esiste nessun canale destinato a restare
 * appeso venti minuti: c'è un WebSocket aperto su cui passa traffico in
 * continuazione, e ogni riga ha la sua risposta. Lo stato della stampa lo
 * ricostruiamo noi contando gli `ok`, invece di chiederlo a un comando che
 * intanto blocca.
 *
 * L'ALTRA FACCIA: la stampa ora dipende dalla rete per tutta la sua durata.
 * Chiudere la pagina interrompe il disegno — con il file in memoria non
 * succedeva. È il prezzo, ed è giusto saperlo: in cambio si vede
 * l'avanzamento, si può mettere in pausa, e la macchina non muore.
 */
var Sender = (function () {

  /* Quante righe tenere affidate ad Api. Più della sua finestra, così quando
     un `ok` libera un posto ce n'è già una pronta e il pianificatore non si
     svuota mai; non tante da rendere lenta una pausa, perché quello che è già
     partito non si richiama più. */
  var SCORTA = 32;

  /* La sentinella con cui un cambio penna viaggia dentro `righe`. Non è una
     riga di G-code e non parte mai: la riconosce alimenta(), che a quel
     punto si ferma. Un carattere nullo in testa perché nessun comando vero
     possa mai assomigliarle. */
  var PAUSA = '\u0000cambio-penna';

  /* Come si riconosce un cambio penna: un commento il cui testo è «PAUSA».
     Qui si riconosce la FORMA invece di importare la costante di gcode.js —
     che è chi la scrive, vedi SEGNO_PAUSA là — per due motivi: il Sender
     resta collaudabile da solo, senza tirarsi dietro il generatore, e un
     file scritto a mano con «; PAUSA» funziona lo stesso. */
  var RE_PAUSA = /^\s*;\s*PAUSA\s*$/i;

  /* QUALE PENNA È MONTATA. Stessa storia della pausa: un commento che
     scrive il generatore (SEGNO_PENNA, in gcode.js) e che qui si riconosce
     per forma invece che per costante importata. La differenza è che
     questo porta un dato, quindi la sentinella se lo porta dietro: colore e
     nome separati da un carattere nullo, che in un nome non può esserci.
     Non è una riga di G-code e non parte mai, come la pausa.
     IL COLORE DEVE ESSERE UN COLORE («#rgb» o un trattino), e non è
     pignoleria: l'intestazione dei nostri file contiene già una riga
     «; penna alzata Z-18.33, abbassata Z-21.27», che con una forma larga
     verrebbe letta come un cambio penna di colore «alzata». */
  /* Lo spessore sta in mezzo ed è facoltativo: si riconosce dal «mm»
     attaccato al numero, che nessun nome di livello ha in testa per caso. Un
     programma salvato prima del 2026-11-03 non ce l'ha e si legge uguale. */
  var RE_PENNA = /^\s*;\s*PENNA\s+(#[0-9a-f]{3,8}|-)(?:\s+(\d+(?:\.\d+)?)mm)?\s*(.*?)\s*$/i;
  var PENNA = '\u0000penna:';

  /* SU CHE FOGLIO SI STA DISEGNANDO, dal 2026-11-07. Stesso trattamento del
     colore e per la stessa ragione: e' un commento, quindi va riconosciuto
     PRIMA che i commenti si buttino via, e serve mentre la macchina lavora
     -- il telecomando deve poter dire «foglio 3 di 9». Con l'ordine per
     penna la punta salta da un foglio all'altro di continuo e dalle
     coordinate non si capirebbe.
     Forma: «;FOGLIO <n>/<quanti> <nome>». */
  var RE_FOGLIO = /^\s*;\s*FOGLIO\s+(\d+)\/(\d+)\s*(.*?)\s*$/i;
  var FOGLIO = '\u0000foglio:';

  var righe = [];      // il programma, ripulito
  var i = 0;           // prossima riga da affidare ad Api
  var fatte = 0;       // righe confermate dalla macchina
  var stato = 'fermo'; // fermo | invio | pausa | cambio | fine | fermata | errore

  /* ===================== «FINE» VUOL DIRE FINITO =====================
   *
   * Prima «fine» voleva dire «ho consegnato l'ultima riga», e non e' la
   * stessa cosa: la macchina ha un pianificatore, cioe' una fila di
   * movimenti gia' accettati che deve ancora percorrere. Il telecomando
   * suonava la fine mentre la penna stava ancora tracciando — di quanto
   * dipende da quante righe ha in pancia, e su curve fitte sono secondi.
   *
   * Adesso la consegna e la fine sono due momenti distinti: consegnato
   * l'ultimo comando si ASPETTA che la macchina dica `Idle`, e solo allora
   * si e' finito davvero. Nel frattempo lo stato resta «invio» al 100%,
   * che e' la verita': sta ancora disegnando.
   *
   * Un'uscita di sicurezza, perche' un'attesa senza fine e' peggio di una
   * fine anticipata: se `Idle` non arriva entro due minuti — collegamento
   * caduto, rapporto di stato che non torna — si chiude lo stesso,
   * dicendolo nel registro.
   *
   * La modalita' finta NON e' un caso a parte, e non deve esserlo: li' la
   * macchina dice `Idle` da subito, quindi la prova in bianco passa per
   * questa stessa strada e si chiude all'istante. Una scorciatoia
   * apposta per la finta vorrebbe dire provare in bianco una cosa diversa
   * da quella che succede davvero — che e' il contrario di quello che
   * serve a una prova. */
  var consegnato = false;
  var attesaIdle = null;
  var ATTESA_IDLE_MS = 120000;
  /* La penna montata adesso: {colore, nome}, o null finché il programma non
     lo dice. Al cambio penna è già quella NUOVA — vedi SEGNO_PENNA in
     gcode.js, che la scrive prima della pausa apposta: è la risposta alla
     domanda «quale monto?», che è l'unica che si fa in quel momento. */
  var penna = null;

  /* Su che foglio sta andando, quando i fogli sono piu' d'uno. `null` finche'
     il programma non lo dice -- un programma salvato prima del 2026-11-07 non
     ha il marcatore, e va eseguito lo stesso. */
  var foglio = null;
  var t0 = 0;
  var nome = '';

  /* LA QUOTA DI CONTATTO CON CUI IL FILE E' STATO SCRITTO. È il numero a cui
     si porta il servo quando si monta una penna nuova a metà stampa: la
     penna si infila finché tocca e si stringe lì, quindi il G-code che resta
     continua a valere senza che nessuno lo ritocchi.
     Si tiene qui e non si rilegge da `State.data.altezzaContatto` perché
     quella è «la misura di oggi» e può cambiare — basta rilanciare i popup —
     mentre questa è una proprietà del programma in corso. */
  var altezzaUsata = null;

  /* LA STAMPA CADUTA, TENUTA DA PARTE.
   *
   * Prima di oggi una caduta buttava via tutto: `fallita()` metteva lo stato
   * a «errore» e il programma restava in `righe` solo finché non se ne
   * avviava un altro, senza che niente lo sapesse. Quattro stampe perse fra
   * il 24 e il 27 novembre — una al 99%, 28 minuti e sette cambi penna —
   * hanno reso evidente quanto costi quella riga non scritta.
   *
   * Qui dentro ci va tutto quello che serve a far ripartire il disegno da
   * dove si era fermato: il programma in copia, da che riga, il preambolo
   * che rimette la macchina nello stato modale di quel punto, e quale penna
   * doveva essere montata lì.
   *
   * VIVE IN MEMORIA E BASTA, e va detto: un riavvio della SCHEDA lo lascia
   * intatto — ed è il caso per cui esiste, perché è la scheda che si riavvia
   * — ma un ricaricamento della PAGINA lo porta via. La pagina non si
   * ricarica da sola; se si ricarica, è perché l'hai ricaricata tu.
   */
  var caduta = null;

  /* L'avanzamento al momento della ripresa. La stima del tempo che manca si
     fa sul ritmo MISURATO: senza questo numero, dopo una ripresa al 97% il
     conto dividerebbe i secondi appena trascorsi per settemila righe e
     direbbe che manca un istante. */
  var fatteT0 = 0;

  /* IL NUMERO DEL LAVORO. Cresce quando parte una stampa NUOVA e resta fermo
     quando una stampa riprende, ed è l'unico modo per chi guarda da fuori di
     distinguere le due cose: tutte e due passano da «invio», tutte e due
     hanno un programma e un avanzamento. Lo usa la tab della stampa, che
     altrimenti aprirebbe una seconda scheda per lo stesso disegno — con il
     percorso già mezzo tracciato e l'originale congelato a metà, cioè due
     racconti di una storia sola. */
  var lavoro = 0;

  /* Via i commenti e le righe vuote. Non è cosmesi: ogni riga mandata è un
     giro di andata e ritorno e un `ok` da aspettare, e l'intestazione dei
     nostri file è lunga venti righe di spiegazioni che alla macchina non
     servono. */
  function prepara(testo) {
    var out = [];
    var src = String(testo).split('\n');
    for (var k = 0; k < src.length; k++) {
      var l = src[k];
      /* Il segno del cambio penna si riconosce PRIMA di togliere i commenti,
         perché è un commento: toglierlo e poi cercarlo sarebbe cercarlo dopo
         averlo buttato via. */
      if (RE_PAUSA.test(l)) {
        out.push(PAUSA);
        continue;
      }
      var mp = RE_PENNA.exec(l);
      if (mp) {
        out.push(PENNA + mp[1] + '\u0000' + (mp[2] || '') + '\u0000' + mp[3]);
        continue;
      }
      var mf = RE_FOGLIO.exec(l);
      if (mf) {
        out.push(FOGLIO + mf[1] + '\u0000' + mf[2] + '\u0000' + mf[3]);
        continue;
      }
      var p = l.indexOf(';');
      if (p >= 0) l = l.slice(0, p);
      l = l.trim();
      if (l) out.push(l);
    }
    return out;
  }

  /* LE SENTINELLE SI LEGGONO IN UN POSTO SOLO. Servono in due momenti —
     mentre si stampa, e quando si ricostruisce il quadro per una ripresa —
     e due copie della stessa decodifica sono due cose che un giorno
     dicono cose diverse. */
  function leggiPenna(riga) {
    var d = riga.slice(PENNA.length).split('\u0000');
    return { colore: d[0] === '-' ? null : d[0],
             mm: d[1] ? parseFloat(d[1]) : null,
             nome: d[2] || '' };
  }

  function leggiFoglio(riga) {
    var f = riga.slice(FOGLIO.length).split('\u0000');
    return { n: parseInt(f[0], 10), di: parseInt(f[1], 10), nome: f[2] || '' };
  }

  /* Quale penna e quale foglio erano in corso a una certa riga. Si rilegge
     dall'inizio invece di tenerne traccia: è una passata su un array che
     abbiamo già in mano, e un conto rifatto da zero non può andare fuori
     sincrono con niente. */
  function comEra(righe_, fino) {
    var r = { penna: null, foglio: null };
    for (var k = 0; k < fino && k < righe_.length; k++) {
      if (righe_[k].indexOf(PENNA) === 0) r.penna = leggiPenna(righe_[k]);
      else if (righe_[k].indexOf(FOGLIO) === 0) r.foglio = leggiFoglio(righe_[k]);
    }
    return r;
  }

  function avvia(testo, etichetta) {
    if (stato === 'invio' || stato === 'pausa') {
      Log.add('err', 'C\'è già una stampa in corso.');
      return false;
    }
    righe = prepara(testo);
    if (!righe.length) {
      Log.add('err', 'Il programma non contiene nessun comando.');
      return false;
    }
    lavoro++;
    i = 0; fatte = 0; fatteT0 = 0; t0 = Date.now(); penna = null; foglio = null;
    /* Una stampa nuova chiude il discorso su quella caduta prima: il
       pulsante «Riprendi» non deve sopravvivere al lavoro successivo,
       perché riprenderebbe un disegno che non è più quello sul foglio. */
    caduta = null;
    if (attesaIdle) { clearTimeout(attesaIdle); attesaIdle = null; }
    consegnato = false;
    altezzaUsata = State.data.altezzaContatto;
    nome = etichetta || 'programma';
    stato = 'invio';
    Log.add('msg', 'Invio di ' + nome + ': ' + righe.length + ' righe. ' +
                   'Da qui in poi la stampa dipende dal collegamento — ' +
                   'non chiudere la pagina.');
    aggiorna();
    alimenta();
    return true;
  }

  function alimenta() {
    while (stato === 'invio' && i < righe.length && Api.inCoda() < SCORTA) {
      var riga = righe[i++];
      if (riga.indexOf(PENNA) === 0) {
        /* Conta come riga fatta, per lo stesso motivo del segno di pausa:
           sta dentro `righe`, e se non si contasse l'avanzamento non
           arriverebbe mai a cento. */
        fatte++;
        penna = leggiPenna(riga);
        Log.add('msg', 'Penna: ' + (penna.nome || penna.colore || '?') +
                       (penna.mm ? ' — tratto ' + String(penna.mm).replace('.', ',') +
                                   ' mm' : '') + '.');
        aggiorna();
        continue;
      }
      if (riga.indexOf(FOGLIO) === 0) {
        fatte++;
        foglio = leggiFoglio(riga);
        /* Si scrive nel registro solo quando i fogli sono piu' d'uno: «foglio
           1 di 1» a ogni stampa sarebbe una riga in piu' da leggere ogni
           volta per non sapere niente di nuovo. */
        if (foglio.di > 1) {
          Log.add('msg', 'Foglio ' + foglio.n + ' di ' + foglio.di +
                         (foglio.nome ? ' — ' + foglio.nome : '') + '.');
        }
        aggiorna();
        continue;
      }

      if (riga === PAUSA) {
        /* Il segno conta come riga fatta: se no l'avanzamento non arriverebbe
           mai a cento, e la percentuale mentirebbe di poco ma per sempre. */
        fatte++;
        cambioPenna();
        return;
      }
      Api.sendMuto(riga).then(fatta, fallita);
    }
    /* Niente più da mandare e niente più in volo: la macchina ha accettato
       tutto. Non vuol dire che abbia finito di muoversi — le ultime righe sono
       nel pianificatore — ma il nostro lavoro è concluso. */
    if (stato === 'invio' && !consegnato && i >= righe.length && Api.inCoda() === 0) {
      consegnato = true;
      Log.add('msg', 'Programma consegnato per intero: ' + righe.length +
                     ' righe in ' + durata(Date.now() - t0) + '. ' +
                     'Adesso si aspetta che la macchina finisca quello che ha ' +
                     'nel pianificatore: la stampa è finita quando si ferma lei, ' +
                     'non quando abbiamo finito di parlare.');
      aggiorna();
      guardaSeHaFinito();
    }
  }

  /* La macchina ha finito di muoversi? Si guarda adesso e a ogni rapporto
     di stato che arriva: `Idle` dopo la consegna vuol dire che il
     pianificatore e' vuoto e la penna e' ferma. */
  function guardaSeHaFinito() {
    if (!consegnato || stato !== 'invio') return;
    if (State.data.machine === 'Idle') { chiudi(''); return; }
    if (attesaIdle) return;
    attesaIdle = setTimeout(function () {
      attesaIdle = null;
      if (consegnato && stato === 'invio') {
        chiudi(' La macchina non ha mai detto di essersi fermata: dopo due ' +
               'minuti si chiude lo stesso. Se stava ancora disegnando, il ' +
               'suono di fine è arrivato in anticipo.');
      }
    }, ATTESA_IDLE_MS);
  }

  function chiudi(coda) {
    if (attesaIdle) { clearTimeout(attesaIdle); attesaIdle = null; }
    consegnato = false;
    stato = 'fine';
    Log.add('msg', 'Stampa finita: ' + righe.length + ' righe in ' +
                   durata(Date.now() - t0) + '.' + (coda || ''));
    aggiorna();
  }

  function fatta() {
    fatte++;
    aggiorna();
    alimenta();
  }

  /* Un `error:` dalla macchina ferma tutto. Insistere sulle righe successive
     dopo un errore di sintassi o di stato vuol dire disegnare qualcosa di
     diverso da quello che si voleva, il che è peggio che fermarsi. */
  function fallita(err) {
    /* UNA STAMPA GIÀ CONCLUSA NON PUÒ FALLIRE DI NUOVO, e fino al 2026-11-28
       poteva. `interrompi()` mette lo stato a «fermata» e poi chiama
       `Api.svuota()`, che rifiuta le righe ancora in coda — una trentina —
       e quei rifiuti arrivano qui. Il risultato, sulla macchina vera: si
       premeva Interrompi, il pannello diceva «Fermata a 43%, l'origine resta
       valida» per un istante, e subito dopo «Interrotta da un errore alla
       riga 1». In modalità finta non si vedeva, perché lì `sendMuto`
       risponde subito e la coda è sempre vuota: è il caso in cui il banco
       diceva la verità su una strada che la macchina non percorre.
       «fine» NON è nell'elenco, ed era la tentazione: lì la chiusura
       avviene solo quando la coda di Api è vuota, quindi un rifiuto dopo
       non può arrivare dalla stampa. Se arrivasse lo stesso sarebbe una
       cosa da dire, non da nascondere. */
    if (stato === 'fermo' || stato === 'errore' || stato === 'fermata') return;
    stato = 'errore';
    if (attesaIdle) { clearTimeout(attesaIdle); attesaIdle = null; }
    consegnato = false;
    Api.svuota();
    Log.add('err', 'Stampa interrotta alla riga ' + (fatte + 1) + ' di ' +
                   righe.length + ': ' + err.message);
    salvaPerRipresa(err);
    aggiorna();
    finisci();
  }

  /* L'ISTANTANEA PER LA RIPRESA, presa nel momento in cui la stampa cade.
     Si prende ADESSO e non quando si preme «Riprendi» per un motivo preciso:
     fra la caduta e la ripresa l'operatore tocca la macchina — rifà
     l'azzeramento, magari carica un altro disegno nell'editor — e ogni cosa
     che si rilegge dopo è una cosa che nel frattempo può essere cambiata.
     Qui si fotografa e non si guarda più indietro.

     SI PARTE DA `fatte` E NON DA `i`: `i` conta le righe AFFIDATE alla
     macchina, che a collegamento caduto non si sa se siano arrivate;
     `fatte` conta quelle confermate. Fra le due ci sono fino a una trentina
     di righe — quelle in volo — e rifarle non costa niente perché la punta
     ripassa su un tratto già disegnato.
     Un'imprecisione nota e innocua: `fatte` conta anche le sentinelle, che
     vengono consumate appena il Sender le incontra invece che quando la
     macchina risponde, quindi può stare una o due righe avanti al vero. Non
     fa danno perché si torna comunque all'inizio del tratto, e una sentinella
     sta sempre a cavallo fra due tratti, mai dentro a uno. */
  function salvaPerRipresa(err, volontaria) {
    if (!window.Ripresa) return;
    var r = Ripresa.punto(righe, fatte);
    if (!r.ok) {
      Log.add('msg', 'Questa stampa non si può riprendere: ' + r.perche);
      caduta = null;
      return;
    }
    var q = comEra(righe, r.indice);
    caduta = {
      righe: righe.slice(),
      nome: nome,
      contatto: altezzaUsata,
      quando: Date.now(),
      motivo: err && err.message ? err.message : 'fermata da te',
      /* SE L'HAI FERMATA TU, L'ORIGINE È ANCORA BUONA. `interrompi()` non
         manda nessun reset: smette di alimentare e accoda alzata e ritorno
         a casa, quindi il `G92` preso sui blocchi è intatto. È la differenza
         che fa risparmiare un passo alla ripresa — e che non si può dare per
         scontata se nel frattempo il collegamento è caduto davvero, perché
         allora `azzerata` si spegne e il passo torna. */
      volontaria: !!volontaria,
      fermata: fatte,
      totale: righe.length,
      indice: r.indice,
      preambolo: r.preambolo,
      rifatte: r.rifatte,
      penna: q.penna,
      foglio: q.foglio
    };
    Log.add('msg', (volontaria ? 'L\'hai fermata tu, e si può riprendere: resterebbero '
                               : 'Questa stampa si può riprendere: resterebbero ') +
                   (righe.length - r.indice) + ' righe su ' + righe.length +
                   ', e si rifarebbe il tratto interrotto' +
                   (r.rifatte ? ' (' + r.rifatte + ' righe già disegnate, ' +
                                'che la punta ripassa senza lasciare segno)' : '') +
                   (volontaria
                     ? '. L\'origine resta valida: basta confermare che il ' +
                       'foglio non si è mosso.'
                     : '. Prima però va rifatto l\'azzeramento ai blocchi: ' +
                       'se la scheda si è riavviata, lo zero di prima non ' +
                       'c\'è più.'));
  }

  /* LA RIPRESA VERA. Arriva qui dalla procedura di popup.js, cioè DOPO che
     l'operatore ha rifatto l'azzeramento ai blocchi e ha confermato che il
     foglio non si è mosso. Questo modulo non lo verifica e non potrebbe: non
     esiste niente, in macchina, che sappia dove sta un foglio di carta.

     Il preambolo non entra in `righe` e non conta nell'avanzamento: non è
     parte del programma, è la frase con cui gli si ridà il contesto. */
  function riparti() {
    if (!caduta) { Log.add('err', 'Non c\'è nessuna stampa da riprendere.'); return false; }
    if (inCorso()) { Log.add('err', 'C\'è già una stampa in corso.'); return false; }
    if (!State.data.connected) {
      Log.add('err', 'La macchina non è collegata: la ripresa aspetta.');
      return false;
    }
    var c = caduta;
    righe = c.righe.slice();
    i = c.indice;
    fatte = c.indice;
    fatteT0 = c.indice;
    t0 = Date.now();
    penna = c.penna;
    foglio = c.foglio;
    altezzaUsata = c.contatto;
    consegnato = false;
    if (attesaIdle) { clearTimeout(attesaIdle); attesaIdle = null; }
    nome = c.nome;
    stato = 'invio';
    caduta = null;
    Log.add('msg', 'Riprendo ' + nome + ' dalla riga ' + (c.indice + 1) +
                   ' di ' + c.totale + '. Prima ' + c.preambolo.length +
                   ' righe di preambolo, che rimettono la macchina nello ' +
                   'stato in cui il programma crede che sia: unità, ' +
                   'coordinate assolute, penna in alto, posizione e velocità.');
    function zitto() { /* il motivo finisce nel registro da solo */ }
    for (var k = 0; k < c.preambolo.length; k++) {
      Log.add('cmd', c.preambolo[k]);
      Api.sendMuto(c.preambolo[k]).then(zitto, fallita);
    }
    aggiorna();
    alimenta();
    return true;
  }

  function scartaRipresa() {
    if (!caduta) return;
    caduta = null;
    Log.add('msg', 'Ripresa scartata: la stampa caduta non si riprende più.');
    aggiorna();
  }

  /* IL CAMBIO PENNA. Non c'è niente da fermare: il segno sta al confine fra
     due tratti, quindi la penna è già alzata e nessun comando è a metà. Si
     smette di alimentare e si accoda il parcheggio — tappo e punto home —
     che, essendo in coda, si esegue dopo le righe già dentro la macchina.

     Alla ripresa non serve ricostruire niente: il generatore, dopo il segno,
     ridichiara G, X, Y, Z e F, quindi il primo movimento riporta la testina
     dove deve stare senza che il Sender debba ricordarselo. */
  function cambioPenna() {
    stato = 'cambio';
    Log.add('msg', 'Cambio penna: la testina finisce il poco che ha in coda, ' +
                   'poi sale al tappo e va al punto home. La procedura si apre ' +
                   'da sé e ti guida: togli la penna, il servo scende alla ' +
                   'quota di contatto, monti la nuova lì. Se la chiudi con ' +
                   '«Più tardi», Riprendi la riapre.');
    aggiorna();
    parcheggia();
  }

  /* La ripresa dopo un cambio penna.
   *
   * NON C'E' NESSUNA QUOTA DA CORREGGERE, ed è il punto della procedura: la
   * penna nuova si infila col servo già fermo alla quota di contatto del
   * programma, e si stringe lì. È la penna che si adatta al G-code, non il
   * G-code alla penna — lo stesso gesto con cui la penna si monta la prima
   * volta, e l'unico in cui non c'è un numero da misurare e quindi da
   * sbagliare.
   *
   * Il primo tentativo faceva il contrario: rimisurare dove toccava la penna
   * nuova e spostare di quella differenza tutte le quote delle righe che
   * restavano. Funzionava, ed era venticinque righe di aritmetica per
   * rimediare a un gesto che si può semplicemente fare bene.
   */
  function riprendiCambio() {
    if (stato !== 'cambio') return;
    Log.add('msg', 'Penna nuova montata alla quota del programma: le ' +
                   (righe.length - i) + ' righe che restano valgono come ' +
                   'sono scritte.');
    riprendi();
  }

  function pausa() {
    if (stato !== 'invio') return;
    stato = 'pausa';
    Api.feedHold();
    Log.add('msg', 'Pausa. La penna resta dov\'è, abbassata: riprendendo ' +
                   'continua dallo stesso punto.');
    aggiorna();
  }

  function riprendi() {
    if (stato === 'cambio') {
      stato = 'invio';
      Log.add('msg', 'Riprendo dopo il cambio penna.');
      aggiorna();
      alimenta();
      return;
    }
    if (stato !== 'pausa') return;
    stato = 'invio';
    Api.cycleStart();
    Log.add('msg', 'Riprendo.');
    aggiorna();
    alimenta();
  }

  /* INTERRUZIONE PULITA, e la differenza conta.
     Non si manda un reset: il reset azzera FluidNC e con lui il `G92`, cioè
     l'origine presa a mano sui blocchi — per ricominciare bisognerebbe
     rifare tutta la procedura. Qui invece si smette di alimentare, si butta
     via quello che non è ancora partito, e si accodano alzata e ritorno a
     casa. Siccome il pianificatore è una fila, quei due comandi si eseguono
     DOPO le righe già dentro: la macchina finisce il poco che ha, poi alza e
     torna. L'origine resta buona.

     Il prezzo, che è giusto dire: le righe già in volo vengono disegnate lo
     stesso. Al più la finestra di Api, cioè qualche millimetro. */
  function interrompi() {
    if (stato !== 'invio' && stato !== 'pausa' && stato !== 'cambio') {
      Log.add('msg', 'Nessuna stampa in corso.');
      return;
    }
    var eraInPausa = stato === 'pausa';
    /* «interrotta» e non «fermo», ed e' la differenza fra due cose che sul
       vetro del telecomando erano la stessa: una macchina accesa che non ha
       mai stampato e una stampa che hai fermato tu a meta'. La seconda e'
       proprio il momento in cui vuoi una conferma — spesso lo STOP lo premi
       dal telecomando, e prima il vetro tornava a «Pronta» in silenzio. */
    stato = 'fermata';
    if (attesaIdle) { clearTimeout(attesaIdle); attesaIdle = null; }
    consegnato = false;
    Api.svuota();
    if (eraInPausa) Api.cycleStart();   // senza questo resterebbe in feed hold
    Log.add('msg', 'Interrotta a ' + percento() + '%. Le righe già partite ' +
                   'vengono disegnate lo stesso — qualche millimetro — poi ' +
                   'la penna si alza e torna al punto home. L\'origine resta ' +
                   'valida: non serve rifare l\'azzeramento.');
    salvaPerRipresa(null, true);
    aggiorna();
    finisci();
  }

  /* Fine del lavoro: la stessa manovra del cambio penna, con un messaggio
     diverso se la macchina non c'è più. */
  function finisci() {
    parcheggia('Niente alzata né ritorno a casa: la macchina non è ' +
               'collegata. La penna è rimasta dov\'era.');
  }

  /* Penna in alto e testina al punto home, ACCODATI come righe normali e non
     mandati d'imperio. Il pianificatore della macchina è una fila:
     accodandoli, si eseguono dopo le righe che la macchina ha già dentro, che
     è l'unico modo di alzare la penna quando il disegno è davvero finito
     invece che mentre sta ancora tracciando.

     Il `catch` non è di cortesia. Se si arriva qui perché il collegamento è
     caduto — ed è uno dei modi di arrivarci — queste due righe non possono
     partire, e una promessa rifiutata che nessuno raccoglie diventa un errore
     non gestito che sporca la console proprio mentre si sta cercando di
     capire cosa è successo. */
  function parcheggia(seScollegata) {
    if (!State.data.connected) {
      Log.add('err', seScollegata || 'La macchina non è collegata: la testina ' +
                                     'è rimasta dov\'era.');
      return;
    }
    var tappo = Profile.zTappo();
    var h = Profile.puntoHome();
    function zitto() { /* il motivo è già nel registro */ }
    if (tappo !== null) Api.send('G90 G0 Z' + tappo.toFixed(3)).catch(zitto);
    Api.send('G90 G0 X' + h.x.toFixed(3) + ' Y' + h.y.toFixed(3) +
             ' F' + Profile.stampa().velocitaSpostamento).catch(zitto);
  }

  /* --------------------------- avanzamento --------------------------- */

  function percento() {
    return righe.length ? Math.round(fatte * 100 / righe.length) : 0;
  }

  /* Stima del tempo che manca sul ritmo MISURATO, non su quello previsto dal
     generatore: il generatore stima il moto, qui si misura la macchina vera
     con la sua rete e le sue pause. Si tace finché il campione è troppo
     piccolo, perché una stima fatta su dieci righe è un numero inventato. */
  function rimanente() {
    /* Il ritmo si misura sulle righe fatte DA QUANDO si è partiti, non dalla
       prima riga del programma: dopo una ripresa al 97% il tempo trascorso
       vale cinquanta righe, e dividerlo per settemila direbbe che manca un
       istante. */
    var prodotte = fatte - fatteT0;
    if (prodotte < 20 || stato !== 'invio') return null;
    var trascorso = Date.now() - t0;
    return Math.round(trascorso * (righe.length - fatte) / prodotte);
  }

  function durata(ms) {
    var s = Math.round(ms / 1000);
    var m = Math.floor(s / 60);
    s = s % 60;
    return m ? m + 'm ' + s + 's' : s + 's';
  }

  function aggiorna() {
    State.set('stampa', {
      stato: stato,
      nome: nome,
      fatte: fatte,
      totale: righe.length,
      percento: percento(),
      lavoro: lavoro,
      rimanente: rimanente(),
      penna: penna,
      foglio: foglio,
      /* Il pulsante «Riprendi questa stampa» vive di questo campo. Si manda
         un riassunto e non l'istantanea intera: dentro c'è una copia del
         programma, e farla viaggiare in State vorrebbe dire copiare
         settemila righe a ogni respiro dell'interfaccia. */
      ripresa: caduta ? { nome: caduta.nome, indice: caduta.indice,
                          volontaria: caduta.volontaria,
                          totale: caduta.totale, rifatte: caduta.rifatte,
                          restano: caduta.totale - caduta.indice,
                          penna: caduta.penna, foglio: caduta.foglio,
                          quando: caduta.quando, motivo: caduta.motivo }
                      : null
    });
  }

  function inCorso() {
    return stato === 'invio' || stato === 'pausa' || stato === 'cambio';
  }

  /* Il rapporto di stato della macchina arriva da solo, due volte al
     secondo: e' li' che si scopre che ha finito. */
  if (window.State && State.on) State.on('machine', guardaSeHaFinito);

  return {
    avvia: avvia, pausa: pausa, riprendi: riprendi, interrompi: interrompi,
    riprendiCambio: riprendiCambio,
    riparti: riparti, scartaRipresa: scartaRipresa,
    riprendibile: function () { return caduta; },
    inCorso: inCorso, prepara: prepara, durata: durata,
    stato: function () { return stato; },
    /* IL PROGRAMMA IN CORSO, in copia. Lo prende la tab della stampa per
       disegnarsi il percorso da sé: non da `State.data.path`, che è il
       disegno sul foglio e cambia appena si tocca un livello, ma dalle
       righe che la macchina sta davvero ricevendo. È l'unica fonte che
       resta vera anche dopo, quando il disegno sullo schermo è un altro.
       In copia perché chi la riceve se la tiene per sempre, e un array
       condiviso diventerebbe il racconto di un'altra stampa. */
    programma: function () {
      return { righe: righe.slice(), nome: nome, inizio: t0,
               contatto: altezzaUsata };
    },
    penna: function () { return penna; },
    foglio: function () { return foglio; },
    /* Serve a chi deve decidere se chiedere la rimisurazione: senza una
       quota di partenza non c'è nessuna differenza da calcolare. */
    altezzaUsata: function () { return altezzaUsata; },
    restano: function () { return righe.length - i; }
  };
})();
