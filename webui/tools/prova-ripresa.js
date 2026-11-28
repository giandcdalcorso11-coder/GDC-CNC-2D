/* Il collaudo della RIPRESA DI UNA STAMPA CADUTA.
 *
 * QUELLO CHE QUESTA PROVA ESISTE PER DIMOSTRARE, in una frase: che riprendere
 * a tre quarti disegna la stessa identica cosa che avrebbe disegnato una
 * stampa mai caduta. Non «si riapre la finestra», non «il pulsante compare»:
 * che le coordinate siano le stesse, riga per riga, fino alla fine.
 *
 * Perché il rischio è tutto lì. Il nostro G-code è modale — gcode.js emette
 * solo quello che cambia, per stare nella flash dell'ESP32 — quindi una riga
 * come «X120» significa «e la Y resta dov'è», dove «dov'è» è il risultato di
 * seicento righe precedenti. Ripartire da una riga qualsiasi senza
 * ricostruire quel contesto produce un disegno che SEMBRA giusto e cade a
 * qualche centimetro di distanza. È un difetto che non fa rumore: nessun
 * errore, nessun allarme, solo un foglio sbagliato.
 *
 * Per questo il controllo centrale qui dentro (il numero 6) non guarda il
 * preambolo: ESEGUE il programma ripreso contro quello originale e confronta
 * gli stati uno per uno. Un preambolo plausibile ma sbagliato lo fa cadere.
 *
 * Ogni controllo qui dentro e' stato provato ROMPENDO IL CODICE DI PROPOSITO.
 * Vedi tools/rompi.py.
 *
 * Uso:  node webui/tools/prova-ripresa.js
 */
const path = require('path');
const { chromium } = require('playwright');

const PAGINA = 'file://' + path.resolve(__dirname, '..', 'dist', 'cnc2d-ui.html');

let guai = 0;
function ok(nome, vero, extra) {
  console.log((vero ? 'ok  ' : 'KO  ') + nome + (extra ? '   ' + extra : ''));
  if (!vero) guai++;
}

/* Un programma piccolo ma con dentro tutte le insidie vere:
     - la parola di movimento omessa (riga 6: «X30 Y30» senza G0, perché il
       modo è già G0 dalla riga prima);
     - una coordinata omessa (riga 11: «Y50», con la X che resta quella di
       prima — è il caso che fa sbagliare di un centimetro);
     - la F dichiarata una volta sola e poi modale;
     - tre tratti, quindi due confini su cui si può cadere.
   Le quote: alzata Z-18, appoggio Z-21, come sulla macchina vera. */
