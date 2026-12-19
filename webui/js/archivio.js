/* L'ARCHIVIO DELLE STAMPE: il registro di una stampa che resta anche dopo.
 *
 * IL PROBLEMA, visto dal vero il 2026-12-19. Una stampa impegnativa era
 * andata a buon fine, e nell'epilogo la macchina aveva risposto `error:`.
 * Il giorno dopo, a pagina riaperta, di quel messaggio non restava niente:
 * la tab della stampa si era chiusa — e con lei le sue 400 righe, che non
 * erano mai state scritte da nessuna parte — e il registro della tab Log
 * tiene 800 righe in memoria e basta. Due registri, tutti e due volatili, e
 * l'unica riga che spiegava il guasto persa per sempre.
 *
 * QUELLO CHE SI SALVA E` IL RACCONTO, NON IL DISEGNO. Il programma di una
 * stampa sono settemila righe di G-code e vive gia' nei disegni recenti; qui
 * sta quello che la macchina ha DETTO mentre lo eseguiva. Sono due cose
 * diverse e si cercano per due motivi diversi: il disegno per rifarlo, il
 * registro per capire perche' non e' venuto.
 *
 * SI SCRIVE DURANTE LA STAMPA, NON ALLA FINE, ed e' la decisione che fa la
 * differenza fra un archivio utile e uno inutile: il registro che serve e'
 * quello della stampa che NON e' finita bene — quella in cui la pagina si e'
 * chiusa, il collegamento e' caduto, il browser e' stato ucciso perche'
 * serviva memoria altrove. Un record scritto solo in fondo mancherebbe
 * esattamente nel caso per cui esiste. Quindi: la riga nell'archivio nasce
 * nell'istante in cui la stampa parte, si riscrive ogni quindici secondi
 * finche' arrivano righe nuove, e si chiude con l'esito.
 *
 * E COSTA POCO, che e' il motivo per cui si puo' fare mentre la macchina
 * lavora. `recenti.js` si ferma apposta durante una stampa — li' ogni
 * scrittura e' un SVG da qualche centinaio di kilobyte, e il processore in
 * quel momento sta alimentando la macchina. Qui una scrittura e' qualche
 * decina di righe di testo: tre ordini di grandezza di meno, e solo quando
 * c'e' qualcosa di nuovo da scrivere.
 *
 * UN DATABASE SUO, e non un secondo scaffale in quello dei disegni. Aggiungere
 * un negozio a `gdc-cnc2d` vuol dire alzarne la versione, e quel numero
 * finirebbe scritto in due file che devono essere d'accordo: il giorno in cui
 * uno dei due apre con la versione vecchia, IndexedDB risponde `VersionError`
 * e a smettere di salvare sono i DISEGNI. Due database non si danno fastidio:
 * se uno dei due non si apre, l'altro continua. Il prezzo e' una quarantina
 * di righe di apertura ripetute da `recenti.js`, ed e' un prezzo che si paga
 * volentieri per non legare insieme due cose che non c'entrano niente.
 */
