/* DA DOVE SI RIPARTE, quando una stampa cade a tre quarti.
 *
 * IL PROBLEMA NON È RICORDARSI IL NUMERO DI RIGA. Quello il Sender ce l'ha
 * già. Il problema è che il nostro G-code è MODALE, e per scelta: gcode.js
 * emette solo quello che cambia, perché il programma deve stare nella flash
 * dell'ESP32. Una riga del disegno, letta da sola, può essere «X120» — che
 * significa «vai a X 120 e lascia la Y dov'è», e la Y «dov'è» la sanno solo
 * le seicento righe che vengono prima. Lo stesso vale per la parola di
 * movimento (G0 o G1), per la quota Z e per la velocità F.
 *
 * Quindi non si può ripartire da una riga: si riparte da una riga DOPO aver
 * rimesso la macchina nello stato in cui il programma crede che sia. Questo
 * modulo fa esattamente due cose, e niente altro:
 *
 *   1. rilegge il programma dall'inizio fino al punto in cui è caduto,
 *      tenendo il conto dello stato modale — esattamente come lo tiene il
 *      generatore mentre lo scrive;
 *   2. restituisce l'indice da cui ripartire e il PREAMBOLO, cioè le poche
 *      righe che ridichiarano quello stato per intero.
 *
 * PERCHÉ DALL'INIZIO DEL TRATTO E NON DAL PUNTO ESATTO. A metà di un tratto
 * la punta ha già lasciato dell'inchiostro, e ripartire da lì lascia un
 * segno nel punto di giunzione: la penna si appoggia ferma, sbava, e si
 * vede. Tornando all'inizio del tratto la punta ripassa sopra una linea già
 * tracciata, che su un plotter non lascia niente. Si ridisegna qualche
 * centimetro per non avere un punto nero.
 *
 * QUELLO CHE QUESTO MODULO NON FA, ed è importante saperlo: non sa niente
 * dell'origine della macchina. Dopo un riavvio dell'ESP32 il `G92` è sparito
 * e lo zero macchina è dove capita — le coordinate qui dentro valgono solo
 * se l'operatore ha rifatto l'azzeramento ai blocchi. Quella è la procedura
 * in popup.js; qui si dà per scontato che sia stata fatta.
 */
