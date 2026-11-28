/* I tre popup di inizio stampa.
 *
 * Sono tre perché misurano tre cose diverse, e nessuna delle tre si può
 * salvare nel profilo: dipendono da dove hai appoggiato il foglio oggi.
 *
 *   1. l'ORIGINE: dove sta lo zero della macchina. Si prende appoggiando i
 *      carrelli ai blocchi, a mano.
 *   2. l'ALTEZZA DI CONTATTO: a che quota la punta tocca QUESTO foglio. Un
 *      decimo di spessore di carta la sposta, e lo spessore non lo conosci.
 *   3. L'ANGOLO DEL FOGLIO: dove sta il foglio sul piano. È arbitrario: il
 *      foglio lo appoggi dove capita.
 *
 * Le prime due sono misure della macchina, la terza del lavoro — ma tutte e
 * tre valgono per questa stampa e basta, e dopo un riavvio non valgono più.
 * Per questo stanno in State e non nel profilo.
 *
 * Il programma si rigenera DOPO l'ultimo passo e non prima: l'origine del
 * foglio sposta tutte le coordinate, e l'altezza di contatto sposta la Z.
 * Mandare il G-code preparato con i valori di prima vorrebbe dire disegnare
 * da un'altra parte, o in aria.
 *
 * DAL 2026-11-07 NON SONO PIU' TRE. Sul piano i fogli possono essere nove, e
 * ognuno ha il suo angolo: i passi diventano uno per ogni foglio che sta per
 * conto suo. Quelli ACCOSTATI non li chiedono — il loro angolo si ricava da
 * quello del vicino, che e' tutto il motivo per cui l'accostamento esiste —
 * quindi nove magneti spinti uno contro l'altro restano tre passi, come
 * prima. L'altezza di contatto resta UNA, perche' nove quadrati ritagliati
 * dallo stesso cartoncino hanno lo stesso spessore; si ripete solo se la
 * spunta «i fogli sono di carte diverse» dice il contrario.
 */