var Archivio = (function () {

  var DB_NOME = 'gdc-cnc2d-log';
  var NEGOZIO = 'stampe';
  var DB_VER = 1;

  /* Trenta stampe, e un taglio a novanta giorni. Come per i disegni recenti
     la cosa da proteggere non e' lo spazio — trenta registri sono qualche
     centinaio di kilobyte — ma la leggibilita' del menu: un elenco a tendina
     di duecento righe non si guarda. */
  var STAMPE = 30;
  var GIORNI = 90;

  /* Il tetto delle righe di UNA stampa. La tab ne tiene 400 e il motivo e'
     il DOM: ogni riga li' dentro e' un elemento, e accumularne senza fine
     faceva arrancare la pagina man mano che la stampa avanzava. Qui le righe
     non sono nel DOM — sono un array che si scrive e si rilegge solo quando
     qualcuno apre il menu — quindi il tetto puo' essere molto piu' alto. Si
     tengono le ULTIME: una stampa che si rompe lo fa in fondo, e quello che
     serve e' il pezzo subito prima. Quante ne sono state buttate resta
     scritto nel record, perche' un registro tagliato che non lo dice e' un
     registro che mente. */
  var TETTO = 2000;

  /* Ogni quanto si riscrive il record, se nel frattempo e' arrivata almeno
     una riga. Quindici secondi e' quanto si accetta di perdere se la pagina
     muore in questo istante. */
  var RITMO_MS = 15000;

  var db = null;            // la connessione, una volta aperta
  var apertura = null;      // la promessa dell'apertura in corso
  var spento = false;       // vero quando IndexedDB non c'e' o ha detto no

  var aperta = null;        // il record della stampa in corso, o null
  var tab = null;           // la tab di Stampe da cui leggere stato e righe fatte
  var sporca = false;       // sono arrivate righe da quando si e' scritto
  var battito = null;       // il timer della riscrittura
  var ascolti = [];         // chi vuole sapere che l'elenco e' cambiato

  /* ------------------------- la memoria del browser -------------------------
     Stessa prudenza di `recenti.js`: l'apertura puo' fallire in silenzio — in
     una finestra privata, coi dati del sito bloccati, dentro a un visore che
     non concede la memoria — e allora `spento` resta vero per sempre e tutto
     il resto del modulo non fa niente. La pagina funziona come prima, e il
     menu lo dice invece di restare vuoto senza spiegazioni. */

  function apri() {
    if (db) return Promise.resolve(db);
    if (spento) return Promise.resolve(null);
    if (apertura) return apertura;
    apertura = new Promise(function (ok) {
      var r;
      try {
        if (!window.indexedDB) { spento = true; return ok(null); }
        r = indexedDB.open(DB_NOME, DB_VER);
      } catch (e) { spento = true; return ok(null); }
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(NEGOZIO)) {
          var s = d.createObjectStore(NEGOZIO, { keyPath: 'id' });
          s.createIndex('inizio', 'inizio');
        }
      };
      r.onsuccess = function () { db = r.result; ok(db); };
      r.onerror = function () { spento = true; ok(null); };
      r.onblocked = function () { spento = true; ok(null); };
    });
    return apertura;
  }

  function conNegozio(modo, fn) {
    return apri().then(function (d) {
      if (!d) return null;
      return new Promise(function (ok) {
        var t;
        try { t = d.transaction(NEGOZIO, modo); } catch (e) { return ok(null); }
        var risposta = null;
        t.oncomplete = function () { ok(risposta); };
        t.onerror = function () { ok(null); };
        t.onabort = function () { ok(null); };
        try {
          fn(t.objectStore(NEGOZIO), function (v) { risposta = v; });
        } catch (e) { ok(null); }
      });
    });
  }

  /* L'ELENCO, dalla piu' recente alla piu' vecchia, SENZA LE RIGHE. Il menu
     scrive una data, un nome e un esito: tirarsi dietro anche i registri
     interi di trenta stampe per riempire trenta `<option>` vorrebbe dire
     aprire il menu con un'attesa. */
  function elenco() {
    return conNegozio('readonly', function (s, rispondi) {
      var r = s.getAll();
      r.onsuccess = function () {
        var out = (r.result || []).map(function (v) {
          return { id: v.id, numero: v.numero, nome: v.nome,
                   inizio: v.inizio, fine: v.fine, stato: v.stato,
                   fatte: v.fatte, totale: v.totale, fogli: v.fogli,
                   righe: (v.righe || []).length, tagliate: v.tagliate || 0 };
        });
        out.sort(function (a, b) { return b.inizio - a.inizio; });
        rispondi(out);
      };
    }).then(function (v) { return v || []; });
  }

  function leggi(id) {
    return conNegozio('readonly', function (s, rispondi) {
      var r = s.get(id);
      r.onsuccess = function () { rispondi(r.result || null); };
    });
  }

  function metti(rec) {
    return conNegozio('readwrite', function (s, rispondi) {
      s.put(rec);
      rispondi(true);
    }).then(function (v) { return !!v; });
  }

  function togli(id) {
    return conNegozio('readwrite', function (s, rispondi) {
      s.delete(id);
      rispondi(true);
    });
  }

  /* LA POTATURA. Non tocca la stampa aperta adesso: e' l'unica che non si
     puo' buttare via, perche' e' quella che si sta ancora scrivendo. */
  function pulisci() {
    return conNegozio('readwrite', function (s, rispondi) {
      var r = s.getAll();
      r.onsuccess = function () {
        var tutti = (r.result || []).slice();
        tutti.sort(function (a, b) { return b.inizio - a.inizio; });
        var limite = Date.now() - GIORNI * 24 * 3600 * 1000;
        var via = 0;
        tutti.forEach(function (v, i) {
          if (aperta && v.id === aperta.id) return;
          if (i >= STAMPE || v.inizio < limite) { s.delete(v.id); via++; }
        });
        rispondi(via);
      };
    });
  }

  /* --------------------------- la stampa in corso --------------------------- */

  function avvisa() {
    for (var i = 0; i < ascolti.length; i++) {
      try { ascolti[i](); } catch (e) { /* non e' affar suo */ }
    }
  }

  function cambiato(fn) { if (typeof fn === 'function') ascolti.push(fn); }

  /* UNA STAMPA COMINCIA. L'id non e' quello della tab — «stampa-1» ricomincia
     da capo a ogni ricarica della pagina, e due stampe di due giorni diversi
     si sovrascriverebbero a vicenda. Qui se ne fa uno che non torna mai. */
  function apre(t) {
    if (!t) return null;
    /* UNA RIPRESA NON E` UNA STAMPA NUOVA. Stampe riaccende la STESSA tab —
       `ripresa()`, che disfa quello che la fine aveva fatto — e il racconto
       deve continuare nello stesso record: due meta' separate sarebbero due
       registri di cui nessuno dei due si capisce, e il primo resterebbe
       scritto «finita» mentre la stampa stava ripartendo. La fine si toglie,
       perche' non e' piu' vera, e si riscrive subito: se la pagina muore
       adesso, l'archivio deve dire che era ripartita. */
    if (aperta && tab === t) {
      if (aperta.fine !== null) { aperta.fine = null; scriviOra().then(avvisa); }
      return aperta;
    }
    chiudiAperta();
    aperta = {
      id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      numero: t.numero,
      nome: t.dati.nome || '',
      inizio: t.dati.inizio || Date.now(),
      fine: null,
      stato: t.stato,
      fatte: t.fatte || 0,
      totale: (t.dati.righe || []).length,
      fogli: (t.dati.fogli || []).length,
      tagliate: 0,
      /* IL REGISTRO COMINCIA VUOTO, e la prima riga della stampa — «Invio di
         gatto: 312 righe» — non c'e'. La scrive `Sender.avvia` un istante
         prima che la tab esista, quindi non passa dal raccoglitore: manca
         anche al riquadro della tab, ed e' cosi' da sempre. Non si va a
         ripescarla dentro al registro di `Log`: quello che quella riga dice
         — il nome, quante righe, quando — sta gia' qui sopra, nei campi del
         record, e andarla a prendere vorrebbe dire che questo modulo sa come
         e' fatta la memoria di un altro. */
      righe: []
    };
    tab = t;
    sporca = false;
    /* Si scrive SUBITO, prima ancora che arrivi una riga: una stampa che
       muore nel primo secondo deve comunque lasciare scritto che c'e' stata. */
    metti(aperta).then(avvisa);
    return aperta;
  }

  /* UNA RIGA. La chiama `stampe.js` dalla stessa strada da cui riempie il
     riquadro della tab, e il motivo e' che «di chi e' questa riga» e' una
     domanda sola, con una risposta sola, scritta in un posto solo. Un secondo
     ascoltatore di `Log` qui dentro avrebbe dovuto rifare da capo il
     ragionamento su quale stampa e' quella viva — ed e' il genere di copia
     che prima o poi dice il contrario dell'originale. */
  function riga(r) {
    if (!aperta || !r) return;
    aperta.righe.push({ time: r.time, kind: r.kind, text: r.text });
    if (aperta.righe.length > TETTO) {
      aperta.tagliate += aperta.righe.length - TETTO;
      aperta.righe.splice(0, aperta.righe.length - TETTO);
    }
    sporca = true;
  }

  /* LA SCRITTURA. Prende dalla tab lo stato e le righe fatte al momento in
     cui parte: sono gli unici due numeri che cambiano senza passare da qui. */
  function scriviOra() {
    if (!aperta) return Promise.resolve(false);
    if (tab) { aperta.stato = tab.stato; aperta.fatte = tab.fatte; }
    sporca = false;
    return metti(aperta);
  }

  /* LA FINE, con l'esito.
   *
   * SI PUO` CHIAMARE PIU` VOLTE, ed e' il motivo per cui e' fatta cosi': una
   * stampa puo' finire DUE volte. Il Sender dichiara «fine» quando la
   * macchina si ferma, e un istante dopo la riga che non e' mai arrivata fa
   * diventare quella stessa stampa un «errore». Scritto una volta sola, sulla
   * prima, l'archivio resterebbe a dire «finita» di una stampa caduta — e una
   * bugia del genere e' credibile, che e' il modo peggiore di sbagliare.
   * Trovata dal collaudo il 2026-12-19, su una caduta simulata alla nona riga.
   *
   * IL MOMENTO DELLA FINE RESTA IL PRIMO. La stampa si e' fermata allora;
   * quello che cambia dopo e' come la si chiama, non quando e' successo.
   *
   * E se non e' cambiato niente non riscrive niente: cosi' la si puo'
   * chiamare a ogni respiro dello stato senza pagarla. */
  function fine(t) {
    if (!aperta) return Promise.resolve(false);
    if (t && tab !== t) return Promise.resolve(false);
    var stato = tab ? tab.stato : aperta.stato;
    if (aperta.fine !== null && aperta.stato === stato && !sporca) {
      return Promise.resolve(false);
    }
    if (aperta.fine === null) aperta.fine = (t && t.fine) ? t.fine : Date.now();
    return scriviOra().then(function () {
      avvisa();
      return pulisci().then(function () { return true; });
    });
  }

  /* Smettere di seguire la stampa di prima senza inventarle una fine: se la
     pagina si e' chiusa a meta', `fine` resta null ed e' esattamente quello
     che l'archivio sa. Il menu lo dice — «interrotta» — invece di scrivere
     un esito che nessuno ha visto. */
  function chiudiAperta() {
    if (aperta && sporca) scriviOra();
    aperta = null;
    tab = null;
    sporca = false;
  }

  /* ------------------------------ come si legge ------------------------------ */

  var NOME = {
    fine: 'finita', fermata: 'fermata', errore: 'errore',
    invio: 'in corso', pausa: 'in pausa', cambio: 'cambio penna'
  };

  function due(n) { return (n < 10 ? '0' : '') + n; }

  function quando(t) {
    var d = new Date(t);
    var anno = (d.getFullYear() !== new Date().getFullYear())
                 ? '/' + d.getFullYear() : '';
    return due(d.getDate()) + '/' + due(d.getMonth() + 1) + anno +
           ' ' + due(d.getHours()) + ':' + due(d.getMinutes());
  }

  function durata(ms) {
    var s = Math.round(ms / 1000);
    var m = Math.floor(s / 60);
    s = s % 60;
    return m ? m + 'm ' + s + 's' : s + 's';
  }

  /* COM'E` ANDATA. Una stampa senza fine e' di due tipi diversi, e
     confonderli sarebbe il modo piu' facile di far dire una bugia a questo
     elenco: se e' quella aperta adesso sta ancora andando, se non lo e' la
     pagina si e' chiusa mentre lavorava. */
  function esito(r) {
    /* LA FINE SCRITTA VIENE PRIMA DI TUTTO. `aperta` non si azzera quando una
       stampa finisce — resta li' perche' una ripresa deve poter continuare
       quello stesso record — quindi chiedendo prima «e' quella aperta?»
       l'ULTIMA stampa fatta risultava sempre «in corso», anche finita da
       un'ora. Visto a schermo, non da un controllo: nel menu la prima voce
       diceva «in corso» su una stampa chiusa. */
    if (r.fine) return NOME[r.stato] || r.stato || 'finita';
    if (aperta && r.id === aperta.id) return 'in corso';
    return 'interrotta';
  }

  /* LA RIGA DEL MENU. Data e nome del disegno sono quello che si cerca; come
     e' andata e' quello che si scorre con l'occhio, e costa tre parole. */
  function etichetta(r) {
    var p = [quando(r.inizio), r.nome || 'senza nome', esito(r)];
    if (r.fine && r.fine > r.inizio) p.push(durata(r.fine - r.inizio));
    return p.join(' · ');
  }

  /* IL REGISTRO IN TESTO, per portarlo fuori di qui. Serve a una cosa sola e
     concreta: incollarlo da qualche parte quando si chiede aiuto su una
     stampa andata storta. */
  function testo(rec, quali) {
    var righe = (quali || rec.righe || []).map(function (l) {
      return l.time + '  ' + l.text;
    });
    var testa = ['# Stampa ' + (rec.numero || '?') + ' — ' + (rec.nome || 'senza nome'),
                 '# ' + quando(rec.inizio) + ' — ' + esito(rec) +
                 (rec.fine && rec.fine > rec.inizio
                    ? ' dopo ' + durata(rec.fine - rec.inizio) : ''),
                 '# ' + (rec.fatte || 0) + ' righe su ' + (rec.totale || 0)];
    if (rec.tagliate) {
      testa.push('# (le prime ' + rec.tagliate + ' righe del registro non ' +
                 'sono state tenute: se ne conservano ' + TETTO + ')');
    }
    return testa.concat('', righe).join('\n');
  }

  function init() {
    /* Il battito e' uno solo e parte all'avvio: non si accende e non si
       spegne insieme alle stampe, perche' un timer che si crea e si distrugge
       e' un timer che un giorno resta acceso due volte. Quando non c'e'
       niente da scrivere non fa niente. */
    if (battito) clearInterval(battito);
    battito = setInterval(function () {
      if (aperta && sporca) scriviOra();
    }, RITMO_MS);

    /* La potatura al primo avvio e non alla prima scrittura: un elenco che
       porta roba di tre mesi fa la mostrerebbe fino alla stampa dopo, cioe'
       proprio nel momento in cui lo si apre per cercare qualcosa. */
    pulisci();
  }

  return {
    init: init,
    apre: apre, riga: riga, fine: fine, scriviOra: scriviOra,
    elenco: elenco, leggi: leggi, metti: metti, togli: togli, pulisci: pulisci,
    cambiato: cambiato,
    etichetta: etichetta, esito: esito, testo: testo,
    quando: quando, durata: durata,
    inCorso: function () { return aperta ? aperta.id : null; },
    spento: function () { return spento; },
    STAMPE: STAMPE, GIORNI: GIORNI, TETTO: TETTO, RITMO_MS: RITMO_MS
  };
})();
