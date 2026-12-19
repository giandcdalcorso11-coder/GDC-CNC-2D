/* LE TAB DELLE STAMPE: una seconda visione di quello che sta succedendo.
 *
 * Una tab nasce da sola quando parte una stampa, e resta anche dopo che è
 * finita. A differenza delle altre si può chiudere, perché non è una parte
 * del programma: è il racconto di UNA stampa, e di stampe se ne fanno tante.
 *
 * A COSA SERVE DAVVERO. Il telecomando dice tre cose su un vetro da tre
 * centimetri: a che punto è, che penna monta, se è finita. Qui c'è lo stesso
 * racconto con lo spazio per guardarlo — il percorso che avanza sul foglio,
 * la riga di G-code che la macchina sta eseguendo adesso, i cambi penna
 * segnati dove cadono, e tutto quello che è stato detto da quando è partita.
 * Non sostituisce il telecomando: è la stessa cosa vista da vicino, e serve
 * anche a capire se il telecomando sta dicendo il vero.
 *
 * OGNI TAB SI PORTA VIA UNA COPIA DELLA SUA STAMPA, ed è la decisione che fa
 * funzionare tutto il resto. Il programma, il foglio, i colori, le righe: al
 * momento in cui la stampa parte diventano roba sua. Se leggesse lo stato
 * vivo — `State.data.path`, il foglio di adesso, i livelli di adesso —
 * basterebbe caricare un altro disegno per riscrivere la storia di una
 * stampa già fatta, e una tab che resta aperta dopo diventerebbe un racconto
 * falso. Che è esattamente il contrario del motivo per cui esiste.
 *
 * IL PERCORSO SI RICAVA DAL G-CODE e non dal disegno sul foglio. Costa un
 * parser di venti righe, e dà due cose che il disegno non può dare: è
 * davvero quello che la macchina ha ricevuto — ottimizzatore compreso — e
 * ogni tratto sa da quale RIGA viene, quindi «a che punto siamo» non è una
 * proporzione ma una corrispondenza esatta.
 */
