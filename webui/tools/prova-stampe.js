/* Il collaudo delle tab delle stampe.
 *
 * LA COSA CHE SI CONTROLLA DAVVERO non e' «si apre una tab»: e' che quella
 * tab continui a dire la verita' DOPO. Una stampa finita resta li' a
 * raccontarsi, e nel frattempo sul foglio arriva un altro disegno, il
 * formato cambia, la carta cambia. Se la tab leggesse lo stato vivo invece
 * della copia che si e' presa, diventerebbe il racconto di una stampa che
 * non e' mai stata fatta -- e sarebbe credibile, che e' il guaio peggiore.
 *
 * Gira in modalita' finta: li' la macchina risponde `ok` a tutto e dice
 * `Idle`, quindi una stampa parte e finisce per la stessa strada di quella
 * vera, solo in un istante.
 *
 * Uso:  node webui/tools/prova-stampe.js
 */
const path = require('path');
const { chromium } = require('playwright');

const PAGINA = 'file://' + path.resolve(__dirname, '..', 'dist', 'cnc2d-ui.html');

let guai = 0;
function ok(nome, vero, extra) {
  console.log((vero ? 'ok  ' : 'KO  ') + nome + (extra ? '   ' + extra : ''));
  if (!vero) guai++;
}

/* Un programma con due quadrati e un cambio penna in mezzo: il minimo che
   abbia tutto quello che la tab deve saper raccontare. */