const PROG = [
  'G21',                 // 0
  'G90',                 // 1
  'G0 Z-18',             // 2   penna su
  'G0 X10 Y10 F3000',    // 3   spostamento: comincia il tratto A
  'G1 Z-21 F1000',       // 4   penna giù
  'G1 X20 Y10 F800',     // 5   disegna
  'X20 Y20',             // 6   ...senza la G, modale
  'G0 Z-18',             // 7   penna su: finisce A
  'X40 Y40 F3000',       // 8   spostamento: comincia il tratto B
  'G1 Z-21 F1000',       // 9
  'G1 X50 Y40 F800',     // 10
  'Y50',                 // 11  ...senza la X, modale: l'insidia vera
  'X40 Y50',             // 12
  'G0 Z-18',             // 13  penna su: finisce B
  'X70 Y70 F3000',       // 14  comincia il tratto C
  'G1 Z-21 F1000',       // 15
  'G1 X80 Y80 F800',     // 16
  'G0 Z-18',             // 17
  'M2'                   // 18
].join('\n');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e)));
  await page.goto(PAGINA);
  await page.waitForTimeout(300);

  /* ============== 1-5. il calcolo del punto di ripresa, da solo ============ */

  let r = await page.evaluate((testo) => {
    const righe = Sender.prepara(testo);
    /* Caduta a metà del tratto B: la riga 11 è «Y50», quella che da sola non
       sa dove sta la X. */
    return { righe: righe, p: Ripresa.punto(righe, 12) };
  }, PROG);

  ok('caduta a punta giu\': si torna all\'inizio del tratto, non a meta\'',
     r.p.ok === true && r.p.indice === 8,
     'indice ' + r.p.indice + ' (atteso 8, lo spostamento che apre il tratto B)');

  ok('dice quante righe gia\' disegnate si rifanno',
     r.p.rifatte === 4, r.p.rifatte + ' righe');

  ok('il preambolo comincia da unita\' e coordinate assolute',
     r.p.preambolo[0] === 'G21' && r.p.preambolo[1] === 'G90',
     r.p.preambolo.join(' | '));

  ok('il preambolo alza la penna PRIMA di spostarsi',
     /^G0 Z-18$/.test(r.p.preambolo[2]) &&
     r.p.preambolo.slice(3).some((l) => /X/.test(l)),
     r.p.preambolo.join(' | '));

  ok('il preambolo dichiara X e Y per intero, non solo quella che cambiava',
     r.p.preambolo.some((l) => /X20/.test(l) && /Y20/.test(l)),
     r.p.preambolo.join(' | '));

  /* ============ 6. LA PROVA VERA: stesse coordinate, riga per riga ========= */

  r = await page.evaluate((testo) => {
    const righe = Sender.prepara(testo);

    /* Lo stato della macchina dopo ogni riga, usando lo stesso lettore del
       modulo: se il lettore sbagliasse, sbaglierebbe in tutte e due le
       tracce e il confronto non direbbe niente — ma il lettore ha i suoi
       controlli qui sopra, e quello che si prova QUI è il preambolo. */
    function traccia(lista) {
      const out = [];
      for (let k = 1; k <= lista.length; k++) {
        const s = Ripresa._simula(lista, k);
        out.push([s.g, s.x, s.y, s.z, s.f].join(','));
      }
      return out;
    }

    const esiti = [];
    /* Si prova a cadere a OGNI riga del programma, non in un punto scelto
       bene: un preambolo può essere giusto per il caso che si è immaginato e
       sbagliato per quello accanto. */
    for (let stop = 1; stop <= righe.length; stop++) {
      const p = Ripresa.punto(righe, stop);
      if (!p.ok) { esiti.push({ stop: stop, saltato: p.perche }); continue; }
      const originale = traccia(righe);
      const ripresa = traccia(p.preambolo.concat(righe.slice(p.indice)));
      const quante = righe.length - p.indice;
      const a = originale.slice(righe.length - quante).join(' / ');
      const b = ripresa.slice(ripresa.length - quante).join(' / ');
      esiti.push({ stop: stop, indice: p.indice, uguale: a === b, a: a, b: b });
    }
    return esiti;
  }, PROG);

  const diversi = r.filter((e) => e.uguale === false);
  ok('da QUALUNQUE riga, il disegno ripreso e\' identico all\'originale',
     diversi.length === 0,
     diversi.length ? 'cade a stop=' + diversi[0].stop + ': «' + diversi[0].b +
                      '» invece di «' + diversi[0].a + '»'
                    : r.length + ' punti di caduta provati');

  /* ================= 7-9. i casi in cui non si riprende =================== */

  r = await page.evaluate(() => {
    const conPausa = Sender.prepara(
      ['G21', 'G90', 'G0 Z-18', 'G0 X10 Y10 F3000', 'G1 Z-21 F1000',
       'G1 X20 Y20 F800', 'G0 Z-18', ';PAUSA',
       'G0 X90 Y90 F3000', 'G1 Z-21 F1000', 'G1 X95 Y95 F800'].join('\n'));
    const archi = Sender.prepara(['G21', 'G90', 'G0 X0 Y0', 'G2 X10 Y10 I5 J0'].join('\n'));
    return {
      /* Si cade sulla PRIMA riga dopo il cambio penna, e il punto esatto
         conta: una riga piu' avanti il programma ha gia' ridichiarato la
         posizione da se', e il difetto — uno stato modale non azzerato —
         resterebbe coperto proprio dalla riga che doveva scoprirlo. */
      dopoPausa: Ripresa.punto(conPausa, 8),
      archi: Ripresa.punto(archi, 4),
      subito: Ripresa.punto(Sender.prepara('G21\nG90\nG0 X1 Y1'), 0)
    };
  });

  ok('dopo un cambio penna il preambolo non ripropone la posizione vecchia',
     r.dopoPausa.ok === true &&
     !r.dopoPausa.preambolo.some((l) => /X20|Y20/.test(l)),
     r.dopoPausa.preambolo.join(' | '));

  ok('un programma con archi si rifiuta invece di indovinare',
     r.archi.ok === false && /G2/.test(r.archi.perche), r.archi.perche);

  ok('caduta prima di cominciare: si rilancia, non si riprende',
     r.subito.ok === false, r.subito.perche);

  /* =============== 10-16. la stampa vera che cade e riparte =============== */

  await page.evaluate(() => Api.connect());
  await page.waitForTimeout(200);

  /* Si fa cadere il collegamento come cade davvero: la promessa della riga
     in volo viene rifiutata. Non si chiama `fallita` a mano — passare per la
     porta di servizio proverebbe una strada che la macchina vera non fa. */
  r = await page.evaluate((testo) => {
    /* I comandi mandati si raccolgono dall'orecchio del registro, che e' la
       via pubblica: leggere l'array interno di Log vorrebbe dire che la
       prova dipende da come e' fatto dentro invece che da cosa fa. */
    window.__cmd = [];
    Log.ascolta(function (riga) { if (riga.kind === 'cmd') window.__cmd.push(riga.text); });
    /* OGNI RIGA CHE ESCE SI ANNOTA, e il registro non basta: le righe del
       programma passano per `sendMuto`, che per definizione non scrive nel
       registro — se no mezz'ora di disegno sarebbero settemila righe da
       scorrere. L'unico modo di vedere che cosa e' stato mandato davvero e'
       guardare la porta da cui esce. */
    window.__inviate = [];
    const vero = Api.sendMuto;
    let n = 0, caduta = false;
    Api.sendMuto = function (riga) {
      window.__inviate.push(riga);
      if (!caduta && ++n === 9) {
        caduta = true;                    // una caduta sola, poi si riprende
        window.__inviate.pop();           // questa non e' mai arrivata
        return Promise.reject(new Error('collegamento caduto'));
      }
      return vero(riga);
    };
    State.data.azzerata = true;
    State.data.altezzaContatto = -21;
    Sender.avvia(testo, 'prova della ripresa');
    return true;
  }, PROG);
  await page.waitForTimeout(500);

  r = await page.evaluate(() => {
    const c = Sender.riprendibile();
    return {
      stato: Sender.stato(),
      c: c ? { indice: c.indice, totale: c.totale, rifatte: c.rifatte,
               pre: c.preambolo.length } : null,
      riga: [...document.querySelectorAll('[id^="ripresa-"]')]
              .filter((e) => !e.hidden).length,
      nota: [...document.querySelectorAll('[id^="ripnota-"]')]
              .map((e) => e.textContent).join(''),
      azzerata: State.data.azzerata
    };
  });

  ok('una stampa caduta resta riprendibile invece di sparire',
     r.stato === 'errore' && r.c !== null,
     r.stato + (r.c ? ', riparte da ' + r.c.indice + ' di ' + r.c.totale : ''));

  ok('il pulsante compare nella tab della stampa, e in una sola',
     r.riga === 1 && /restano \d+ righe/.test(r.nota), r.riga + ' riquadri: ' + r.nota);

  /* L'azzeramento perso si prova piu' sotto, su una pagina con un socket
     finto: in modalita' finta il socket non esiste e `onclose` non c'e'
     niente che lo chiami. Qui si mette la macchina nello stato in cui una
     caduta vera l'avrebbe lasciata -- non azzerata -- e si guarda che la
     procedura se ne accorga. */
  await page.evaluate(() => { State.set('azzerata', false); Api.connect(); });
  await page.waitForTimeout(200);
  await page.evaluate(() => { Popup.ripresa(); });
  await page.waitForTimeout(150);

  r = await page.evaluate(() => ({
    aperta: !document.getElementById('modal').hidden,
    passo: document.getElementById('modal-passo').textContent,
    titolo: document.getElementById('modal-titolo').textContent,
    okDisabilitato: document.getElementById('modal-ok').disabled
  }));
  ok('la ripresa chiede prima di tutto di rifare l\'azzeramento',
     r.aperta === true && /di 2/.test(r.passo) && r.okDisabilitato === true,
     '«' + r.titolo + '», ' + r.passo);

  await page.evaluate(() => { State.set('azzerata', true); });
  await page.waitForTimeout(100);
  await page.click('#modal-ok');
  await page.waitForTimeout(150);

  r = await page.evaluate(() => ({
    titolo: document.getElementById('modal-titolo').textContent,
    spunta: !!document.getElementById('pop-foglio-fermo'),
    okDisabilitato: document.getElementById('modal-ok').disabled
  }));
  ok('il secondo passo chiede il foglio e non lascia passare senza conferma',
     r.spunta === true && r.okDisabilitato === true, '«' + r.titolo + '»');

  await page.check('#pop-foglio-fermo');
  await page.waitForTimeout(100);
  r = await page.evaluate(() => document.getElementById('modal-ok').disabled);
  ok('spuntata la conferma, il pulsante si accende', r === false);

  const tabPrima = await page.evaluate(() => Stampe.aperte().length);
  const atteso = await page.evaluate(() => {
    /* Si segna dove finisce quello che e' stato mandato FINORA, cosi' dopo
       si guarda solo quello che manda la ripresa. Contare dall'inizio
       mescolerebbe i comandi della stampa caduta con quelli della ripresa, e
       una ripresa che ricomincia da capo passerebbe lo stesso. */
    window.__segno = window.__inviate.length;
    return Sender.riprendibile().indice;
  });
  await page.click('#modal-ok');
  await page.waitForTimeout(400);

  r = await page.evaluate(() => ({
    stato: Sender.stato(),
    stampa: State.data.stampa,
    resta: !!Sender.riprendibile(),
    riga: [...document.querySelectorAll('[id^="ripresa-"]')]
            .filter((e) => !e.hidden).length,
    cmd: window.__cmd.slice(),
    inviate: window.__inviate.slice(),
    segno: window.__segno
  }));
  /* IL CONTROLLO CHE CONTA: non quante righe dice di aver fatto, ma quali
     comandi sono usciti davvero. Una ripresa che ricominciasse da capo
     direbbe gli stessi numeri sull'avanzamento e manderebbe il doppio dei
     comandi, disegnando due volte la meta' gia' fatta. */
  const mandati = r.inviate.slice(r.segno);
  /* La coda attesa, scritta a mano: il preambolo piu' le righe dalla 8 in
     poi. Scriverla invece di ricavarla dal codice e' voluto — un'attesa
     calcolata con le stesse funzioni che si stanno provando concorderebbe
     anche quando tutte e due sbagliano. */
  const ATTESA = ['G21', 'G90', 'G0 Z-18', 'G0 X20 Y20 F800',
                  'X40 Y40 F3000', 'G1 Z-21 F1000', 'G1 X50 Y40 F800',
                  'Y50', 'X40 Y50', 'G0 Z-18',
                  'X70 Y70 F3000', 'G1 Z-21 F1000', 'G1 X80 Y80 F800',
                  'G0 Z-18', 'M2'];
  ok('la ripresa manda il preambolo e poi esattamente la coda, niente altro',
     mandati.join('\n') === ATTESA.join('\n'),
     mandati.length + ' righe: ' + mandati.join(' | '));

  ok('ripreso, non c\'e\' piu\' niente da riprendere e il pulsante sparisce',
     r.resta === false && r.riga === 0, r.riga + ' riquadri visibili');

  const tabDopo = await page.evaluate(() => Stampe.aperte().length);
  ok('la ripresa continua nella stessa tab, non ne apre una seconda',
     tabDopo === tabPrima, tabPrima + ' prima, ' + tabDopo + ' dopo');
  /* Il preambolo deve essere PASSATO alla macchina, non solo calcolato: è la
     differenza fra una ripresa giusta e una ripresa che disegna altrove. */
  ok('il preambolo si vede nel registro, non solo nei comandi',
     r.cmd.indexOf('G21') >= 0 && r.cmd.indexOf('G90') >= 0 &&
     r.cmd.some((c) => /^G0 Z-18$/.test(c)),
     r.cmd.slice(0, 6).join(' | '));

  /* CHIUDERE LA TAB DI UNA STAMPA RIPRENDIBILE VUOL DIRE RINUNCIARE, e
     dev'essere una cosa che si sceglie, non che capita: l'istantanea vive
     nel Sender, ma senza quella tab non resta nessun posto da cui farla
     ripartire. */
  let chiesto = 0;
  page.on('dialog', (d) => { chiesto++; d.accept(); });
  r = await page.evaluate((testo) => {
    const vero = Api.sendMuto;
    let n = 0, giu = false;
    Api.sendMuto = function (riga) {
      if (!giu && ++n === 7) { giu = true; Api.sendMuto = vero;
                               return Promise.reject(new Error('caduta per la chiusura')); }
      return vero(riga);
    };
    Sender.avvia(testo, 'da chiudere');
  }, PROG);
  await page.waitForTimeout(500);
  r = await page.evaluate(() => {
    const viste = Stampe.aperte();
    const ultima = viste[viste.length - 1];
    const c = !!Sender.riprendibile();
    const titolo = (document.querySelector('[data-chiudi="' + ultima.id + '"]') || {}).title;
    document.querySelector('[data-chiudi="' + ultima.id + '"]').click();
    return { ripresaPrima: c, titolo: titolo,
             tabVia: !document.getElementById('tab-' + ultima.id),
             ripresaDopo: !!Sender.riprendibile() };
  });
  ok('la × avverte che chiudendo si rinuncia alla ripresa',
     r.ripresaPrima === true && /ripresa/i.test(r.titolo || ''), r.titolo);
  /* L'avviso nel suggerimento non basta: chiudere butta via mezz'ora di
     macchina, e dev'essere un gesto confermato. */
  ok('e prima di buttarla via lo chiede', chiesto === 1,
     chiesto + ' domande');
  ok('chiusa la tab, l\'istantanea si butta invece di restare orfana',
     r.tabVia === true && r.ripresaDopo === false,
     'tab via ' + r.tabVia + ', ripresa ' + r.ripresaDopo);

  /* SERVE UNA SECONDA CADUTA, e non è pignoleria: dopo la ripresa qui sopra
     non c'è più nessuna istantanea da cancellare, quindi un controllo fatto
     adesso direbbe «è sparita» anche se il codice non la cancellasse mai.
     Ci era cascato: la mutazione che toglie l'azzeramento non veniva vista. */
  await page.waitForTimeout(600);
  await page.evaluate((testo) => {
    const vero = Api.sendMuto;
    let n = 0, giu = false;
    Api.sendMuto = function (riga) {
      if (!giu && ++n === 5) { giu = true; Api.sendMuto = vero;
                               return Promise.reject(new Error('seconda caduta')); }
      return vero(riga);
    };
    Sender.avvia(testo, 'seconda prova');
  }, PROG);
  await page.waitForTimeout(500);
  const dopoCaduta = await page.evaluate(() => !!Sender.riprendibile());
  r = await page.evaluate((testo) => {
    Sender.avvia(testo, 'stampa nuova');
    return !!Sender.riprendibile();
  }, PROG);
  ok('una stampa nuova chiude il discorso su quella caduta prima',
     dopoCaduta === true && r === false,
     'caduta: ' + dopoCaduta + ', dopo la stampa nuova: ' + r);

  ok('nessun errore in console', errori.length === 0, errori.join(' | '));

  /* ========== 17. la caduta del collegamento spegne l'azzeramento ==========
   *
   * Serve un socket, quindi serve una pagina a parte: in modalita' finta
   * `connect()` non ne apre nessuno e `onclose` non esiste. Qui si mette un
   * WebSocket finto che si lascia chiudere a comando, che e' l'unico modo di
   * provare la strada vera invece di chiamare il gestore dalla porta di
   * servizio. */
  const p2 = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await p2.addInitScript(() => {
    window.WebSocket = function () {
      window.__ws = this;
      this.readyState = 1;
      this.send = function () {};
      this.close = function () {};
      const me = this;
      setTimeout(function () { if (me.onopen) me.onopen(); }, 10);
    };
    window.WebSocket.prototype = {};
  });
  await p2.goto(PAGINA);
  await p2.waitForTimeout(300);

  r = await p2.evaluate(async () => {
    const aspetta = (ms) => new Promise((x) => setTimeout(x, ms));
    State.set('mock', false);
    Api.connect();
    await aspetta(200);
    State.set('azzerata', true);
    try { window.__ws.onclose({ code: 1006, wasClean: false }); }
    catch (e) { window.__esploso = String(e); }
    await aspetta(150);
    return { azzerata: State.data.azzerata,
             esploso: window.__esploso || '',
             detto: [...document.querySelectorAll('#log-view .log-line')]
                      .map((x) => x.textContent)
                      .filter((t) => /azzeramento/i.test(t)).length };
  });
  ok('il collegamento che cade spegne l\'azzeramento e lo dice',
     r.azzerata === false && r.detto > 0 && !r.esploso,
     'azzerata ' + r.azzerata + ', righe che lo dicono ' + r.detto + ' ' + r.esploso);

  /* ============ 18-21. l'INTERRUZIONE VOLONTARIA, sulla strada vera =======
   *
   * Questa parte NON si può provare in modalità finta, ed è il motivo per
   * cui ha una pagina sua. In finta `sendMuto` risponde subito e la coda di
   * Api è sempre vuota, quindi `Api.svuota()` non rifiuta niente: la strada
   * che la macchina vera percorre — una trentina di righe in coda che
   * vengono buttate, e i loro rifiuti che tornano indietro — lì non esiste.
   * È esattamente il caso in cui un banco può dire la verità su qualcosa che
   * sulla macchina va in un altro modo, e infatti ci era sfuggito: fino al
   * 2026-11-28 premere «Interrompi» finiva in «Interrotta da un errore alla
   * riga 1», perché quei rifiuti arrivavano a `fallita()`. */
  const p3 = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await p3.addInitScript(() => {
    window.WebSocket = function () {
      window.__ws = this;
      this.readyState = 1;
      const me = this;
      this.close = function () {};
      this.send = function (d) {
        const t = String(d);
        /* I caratteri real-time (`?`, `!`, `~`) non sono righe e non vanno
           confermati: un «ok» di troppo sfaserebbe tutta la fila. */
        if (t.length <= 1) {
          if (t === '?') setTimeout(() => me.onmessage &&
            me.onmessage({ data: '<Run|MPos:0.000,0.000,0.000|FS:0,0>\n' }), 5);
          return;
        }
        /* La risposta tarda quaranta millisecondi, come una macchina che
           lavora: è quel ritardo che fa esistere una coda da buttare. */
        setTimeout(() => me.onmessage && me.onmessage({ data: 'ok\n' }), 40);
      };
      setTimeout(function () { if (me.onopen) me.onopen(); }, 10);
    };
    window.WebSocket.prototype = {};
  });
  await p3.goto(PAGINA);
  await p3.waitForTimeout(300);

  r = await p3.evaluate(async () => {
    const aspetta = (ms) => new Promise((x) => setTimeout(x, ms));
    State.set('mock', false);
    Api.connect();
    await aspetta(250);
    State.set('azzerata', true);
    State.data.altezzaContatto = -21;
    const righe = ['G21', 'G90', 'G0 Z-18'];
    for (let k = 0; k < 400; k++) {
      righe.push('G0 X' + k + ' Y' + k + ' F3000');
      righe.push('G1 Z-21 F1000');
      righe.push('G1 X' + (k + 5) + ' Y' + (k + 5) + ' F800');
      righe.push('G0 Z-18');
    }
    Sender.avvia(righe.join('\n'), 'stampa da fermare');
    await aspetta(900);
    const prima = { stato: Sender.stato(), coda: Api.inCoda() };
    Sender.interrompi();
    await aspetta(400);
    const c = Sender.riprendibile();
    return {
      prima: prima,
      stato: Sender.stato(),
      volontaria: c ? c.volontaria : null,
      indice: c ? c.indice : null,
      nota: [...document.querySelectorAll('[id^="ripnota-"]')]
              .map((e) => e.textContent).join('')
    };
  });

  ok('al momento dell\'interruzione c\'era davvero una coda da buttare',
     r.prima.stato === 'invio' && r.prima.coda > 0,
     r.prima.stato + ', ' + r.prima.coda + ' righe in coda');

  ok('«Interrompi» resta «fermata» e non diventa «errore»',
     r.stato === 'fermata', r.stato);

  ok('una stampa fermata da te si puo\' riprendere, e lo sa',
     r.volontaria === true && r.indice > 0,
     'volontaria ' + r.volontaria + ', riparte da ' + r.indice);

  ok('la tab dice che l\'origine e\' ancora valida',
     /origine \u00e8 ancora valida/.test(r.nota), r.nota);

  await p3.evaluate(() => { Popup.ripresa(); });
  await p3.waitForTimeout(150);
  r = await p3.evaluate(() => ({
    passo: document.getElementById('modal-passo').textContent,
    titolo: document.getElementById('modal-titolo').textContent,
    spunta: !!document.getElementById('pop-foglio-fermo')
  }));
  ok('fermata da te: un passo solo, e si chiede solo del foglio',
     /di 1$/.test(r.passo.trim()) && r.spunta === true,
     '«' + r.titolo + '», ' + r.passo);

  /* Il passo dell'azzeramento si salta perche' l'origine c'e', non perche'
     l'hai fermata tu: se dopo la fermata cade anche il collegamento, quella
     origine non c'e' piu' e il passo deve tornare. Si guarda lo stato di
     adesso, non l'intenzione di allora. */
  r = await p3.evaluate(() => {
    Popup.chiudi();
    State.set('azzerata', false);
    Popup.ripresa();
    return { passo: document.getElementById('modal-passo').textContent,
             titolo: document.getElementById('modal-titolo').textContent };
  });
  ok('fermata da te ma senza piu\' azzeramento: i passi tornano due',
     /di 2$/.test(r.passo.trim()), '«' + r.titolo + '», ' + r.passo);

  await browser.close();
  console.log(guai ? '\n' + guai + ' controlli falliti.' : '\nTutto a posto.');
  process.exit(guai ? 1 : 0);
})();