var Stampe = (function () {

  /* Quante tab si tengono. Oltre, la più vecchia fra quelle finite se ne va:
     una stampa che non si guarda più da sei stampe fa non vale la riga che
     occupa, e una fila di tab che non ci sta è peggio di una tab in meno. */
  var MAX = 6;

  var elenco = [];        // { id, nome, dati, nodi, stato, ... }
  var seq = 0;
  var corrente = null;    // la tab della stampa in corso, se ce n'è una
  var statoPrima = 'fermo';

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;';
    });
  }

  function n(v) { return Math.round(v * 1000) / 1000; }

  /* ===================== DAL G-CODE AL PERCORSO =====================
   *
   * Le righe arrivano già ripulite dal Sender: niente commenti, e i due
   * segni — cambio penna e penna da montare — sono stringhe che cominciano
   * con un carattere nullo, quindi non si confondono con un comando.
   *
   * LO STATO È MODALE, e dimenticarlo è il modo classico di sbagliare: una
   * riga «X120» vuol dire «Y resta dov'è», e leggerla come «Y zero»
   * porterebbe il tratto dall'altra parte del foglio. Si tengono X, Y e Z
   * fra una riga e l'altra, come fa la macchina.
   *
   * PENNA GIÙ O SU si decide dalla quota più bassa che compare nel
   * programma: è quella di contatto, perché più in giù non si va. Tutto
   * quello che sta più su è spostamento. Non si prende dal profilo apposta:
   * un programma salvato ieri porta la SUA quota, e il profilo nel frattempo
   * può essere cambiato.
   */
  function percorso(righe) {
    var i, m, zMin = null;

    /* Primo giro: la quota di contatto di QUESTO programma. */
    for (i = 0; i < righe.length; i++) {
      m = /(?:^|\s)Z(-?\d+(?:\.\d+)?)/.exec(righe[i]);
      if (m) {
        var z = parseFloat(m[1]);
        if (zMin === null || z < zMin) zMin = z;
      }
    }
    var soglia = (zMin === null) ? -1e9 : zMin + 0.05;

    var x = null, y = null, zc = null, penna = null, modo = null;
    var segmenti = [], pause = [], penne = [], fogli = [];

    for (i = 0; i < righe.length; i++) {
      var r = righe[i];

      if (r.charCodeAt(0) === 0) {
        if (r.indexOf('\u0000cambio-penna') === 0) { pause.push(i); continue; }
        if (r.indexOf('\u0000foglio:') === 0) {
          var g = r.slice(8).split('\u0000');
          fogli.push({ riga: i, n: parseInt(g[0], 10),
                       di: parseInt(g[1], 10), nome: g[2] || '' });
          continue;
        }
        if (r.indexOf('\u0000penna:') === 0) {
          var d = r.slice(7).split('\u0000');
          penna = { colore: d[0] === '-' ? null : d[0],
                    mm: d[1] ? parseFloat(d[1]) : null,
                    nome: d[2] || '' };
          penne.push({ riga: i, penna: penna });
          continue;
        }
        continue;
      }

      /* ANCHE LA PAROLA «G» È MODALE, e dimenticarlo qui è stato il difetto
         peggiore di questo file: il generatore la scrive SOLO quando cambia
         — vedi muovi() in gcode.js — quindi quasi tutte le righe di una
         stampa vera sono due numeri e basta, «X70.123 Y45.2». Pretendendo
         una G in testa si scartava il 98% del programma: il percorso veniva
         VUOTO, senza nessun errore da nessuna parte. Scritto a mano il
         programma di prova la G c'era sempre, e la prova passava.
         Le altre G — G21, G90, G4 — non sono movimenti e non cambiano il
         modo: si leggono tutte e si tiene l'ultima che vale 0 o 1. */
      var mg = /(?:^|\s)G(\d+)/g, gg;
      while ((gg = mg.exec(r))) {
        var v = parseInt(gg[1], 10);
        if (v === 0 || v === 1) modo = v;
      }

      var mx = /(?:^|\s)X(-?\d+(?:\.\d+)?)/.exec(r);
      var my = /(?:^|\s)Y(-?\d+(?:\.\d+)?)/.exec(r);
      var mz = /(?:^|\s)Z(-?\d+(?:\.\d+)?)/.exec(r);
      if (mz) zc = parseFloat(mz[1]);
      if (!mx && !my) continue;                 // una Z sola non è un tratto
      if (modo === null) continue;              // coordinate prima di ogni G

      var nx = mx ? parseFloat(mx[1]) : x;
      var ny = my ? parseFloat(my[1]) : y;
      if (x !== null && y !== null && (nx !== x || ny !== y)) {
        segmenti.push({ riga: i, x1: x, y1: y, x2: nx, y2: ny,
                        giu: zc !== null && zc <= soglia,
                        colore: penna && penna.colore ? penna.colore : null });
      }
      x = nx; y = ny;
    }

    return { segmenti: segmenti, pause: pause, penne: penne, fogli: fogli,
             zContatto: zMin };
  }

  /* ========================= IL DISEGNO =========================
   *
   * Un SVG suo, in millimetri, col solito gruppo che ribalta la Y: in SVG
   * cresce verso il basso, sulla macchina verso l'alto.
   *
   * I tratti sono DUE path e non mille righe. Il percorso fatto si ridisegna
   * due volte al secondo mentre la stampa va, e accendere o spegnere una
   * classe su tremila elementi a ogni respiro fa arrancare la pagina proprio
   * mentre serve guardarla. Due stringhe `d` ricostruite da pezzi già
   * pronti costano un decimo.
   */
  function vista(t) {
    var perc = t.perc;
    var bx0 = 0, by0 = 0, bx1 = 1, by1 = 1;
    t.dati.fogli.forEach(function (p) {
      bx0 = Math.min(bx0, p.x); by0 = Math.min(by0, p.y);
      bx1 = Math.max(bx1, p.x + p.w); by1 = Math.max(by1, p.y + p.h);
    });
    for (var i = 0; i < perc.segmenti.length; i++) {
      var s = perc.segmenti[i];
      bx0 = Math.min(bx0, s.x1, s.x2); by0 = Math.min(by0, s.y1, s.y2);
      bx1 = Math.max(bx1, s.x1, s.x2); by1 = Math.max(by1, s.y1, s.y2);
    }
    var mg = 8;
    return { x0: bx0 - mg, y0: by0 - mg,
             w: (bx1 - bx0) + 2 * mg, h: (by1 - by0) + 2 * mg };
  }

  function pezzi(perc) {
    /* Un frammento `d` per segmento, calcolato una volta sola: da qui in poi
       aggiornare il disegno è tagliare un elenco e unirlo. */
    var out = [];
    for (var i = 0; i < perc.segmenti.length; i++) {
      var s = perc.segmenti[i];
      out.push('M' + n(s.x1) + ' ' + n(s.y1) + 'L' + n(s.x2) + ' ' + n(s.y2));
    }
    return out;
  }

  function disegna(t) {
    var v = vista(t), perc = t.perc;
    var out = '<svg class="st-svg" viewBox="' + n(v.x0) + ' ' + n(v.y0) + ' ' +
              n(v.w) + ' ' + n(v.h) + '" preserveAspectRatio="xMidYMid meet">' +
              '<g transform="translate(0,' + n(2 * v.y0 + v.h) + ') scale(1,-1)">';

    /* TUTTI I FOGLI DEL PIANO, com'erano quando la stampa e' partita. Con
       l'ordine per penna la punta salta da un foglio all'altro di continuo:
       disegnarne uno solo vorrebbe dire guardare un disegno in cui meta'
       dei tratti cascano nel vuoto. */
    t.dati.fogli.forEach(function (p, k) {
      out += '<rect class="st-foglio" data-f="' + (k + 1) + '" x="' + n(p.x) +
             '" y="' + n(p.y) + '" width="' + n(p.w) + '" height="' + n(p.h) +
             '" rx="0.6"' +
             (p.colore ? ' style="fill:' + esc(p.colore) + '"' : '') + '></rect>';
    });

    /* Gli spostamenti a penna alzata stanno SOTTO a tutto il resto: sono il
       contorno della faccenda, non il disegno. */
    var su = [], giu = [];
    for (var i = 0; i < perc.segmenti.length; i++) {
      (perc.segmenti[i].giu ? giu : su).push(t.pezzi[i]);
    }
    out += '<path class="st-su" d="' + su.join('') + '"></path>';
    out += '<path class="st-giu" d="' + giu.join('') + '"></path>';
    out += '<path class="st-fatto" d=""></path>';

    /* I cambi penna dove cadono: il punto in cui la macchina si fermerà. */
    for (i = 0; i < perc.pause.length; i++) {
      var q = primoPunto(perc, perc.pause[i]);
      if (!q) continue;
      out += '<circle class="st-pausa" cx="' + n(q.x) + '" cy="' + n(q.y) +
             '" r="2"></circle>';
    }

    out += '<circle class="st-punta" cx="0" cy="0" r="1.6" visibility="hidden"></circle>';
    out += '</g></svg>';
    return out;
  }

  /* SU CHE FOGLIO STA ANDANDO ADESSO, letto dai marcatori del programma e
     non dallo stato della pagina: con l'ordine per penna la punta salta da
     un foglio all'altro di continuo, e dalle coordinate non si capirebbe.
     Con un foglio solo si dice com'era prima -- nome e misure -- perche'
     «foglio 1 di 1» non distingue niente. */
  function descrizioneFoglio(t) {
    var fg = t.dati.fogli;
    if (fg.length < 2) {
      var p = fg[0] || { nome: '', w: 0, h: 0 };
      return esc(p.nome || '') + ' ' + n(p.w) + ' × ' + n(p.h) + ' mm';
    }
    var ora = null;
    for (var i = 0; i < t.perc.fogli.length; i++) {
      if (t.perc.fogli[i].riga < t.fatte) ora = t.perc.fogli[i];
    }
    if (!ora) return fg.length + ' fogli sul piano';
    return '<b>' + ora.n + ' di ' + ora.di + '</b>' +
           (ora.nome ? ' · ' + esc(ora.nome) : '');
  }

  /* Il foglio su cui sta disegnando si accende sul piano: con nove
     quadrati uguali, sapere QUALE e' l'unica informazione che serve. */
  function accendiFoglio(t) {
    if (t.dati.fogli.length < 2) return;
    var vista = document.getElementById('vista-' + t.id);
    if (!vista) return;
    var ora = null;
    for (var i = 0; i < t.perc.fogli.length; i++) {
      if (t.perc.fogli[i].riga < t.fatte) ora = t.perc.fogli[i];
    }
    var r = vista.querySelectorAll('.st-foglio');
    for (i = 0; i < r.length; i++) {
      r[i].classList.toggle('st-foglio-ora',
        !!ora && viva(t) && +r[i].dataset.f === ora.n);
    }
  }

  /* Dove riprende il disegno dopo una pausa: il primo tratto che viene dopo
     quella riga. È lì che si va a cambiare la penna, ed è il punto che si
     vuole vedere segnato. */
  function primoPunto(perc, riga) {
    for (var i = 0; i < perc.segmenti.length; i++) {
      if (perc.segmenti[i].riga > riga) {
        return { x: perc.segmenti[i].x2, y: perc.segmenti[i].y2 };
      }
    }
    return null;
  }

  /* ===================== LA TAB: NASCITA E MORTE ===================== */

  function nuova() {
    var prog = Sender.programma();
    if (!prog.righe.length) return null;

    /* UNA FOTOGRAFIA DI TUTTI I FOGLI, non del foglio in uso. Come tutto
       il resto di questa tab e' una COPIA: dopo, sul piano, i fogli si
       spostano, se ne aggiungono e se ne tolgono, e il racconto di questa
       stampa deve restare quello di questa stampa. */
    var dati = {
      nome: prog.nome,
      inizio: Date.now(),
      righe: prog.righe,
      fogli: State.data.fogli.map(function (f) {
        return { x: f.origine.x, y: f.origine.y, w: f.w, h: f.h,
                 nome: f.name,
                 colore: (window.Paper && Paper.coloreDi)
                           ? Paper.coloreDi(f) : null };
      })
    };

    var t = {
      id: 'stampa-' + (++seq),
      numero: seq,
      dati: dati,
      perc: percorso(prog.righe),
      stato: 'invio',
      fatte: 0,
      fine: null,
      lavoro: State.data.stampa.lavoro,
      registro: []
    };
    t.pezzi = pezzi(t.perc);

    costruisci(t);
    elenco.push(t);
    /* IL RACCONTO COMINCIA A ESSERE SCRITTO SU DISCO DA QUI. La tab e'
       volatile per costruzione — si chiude, e col tetto delle sei se ne va
       anche da sola — quindi quello che racconta vive finche' vive la
       pagina. L'archivio e' l'altra meta': la stessa storia, ma che resta.
       Vedi js/archivio.js. */
    if (window.Archivio) Archivio.apre(t);
    potatura();
    return t;
  }

  function costruisci(t) {
    var nav = document.querySelector('nav.tabs');
    var wrap = document.createElement('span');
    wrap.className = 'tab-wrap';
    wrap.id = 'tabw-' + t.id;
    /* Il pulsante di chiusura sta FUORI dal pulsante della tab e non dentro:
       un bottone dentro un bottone non è HTML valido, e il browser lo
       riscrive come gli pare. Stessa ragione dei fogli nella barra laterale. */
    wrap.innerHTML =
      '<button class="tab" data-tab="' + t.id + '" role="tab">' +
      'Stampa ' + t.numero + '<span class="tab-spia" id="spia-' + t.id + '"></span>' +
      '</button>' +
      '<button class="tab-chiudi" data-chiudi="' + t.id + '" disabled ' +
      'title="Si chiude quando la stampa è finita" aria-label="Chiudi">×</button>';
    nav.appendChild(wrap);

    var panel = document.createElement('main');
    panel.className = 'panel';
    panel.id = 'tab-' + t.id;
    panel.innerHTML =
      '<div class="st-wrap">' +
        '<div class="st-vista" id="vista-' + t.id + '">' + disegna(t) + '</div>' +
        '<aside class="st-lato">' +
          '<div class="st-testa">' +
            '<h2 id="tit-' + t.id + '">' + esc(t.dati.nome) + '</h2>' +
            '<span class="st-badge" id="badge-' + t.id + '">in corso</span>' +
          '</div>' +
          '<div class="st-barra"><div class="st-barra-dentro" id="barra-' + t.id + '"></div></div>' +
          /* LA RIPRESA STA QUI, nella tab della stampa, e non nella colonna
             dei controlli. Il motivo è che riprendere è una domanda su UNA
             stampa — questa — e la colonna parla della macchina: un pulsante
             lì dentro non direbbe quale disegno sta per ripartire. Qui sopra
             c'è il percorso con la parte già fatta, che è esattamente quello
             che si guarda per decidere.
             Compare solo nella tab della stampa a cui si riferisce: le altre
             raccontano stampe diverse, e un pulsante che riprende qualcos'altro
             è il genere di cosa che si preme una volta sola. */
          /* PAUSA E INTERROMPI, gli stessi due della colonna. Qui stanno
             accanto al percorso che avanza, che è dove si guarda mentre la
             macchina lavora; in colonna restano perché da lì si raggiungono
             anche stando sul disegno. Quello che si duplica sono i pulsanti:
             che cosa fanno e come si chiamano lo decide `jog.js`, in un
             posto solo. Compaiono solo nella tab della stampa in corso —
             in una tab finita non comanderebbero niente. */
          '<div class="btn-row" id="comandi-' + t.id + '" hidden>' +
            '<button class="btn btn-ghost" data-pausa="' + t.id + '">Pausa</button>' +
            '<button class="btn btn-danger" data-stop="' + t.id + '">Interrompi</button>' +
          '</div>' +
          '<div class="st-ripresa" id="ripresa-' + t.id + '" hidden>' +
            '<p id="ripnota-' + t.id + '"></p>' +
            '<div class="btn-row">' +
              '<button class="btn btn-primary" data-riprendi="' + t.id + '">Riprendi questa stampa</button>' +
              '<button class="btn btn-ghost" data-scarta="' + t.id + '">Scarta</button>' +
            '</div>' +
          '</div>' +
          '<div class="readout st-dati" id="dati-' + t.id + '"></div>' +
          '<div class="st-sez">G-code</div>' +
          '<pre class="st-code" id="code-' + t.id + '"></pre>' +
          '<div class="st-sez">Quello che è successo</div>' +
          '<div class="st-log" id="reg-' + t.id + '"></div>' +
        '</aside>' +
      '</div>';
    document.body.appendChild(panel);

    /* I due pulsanti si agganciano al pannello appena nato e non a un
       ascoltatore globale: il pannello vive quanto la tab, quindi
       l'ascoltatore se ne va con lei senza che nessuno se ne debba
       ricordare. */
    panel.addEventListener('click', function (e) {
      if (e.target.closest('[data-riprendi]')) Popup.ripresa();
      else if (e.target.closest('[data-scarta]')) Sender.scartaRipresa();
      else if (e.target.closest('[data-pausa]')) Jog.pausa();
      else if (e.target.closest('[data-stop]')) Jog.interrompi();
    });
  }

  /* CHIUDERE UNA TAB.
   *
   * Fino al 2026-11-28 qui c'era `if (!t || t === corrente) return;`, e
   * `corrente` NON si azzera quando una stampa finisce — resta la stampa del
   * Sender finché non ne parte un'altra, che è giusto per tutto il resto.
   * Il risultato era che **la tab dell'ultima stampa non si poteva chiudere
   * mai**: finita la stampa la × si accendeva, cambiava perfino il
   * suggerimento in «Chiudi il racconto di questa stampa», e premendola non
   * succedeva niente. Un pulsante che si accende e non fa nulla è peggio di
   * un pulsante spento, perché spento almeno dice la verità.
   *
   * La condizione giusta non è «è la corrente», è «sta ancora stampando»:
   * `viva()`, che è la domanda che quel `return` voleva fare. */
  function chiudi(id) {
    var t = trova(id);
    if (!t) return;
    if (viva(t)) return;

    /* CHIUDERLA VUOL DIRE RINUNCIARE ALLA RIPRESA, se ce n'è una in sospeso:
       l'istantanea vive nel Sender, ma senza questa tab non resta nessun
       posto da cui farla ripartire. Si chiede, perché è l'unico gesto di
       questa pagina che butta via mezz'ora di macchina per sbaglio. */
    var conRipresa = t === corrente && !!State.data.stampa.ripresa;
    if (conRipresa &&
        !window.confirm('Questa stampa si può ancora riprendere. ' +
                        'Chiudendo la tab ci rinunci: il disegno a metà ' +
                        'resta sul foglio e per finirlo dovrai rilanciare ' +
                        'tutta la stampa. Chiudo lo stesso?')) return;

    var w = document.getElementById('tabw-' + id);
    var p = document.getElementById('tab-' + id);
    var attiva = p && p.classList.contains('is-active');
    if (w) w.parentNode.removeChild(w);
    if (p) p.parentNode.removeChild(p);
    elenco.splice(elenco.indexOf(t), 1);
    /* Chiudendo quella che si stava guardando non si resta senza niente
       davanti: si torna al disegno, che è il posto da cui si parte. */
    if (attiva) vaiA('disegno');

    /* Il Sender non racconta più niente a nessuno: `corrente` va azzerata
       qui, altrimenti resterebbe a puntare una tab che non esiste più e
       ogni respiro dello stato cercherebbe elementi scomparsi. La prossima
       stampa ne aprirà una nuova, che è quello che deve succedere. */
    if (t === corrente) {
      corrente = null;
      if (conRipresa) Sender.scartaRipresa();
    }
  }

  function potatura() {
    while (elenco.length > MAX) {
      var vittima = null;
      for (var i = 0; i < elenco.length; i++) {
        if (elenco[i] !== corrente) { vittima = elenco[i]; break; }
      }
      if (!vittima) return;
      Log.add('msg', 'La tab della stampa ' + vittima.numero + ' si è chiusa ' +
                     'da sé: se ne tengono ' + MAX + '.');
      chiudi(vittima.id);
    }
  }

  function trova(id) {
    for (var i = 0; i < elenco.length; i++) if (elenco[i].id === id) return elenco[i];
    return null;
  }

  function vaiA(nome) {
    var b = document.querySelector('.tab[data-tab="' + nome + '"]');
    if (b) b.click();
  }

  /* ========================= L'AGGIORNAMENTO ========================= */

  var ETICHETTA = {
    invio: 'in corso', pausa: 'in pausa', cambio: 'cambio penna',
    fine: 'finita', fermata: 'fermata', errore: 'errore'
  };

  /* CHI E` ANCORA LA STAMPA DEL SENDER. Non «chi sta stampando»: finche'
     non ne parte un'altra, lo stato del Sender racconta ancora questa, anche
     dopo che e' finita. Tenerli separati conta: le righe confermate
     continuano ad arrivare per un momento DOPO che la stampa e' stata
     dichiarata finita — il Sender dichiara la fine quando la macchina si
     ferma, e le ultime conferme possono seguire — e una tab che smettesse
     di ascoltare in quell'istante resterebbe ferma a meta' percorso con la
     stampa finita. L'ha trovato il banco, dove le conferme arrivano tutte
     insieme e il buco diventa grande come la stampa intera. */
  function sua(t) { return t === corrente; }

  /* Se c'e' ancora qualcosa che si muove. Decide tre cose e nient'altro: se
     raccogliere le righe del registro, se la × si puo' premere, e se ha
     senso mostrare la punta e lo stato della macchina. */
  function viva(t) {
    return t.stato === 'invio' || t.stato === 'pausa' || t.stato === 'cambio';
  }

  function aggiorna(t) {
    var s = State.data.stampa;
    if (sua(t)) {
      t.stato = s.stato;
      t.fatte = s.fatte;
    }

    var badge = document.getElementById('badge-' + t.id);
    if (badge) {
      badge.textContent = ETICHETTA[t.stato] || t.stato;
      badge.className = 'st-badge st-' + t.stato;
    }

    var quante = t.dati.righe.length;
    var pc = quante ? Math.round(t.fatte * 100 / quante) : 0;
    var barra = document.getElementById('barra-' + t.id);
    if (barra) barra.style.width = pc + '%';

    /* I TRATTI FATTI. `fatte` conta le righe confermate dalla macchina, e
       ogni segmento sa da quale riga viene: il confine fra fatto e da fare è
       una disuguaglianza, non una proporzione. */
    var fatto = [];
    for (var i = 0; i < t.perc.segmenti.length; i++) {
      if (t.perc.segmenti[i].riga >= t.fatte) break;
      if (t.perc.segmenti[i].giu) fatto.push(t.pezzi[i]);
    }
    var box = document.getElementById('vista-' + t.id);
    var path = box && box.querySelector('.st-fatto');
    if (path) path.setAttribute('d', fatto.join(''));

    /* La punta dove sta adesso: l'ultimo punto raggiunto. Sparisce quando la
       stampa non è più in corso — una punta ferma in mezzo al foglio
       direbbe che la macchina è ancora lì, e non ci è più. */
    var punta = box && box.querySelector('.st-punta');
    if (punta) {
      var q = null;
      for (i = 0; i < t.perc.segmenti.length; i++) {
        if (t.perc.segmenti[i].riga >= t.fatte) break;
        q = t.perc.segmenti[i];
      }
      var mostra = q && viva(t);
      punta.setAttribute('visibility', mostra ? 'visible' : 'hidden');
      if (q) {
        punta.setAttribute('cx', n(q.x2));
        punta.setAttribute('cy', n(q.y2));
      }
    }

    riquadroComandi(t);
    riquadroRipresa(t);
    riquadroDati(t, pc);
    accendiFoglio(t);
    riquadroCodice(t);
  }

  /* I DUE COMANDI DELLA STAMPA IN CORSO. L'etichetta si chiede a `jog.js`
     invece di ricavarla qui: è la stessa che porta il pulsante in colonna, e
     due pulsanti che dicono cose diverse sulla stessa macchina sarebbero
     peggio di un pulsante solo. */
  function riquadroComandi(t) {
    var box = document.getElementById('comandi-' + t.id);
    if (!box) return;
    var vivo = sua(t) && viva(t);
    box.hidden = !vivo;
    if (!vivo) return;
    var p = box.querySelector('[data-pausa]');
    if (p) p.textContent = Jog.etichetta();
  }

  /* IL RIQUADRO DELLA RIPRESA. Dice tre cose prima del pulsante, che sono
     le tre che si guardano stando davanti alla macchina col foglio che
     aspetta: quante righe restano, quale penna deve essere montata, e se
     serve rifare l'azzeramento o basta confermare il foglio. Cercarle nel
     registro in quel momento è il modo peggiore di trovarle. */
  function riquadroRipresa(t) {
    var box = document.getElementById('ripresa-' + t.id);
    var nota = document.getElementById('ripnota-' + t.id);
    if (!box || !nota) return;
    var r = sua(t) ? State.data.stampa.ripresa : null;
    box.hidden = !r;
    var x = document.querySelector('[data-chiudi="' + t.id + '"]');
    if (!r) {
      /* Niente più da riprendere: la × torna a costare quello che costava. */
      if (x && !x.disabled) x.title = 'Chiudi il racconto di questa stampa';
      return;
    }
    var pc = r.totale ? Math.round(r.indice * 100 / r.totale) : 0;
    var testo = (r.volontaria ? 'Fermata da te al ' : 'Caduta al ') + pc +
                '%: restano ' + r.restano + ' righe di ' + r.totale + '.';
    if (r.rifatte) testo += ' Si rifà il tratto interrotto, ' + r.rifatte +
                            ' righe che la punta ripassa senza lasciare segno.';
    if (r.penna) testo += ' Deve essere montata la penna ' +
                          esc(nomePenna(r.penna)) + '.';
    if (r.foglio && r.foglio.di > 1) testo += ' Foglio ' + r.foglio.n + ' di ' +
                                              r.foglio.di + '.';
    testo += r.volontaria && State.data.azzerata
      ? ' L\'origine è ancora valida: basta confermare il foglio.'
      : ' Prima va rifatto l\'azzeramento ai blocchi.';
    nota.textContent = testo;

    /* La × di questa tab adesso costa qualcosa, e deve dirlo prima di
       essere premuta e non dopo. */
    if (x && !x.disabled) x.title = 'Chiudi — rinunciando alla ripresa';
  }

  function durata(ms) {
    var sec = Math.round(ms / 1000);
    var m = Math.floor(sec / 60), ss = sec % 60;
    if (m < 60) return m + ' min ' + ('0' + ss).slice(-2) + ' s';
    return Math.floor(m / 60) + ' h ' + ('0' + (m % 60)).slice(-2) + ' min';
  }

  /* IL NOME DELLA PENNA, non quello del file. Nel programma il segno della
     penna porta il colore e il nome del LIVELLO — «gdc master.svg» — che
     dice da dove viene il disegno e non che cosa montare. Se quel colore è
     una delle penne in cassetto si chiama col nome che le hai dato tu:
     «blu» si capisce senza guardare, «#1f4fa8» no, e «gdc master.svg»
     nemmeno. È lo stesso ragionamento della finestra del cambio penna. */
  function nomePenna(pen) {
    if (!pen) return '—';
    var fuori = null;
    if (pen.colore && window.Artwork && Artwork.tavolozza) {
      Artwork.tavolozza().forEach(function (q) {
        if (q.colore === pen.colore) fuori = q.nome;
      });
    }
    var come = fuori || pen.nome || pen.colore || '—';
    return come + (pen.mm ? ' ' + String(pen.mm).replace('.', ',') + ' mm' : '');
  }

  function riquadroDati(t, pc) {
    var el = document.getElementById('dati-' + t.id);
    if (!el) return;
    var s = State.data.stampa, vivo = viva(t);
    var fin = t.fine || Date.now();

    var pen = null;
    for (var i = 0; i < t.perc.penne.length; i++) {
      if (t.perc.penne[i].riga < t.fatte) pen = t.perc.penne[i].penna;
    }

    var righe = [
      ['Avanzamento', pc + '%  ·  ' + t.fatte + ' righe su ' + t.dati.righe.length],
      ['Penna', pen ? (pen.colore
          ? '<span class="tinta" style="background:' + esc(pen.colore) + '"></span> '
          : '') + esc(nomePenna(pen)) : '—'],
      ['Cambi penna', t.perc.pause.length ? t.perc.pause.length : 'nessuno'],
      ['Foglio', descrizioneFoglio(t)],
      ['Durata', durata(fin - t.dati.inizio) + (t.fine ? '' : ' finora')],
      ['Macchina', vivo ? esc(State.data.machine) : '—'],
      ['Mancante', vivo && s.rimanente ? Sender.durata(s.rimanente / 1000) : '—']
    ];
    var out = '';
    for (i = 0; i < righe.length; i++) {
      out += '<div class="ro"><span>' + righe[i][0] + '</span><b>' +
             righe[i][1] + '</b></div>';
    }
    el.innerHTML = out;
  }

  /* LA FINESTRA SUL G-CODE: la riga in corso, con un po' di prima e un po'
     di dopo. Non il programma intero — sono migliaia di righe, e trovarci
     dentro quella che conta sarebbe un lavoro — e non la riga sola, che
     senza le vicine non dice dove si è. */
  var INTORNO = 9;

  function riquadroCodice(t) {
    var el = document.getElementById('code-' + t.id);
    if (!el) return;
    var k = Math.min(t.fatte, t.dati.righe.length - 1);
    var da = Math.max(0, k - INTORNO), a = Math.min(t.dati.righe.length, k + INTORNO + 1);
    var out = '';
    for (var i = da; i < a; i++) {
      var r = t.dati.righe[i], cl = 'st-r';
      if (r.indexOf('\u0000cambio-penna') === 0) { r = '— cambio penna —'; cl += ' st-r-pausa'; }
      else if (r.indexOf('\u0000penna:') === 0) {
        var d = r.slice(7).split('\u0000');
        r = '— penna: ' + (d[2] || d[0]) + (d[1] ? ' ' + d[1] + ' mm' : '') + ' —';
        cl += ' st-r-pausa';
      }
      if (i === k) cl += ' st-r-ora';
      else if (i < k) cl += ' st-r-fatta';
      out += '<div class="' + cl + '"><span class="st-n">' + (i + 1) + '</span>' +
             esc(r) + '</div>';
    }
    el.innerHTML = out;
  }

  /* QUANTE RIGHE RESTANO NEL RIQUADRO. Lo stesso numero dell'array: erano
     due tetti diversi, e uno dei due non c'era.

     IL GUASTO, misurato il 2026-11-27. L'array si fermava a 400, il DOM no:
     `insertAdjacentHTML` attaccava un `<div>` per ogni messaggio e non ne
     toglieva mai nessuno. In tredici minuti di stampa sono migliaia di
     elementi. E siccome ogni riga legge `scrollTop`, `clientHeight` e
     `scrollHeight` -- tre letture che obbligano il browser a ricalcolare la
     geometria SUBITO -- il costo di una riga cresceva col numero di righe
     gia' dentro: 0,14 ms a vuoto, 1,0 ms dopo duemila, 9,2 ms dopo
     dodicimila. Sessantacinque volte, e in totale un andamento quadratico.

     Non e' un difetto di eleganza: la pagina diventa sempre piu' lenta MAN
     MANO CHE LA STAMPA AVANZA, cioe' proprio quando non deve. Tre stampe
     sono morte al 31%, all'80% e al 97%, sempre piu' avanti via via che si
     toglieva altro carico, e questa e' l'unica cosa trovata finora che
     spieghi quella progressione. Col tetto, il costo resta quello della
     prima riga per tutta la stampa. */
  var TETTO_REG = 400;

  function registra(t, riga) {
    t.registro.push(riga);
    /* LA STESSA RIGA, ANCHE SU DISCO. Passa di qui e non da un secondo
       ascoltatore di `Log` dentro all'archivio: «di chi e' questa riga» e'
       una domanda sola, e la risposta la da' questo file. Un modulo che se
       la rifacesse per conto suo prima o poi direbbe il contrario. */
    if (window.Archivio && sua(t)) Archivio.riga(riga);
    if (t.registro.length > TETTO_REG) t.registro.shift();
    var el = document.getElementById('reg-' + t.id);
    if (!el) return;
    while (el.childElementCount >= TETTO_REG) el.removeChild(el.firstChild);
    var attaccato = el.scrollTop + el.clientHeight >= el.scrollHeight - 24;
    el.insertAdjacentHTML('beforeend',
      '<div class="log-line"><span class="log-time">' + riga.time + '</span>' +
      '<span class="log-' + riga.kind + '">' + esc(riga.text) + '</span></div>');
    /* Si scorre da sé solo se si stava guardando il fondo: chi è andato a
       rileggere una riga di mezz'ora fa non vuole essere riportato in fondo
       ogni due secondi. */
    if (attaccato) el.scrollTop = el.scrollHeight;
  }

  /* ========================= GLI AGGANCI ========================= */

  /* QUANDO NASCE UNA TAB. Non a ogni «invio»: riprendere da una pausa o da
     un cambio penna passa per lo stesso stato, e sarebbe una tab nuova per
     la stessa stampa. Nasce quando si passa da «non sta stampando» a
     «sta stampando». */
  /* UNA STAMPA NUOVA, NON UNA RIPRESA. Tutte e due arrivano a «invio» da
     uno stato fermo, e dal di fuori si somigliano: quello che le distingue
     è il numero di lavoro, che la ripresa non fa crescere. Senza questo
     confronto una ripresa aprirebbe una seconda tab per lo stesso disegno,
     lasciando la prima congelata al 42% — due racconti di una storia sola,
     e il pulsante «Riprendi» rimasto acceso in quello vecchio. */
  function partita(prima, ora) {
    if (ora !== 'invio') return false;
    if (prima !== 'fermo' && prima !== 'fine' && prima !== 'fermata' &&
        prima !== 'errore') return false;
    return !corrente || corrente.lavoro !== State.data.stampa.lavoro;
  }

  /* LA STESSA TAB CHE TORNA VIVA. Si disfa quello che la fine aveva fatto:
     la × torna bloccata, la spia si spegne, e il momento della fine non c'è
     più — se no la durata resterebbe quella di quando era caduta. */
  function ripresa(t) {
    t.fine = null;
    /* L'archivio deve disfare la stessa cosa: il suo record di questa stampa
       porta scritta una fine che non e' piu' vera. */
    if (window.Archivio) Archivio.apre(t);
    var b = document.querySelector('[data-chiudi="' + t.id + '"]');
    if (b) { b.disabled = true; b.title = 'Si chiude quando la stampa è finita'; }
    var spia = document.getElementById('spia-' + t.id);
    if (spia) spia.className = 'tab-spia';
    vaiA(t.id);
  }

  function finita(s) {
    return s === 'fine' || s === 'fermata' || s === 'errore';
  }

  function suStampa() {
    var ora = State.data.stampa.stato;

    if (partita(statoPrima, ora)) {
      var t = nuova();
      if (t) {
        /* Da qui in avanti il Sender racconta questa: la precedente si
           congela con i numeri che ha. */
        corrente = t;
        vaiA(t.id);
        Log.add('msg', 'Tab «Stampa ' + t.numero + '» aperta: lì c\'è il ' +
                       'percorso che avanza, il G-code riga per riga e tutto ' +
                       'quello che succede da adesso in poi.');
      }
    }

    /* La ripresa riaccende la tab di prima invece di aprirne una nuova. Si
       riconosce da qui: lo stato torna a «invio» con lo stesso lavoro, e la
       tab era già stata chiusa dalla fine. */
    if (corrente && ora === 'invio' && corrente.fine &&
        corrente.lavoro === State.data.stampa.lavoro) {
      ripresa(corrente);
    }

    if (corrente) {
      aggiorna(corrente);
      if (finita(ora) && !corrente.fine) {
        corrente.fine = Date.now();
        var b = document.querySelector('[data-chiudi="' + corrente.id + '"]');
        if (b) {
          b.disabled = false;
          b.title = 'Chiudi il racconto di questa stampa';
        }
        var spia = document.getElementById('spia-' + corrente.id);
        if (spia) spia.className = 'tab-spia tab-spia-' + ora;
        aggiorna(corrente);
      }
      /* L'ESITO ARCHIVIATO, E FUORI DAL «solo la prima volta» QUI SOPRA. Una
         stampa puo' finire due volte: «fine» quando la macchina si ferma, poi
         «errore» un istante dopo, quando si scopre che una riga non era mai
         arrivata. Dentro a quel `if` l'archivio avrebbe sentito solo la prima
         e sarebbe rimasto a dire «finita» di una stampa caduta. Si chiama a
         ogni stato finale; se non e' cambiato niente, l'archivio non scrive.
         Dopo `aggiorna`, perche' e' li' che `t.stato` diventa quello vero. */
      if (finita(ora) && window.Archivio) Archivio.fine(corrente);
      /* `corrente` NON si azzera qui: resta la stampa del Sender finche' non
         ne parte un'altra, e fino ad allora le righe che continuano ad
         arrivare sono ancora sue. Chi deve sapere se c'e' qualcosa che si
         muove guarda `viva()`, che e' una domanda diversa. */
    }
    statoPrima = ora;
  }

  function init() {
    State.on('stampa', suStampa);
    /* La macchina cambia stato anche quando la stampa non cambia: il
       riquadro dei dati lo dice, e deve dirlo subito. */
    State.on('machine', function () { if (corrente) aggiorna(corrente); });
    /* Il registro di una stampa raccoglie finche' quella stampa succede. La
       riga «Stampa finita» ci entra: il Sender la scrive PRIMA di cambiare
       stato, quindi quando arriva qui la stampa e' ancora viva, ed e' giusto
       che l'ultima riga del racconto sia come e' andata a finire. */
    Log.ascolta(function (riga) {
      if (corrente && viva(corrente)) registra(corrente, riga);
    });

    /* La chiusura: un ascoltatore sulla barra, perché le tab nascono e
       muoiono mentre la pagina è aperta. */
    var nav = document.querySelector('nav.tabs');
    if (nav) {
      nav.addEventListener('click', function (e) {
        var b = e.target.closest('[data-chiudi]');
        if (!b || b.disabled) return;
        e.stopPropagation();
        chiudi(b.dataset.chiudi);
      });
    }
  }

  return {
    init: init,
    /* Per il banco: quante ce ne sono, e che cosa raccontano. */
    aperte: function () {
      return elenco.map(function (t) {
        return { id: t.id, numero: t.numero, nome: t.dati.nome,
                 stato: t.stato, fatte: t.fatte,
                 righe: t.dati.righe.length,
                 tratti: t.perc.segmenti.length,
                 pause: t.perc.pause.length,
                 fogli: t.dati.fogli,
                 marcatoriFoglio: t.perc.fogli.length,
                 /* Il primo, per i controlli scritti quando il foglio era
                    uno solo: dicono ancora la verita', e cambiarli per una
                    cosa che non e' cambiata sarebbe rumore. */
                 foglio: t.dati.fogli[0] };
      });
    },
    chiudi: chiudi
  };
})();