const PROGRAMMA = (conPausa) => {
  const L = ['G21', 'G90', 'G0 Z-18.3'];
  /* I LATI SI SCRIVONO UN ASSE PER VOLTA, come fa il generatore vero: «G1
     X70» vuol dire «Y resta dov'era». Scrivendo sempre tutte e due le
     coordinate -- come faceva questa prova all'inizio -- la memoria modale
     del lettore non sarebbe provata da nessuno, e leggerla male porterebbe i
     tratti dall'altra parte del foglio con un disegno che sembra comunque un
     disegno. L'ha fatto notare una mutazione che non si accendeva. */
  const q = (x0, y0, s) => L.push(
    'G0 X' + x0 + ' Y' + y0 + ' F3000', 'G1 Z-21.3 F600',
    'G1 X' + (x0 + s) + ' F1200', 'G1 Y' + (y0 + s),
    'G1 X' + x0, 'G1 Y' + y0, 'G0 Z-18.3');
  L.push(';PENNA #1f4fa8 blu');
  q(40, 60, 30);
  if (conPausa) L.push(';PAUSA', ';PENNA #c8102e rosso');
  q(60, 120, 24);
  L.push('G0 X5 Y5 F3000', 'M2');
  return L.join('\n');
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e)));
  await page.goto(PAGINA);
  await page.waitForTimeout(300);
  await page.evaluate(() => Api.connect());
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    State.data.azzerata = true;
    State.data.altezzaContatto = -21.3;
    Paper.setSheetOrigin(20, 20);
  });

  let r;

  /* ================= UNA STAMPA SENZA FERMATE ================= */

  r = await page.evaluate((p) => {
    Sender.avvia(p, 'primo.svg');
    return { aperte: Stampe.aperte(),
             attiva: (document.querySelector('.panel.is-active') || {}).id,
             stato: Sender.stato() };
  }, PROGRAMMA(false));
  ok('partendo una stampa nasce la sua tab, e si apre',
     r.aperte.length === 1 && r.attiva === 'tab-stampa-1',
     r.aperte.length + ' tab, davanti ' + r.attiva);
  ok('e si e` portata via il programma, non il disegno sul foglio',
     r.aperte[0].righe > 10 && r.aperte[0].tratti >= 8,
     r.aperte[0].righe + ' righe, ' + r.aperte[0].tratti + ' tratti ricavati dal G-code');

  await page.waitForTimeout(300);
  r = await page.evaluate(() => ({
    stato: Stampe.aperte()[0].stato,
    badge: document.getElementById('badge-stampa-1').textContent,
    chiudibile: !document.querySelector('[data-chiudi="stampa-1"]').disabled,
    spia: document.getElementById('spia-stampa-1').className,
    fatto: document.querySelector('#vista-stampa-1 .st-fatto').getAttribute('d').length,
    punta: document.querySelector('#vista-stampa-1 .st-punta').getAttribute('visibility')
  }));
  ok('finita, la tab resta e lo dice', r.stato === 'fine' && /finita/.test(r.badge),
     r.badge);
  ok('e adesso si puo` chiudere, con la spia verde',
     r.chiudibile === true && /tab-spia-fine/.test(r.spia), r.spia);
  ok('il percorso fatto e` disegnato tutto', r.fatto > 50,
     r.fatto + ' caratteri di percorso');
  /* Una punta ferma in mezzo al foglio direbbe che la macchina e' ancora
     li', e non ci e' piu'. */
  ok('e la punta sparisce quando non c\'e` piu` niente che si muove',
     r.punta === 'hidden', r.punta);

  /* IL PERCORSO E` QUELLO GIUSTO, non un percorso qualsiasi. Il G-code e'
     modale: «X70» vuol dire «Y resta dov'era», e leggerlo come «Y zero»
     porterebbe il tratto dall'altra parte del foglio -- con un disegno che
     sembra comunque un disegno, che e' il modo peggiore di sbagliare. I due
     quadrati stanno fra 40 e 84 in X e fra 60 e 144 in Y: si controllano
     quelli. */
  r = await page.evaluate(() => {
    const d = document.querySelector('#vista-stampa-1 .st-giu').getAttribute('d');
    const n = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
    const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
    return { x0: Math.min(...xs), x1: Math.max(...xs),
             y0: Math.min(...ys), y1: Math.max(...ys), quanti: n.length / 2 };
  });
  ok('e il percorso disegnato sta dove lo dice il G-code',
     r.x0 === 40 && r.x1 === 84 && r.y0 === 60 && r.y1 === 144,
     'da ' + r.x0 + ',' + r.y0 + ' a ' + r.x1 + ',' + r.y1 +
     ' su ' + r.quanti + ' punti');

  /* ============ LA COPIA CONGELATA, CHE E` IL PUNTO ============ */

  r = await page.evaluate(() => {
    const prima = Stampe.aperte()[0];
    /* Dopo la stampa si cambia tutto quello che la tab avrebbe potuto
       leggere dal vivo: foglio, posizione, carta. */
    Paper.setSize(105, 148);
    Paper.setSheetOrigin(3, 7);
    Profile.setColoreFoglio(105, 148, '#1d1d1b');
    Paper.renderFormati();
    const dopo = Stampe.aperte()[0];
    return { prima: prima.foglio, dopo: dopo.foglio,
             vivo: { w: State.data.paper.w, x: State.data.sheetOrigin.x } };
  });
  ok('cambiando foglio dopo, la tab racconta ancora il foglio di allora',
     r.dopo.w === 148 && r.dopo.h === 210 && r.dopo.x === 20 &&
     r.vivo.w === 105 && r.vivo.x === 3,
     'nella tab ' + r.dopo.w + '×' + r.dopo.h + ' a ' + r.dopo.x +
     ', sul piano ' + r.vivo.w + ' a ' + r.vivo.x);

  /* =============== UNA SECONDA STAMPA, UNA SECONDA TAB =============== */

  r = await page.evaluate((p) => {
    Sender.avvia(p, 'secondo.svg');
    return { aperte: Stampe.aperte().map((t) => t.numero + ':' + t.nome),
             tab: [...document.querySelectorAll('nav.tabs .tab')].length };
  }, PROGRAMMA(false));
  ok('la stampa dopo apre un\'altra tab, e la prima resta',
     r.aperte.length === 2 && /primo/.test(r.aperte[0]) && /secondo/.test(r.aperte[1]),
     r.aperte.join('  '));

  /* ============ RIPRENDERE NON E` UNA STAMPA NUOVA ============ */

  /* Pausa e cambio penna passano per lo stesso stato «invio» della
     partenza: senza distinguerli, ogni cambio penna aprirebbe una tab in
     piu' per la stessa stampa. */
  await page.waitForTimeout(200);
  r = await page.evaluate((p) => {
    const quante = Stampe.aperte().length;
    Sender.avvia(p, 'con cambio penna.svg');
    return { dopoAvvio: Stampe.aperte().length - quante, stato: Sender.stato() };
  }, PROGRAMMA(true));
  ok('una stampa col cambio penna si ferma al segno',
     r.stato === 'cambio' && r.dopoAvvio === 1, 'stato ' + r.stato);

  /* MENTRE LA STAMPA VA, LA SUA TAB NON SI CHIUDE. Chiuderla per sbaglio
     vorrebbe dire perdere la vista viva proprio mentre serve, e il cambio
     penna e' l'unico momento in cui una stampa finta sta ferma abbastanza
     da poterlo guardare. */
  r = await page.evaluate(() => {
    const id = Stampe.aperte()[Stampe.aperte().length - 1].id;
    const b = document.querySelector('[data-chiudi="' + id + '"]');
    b.click();                                   // e non deve succedere niente
    const dopoIlClic = !!document.getElementById('tab-' + id);
    /* E ANCHE CHIAMANDOLA DIRETTAMENTE. Il pulsante spento ferma il dito, ma
       `chiudi()` ha altri chiamanti — la potatura, per dirne uno — e la
       condizione che protegge una stampa viva deve stare dentro alla
       funzione, non solo sul pulsante. Senza questa riga il guardiano si
       poteva togliere senza che nessun controllo se ne accorgesse. */
    Stampe.chiudi(id);
    return { bloccata: b.disabled, ancora: dopoIlClic,
             dopoChiamata: !!document.getElementById('tab-' + id),
             titolo: b.title };
  });
  ok('mentre la stampa va, la sua tab non si puo` chiudere',
     r.bloccata === true && r.ancora === true && r.dopoChiamata === true,
     r.titolo);

  /* ====== PAUSA E INTERROMPI, GLI STESSI DUE IN DUE POSTI ======
   *
   * Dal 2026-11-28 quei due pulsanti stanno anche dentro alla tab. La cosa
   * da proteggere non e' che ci siano: e' che non dicano MAI due cose
   * diverse. Quel pulsante si chiama «Pausa» o «Riprendi» a seconda dello
   * stato, e qui la macchina e' ferma a un cambio penna, cioe' nello stato
   * in cui le due etichette si distinguono. */
  r = await page.evaluate(() => {
    const id = Stampe.aperte()[Stampe.aperte().length - 1].id;
    const box = document.getElementById('comandi-' + id);
    return {
      visibile: box && !box.hidden,
      nellaTab: box ? box.querySelector('[data-pausa]').textContent : null,
      inColonna: document.getElementById('btn-pause').textContent,
      stop: !!(box && box.querySelector('[data-stop]'))
    };
  });
  ok('la tab della stampa in corso ha i suoi Pausa e Interrompi',
     r.visibile === true && r.stop === true);
  ok('e dicono la stessa cosa del pulsante in colonna',
     r.nellaTab === r.inColonna && r.nellaTab === 'Riprendi',
     'tab «' + r.nellaTab + '», colonna «' + r.inColonna + '»');

  /* Lo stesso vale per le tab delle stampe VECCHIE: i loro comandi non
     comanderebbero niente, quindi non ci sono. */
  r = await page.evaluate(() => {
    const viste = Stampe.aperte();
    const box = document.getElementById('comandi-' + viste[0].id);
    return box ? box.hidden : null;
  });
  ok('nelle tab delle stampe vecchie quei comandi non compaiono', r === true);

  r = await page.evaluate(() => {
    const quante = Stampe.aperte().length;
    /* La finestra del cambio penna e' aperta: si salta la correzione, che
       e' la strada piu' corta, e la stampa riprende. */
    document.getElementById('modal-ok').click();      // ho tolto la penna
    document.getElementById('modal-ok').click();      // l'ho montata
    document.getElementById('modal-salta').click();   // riprendi senza correggere
    return { nuove: Stampe.aperte().length - quante, stato: Sender.stato(),
             ultima: Stampe.aperte()[Stampe.aperte().length - 1] };
  });
  ok('riprendendo dal cambio penna NON nasce una seconda tab',
     r.nuove === 0 && r.stato === 'fine',
     r.nuove + ' tab nuove, stato ' + r.stato);  ok('e quella stampa sa di aver avuto un cambio penna',
     r.ultima.pause === 1, r.ultima.pause + ' pause nel programma');

  r = await page.evaluate(() => {
    const id = Stampe.aperte()[Stampe.aperte().length - 1].id;
    const box = document.getElementById('comandi-' + id);
    return { nascosti: box.hidden, colonna: document.getElementById('btn-pause').disabled };
  });
  ok('finita la stampa i comandi se ne vanno dalla tab, come si spengono in colonna',
     r.nascosti === true && r.colonna === true);

  /* ====================== CHIUDERE ====================== */

  r = await page.evaluate(() => {
    document.querySelector('.tab[data-tab="stampa-1"]').click();
    const eraAttiva = document.getElementById('tab-stampa-1').classList.contains('is-active');
    document.querySelector('[data-chiudi="stampa-1"]').click();
    return { eraAttiva: eraAttiva,
             tab: !!document.querySelector('[data-tab="stampa-1"]'),
             panel: !!document.getElementById('tab-stampa-1'),
             attiva: (document.querySelector('.panel.is-active') || {}).id,
             restano: Stampe.aperte().length };
  });
  ok('la × toglie la tab e il suo pannello',
     r.eraAttiva === true && r.tab === false && r.panel === false && r.restano === 2,
     r.restano + ' tab restano');
  ok('e chiudendo quella che si guardava si torna al disegno',
     r.attiva === 'tab-disegno', 'davanti ' + r.attiva);

  /* L'ULTIMA. Fino al 2026-11-28 non si poteva chiudere: `corrente` non si
     azzera quando una stampa finisce — resta la stampa del Sender finche'
     non ne parte un'altra — e `chiudi()` rifiutava proprio quella. La × si
     accendeva, il suggerimento diventava «Chiudi il racconto di questa
     stampa», e premendola non succedeva niente. Il controllo di sopra non lo
     vedeva perche' chiude `stampa-1`, che corrente non e'. */
  r = await page.evaluate(() => {
    const viste = Stampe.aperte();
    const ultima = viste[viste.length - 1];
    const bottone = document.querySelector('[data-chiudi="' + ultima.id + '"]');
    const spento = bottone.disabled;
    bottone.click();
    return { prima: viste.length, dopo: Stampe.aperte().length,
             stato: ultima.stato, spento: spento,
             resta: !!document.getElementById('tab-' + ultima.id) };
  });
  ok('anche la tab dell\'ULTIMA stampa finita si chiude, non solo le vecchie',
     r.spento === false && r.dopo === r.prima - 1 && r.resta === false,
     'da ' + r.prima + ' a ' + r.dopo + ' tab, stato «' + r.stato + '»');

  /* E chiusa quella, la stampa dopo deve aprirne una nuova: se `corrente`
     restasse a puntare una tab che non esiste piu', le righe che arrivano
     non avrebbero dove andare. */
  r = await page.evaluate((p) => {
    const prima = Stampe.aperte().length;
    Sender.avvia(p, 'dopo la chiusura.svg');
    return { prima: prima, dopo: Stampe.aperte().length };
  }, PROGRAMMA(false));
  ok('chiusa l\'ultima, la stampa dopo apre una tab nuova lo stesso',
     r.dopo === r.prima + 1, 'da ' + r.prima + ' a ' + r.dopo);

  /* ============ NON SE NE ACCUMULANO ALL'INFINITO ============ */

  r = await page.evaluate((p) => {
    for (let i = 0; i < 8; i++) Sender.avvia(p, 'tante ' + i + '.svg');
    return { aperte: Stampe.aperte().length,
             tab: document.querySelectorAll('nav.tabs .tab-wrap').length,
             panelli: document.querySelectorAll('.panel[id^="tab-stampa-"]').length };
  }, PROGRAMMA(false));
  ok('oltre il tetto le piu` vecchie se ne vanno, pannelli compresi',
     r.aperte <= 6 && r.tab === r.aperte && r.panelli === r.aperte,
     r.aperte + ' tab, ' + r.panelli + ' pannelli');

  /* ============ E ADESSO IL PROGRAMMA VERO ============
   *
   * Tutto quello che sta sopra usa un programma scritto a mano, ed e' giusto
   * cosi': serve sapere dove cadono i tratti, e per saperlo bisogna averli
   * messi li'. Ma un programma scritto a mano e' scritto dalla stessa testa
   * che ha scritto il lettore, e le due teste si mettono d'accordo sugli
   * stessi sbagli.
   *
   * QUESTO CONTROLLO E' NATO DA UNO SBAGLIO COSI'. Il generatore vero scrive
   * la parola «G» SOLO quando cambia -- quasi tutte le righe di una stampa
   * sono due numeri e basta, «X70.123 Y45.2» -- e il lettore ne pretendeva
   * una in testa a ogni riga. Su una stampa vera scartava il 98% del
   * programma e il percorso veniva VUOTO, senza un errore da nessuna parte.
   * Le prove qui sopra passavano tutte, perche' a mano la G si scrive
   * sempre.
   */
  r = await page.evaluate(() => {
    document.getElementById('btn-sample').click();
    return (Artwork.livelli() || []).length;
  });
  await page.waitForTimeout(600);
  r = await page.evaluate(() => {
    Paper.setSize(148, 210);
    Paper.setSheetOrigin(20, 20);
    Artwork.prepare();
    const prog = document.getElementById('gcode-out').value;
    Sender.avvia(prog, 'disegno vero.svg');
    const t = Stampe.aperte()[Stampe.aperte().length - 1];
    const id = t.id;
    const d = document.querySelector('#vista-' + id + ' .st-giu').getAttribute('d');
    const nn = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    const xs = nn.filter((_, i) => i % 2 === 0), ys = nn.filter((_, i) => i % 2 === 1);
    return { tratti: t.tratti, righe: t.righe,
             x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs),
             y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) };
  });
  ok('col programma del generatore vero il percorso non e` vuoto',
     r.tratti > 200 && r.righe > 200,
     r.tratti + ' tratti da ' + r.righe + ' righe');
  /* E cade sul foglio, che va da 20,20 a 168,230: un lettore che perdesse la
     memoria delle coordinate manderebbe meta' dei tratti verso lo zero. */
  ok('e cade dentro al foglio, non sparso verso lo zero',
     r.x0 >= 20 && r.x1 <= 168 && r.y0 >= 20 && r.y1 <= 230,
     'da ' + r.x0.toFixed(1) + ',' + r.y0.toFixed(1) +
     ' a ' + r.x1.toFixed(1) + ',' + r.y1.toFixed(1));

  /* ============ PIU' FOGLI SUL PIANO (2026-11-07) ============
     Con l'ordine per penna la punta salta da un foglio all'altro di
     continuo: una tab che ne disegna uno solo mostrerebbe un disegno in cui
     meta' dei tratti cascano nel vuoto, e chi guarda non capirebbe se la
     macchina sta sbagliando o se e' il racconto a essere incompleto. */
  r = await page.evaluate(() => {
    const D = (t) => '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" ' +
      'height="40mm" viewBox="0 0 40 40"><path fill="none" stroke="' + t +
      '" d="M5 5 L35 5 L35 35 L5 35 Z"/></svg>';
    document.getElementById('btn-clear-file').click();
    const l = State.data.fogli;
    while (l.length > 1) Fogli.togli(l[l.length - 1].id);
    Fogli.scegli(l[0].id);
    l[0].misurato = false;
    Paper.setSize(75, 75); Paper.setSheetOrigin(0, 0);
    /* DUE PENNE, e serve: col finto la macchina consuma tutto il
       programma in un lampo, quindi non esiste un istante «a stampa viva»
       da guardare -- tranne la PAUSA del cambio penna, che e' uno stato
       fermo e stabile. E' li' che si va a vedere quale foglio e' acceso. */
    /* UNA SCENA SBILANCIATA, e lo e' apposta: il foglio 1 ha solo il
       rosso, il foglio 2 anche il nero. Con l'ordine per penna la stampa
       fa tutto il rosso (foglio 1, poi 2), si ferma, e riprende col nero
       sul foglio 2 -- quindi alla pausa il foglio in lavorazione e' il
       SECONDO. Con due fogli simmetrici sarebbe stato il primo, e un
       controllo che accetta «il primo» non distingue il codice giusto da
       uno che accende sempre quello. */
    Artwork.load(D('#c8102e'), 'r1');
    Fogli.scegli(Fogli.aggiungi(75, 75, null).id);
    Artwork.load(D('#c8102e'), 'r2'); Artwork.load(D('#1d1d1b'), 'n2');
    Profile.stampa().ordineFogli = 'penna';
    Artwork.prepare();
    /* Si manda il programma al Sender come fanno gli altri controlli di
       questo banco: `Artwork.invia()` passa dai popup di inizio stampa, che
       qui non c'entrano. */
    /* UN OSSERVATORE E NON UN CAMPIONE, E ACCESO PRIMA DI PARTIRE.
       Guardando ogni tanto si perde quello che succede in mezzo: col finto
       la stampa corre, e fra due occhiate il foglio acceso puo' cambiare
       due volte. E va acceso prima, su tutta la pagina: la tab della
       stampa NASCE quando la stampa parte, quindi un osservatore messo
       dopo si perde l'inizio -- che e' la prima cosa da vedere. */
    window.__accesi = [];
    new MutationObserver(() => {
      const a = document.querySelector('.st-foglio-ora');
      const q = a ? +a.dataset.f : null;
      if (q !== null && window.__accesi[window.__accesi.length - 1] !== q) {
        window.__accesi.push(q);
      }
    }).observe(document.body, { subtree: true, attributes: true,
                                attributeFilter: ['class'] });

    Sender.avvia(document.getElementById('gcode-out').value, 'due fogli.svg');
    const t = Stampe.aperte().slice(-1)[0];
    const vista = document.getElementById('vista-' + t.id);
    return { fogli: t.fogli.length,
             marcatori: t.marcatoriFoglio,
             rettangoli: vista.querySelectorAll('.st-foglio').length,
             pose: t.fogli.map((f) => f.x + ',' + f.y),
             id: t.id };
  });
  ok('la tab si porta via TUTTI i fogli del piano, non quello in uso',
     r.fogli === 2 && r.rettangoli === 2 &&
     r.pose[0] === '0,0' && r.pose[1] === '75,0',
     r.fogli + ' fogli, ' + r.rettangoli + ' rettangoli disegnati, a ' +
     JSON.stringify(r.pose));
  ok('e legge dal programma su che foglio si va, a ogni salto',
     r.marcatori === 2, r.marcatori + ' marcatori di foglio');

  /* IL FOGLIO SU CUI STA DISEGNANDO SI ACCENDE. Con due quadrati uguali
     sapere QUALE e' l'unica cosa che quel disegno ha da dire. */
  r = await page.evaluate(async (id) => {
    const aspetta = (ms) => new Promise((f) => setTimeout(f, ms));
    for (let k = 0; k < 60 && State.data.stampa.stato !== 'cambio'; k++) {
      await aspetta(40);
    }
    const accesi = [...document.querySelectorAll('.st-foglio-ora')]
      .map((x) => +x.dataset.f);
    const dati = document.getElementById('dati-' + id).textContent
      .replace(/\s+/g, ' ');
    const detto = (dati.match(/Foglio\s*(\d+) di (\d+)/) || [])[1];
    return { accesi: accesi, dati: dati, detto: detto ? +detto : null,
             stato: State.data.stampa.stato, visti: window.__accesi,
             senderFoglio: State.data.stampa.foglio || null };
  }, r.id);
  /* E IL SENDER SA SU CHE FOGLIO STA, non solo la tab: e' lui a dirlo al
     telecomando, che su tre centimetri di vetro scrive «foglio 2 di 2». La
     tab lo ricava dal programma per conto suo -- sono due strade diverse
     che devono dire la stessa cosa. */
  ok('e il Sender sa su che foglio sta, per dirlo al telecomando',
     !!r.senderFoglio && r.senderFoglio.n === r.accesi[0] &&
     r.senderFoglio.di === 2,
     'il Sender dice ' + JSON.stringify(r.senderFoglio));

  ok('ferma al cambio penna, un foglio solo e` acceso sul piano',
     r.stato === 'cambio' && r.accesi.length === 1,
     'stato ' + r.stato + ', accesi ' + JSON.stringify(r.accesi));
  ok('ed e` quello che il riquadro dei dati dice, non un altro',
     r.detto !== null && r.accesi[0] === r.detto,
     'acceso il ' + r.accesi[0] + ', scritto «' +
     (r.dati.match(/Foglio[^D]*/) || [''])[0].trim() + '»');
  /* E NON E` SEMPLICEMENTE IL PRIMO. Col finto la macchina consuma tutto
     il programma fino alla pausa in un colpo solo, quindi il PASSAGGIO da
     un foglio all'altro non si riesce a guardare: l'unico istante fermo e'
     la pausa. Lo si prende per un'altra strada -- una scena in cui alla
     pausa il foglio giusto NON e' il primo -- che e' quello che un codice
     sbagliato sbaglierebbe. */
  ok('e non e` semplicemente il primo foglio', r.accesi[0] === 2,
     'acceso il ' + r.accesi[0] + ' su ' + r.visti.length + ' passaggi visti');

  /* ============ IL RIQUADRO NON CRESCE SENZA FINE (2026-11-27) ============
   *
   * Tre stampe vere sono morte al 31%, all'80% e al 97%, sempre piu' avanti
   * man mano che si toglieva altro carico. La causa candidata era qui:
   * `registra()` tagliava l'ARRAY a 400 righe e il DOM no, quindi il riquadro
   * accumulava un `<div>` per messaggio per tutta la stampa -- migliaia. E
   * siccome ogni riga legge `scrollTop`, `clientHeight` e `scrollHeight`, che
   * obbligano il browser a ricalcolare la geometria subito, il costo di una
   * riga cresceva col numero di righe gia' dentro: 0,14 ms a vuoto, 9,2 ms
   * dopo dodicimila. Quadratico, e peggiore proprio verso la fine.
   *
   * Qui non si misura il tempo -- una soglia di millisecondi su una macchina
   * qualunque e' un controllo che un giorno fallisce da solo. Si guarda il
   * MECCANISMO: quanti nodi restano. Col tetto il costo resta quello della
   * prima riga, e questo e' il numero che lo garantisce. */
  r = await page.evaluate(async (prog) => {
    const aspetta = (ms) => new Promise((r) => setTimeout(r, ms));
    /* SERVE UNA STAMPA IN CORSO: il registro di una tab raccoglie solo
       finche' quella stampa succede, quindi su una gia' finita non
       entrerebbe niente e il controllo misurerebbe il vuoto. Una col cambio
       penna si ferma e resta in corso. */
    Sender.avvia(prog, 'tetto.svg');
    await aspetta(80);
    const aperte = Stampe.aperte();
    const t = aperte[aperte.length - 1];
    const el = document.getElementById('reg-' + t.id);
    const prima = el ? el.childElementCount : -1;
    for (let i = 0; i < 1500; i++) Log.add('cmd', 'G1 X1' + i + '.5 Y2' + i + '.5 F600');
    await aspetta(50);
    return { corso: Sender.inCorso(), prima: prima,
             dopo: el ? el.childElementCount : -1,
             ultima: el && el.lastElementChild
               ? el.lastElementChild.textContent : '' };
  }, PROGRAMMA(true));
  ok('la stampa di prova e` davvero in corso', r.corso === true, 'inCorso ' + r.corso);
  ok('il riquadro della stampa non accumula righe senza fine',
     r.dopo > 0 && r.dopo <= 400,
     r.prima + ' righe prima, ' + r.dopo + ' dopo averne aggiunte 1500');
  ok('e quella che si vede in fondo e` l\'ultima arrivata',
     /X11499\.5/.test(r.ultima), r.ultima.slice(-40));

  /* Lo stesso per la tab Log, che fino al 2026-11-27 rifaceva tutte le 800
     righe a ogni messaggio: 13,8 ms per riga, con `Api.send()` che ne scrive
     una per ogni riga di G-code. Adesso ne attacca una sola. */
  r = await page.evaluate(async () => {
    const aspetta = (ms) => new Promise((r) => setTimeout(r, ms));
    document.querySelector('.tab[data-tab="log"]').click();
    await aspetta(80);
    for (let i = 0; i < 1200; i++) Log.add('msg', 'riga numero ' + i);
    await aspetta(50);
    const v = document.getElementById('log-view');
    return { nodi: v.childElementCount,
             ultima: v.lastElementChild ? v.lastElementChild.textContent : '' };
  });
  ok('e il registro tiene il suo tetto attaccando invece di rifare',
     r.nodi > 0 && r.nodi <= 800, r.nodi + ' righe nel registro');
  ok('con in fondo l\'ultima arrivata',
     /riga numero 1199/.test(r.ultima), r.ultima.slice(-30));


  /* E DEVONO FARE QUALCOSA, non solo comparire. Un pulsante collegato a
     niente supera tutti i controlli sull'aspetto: l'abbiamo appena visto
     con la × della tab, che si accendeva e non chiudeva. */
  r = await page.evaluate((p) => {
    Sender.avvia(p, 'da fermare dalla tab.svg');
    document.getElementById('modal-annulla').click();   // «Più tardi»
    const id = Stampe.aperte()[Stampe.aperte().length - 1].id;
    const prima = Sender.stato();
    document.querySelector('[data-stop="' + id + '"]').click();
    return { prima: prima, dopo: Sender.stato() };
  }, PROGRAMMA(true));
  ok('l\'Interrompi della tab ferma la stampa davvero',
     r.prima === 'cambio' && r.dopo === 'fermata',
     'da «' + r.prima + '» a «' + r.dopo + '»');

  ok('nessun errore in pagina', errori.length === 0, errori.join(' | '));
  await browser.close();
  console.log(guai ? '\n' + guai + ' controlli KO' : '\ntutto a posto');
  process.exit(guai ? 1 : 0);
})();