var Popup = (function () {

  var box, titolo, passoEtichetta, descrizione, nota, contenitore,
      okBtn, annullaBtn, saltaBtn;
  var corrente = -1, passi = [];

  /* Quale procedura si sta facendo. Le due usano la stessa finestra e lo
     stesso motore, ma finiscono in modo diverso: quella di inizio stampa
     rigenera il programma e lo manda, quella del cambio penna riprende un
     programma che sta già aspettando. */
  var modo = 'stampa';

  /* «PIU' TARDI» DEVE RESTARE PIU' TARDI. La procedura del cambio penna si
     apre da sé quando la stampa arriva al segno; se la si chiude, non deve
     riaprirsi al respiro successivo dello stato — sarebbe un popup che non si
     riesce a chiudere. Si riapre dal pulsante Riprendi, che è il gesto con
     cui si dice «adesso sì». */
  var rimandato = false;

  /* Dove sta il servo durante il montaggio della penna nuova. Serve al tasto
     PROVA del telecomando, che è uno solo e alterna: sul vetro del
     telecomando il disegno della penna mostra già dove si trova, quindi due
     tasti che fanno il contrario l'uno dell'altro sarebbero un tasto di
     troppo. Sul popup restano due pulsanti, perché lì lo spazio c'è. */
  var pennaGiu = true;

  /* ------------------------------- i tre passi ---------------------------- */

  /* Il nome con cui un foglio si chiama dentro ai passi. */
  function nomeFoglio(f) {
    var eti = f.name && f.name !== 'Personalizzato' ? f.name : f.w + ' × ' + f.h;
    return 'foglio ' + (Fogli.indice(f.id) + 1) + ' (' + eti + ')';
  }

  function carteDiverse() {
    var c = document.getElementById('chk-carte-diverse');
    return !!(c && c.checked) && State.data.fogli.length > 1;
  }

  /* L'ALTEZZA DI CONTATTO, un passo per il foglio che tocca. `f` null vuol
     dire «una sola per tutti», che e' il caso normale. */
  function passoAltezza(f) {
    return {
      nome: f ? 'Altezza di contatto — ' + nomeFoglio(f)
              : 'Altezza di contatto col foglio',
      sezioni: { posizione: true, homing: false, assi: f ? true : false, penna: true },
      testo: (f
        ? 'Porta la punta sopra al <b>' + esc(nomeFoglio(f)) + '</b> e abbassala'
        : 'Abbassa la penna') +
             ' a piccoli passi finché la punta <b>tocca il ' +
             'foglio e lascia il segno</b>. Non serve premere: appena segna, ' +
             'sei alla quota giusta.<br><br>' +
             '<b>Il tappo.</b> Se è ancora infilato, al foglio ci arriva lui e ' +
             'la quota che leggi non è quella della punta.<br><br>' +
             'Le quote della penna sono <b>negative</b>: Z0 è in alto, dove ci ' +
             'sta il tappo, e il foglio sta intorno a Z-21,3.',
      entra: function () { if (f) Fogli.scegli(f.id); },
      /* Confermare a penna alzata è l'errore che manda in stampa un disegno
         fatto in aria, e non se ne accorge nessuno finché il foglio non esce
         bianco. Si pretende che la penna sia almeno scesa sotto metà alzata.
         La soglia si conta dal contatto NOMINALE e non da zero: zero è il
         tappo, in cima, e «z < metà alzata» lì sarebbe vero sempre. */
      pronto: function () {
        var alzata = Profile.alzataMm(), contatto = Profile.zContatto();
        if (alzata === null || contatto === null) return false;
        return State.data.pos.z < contatto + alzata / 2;
      },
      attesa: 'La penna è ancora troppo in alto: così disegneresti in aria.',
      etichetta: 'Altezza penna completata',
      esci: function () {
        var z = State.data.pos.z;
        if (f) {
          f.z = z;
          f.cartaSua = true;
          Log.add('msg', 'Altezza di contatto del ' + nomeFoglio(f) + ': Z ' +
                         z.toFixed(2) + ' mm.');
          /* La prima misura vale anche come quella generale: serve ai
             livelli che non stanno su nessun foglio misurato e al promemoria
             nell'intestazione del programma. */
          if (State.data.altezzaContatto === null) State.data.altezzaContatto = z;
        } else {
          State.data.altezzaContatto = z;
          Log.add('msg', 'Altezza di contatto per questa stampa: Z ' +
                         z.toFixed(2) + ' mm.');
        }
        alzaPenna();     // il passo finisce per definizione con la punta che tocca
        return true;
      }
    };
  }

  /* L'ANGOLO DI UN FOGLIO. Uno per ogni foglio che non e' accostato a un
     altro: quelli accostati il loro angolo ce l'hanno gia', come somma. */
  function passoAngolo(f, quanti) {
    return {
      nome: quanti > 1 ? 'Angolo del ' + nomeFoglio(f) : 'Angolo del foglio',
      sezioni: { posizione: true, homing: false, assi: true, penna: true },

      /* IL TESTO CAMBIA PERCHÉ CAMBIA IL GESTO. Con un foglio più piccolo
         della corsa si tocca il suo angolo e basta. Con un foglio più grande
         quell'angolo sta FUORI dalla corsa — la macchina non ci arriva — e
         chiedere di toccarlo sarebbe chiedere l'impossibile: è la
         configurazione che l'operatore usa davvero, coi fogli tagliati a
         mano più larghi della campata. Allora si tocca un punto qualsiasi
         del foglio che la macchina raggiunge, e si dichiara quanto quel
         punto dista dai due bordi. */
      testo: function () {
        var r = Fogli.raggiungibile(f.id);
        var quale = quanti > 1 ? ' del <b>' + esc(nomeFoglio(f)) + '</b>' : '';
        var appesi = Fogli.famiglia(f.id).length - 1;
        var coda = appesi
          ? '<br><br>Questa misura vale anche per ' +
            (appesi === 1 ? 'il foglio accostato a questo'
                          : 'i ' + appesi + ' fogli accostati a questo') +
            ': si muovono insieme, perché sono spinti uno contro l\'altro.'
          : '';
        if (!r.piuGrande) {
          return 'Porta la punta sull\'<b>angolo in basso a sinistra' + quale +
                 '</b>. Se vuoi la conferma, abbassa un attimo la penna: ' +
                 'adesso la quota di contatto la conosce, quindi un puntino te ' +
                 'lo dice.' + coda;
        }
        return '<b>Questo foglio è più grande della corsa</b>, quindi il suo ' +
               'angolo in basso a sinistra sta fuori: la macchina non ci ' +
               'arriva. Porta la punta su un punto del foglio che la macchina ' +
               'raggiunge — il più comodo è l\'angolo in basso a sinistra del ' +
               '<b>tratteggio azzurro</b> — e scrivi qui sotto quanto quel ' +
               'punto dista dal <b>bordo sinistro</b> e dal <b>bordo ' +
               'inferiore</b> del foglio, col righello sulla carta.' + coda;
      },

      /* I due scostamenti arrivano precompilati con quelli che si vedono
         già sullo schermo: nel caso normale l'operatore conferma invece di
         ricopiare, e se il foglio è nella posizione che voleva sono già
         quelli giusti. */
      extra: function () {
        var r = Fogli.raggiungibile(f.id);
        return '<div class="pop-off"><p class="muted small">Distanza del punto ' +
               'toccato dai bordi del foglio</p><div class="field-row">' +
               '<label>Dal bordo sinistro (mm) <input type="number" id="pop-off-x" ' +
               'step="0.5" value="' + (r.piuGrande ? r.dax.toFixed(0) : '0') + '"></label>' +
               '<label>Dal bordo inferiore (mm) <input type="number" id="pop-off-y" ' +
               'step="0.5" value="' + (r.piuGrande ? r.day.toFixed(0) : '0') + '"></label>' +
               '</div></div>';
      },

      /* Il foglio di cui si parla diventa quello in uso: sul piano prende il
         contorno dell'attivo, ed è l'unico modo per sapere a colpo d'occhio
         QUALE dei nove si sta misurando. */
      entra: function () { Fogli.scegli(f.id); },
      pronto: function () { return State.data.azzerata; },
      attesa: 'Serve una posizione nota.',
      etichetta: quanti > 1 ? 'Angolo di questo foglio completato'
                            : 'Inizio foglio completato',
      esci: function () {
        alzaPenna();
        /* L'angolo del foglio è il punto toccato MENO la distanza dai bordi:
           con scostamento zero si ricade esattamente nel caso di prima. */
        var dx = parseFloat((document.getElementById('pop-off-x') || {}).value);
        var dy = parseFloat((document.getElementById('pop-off-y') || {}).value);
        /* Si muove tutta la famiglia: i fogli accostati sono spinti uno
           contro l'altro, quindi la misura dice dove sta il GRUPPO. */
        Fogli.poniMisurato(f.id,
                           State.data.pos.x - (isNaN(dx) ? 0 : dx),
                           State.data.pos.y - (isNaN(dy) ? 0 : dy));
        /* Da qui quel foglio sullo schermo non è più un'ipotesi: è dove
           sta davvero, e si blocca — lui e tutti quelli accostati, che si
           sono mossi con lui. Il lucchetto nella colonna segue il foglio in
           uso, che è questo. */
        Paper.fissa(true);
        if (!controllaIngombro(f)) return false;
        return true;
      }
    };
  }

  function definisci() {
    var daMisurare = Fogli.daMisurare();
    var passi = [
      {
        nome: 'Origine della macchina',
        sezioni: { posizione: true, homing: true, assi: true, penna: false },
        /* Il promemoria del tappo sta qui, nel primo passo, perché qui c'è
           l'operatore davanti alla macchina e perché da qui in avanti ogni
           passo muove il servo. A fine stampa la penna resta in posizione
           tappo, quindi all'inizio della stampa dopo il tappo c'è. */
        testo: '<b style="color:var(--warn)">Se la penna ha il tappo, toglilo adesso.</b> ' +
               'La stampa precedente l\'ha lasciata in alto apposta per permetterti ' +
               'di metterlo, e da qui in avanti ogni passo muove la penna.<br><br>' +
               'Appoggia i due carrelli ai blocchi di riferimento, <b>a mano e ' +
               'senza forzarli</b>, poi premi «Homing completato». Quel punto — il ' +
               '<b>punto ai blocchi</b> — diventa lo zero; subito dopo la macchina ' +
               'si sposta da sola al <b>punto home</b>, qualche millimetro più in ' +
               'là, per non lasciare i carrelli appoggiati al riferimento.',
        /* La penna si alza PRIMA di qualsiasi movimento: altrimenti la punta
           striscia sul foglio per tutto il posizionamento. */
        entra: function () { alzaPenna(); },
        pronto: function () { return State.data.azzerata; },
        attesa: 'Finché non hai azzerato, la macchina non sa dove si trova.',
        etichetta: 'Origine completata',
        esci: function () { return true; }
      }
    ];

    /* L'ALTEZZA DI CONTATTO: una, o una per foglio se le carte sono
       diverse. Nel caso normale — nove quadrati dallo stesso cartoncino —
       resta un passo solo, perché misurarla nove volte sarebbe otto gesti
       per sapere otto volte lo stesso numero. */
    if (carteDiverse()) {
      State.data.fogli.forEach(function (f) { passi.push(passoAltezza(f)); });
    } else {
      passi.push(passoAltezza(null));
    }

    /* UN ANGOLO PER OGNI FOGLIO CHE STA PER CONTO SUO. Quelli accostati non
       lo chiedono: il loro angolo si ricava dal vicino, ed è tutto il
       motivo per cui l'accostamento esiste. */
    daMisurare.forEach(function (f) {
      passi.push(passoAngolo(f, daMisurare.length));
    });

    return passi;
  }

  /* Il nome di un livello arriva dal nome di un file: può contenere di
     tutto, e qui diventa HTML. */
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ------------------------- il cambio penna -------------------------- */

  /* DUE PASSI, e in mezzo ai due il servo si muove.
   *
   * 1. togli la penna vecchia — il servo è in alto, al tappo, dove c'è più
   *    spazio per sfilarla;
   * 2. il servo scende alla QUOTA DI CONTATTO DEL PROGRAMMA e ci resta;
   *    infili la penna nuova finché tocca il piano e stringi lì.
   *
   * È lo stesso gesto con cui la penna si monta la prima volta, ed è il
   * motivo per cui non c'è niente da misurare e niente da correggere nel
   * G-code: la penna si adatta al programma. Il contrario — misurare dove
   * tocca la penna nuova e spostare tutte le quote che restano — funziona
   * anche, ma è aritmetica messa a rimediare un gesto che si può fare bene.
   *
   * La differenza fra toccare il PIANO qui e il FOGLIO durante i tre popup è
   * lo spessore della carta, un decimo scarso. La banda morta del servo vale
   * 0,9 gradi, cioè 0,29 mm: quel decimo la macchina non sa nemmeno farlo.
   */

  /* La quota a cui il programma in corso appoggia la penna. Senza (un file
     caricato a mano, mai passato dai popup) si usa quella nominale del
     profilo, che è la stessa con cui la penna è stata montata la prima volta. */
  /* Quanto possono distare due punte, in millimetri. Non è una tolleranza di
     precisione: è il confine fra «penna diversa» e «hai premuto nel posto
     sbagliato». Dieci millimetri sono abbondanti per la prima e stretti per
     la seconda — il punto home dista più del doppio dall'angolo del foglio. */
  var SCARTO_MASSIMO = 10;

  function quotaContatto() {
    var v = Sender.altezzaUsata();
    return v === null ? Profile.zContatto() : v;
  }

  function passiCambioPenna() {
    return [
      {
        nome: 'Togli la penna',
        sezioni: { posizione: true, homing: false, assi: false, penna: false },
        testo: function () {
          return 'La testina è al <b>punto home</b> e la penna è in posizione ' +
                 '<b>tappo</b>, cioè tutta in alto: è lì che c\'è più spazio per ' +
                 'sfilarla.<br><br>' +
                 'Allenta i morsetti e togli la penna. Quando l\'hai tolta premi ' +
                 'il pulsante: il servo <b>scende alla quota di contatto</b> e ci ' +
                 'resta, ed è lì che monterai quella nuova.';
        },
        entra: function () {},
        /* LA PENNA NON SI TOCCA MENTRE LA TESTINA CAMMINA. La finestra si
           apre appena la stampa arriva al segno, ma in quel momento la
           macchina ha ancora in coda le ultime righe più l'alzata al tappo e
           il ritorno al punto home: sono secondi, e sono i secondi in cui
           uno allunga la mano. Il pulsante aspetta che si sia fermata.
           Scollegata il controllo non vuol dire niente — non c'è niente che
           si muova — e allora non blocca. */
        pronto: function () {
          var m = State.data.machine;
          return !State.data.connected || (m !== 'Run' && m !== 'Jog');
        },
        attesa: 'La testina sta ancora finendo: aspetta che si fermi al punto ' +
                'home prima di mettere le mani sulla penna.',
        etichetta: 'Ho tolto la penna',
        esci: function () {
          /* Il servo scende a vuoto: non c'è niente nei morsetti, niente da
             toccare. Da qui in poi quella quota non si muove più. */
          Api.penna(quotaContatto());
          return true;
        }
      },
      {
        nome: 'Monta la penna nuova',
        sezioni: { posizione: true, homing: false, assi: false, penna: false },
        testo: function () {
          var z = quotaContatto();
          /* QUALE PENNA, prima di tutto il resto. È la sola domanda che uno
             si fa aprendo questa finestra, e fino a oggi la risposta era
             nella sua testa: si guardava l'elenco dei livelli e si contava.
             Adesso la porta il programma — vedi SEGNO_PENNA in gcode.js —
             quindi vale anche per un file salvato e riaperto fra una
             settimana, quando quell'elenco non c'è più. */
          var p = Sender.penna();
          /* Se quel colore è una delle penne in cassetto, la finestra la
             chiama col nome che le ha dato l'utente: «monta la rossa» si
             capisce senza guardare, «#c8102e» no. */
          var inCassetto = null;
          if (p && p.colore && window.Artwork && Artwork.tavolozza) {
            Artwork.tavolozza().forEach(function (q) {
              if (q.colore === p.colore) inCassetto = q.nome;
            });
          }
          /* Il nome viene dal nome del file, quindi da fuori: passa da esc()
             prima di diventare HTML. Il colore no — quello il Sender lo
             accetta solo se è un «#rgb», vedi RE_PENNA. */
          return (p
            ? '<p class="quale-penna">Adesso va montata: ' +
              (p.colore
                 ? '<span class="tinta" style="background:' + p.colore + '"></span> '
                 : '') +
              '<b>' + esc(inCassetto || p.nome || p.colore || 'la prossima penna') +
              /* LO SPESSORE ACCANTO AL NOME, e non è un di più: con due nere
                 in cassetto «monta la nera» non è una risposta. Il numero
                 arriva dal programma, quindi vale anche per un file salvato
                 e riaperto fra una settimana. */
              (p.mm ? ' <span class="muted">tratto ' +
                      esc(String(p.mm).replace('.', ',')) + ' mm</span>' : '') +
              '</b>' +
              (inCassetto && p.nome ? ' <span class="muted">per ' + esc(p.nome) + '</span>' : '') +
              '</p>'
            : '') +
            'Il servo è fermo alla <b>quota di contatto</b> del programma, ' +
                 'Z' + (z === null ? '—' : z.toFixed(2)) + ': <b>non si muove più ' +
                 'da sola</b>.<br><br>' +
                 'Infila la penna nuova nei morsetti finché la <b>punta tocca il ' +
                 'piano</b> e stringi lì. È lo stesso gesto del primo montaggio, ' +
                 'e serve a questo: così il G-code che resta vale com\'è scritto, ' +
                 'senza che nessuno lo ritocchi.<br><br>' +
                 'I due pulsanti qui sotto sono per <b>provare</b>: a contatto la ' +
                 'punta deve sfiorare il piano, alzata deve staccarsene di ' +
                 'qualche millimetro. Se non torna, allenta e rifai.';
        },
        /* I due pulsanti di prova sono QUI e non nel pannello: quelli del
           pannello usano le quote NOMINALI del profilo, e la quota che conta
           adesso è quella del programma in corso, che può essere diversa di
           qualche decimo. Due pulsanti uguali che vanno in due posti diversi
           sono il modo migliore di montare una penna storta. */
        extra: function () {
          return '<div class="pop-pen"><p class="muted small">Prova la penna ' +
                 'appena montata</p><div class="btn-row">' +
                 '<button type="button" class="btn btn-small" id="pop-pen-su">' +
                 'Penna alzata</button>' +
                 '<button type="button" class="btn btn-small" id="pop-pen-giu">' +
                 'Penna a contatto</button></div></div>';
        },
        entra: function () {
          /* Entrando, il servo è sceso al contatto: lo ha fatto l'`esci` del
             passo prima, ed è il gesto con cui la penna si monta. */
          pennaGiu = true;
          var giu = document.getElementById('pop-pen-giu');
          var su = document.getElementById('pop-pen-su');
          if (giu) giu.addEventListener('click', function () { provaPenna(true); });
          if (su) su.addEventListener('click', function () { provaPenna(false); });
        },
        pronto: function () { return !!State.data.connected; },
        attesa: 'La macchina non è collegata.',
        etichetta: 'Montata — adesso ritrovo la punta',
        esci: function () {
          /* Si alza la penna PRIMA di qualsiasi movimento in X e Y: il passo
             dopo cammina sul foglio, e con la punta a contatto camminare
             vuol dire rigare il disegno che è già lì. */
          var alzata = Profile.alzataMm(), z = quotaContatto();
          if (alzata !== null && z !== null) Api.penna(z + alzata);
          return true;
        }
      },

      /* ============ TERZO PASSO: DOVE SI È SPOSTATA LA PUNTA ============
       *
       * IL PROBLEMA, visto sulla carta il 2026-11-03 stampando a due colori.
       * Due penne diverse non hanno la punta nello stesso posto: il morsetto
       * tiene il CORPO della penna, e corpi diversi portano la punta a
       * qualche decimo — a volte a qualche millimetro — l'uno dall'altra. Il
       * disegno viene a fuochi: il nero dove deve stare, il rosso spostato
       * di tutto, e la differenza si vede solo a stampa finita.
       *
       * LA Z NON È IL PROBLEMA, e non lo è per costruzione: la penna nuova si
       * monta col servo fermo alla quota del programma e si stringe quando
       * tocca. È il passo prima, ed è il motivo per cui lì non c'è niente da
       * misurare. In X e Y quel gesto non esiste: non c'è niente contro cui
       * appoggiare la punta.
       *
       * LA CORREZIONE È UNA RIGA, ed è la stessa riga con cui si azzera la
       * macchina a inizio stampa: un `G92`. Si porta la punta nuova sullo
       * stesso punto del foglio che si era toccato con la vecchia e le si
       * dice «tu sei lì». Da quel momento ogni coordinata del programma che
       * resta è spostata esattamente dello scarto fra le due punte, e non si
       * riscrive una virgola del G-code — che è l'altra strada, quella che
       * il cambio penna aveva già scartato per la Z: «aritmetica messa a
       * rimediare un gesto che si può fare bene».
       *
       * E IL SISTEMA DI COORDINATE RESTA GIUSTO DOPO, non sbagliato: da lì in
       * avanti è riferito alla penna montata, che è quella che disegna.
       */
      {
        nome: 'Ritrova la punta sul foglio',
        sezioni: { posizione: true, homing: false, assi: true, penna: true },
        testo: function () {
          var r = Paper.raggiungibile();
          var base = 'La punta della penna nuova <b>non è dove era quella di ' +
                     'prima</b>: il morsetto tiene il corpo della penna, non la ' +
                     'punta. Se non lo si corregge, il secondo colore esce ' +
                     'spostato di tutto rispetto al primo.<br><br>';
          if (!r.piuGrande) {
            return base +
                   'Porta la punta sull\'<b>angolo in basso a sinistra del ' +
                   'foglio</b>, lo stesso che hai toccato prima di far partire ' +
                   'la stampa. Per essere sicuro abbassala un attimo: il ' +
                   'puntino te lo dice.<br><br>' +
                   'Poi premi: da lì in avanti il programma si sposta dello ' +
                   'scarto fra le due punte, e il colore nuovo cade dove deve.';
          }
          return base +
                 '<b>Questo foglio è più grande della corsa</b>, quindi il suo ' +
                 'angolo sta fuori. Porta la punta su un punto del foglio che la ' +
                 'macchina raggiunge e scrivi qui sotto quanto dista dal <b>bordo ' +
                 'sinistro</b> e dal <b>bordo inferiore</b>: gli stessi due numeri ' +
                 'del terzo passo di prima, se hai toccato lo stesso punto.';
        },

        /* Gli stessi due campi del terzo passo di inizio stampa, e non per
           somiglianza: è lo stesso punto, dichiarato allo stesso modo. Qui
           però arrivano precompilati con quelli di ALLORA — il foglio non si
           è mosso, solo la penna — così nel caso normale si conferma. */
        extra: function () {
          var r = Paper.raggiungibile();
          return '<div class="pop-off"><p class="muted small">Distanza del punto ' +
                 'toccato dai bordi del foglio</p><div class="field-row">' +
                 '<label>Dal bordo sinistro (mm) <input type="number" id="pop-off-x" ' +
                 'step="0.5" value="' + (r.piuGrande ? r.dax.toFixed(0) : '0') + '"></label>' +
                 '<label>Dal bordo inferiore (mm) <input type="number" id="pop-off-y" ' +
                 'step="0.5" value="' + (r.piuGrande ? r.day.toFixed(0) : '0') + '"></label>' +
                 '</div></div>';
        },

        entra: function () {},
        pronto: function () { return !!State.data.connected && State.data.azzerata; },
        attesa: 'Serve una macchina collegata e una posizione nota.',
        etichetta: 'La punta è sul punto: correggi e riprendi',

        /* Saltare è legittimo — stessa penna rimontata, o uno scarto che non
           interessa — ma non è «non fare niente»: la stampa deve ripartire
           lo stesso, se no resta ferma con la finestra chiusa. */
        etichettaSalta: 'Riprendi senza correggere',
        salta: function () {
          Log.add('msg', 'Cambio penna senza ritrovare la punta: il programma ' +
                         'resta com\'è. Se le due punte non coincidono, il colore ' +
                         'nuovo esce spostato di quello scarto.');
          Sender.riprendiCambio();
          return true;
        },

        esci: function () {
          var dx = parseFloat((document.getElementById('pop-off-x') || {}).value);
          var dy = parseFloat((document.getElementById('pop-off-y') || {}).value);
          if (isNaN(dx)) dx = 0;
          if (isNaN(dy)) dy = 0;

          var o = State.data.sheetOrigin;
          var atteso = { x: o.x + dx, y: o.y + dy };
          var sx = State.data.pos.x - atteso.x, sy = State.data.pos.y - atteso.y;
          var scarto = Math.sqrt(sx * sx + sy * sy);

          /* IL CONTROLLO CHE IMPEDISCE IL DANNO. Due punte distano qualche
             decimo, al limite qualche millimetro: un corpo penna non è largo
             un centimetro. Uno scarto più grande non è una penna diversa, è
             un errore — il più facile di tutti, premere senza aver mosso la
             testina, che sta al punto home e darebbe venti millimetri buoni.
             Applicarlo vorrebbe dire spostare di due centimetri tutto quello
             che resta da disegnare, cioè rovinare un foglio a metà. */
          if (scarto > SCARTO_MASSIMO) {
            nota.hidden = false;
            nota.textContent = 'Da lì allo scarto ci sono ' + scarto.toFixed(1) +
              ' mm: troppi per due punte, e il programma si sposterebbe di ' +
              'altrettanto. Controlla di essere davvero sul punto giusto — il ' +
              'limite è ' + SCARTO_MASSIMO + ' mm. Se non vuoi correggere, usa ' +
              '«Riprendi senza correggere».';
            return false;
          }

          Api.dichiaraPosizione(atteso.x, atteso.y);
          Log.add('msg', 'Punta ritrovata: la penna nuova stava ' +
                  scarto.toFixed(2) + ' mm più in là (X ' + sx.toFixed(2) +
                  ', Y ' + sy.toFixed(2) + '). Le coordinate che restano sono ' +
                  'spostate di altrettanto: il G-code non è stato toccato.');
          alzaPenna();
          Sender.riprendiCambio();
          return true;
        }
      }
    ];
  }

  /* L'ingresso del cambio penna: dal pulsante Riprendi, e da sé appena la
     stampa arriva al segno. */
  /* ====================== LA RIPRESA DI UNA STAMPA CADUTA ==================
   *
   * Due passi, e sono due perché dopo una caduta mancano esattamente due
   * cose, non una di più:
   *
   *   1. DOVE STA LA MACCHINA. Se la scheda si è riavviata — ed è il modo in
   *      cui cadono le nostre stampe — il `G92` è sparito insieme allo zero
   *      macchina, quindi le coordinate del programma non vogliono dire più
   *      niente. Si rifà l'azzeramento ai blocchi, che è ripetibile perché i
   *      blocchi sono una battuta fisica.
   *   2. SE IL FOGLIO È ANCORA LÌ. Questa la macchina non la può sapere e
   *      non la saprà mai: non c'è niente, in macchina, che veda un foglio
   *      di carta. La sa solo chi è in piedi davanti al banco, e quindi si
   *      chiede a lui.
   *
   * QUELLO CHE NON SI RIFÀ, ed è il motivo per cui la ripresa è possibile:
   * l'altezza di contatto e l'angolo del foglio sono già dentro al
   * programma, cotti nelle coordinate quando è stato generato. Finché la
   * penna resta nei morsetti dov'è e il foglio resta dov'è, quelle due
   * misure valgono ancora. È per questo che il passo 2 dice di NON toccare
   * la penna: sfilarla e rimetterla sposta la quota di appoggio di quel
   * tanto che basta a disegnare in aria o a schiacciare la punta. */
  function passiRipresa() {
    var r = Sender.riprendibile();
    var quale = r && r.penna ? (r.penna.nome || r.penna.colore || '') : '';
    /* UN PASSO O DUE, e lo decide la macchina invece di una preferenza.
       Se l'hai fermata tu, `interrompi()` non ha mandato nessun reset: il
       `G92` preso sui blocchi è ancora quello, e chiedere di rifare
       l'azzeramento sarebbe un gesto inutile — di quelli che insegnano a
       premere avanti senza leggere. Ma vale solo finché l'azzeramento c'è
       davvero: se dopo la fermata è caduto anche il collegamento, `azzerata`
       si è spento e il passo torna. Si guarda lo stato di adesso, non
       l'intenzione di allora. */
    var saltaOrigine = !!(r && r.volontaria) && State.data.azzerata;
    var passi = [];
    if (!saltaOrigine) passi.push({
        nome: 'Rifai l\'azzeramento',
        sezioni: { posizione: true, homing: true, assi: true, penna: false },
        testo: function () {
          var pc = r && r.totale ? Math.round(r.indice * 100 / r.totale) : 0;
          return (r && r.volontaria
                   ? 'La stampa è ferma al <b>' + pc + '%</b>, fermata da te. ' +
                     'L\'azzeramento però adesso non c\'è: dopo la fermata è ' +
                     'caduto anche il collegamento, e se la scheda si è ' +
                     'riavviata l\'origine di prima non esiste più.'
                   : 'La stampa è caduta al <b>' + pc + '%</b>. Per riprenderla ' +
                     'la macchina deve ritrovare il suo zero: se la scheda si è ' +
                     'riavviata — ed è quello che succede quando il collegamento ' +
                     'cade di colpo — l\'origine di prima non esiste più, anche se ' +
                     'i numeri sullo schermo sembravano ancora buoni.') +
                 '<br><br>' +
                 '<b>Non toccare il foglio e non toccare la penna.</b> ' +
                 'Libera i motori, appoggia i due carrelli ai blocchi <b>a mano ' +
                 'e senza forzarli</b>, poi premi «Origine completata». I ' +
                 'blocchi sono una battuta: lo zero torna dov\'era.';
        },
        /* La penna si alza prima di qualunque movimento, come nel primo passo
           della stampa: qui in più c'è un disegno sotto, e la punta che
           striscia lo rovinerebbe proprio mentre si sta cercando di salvarlo. */
        entra: function () { alzaPenna(); },
        pronto: function () { return State.data.azzerata; },
        attesa: 'Finché non hai azzerato, la macchina non sa dove si trova.',
        etichetta: 'Origine completata',
        esci: function () { return true; }
    });
    passi.push({
        nome: 'Il foglio è ancora lì?',
        sezioni: { posizione: true, homing: false, assi: true, penna: false },
        testo: function () {
          var t = 'Il programma sa già dove cade il disegno sul foglio: ' +
                  'quelle coordinate sono state scritte quando hai toccato ' +
                  'l\'angolo, e valgono ancora <b>se il foglio non si è ' +
                  'mosso</b>. Questo la macchina non lo può vedere. Lo vedi tu.';
          if (r && r.volontaria) {
            t += ' E se l\'hai fermata per cambiare il foglio, allora si è ' +
                 'mosso: quello nuovo non è nello stesso punto a meno di un ' +
                 'decimo, e la ripresa disegnerebbe sfalsata. In quel caso ' +
                 'chiudi qui e rilancia la stampa da capo.';
          }
          if (quale) {
            t += '<br><br>Controlla anche la penna: a quel punto del programma ' +
                 'deve essere montata la <b>' + esc(quale) + '</b>, ed è quella ' +
                 'che c\'era quando la stampa è caduta. Se è ancora nei morsetti, ' +
                 '<b>lasciala dov\'è</b>: la quota di appoggio è quella con cui ' +
                 'è stata stretta, e rimontarla la sposta.';
          }
          if (r && r.rifatte) {
            t += '<br><br>Il tratto interrotto si rifà da capo (' + r.rifatte +
                 ' righe già disegnate): la punta ci ripassa sopra e non si ' +
                 'vede, mentre ripartire da metà lascerebbe un punto fermo.';
          }
          return t;
        },
        extra: function () {
          return '<div class="pop-off"><label><input type="checkbox" ' +
                 'id="pop-foglio-fermo"> Confermo che il foglio è nello stesso ' +
                 'punto di prima</label></div>';
        },
        /* La spunta non muove niente e non si può leggere dallo stato della
           macchina: va chiesto al DOM, e il pulsante si riaccende quando
           cambia. Senza questo ascolto bisognerebbe chiudere e riaprire la
           finestra per sbloccarlo. */
        entra: function () {
          var c = document.getElementById('pop-foglio-fermo');
          if (c) c.addEventListener('change', aggiorna);
        },
        pronto: function () {
          var c = document.getElementById('pop-foglio-fermo');
          return !!(c && c.checked) && State.data.azzerata;
        },
        attesa: 'Serve la conferma che il foglio non si è mosso.',
        etichetta: 'Riprendi la stampa',
        /* Come nel cambio penna: l'ultimo passo fa il lavoro qui dentro,
           perché non c'è nessun programma da rigenerare — ce n'è uno a metà
           che aspetta di ripartire. */
        esci: function () { return Sender.riparti(); }
    });
    return passi;
  }

  function ripresa() {
    if (!Sender.riprendibile()) {
      fermati('Non c\'è nessuna stampa da riprendere.');
      return;
    }
    modo = 'ripresa';
    passi = passiRipresa();
    apri(0);
  }

  function cambioPenna() {
    if (Sender.stato() !== 'cambio') return;
    rimandato = false;
    modo = 'penna';
    passi = passiCambioPenna();
    apri(0);
  }

  /* IL POPUP SI APRE DA SE'.
   *
   * Prima la stampa si fermava al cambio penna, lo scriveva nel registro, e
   * stava lì: per far comparire la procedura bisognava premere Riprendi — cioè
   * premere un pulsante che DICE di riprendere sperando che invece si fermi e
   * chieda. Il 2026-10-27, alla prima stampa a due colori vera, è stato
   * premuto con la paura che la stampa ripartisse saltando il cambio.
   *
   * Un pulsante che per essere premuto ha bisogno di sapere che non fa quello
   * che c'è scritto è un pulsante scritto male. Adesso la finestra compare da
   * sola quando il livello è finito, e Riprendi resta quello che sembra: il
   * modo di riaprirla se si è scelto «Più tardi». */
  function autoCambio() {
    if (State.data.stampa.stato !== 'cambio') { rimandato = false; return; }
    if (rimandato || !box.hidden) return;
    cambioPenna();
  }

  /* La prova della penna appena montata. `giu` dice dove portarla; senza
     argomento alterna, che è quello che fa il tasto unico del telecomando.
     Le quote sono quelle del PROGRAMMA IN CORSO e non quelle nominali del
     profilo: possono essere diverse di qualche decimo, e due comandi uguali
     che vanno in due posti diversi sono il modo migliore di montare una
     penna storta. */
  function provaPenna(giu) {
    var alzata = Profile.alzataMm(), z = quotaContatto();
    if (z === null) return;
    pennaGiu = (giu === undefined) ? !pennaGiu : !!giu;
    if (pennaGiu) Api.penna(z);
    else if (alzata !== null) Api.penna(z + alzata);
  }

  /* A che punto è la procedura della penna, per chi la deve disegnare
     altrove: 0 = togli la vecchia, 1 = monta la nuova, null = non siamo lì.
     Si risponde anche a finestra chiusa — «Più tardi» non annulla il cambio
     penna, lo rimanda, e il telecomando deve continuare a dire dove siamo. */
  function passoPenna() {
    if (Sender.stato() !== 'cambio') return null;
    if (box.hidden || modo !== 'penna') return 0;
    return corrente;
  }

  /* DOVE STA IL SERVO ADESSO, per il telecomando: il suo tasto unico deve
     dire l'AZIONE che farà — «ALZA» se la penna è giù, «ABBASSA» se è su —
     e per dirla deve sapere dove si trova. Prima c'era scritto «ABBASSA E
     ALZA», che costringeva a guardare la macchina per sapere che cosa
     sarebbe successo premendo.
     `null` fuori dal montaggio: lì la domanda non ha senso, e un `false`
     detto per comodità sul vetro diventa una parola sbagliata. */
  function pennaAlContatto() {
    return passoPenna() === 1 ? pennaGiu : null;
  }

  /* L'ingresso dal telecomando. Non reimplementa niente: apre la finestra se
     era stata rimandata, e poi preme gli stessi pulsanti.

     C'era anche un `'apri'`, che apriva e si fermava lì: lo usava il tasto
     RIPRENDI del telecomando, che però arriva quando la finestra è GIA'
     aperta al secondo passo. Era un tasto che non faceva niente, e adesso
     «riprendi» da un cambio penna entra qui come «avanti» — che la finestra
     la apre lo stesso, se era stata rimandata. */
  function daTelecomando(tasto) {
    if (Sender.stato() !== 'cambio') return false;
    if (box.hidden || modo !== 'penna') cambioPenna();
    if (tasto === 'prova') { provaPenna(); return true; }
    if (tasto === 'avanti') {
      var p = passi[corrente];
      if (!p || !p.pronto()) {
        Log.add('err', 'Dal telecomando: non ancora. ' + (p ? p.attesa : ''));
        return false;
      }
      avanti();
      return true;
    }
    return false;
  }

  function alzaPenna() {
    var alzata = Profile.alzataMm(), nominale = Profile.zContatto();
    if (alzata === null || nominale === null) return;
    /* Finché il contatto di oggi non è misurato si alza da quello nominale:
       in coordinate macchina il contatto è negativo, e partire da zero
       porterebbe la penna sopra il fine corsa invece che 3 mm dal foglio. */
    var base = State.data.altezzaContatto === null ? nominale
             : State.data.altezzaContatto;
    Api.penna(base + alzata);
  }

  /* L'unica protezione rimasta finché non ci sono i finecorsa, e si applica
     QUI: col foglio nella posizione vera, non in quella immaginata prima. */
  function controllaIngombro(soloQuesto) {
    var art = State.data.art;
    if (!art || !art.length) return true;

    /* UN FOGLIO PER VOLTA, e non e' un dettaglio: dal 2026-11-07 `art`
       tiene i tratti di piu' fogli, ciascuno nelle coordinate DEL SUO, e
       prenderne l'ingombro tutto insieme vorrebbe dire misurare una scatola
       che contiene pezzi di tre sistemi di riferimento diversi. Un numero
       che non vuol dire niente, usato per decidere se mandare in stampa.

       `soloQuesto` limita il controllo al foglio appena misurato: gli altri
       non li si e' ancora toccati, e dire «il disegno del foglio 3 esce
       dall'area» mentre si sta misurando il foglio 1 sarebbe un allarme su
       una posizione che e' ancora un'ipotesi. Alla fine, prima di
       consegnare, si guardano tutti. */
    var fo = State.data.artFoglio || [];
    var per = {};
    for (var i = 0; i < art.length; i++) {
      var fid = fo[i] || State.data.foglioAttivo;
      if (soloQuesto && fid !== soloQuesto.id) continue;
      var b = SvgImport.bbox([art[i]]);
      var g = per[fid];
      per[fid] = g ? { x0: Math.min(g.x0, b.x0), y0: Math.min(g.y0, b.y0),
                       x1: Math.max(g.x1, b.x1), y1: Math.max(g.y1, b.y1) }
                   : b;
    }

    for (var id in per) {
      var f = Fogli.trova(id);
      if (!f) continue;
      var r = Profile.stanoDentro(per[id], f.origine);
      if (r.ok) continue;
      var quale = State.data.fogli.length > 1
        ? ' del ' + nomeFoglio(f) : '';
      fermati('Con il foglio lì, il disegno' + quale + ' esce dall\'area di ' +
              'lavoro ' + r.fuori.join(' e ') + '. Sposta il foglio, o riduci ' +
              'la scala del disegno, e ricomincia.');
      return false;
    }
    return true;
  }

  /* ------------------------------ la finestra ----------------------------- */

  /* QUALE PROFILO STA PER STAMPARE. Una riga in ognuno dei tre popup di
     inizio stampa, perche' quello e' l'ultimo momento utile: dopo, la penna
     scende. I tre popup chiedono le misure DEL GIORNO — origine, altezza di
     contatto, angolo del foglio — e sono il motivo per cui si puo' stampare
     anche da un dispositivo che non ha un profilo suo; ma corse, rapporti e
     alzata della penna arrivano dal profilo, e quelli nessun popup li chiede.
     Non blocca niente: dice di chi sono i numeri e di quando.
     Nel cambio penna non c'e': quel popup si apre a stampa avviata, cioe'
     dopo che questa riga e' stata letta tre volte. */
  function rigaProfilo() {
    if (modo !== 'stampa') return '';
    return '<p class="pop-profilo' + (Profile.diFabbrica() ? ' di-fabbrica' : '') +
           '">Profilo in uso: ' + esc(Profile.provenienza()) + '.</p>';
  }

  function apri(i) {
    corrente = i;
    var p = passi[i];
    box.hidden = false;
    /* Con un passo solo «Passo 1 di 1» non dice niente: dice quello che si
       sta facendo, invece. */
    passoEtichetta.textContent = (modo === 'penna' ? 'Cambio penna — passo '
                                : modo === 'ripresa' ? 'Ripresa — passo '
                                : 'Passo ') +
                                 (i + 1) + ' di ' + passi.length;
    titolo.textContent = p.nome;
    descrizione.innerHTML = (typeof p.testo === 'function' ? p.testo() : p.testo) +
                            rigaProfilo();
    okBtn.textContent = p.etichetta;
    /* Il pulsante di scarto c'è solo dove il passo lo dichiara. */
    if (saltaBtn) {
      saltaBtn.hidden = !p.salta;
      if (p.salta) saltaBtn.textContent = p.etichettaSalta || 'Salta';
    }
    /* «Annulla la stampa» durante un cambio penna sarebbe una bugia: lì
       quel pulsante chiude la finestra e lascia la stampa ferma dov'è, col
       disegno a metà sul foglio. */
    /* «Annulla la stampa» in una ripresa sarebbe una minaccia sbagliata:
       lì annullare chiude la finestra e basta, e la stampa caduta resta
       riprendibile — il pulsante nella colonna non sparisce. */
    annullaBtn.textContent = modo === 'penna' ? 'Più tardi'
                           : modo === 'ripresa' ? 'Non adesso'
                           : 'Annulla la stampa';
    Panel.mount(contenitore, p.sezioni);
    /* Campi che appartengono al passo e non al pannello: il pannello è un
       componente condiviso, e infilarci dentro i campi di un passo lo
       legherebbe a una procedura che non è affar suo. */
    if (p.extra) contenitore.insertAdjacentHTML('beforeend', p.extra());
    p.entra();
    aggiorna();
  }

  function aggiorna() {
    if (box.hidden || corrente < 0) return;
    var p = passi[corrente];
    var ok = p.pronto();
    okBtn.disabled = !ok;
    nota.textContent = ok ? '' : p.attesa;
    nota.hidden = ok;
  }

  /* SALTARE NON È ANDARE AVANTI A VUOTO. Il passo che si salta ha comunque
     qualcosa da fare — quello della punta deve far ripartire la stampa — e
     saltarlo senza quello lascerebbe la macchina ferma per sempre con la
     finestra chiusa. Per questo `salta` è una funzione e non un `true`. */
  function salta() {
    var p = passi[corrente];
    if (!p || !p.salta) return;
    if (p.salta() === false) return;
    if (corrente + 1 < passi.length) { apri(corrente + 1); return; }
    chiudi();
    if (modo === 'stampa') consegna();
  }

  function avanti() {
    var p = passi[corrente];
    if (!p.pronto()) return;
    if (p.esci() === false) return;
    if (corrente + 1 < passi.length) { apri(corrente + 1); return; }
    chiudi();
    /* La consegna è la fine dei tre passi di INIZIO STAMPA. Il cambio penna
       ha già fatto quello che doveva nel suo ultimo `esci`: lì non c'è
       nessun programma da rigenerare e da mandare — ce n'è uno a metà che
       sta aspettando. */
    if (modo === 'stampa') consegna();
  }

  function chiudi() {
    box.hidden = true;
    corrente = -1;
    contenitore.innerHTML = '';
  }

  function fermati(motivo) {
    chiudi();
    Log.add('err', motivo);
    window.alert(motivo);
  }

  /* Ultimo passo: il programma si rigenera con l'origine del foglio e l'altezza
     di contatto appena misurate, e solo allora si manda. */
  function consegna() {
    /* Adesso tutti i fogli hanno la loro posizione vera: il controllo
       dell'ingombro si rifà su tutti, non solo su quello appena misurato. */
    if (!controllaIngombro()) return;
    Artwork.prepare();
    Log.add('msg', 'Le tre misure sono dentro: programma rigenerato con il ' +
                   'foglio a X ' + State.data.sheetOrigin.x.toFixed(1) +
                   ' Y ' + State.data.sheetOrigin.y.toFixed(1) + '.');
    Artwork.invia();
  }

  /* ------------------------------- l'ingresso ----------------------------- */

  /* Prima dei popup, i controlli che non hanno senso rimandare: un profilo
     incompleto non si scopre a metà procedura, col foglio già in macchina. */
  function avviaStampa() {
    var blocchi = Profile.verifica().filter(function (v) { return v.gravita === 'blocco'; });
    if (blocchi.length) {
      fermati('Non si può stampare: ' + blocchi.map(function (v) { return v.testo; }).join(' '));
      return;
    }
    if (!State.data.art || !State.data.art.length) {
      fermati('Non c\'è nessun disegno preparato.');
      return;
    }
    /* UN RIEMPIMENTO SEGNATO «DA RIFARE» NON SI STAMPA. Vuol dire che il suo
       contorno e' cambiato e il tratteggio e' ancora quello di prima: un
       foglio stampato da una ricetta vecchia e' il genere di bugia che si
       scopre a penna in mano. Normalmente il segno dura un istante -- il
       ricalcolo parte al rilascio del gesto -- e arriva qui solo quando il
       ricalcolo NON e' riuscito, cioe' quando il contorno si e' aperto. */
    var vecchi = (window.Artwork && Artwork.daRifare) ? Artwork.daRifare() : [];
    if (vecchi.length) {
      fermati('Non si può stampare: ' + vecchi.length + ' riempiment' +
              (vecchi.length === 1 ? 'o è' : 'i sono') + ' da rifare — il ' +
              'contorno è cambiato dopo. Apri l\'editor sul disegno e ' +
              'chiudi il contorno, oppure butta il riempimento.');
      return;
    }
    modo = 'stampa';
    passi = definisci();
    apri(0);
  }

  function init() {
    box = document.getElementById('modal');
    titolo = document.getElementById('modal-titolo');
    passoEtichetta = document.getElementById('modal-passo');
    descrizione = document.getElementById('modal-desc');
    nota = document.getElementById('modal-nota');
    contenitore = document.getElementById('modal-panel');
    okBtn = document.getElementById('modal-ok');
    annullaBtn = document.getElementById('modal-annulla');
    saltaBtn = document.getElementById('modal-salta');
    if (saltaBtn) saltaBtn.addEventListener('click', salta);

    okBtn.addEventListener('click', avanti);
    annullaBtn.addEventListener('click', function () {
      var cambio = Sender.stato() === 'cambio';
      var inRipresa = modo === 'ripresa';
      chiudi();
      if (inRipresa) {
        Log.add('msg', 'Ripresa rimandata: la stampa caduta resta lì, e il ' +
                       'pulsante «Riprendi questa stampa» con lei.');
        return;
      }
      /* Annullare durante un cambio penna non annulla la stampa: la lascia
         ferma dov'è. Il disegno è a metà sul foglio, e buttarlo via perché si
         è premuto «Annulla» sarebbe la cosa più costosa che questo pulsante
         possa fare. */
      if (cambio) rimandato = true;
      Log.add('msg', cambio
        ? 'Cambio penna rimandato: la stampa resta ferma dov\'è. ' +
          'Premi Riprendi quando sei pronto e la procedura si riapre.'
        : 'Stampa annullata.');
    });

    /* Le condizioni dei tre passi dipendono dallo stato della macchina, quindi
       il pulsante di conferma si riaccende da sé quando la condizione è vera:
       nessuno deve chiudere e riaprire il popup per sbloccarlo. */
    State.on('pos', aggiorna);
    State.on('azzerata', aggiorna);
    State.on('motoriLiberi', aggiorna);
    /* Anche `machine`: il primo passo del cambio penna aspetta che la
       testina si fermi, e «ferma» è una cosa che si legge da lì. */
    State.on('machine', aggiorna);
    State.on('stampa', autoCambio);
  }

  return { init: init, avviaStampa: avviaStampa, chiudi: chiudi,
           cambioPenna: cambioPenna, ripresa: ripresa,
           passoPenna: passoPenna, pennaGiu: pennaAlContatto,
           telecomando: daTelecomando };
})();