var Ripresa = (function () {

  /* Stesso formato dei numeri del generatore: tre decimali, zeri in coda
     tolti. Non è cosmesi — le righe del preambolo devono assomigliare a
     quelle del programma, perché chi legge il registro deve poterle
     confrontare senza chiedersi se «120» e «120.000» sono lo stesso punto. */
  function n(v) {
    return (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
  }

  /* Le sentinelle del Sender viaggiano dentro `righe` con un carattere nullo
     in testa e non sono G-code: qui si riconoscono per quello e si saltano.
     Il loro contenuto — quale penna, quale foglio — non è affare di questo
     modulo: lo rilegge il Sender, che è chi lo ha scritto. L'unica che conta
     anche qui è la PAUSA, per il motivo spiegato dov'è gestita. */
  function sentinella(riga) { return riga.charCodeAt(0) === 0; }

  /* Una parola del G-code, es. parola('G1 X12.5 F3000', 'X') -> 12.5.
     Le righe arrivano già ripulite dai commenti da Sender.prepara(), quindi
     non c'è il caso di una lettera dentro a un testo libero. */
  function parola(riga, lettera) {
    var m = new RegExp(lettera + '\\s*(-?\\d*\\.?\\d+)', 'i').exec(riga);
    return m ? parseFloat(m[1]) : null;
  }

  var RE_G = /G\s*(\d+(?:\.\d+)?)/gi;

  /* Lo stato che si porta dietro la rilettura. `giu` e `zSu` non sono
     ridondanti rispetto a `z`: servono a distinguere uno spostamento a penna
     alzata — che è l'inizio di un tratto — da un movimento di disegno, e a
     sapere a che quota si può alzare in sicurezza. */
  function statoVuoto() {
    return {
      g: null,      // parola di movimento modale: 0 o 1
      x: null, y: null, z: null, f: null,
      giu: false,   // la punta è appoggiata? il programma parte sempre alzato
      zSu: null,    // l'ultima quota a penna alzata: la quota di sicurezza
      tratto: -1,   // indice dell'ultimo spostamento a penna alzata
      archi: false  // G2/G3 incontrati: vedi punto()
    };
  }

  /* UNA RIGA, APPLICATA ALLO STATO. È la stessa aritmetica di `muovi()` in
     gcode.js, letta al contrario: là si decide cosa omettere sapendo lo
     stato, qui si ricostruisce lo stato sapendo cosa è stato omesso. */
  function passo(s, riga, k) {
    if (sentinella(riga)) {
      /* IL SEGNO DEL CAMBIO PENNA AZZERA LO STATO MODALE, e qui si fa la
         stessa cosa che fa il generatore quando lo scrive. Il motivo è
         fisico: dopo quel segno il Sender porta la testina al punto home
         perché la penna si possa cambiare, quindi la macchina NON è più dove
         il programma la credeva, e il generatore riparte ridichiarando
         tutto. Se noi non azzerassimo qui, una ripresa che cade subito dopo
         un cambio penna ricostruirebbe una posizione che è di prima della
         pausa: il preambolo manderebbe la testina in un punto a caso del
         foglio. Con la punta alzata, quindi senza danno — ma è un movimento
         che non significa niente, ed è il genere di cosa che poi si cerca
         per ore. */
      if (riga.indexOf('cambio-penna') === 1) {
        s.g = null; s.x = null; s.y = null; s.z = null; s.f = null;
        s.giu = false;
      }
      return;
    }

    /* Le parole G della riga. Ce ne può essere più d'una («G90 G0 Z-18»),
       e solo quelle di movimento cambiano il modo: G4 è una pausa, G21 e
       G90 sono unità e coordinate assolute, e nessuna delle tre deve
       diventare «il modo di movimento corrente». */
    var m, mov = null;
    RE_G.lastIndex = 0;
    while ((m = RE_G.exec(riga))) {
      var v = parseFloat(m[1]);
      if (v === 0 || v === 1) mov = v;
      /* Archi. Il nostro generatore non ne emette, ma un file scritto a mano
         sì, e un G2 senza I e J ridichiarato nel preambolo sarebbe un cerchio
         sbagliato invece di un errore. Si segna e `punto()` si rifiuta. */
      if (v === 2 || v === 3) s.archi = true;
    }

    var nz = parola(riga, 'Z');
    var nx = parola(riga, 'X');
    var ny = parola(riga, 'Y');
    var nf = parola(riga, 'F');

    if (nf !== null) s.f = nf;
    if (mov !== null) s.g = mov;

    /* LA Z PRIMA DELLA X e della Y, e non è un dettaglio: se una riga le
       muovesse insieme, sapere se la punta era giù decide se quel movimento
       è uno spostamento o un tratto. Il nostro generatore non le mescola mai
       — alza, sposta, abbassa, disegna — ma l'ordine giusto costa zero. */
    if (nz !== null) {
      /* Più in alto vuol dire penna alzata. Vale perché Z è negativa e lo
         zero macchina sta in cima alla corsa del servo (vedi gcode.js): la
         quota di appoggio è sempre più bassa di quella di lavoro. Si guarda
         il VERSO del cambiamento e non il valore, così non serve sapere
         quanto valgono l'alzata e l'appoggio — che cambiano da un foglio
         all'altro quando le carte sono diverse. */
      if (s.z !== null) {
        if (nz < s.z) s.giu = true;
        else if (nz > s.z) s.giu = false;
      }
      s.z = nz;
      if (!s.giu) s.zSu = nz;
    }

    if (nx !== null || ny !== null) {
      if (!s.giu) s.tratto = k;   // spostamento a punta alzata: comincia un tratto
      if (nx !== null) s.x = nx;
      if (ny !== null) s.y = ny;
    }
  }

  function simula(righe, fino) {
    var s = statoVuoto();
    var q = Math.min(fino, righe.length);
    for (var k = 0; k < q; k++) passo(s, righe[k], k);
    return s;
  }

  /* IL PREAMBOLO. Rimette la macchina nello stato in cui il programma crede
     che sia appena prima della riga da cui si riparte — e da lì in poi il
     programma vale parola per parola, senza ritoccarne una.
     L'ordine non è libero:
       - G21 e G90 per primi, perché dopo un riavvio FluidNC è ai suoi valori
         di partenza e dare per scontato che siano i nostri è il genere di
         fiducia che costa un foglio;
       - poi la PENNA IN ALTO, prima di qualunque spostamento, se no la punta
         striscia sul disegno per tutta la traversata;
       - poi la posizione, dichiarata per intero;
       - la velocità viaggia sulla riga della posizione: F è modale, e una
         riga che la dichiara da sola funzionerebbe ma sarebbe una riga in
         più da spiegare a chi legge il registro.
     La parola di movimento si ridichiara sulla riga della posizione invece
     che da sola: un «G1» nudo senza assi è una riga che certe versioni
     accettano e altre no, e qui non serve correre quel rischio. */
  function preambolo(s) {
    var pre = ['G21', 'G90'];
    if (s.zSu !== null) pre.push('G0 Z' + n(s.zSu));
    var g = 'G' + (s.g === null ? 0 : s.g);
    var assi = '';
    if (s.x !== null) assi += ' X' + n(s.x);
    if (s.y !== null) assi += ' Y' + n(s.y);
    if (assi) {
      pre.push(g + assi + (s.f !== null ? ' F' + n(s.f) : ''));
    } else if (s.f !== null) {
      /* Nessuna posizione da ripristinare: succede quando si riparte dalla
         prima riga dopo un cambio penna, dove il generatore ha già azzerato
         tutto e la riga seguente ridichiara gli assi da sé. Resta la F. */
      pre.push('F' + n(s.f));
    }
    /* La quota, se al punto di ripartenza non era quella di alzata. Con il
       nostro generatore non capita — si riparte sempre da un confine fra due
       tratti, dove la punta è su — ma un file scritto a mano può fare
       altrimenti, e scendere è l'ultima cosa che si fa, dopo essere
       arrivati. */
    if (s.z !== null && s.z !== s.zSu) pre.push(g + ' Z' + n(s.z) +
                                                (s.f !== null ? ' F' + n(s.f) : ''));
    return pre;
  }

  /* L'INGRESSO. `righe` è il programma come lo tiene il Sender (sentinelle
     comprese), `fermata` è l'indice della prima riga che NON si sa se sia
     stata eseguita.
     Torna sempre un oggetto, mai un'eccezione: chi chiama sta già gestendo
     una stampa caduta, e un errore qui dentro sarebbe un guasto sopra un
     guasto. Quando non si può riprendere lo dice con `ok: false` e un motivo
     scritto per essere letto da una persona. */
  function punto(righe, fermata) {
    if (!righe || !righe.length) {
      return { ok: false, perche: 'Non c\'è nessun programma da riprendere.' };
    }
    var stop = Math.max(0, Math.min(fermata | 0, righe.length));
    if (stop === 0) {
      return { ok: false, perche: 'La stampa è caduta prima di cominciare: ' +
                                  'conviene rilanciarla invece di riprenderla.' };
    }

    var s = simula(righe, stop);
    if (s.archi) {
      return { ok: false, perche: 'Il programma contiene archi (G2/G3) e la ' +
                                  'ripresa non li sa ricostruire: il centro ' +
                                  'dell\'arco è relativo al punto di partenza.' };
    }

    /* Se la punta era GIÙ si torna all'inizio del tratto; se era su non c'è
       nessun tratto a metà e si riparte da dove si è smesso. */
    var indice = (s.giu && s.tratto >= 0) ? s.tratto : stop;
    var st = (indice === stop) ? s : simula(righe, indice);

    return {
      ok: true,
      indice: indice,
      preambolo: preambolo(st),
      /* Quante righe del programma si rimandano pur essendo già state
         disegnate. Serve a dirlo all'operatore: «si rifà un tratto» è
         un'informazione, «la stampa riparte» da sola non lo è. */
      rifatte: stop - indice,
      restano: righe.length - indice
    };
  }

  return { punto: punto, _simula: simula, _preambolo: preambolo };
})();
