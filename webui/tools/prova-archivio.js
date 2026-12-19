/* Il collaudo dell'ARCHIVIO DELLE STAMPE e del menu che lo rilegge.
 *
 * LA COSA CHE SI CONTROLLA DAVVERO non e' «scrive qualcosa nel browser»: e'
 * che il registro ci sia PROPRIO NEL CASO per cui l'archivio esiste. Il
 * 2026-12-19 una stampa impegnativa e' finita con un `error:` nell'epilogo e
 * il giorno dopo di quel messaggio non restava niente: tab chiusa, pagina
 * ricaricata, due registri volatili e nessuno dei due scritto da nessuna
 * parte. Da qui vengono le promesse che si provano:
 *
 *   - il record NASCE QUANDO LA STAMPA PARTE, non quando finisce: una stampa
 *     che muore a meta' non puo' essere proprio quella che non lascia traccia;
 *   - una stampa senza fine si dice INTERROTTA e non «finita»: un esito che
 *     nessuno ha visto e' peggio di nessun esito;
 *   - una RIPRESA continua lo stesso racconto, non ne apre un secondo;
 *   - le righe nuove NON si attaccano al registro di una stampa di ieri
 *     mentre lo si rilegge -- sarebbe un racconto falso e credibile;
 *   - «Svuota» non tocca l'archivio, che e' esattamente l'errore che ha
 *     fatto perdere il registro la prima volta;
 *   - l'elenco resta LEGGIBILE: un tetto alle stampe tenute e uno alle righe
 *     di ciascuna, e il taglio dichiarato invece che nascosto.
 *
 * Ogni controllo qui dentro e' stato provato ROMPENDO IL CODICE DI PROPOSITO:
 * vedi tools/rompi.py.
 *
 * Uso:  node webui/tools/prova-archivio.js
 */
const path = require('path');
const { chromium } = require('playwright');

const PAGINA = 'file://' + path.resolve(__dirname, '..', 'dist', 'cnc2d-ui.html');

let guai = 0;
function ok(nome, vero, extra) {
  console.log((vero ? 'ok  ' : 'KO  ') + nome + (extra ? '   ' + extra : ''));
  if (!vero) guai++;
}

/* Lo stesso programma di prova-stampe.js: due quadrati, e col cambio penna in
   mezzo la stampa si FERMA e resta in corso -- che e' l'unico modo di avere
   sotto mano una stampa viva in modalita' finta, dove tutto il resto finisce
   in un istante. */
const PROGRAMMA = (conPausa) => {
  const L = ['G21', 'G90', 'G0 Z-18.3'];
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
  /* UN CONTESTO SOLO per tutto il collaudo: l'archivio e' su disco, e
     ricaricare la pagina dentro allo stesso contesto e' il modo in cui si
     prova che quello che e' stato scritto sopravvive davvero. */
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 940 } });
  const page = await ctx.newPage();
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errori.push('console: ' + m.text()); });

  const prepara = async () => {
    await page.evaluate(() => Api.connect());
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      State.data.azzerata = true;
      State.data.altezzaContatto = -21.3;
      Paper.setSheetOrigin(20, 20);
    });
  };

  await page.goto(PAGINA);
  await page.waitForTimeout(400);
  await prepara();

  /* La memoria si svuota prima di cominciare: un collaudo che parte da quello
     che ha lasciato il giro precedente conta cose che non ha scritto lui. */
  const svuota = () => page.evaluate(async () => {
    for (const v of await Archivio.elenco()) await Archivio.togli(v.id);
    await Log.riempiStorico();
  });
  const elenco = () => page.evaluate(() => Archivio.elenco());

  await svuota();

  let r;

  /* ============ A. IL RECORD NASCE QUANDO LA STAMPA PARTE ============
     E' la promessa su cui sta in piedi tutto il resto. Un archivio scritto in
     fondo alla stampa manca proprio nel caso per cui lo si e' costruito: la
     stampa che non e' arrivata in fondo. Qui si guarda l'archivio mentre la
     macchina sta ancora lavorando. */
  r = await page.evaluate(async (prog) => {
    Sender.avvia(prog, 'primo disegno');
    await new Promise((r) => setTimeout(r, 60));
    return { stato: Sender.stato(), righe: await Archivio.elenco() };
  }, PROGRAMMA(true));
  ok('la stampa e` ancora in corso', r.stato === 'invio' || r.stato === 'cambio',
     r.stato);
  ok('e nell’archivio c’e` gia` la sua riga', r.righe.length === 1,
     r.righe.length + ' righe in archivio');
  ok('col nome del disegno e il momento in cui e` partita',
     r.righe.length === 1 && r.righe[0].nome === 'primo disegno' &&
     r.righe[0].inizio > 0 && r.righe[0].fine === null,
     r.righe.length ? r.righe[0].nome + ', inizio ' + r.righe[0].inizio : '—');

  /* ============ B. LE RIGHE DELLA STAMPA CI FINISCONO DENTRO ============ */
  r = await page.evaluate(async () => {
    Log.add('msg', 'una riga di prova durante la stampa');
    await Archivio.scriviOra();
    const id = (await Archivio.elenco())[0].id;
    const rec = await Archivio.leggi(id);
    return { quante: rec.righe.length,
             testi: rec.righe.map((l) => l.text),
             conTempo: rec.righe.every((l) => /^\d\d:\d\d:\d\d$/.test(l.time)) };
  });
  ok('quello che la macchina dice finisce nel record',
     r.testi.indexOf('una riga di prova durante la stampa') >= 0,
     r.quante + ' righe');
  ok('e ogni riga si porta dietro l’ora', r.conTempo === true);

  /* ============ C. LA FINE, CON L'ESITO ============ */
  await page.evaluate(() => Jog.interrompi());
  await page.waitForTimeout(400);
  r = await elenco();
  ok('finita la stampa, il record ha una fine e un esito',
     r.length === 1 && r[0].fine > 0 && r[0].stato === 'fermata',
     r.length ? 'stato «' + r[0].stato + '», fine ' + (r[0].fine ? 'sì' : 'no') : '—');

  r = await page.evaluate(() => Archivio.etichetta(
    { id: 'x', nome: 'gatto', inizio: Date.UTC(2026, 11, 19, 12, 0),
      fine: Date.UTC(2026, 11, 19, 12, 12, 30), stato: 'fine' }));
  ok('e nel menu si legge data, nome, esito e durata',
     /19\/12/.test(r) && /gatto/.test(r) && /finita/.test(r) && /12m 30s/.test(r), r);

  /* ============ D. IL MENU, E IL REGISTRO CHE SI RILEGGE ============
     Il menu e' il motivo per cui l'archivio si vede: senza, resterebbe una
     cosa scritta su disco che nessuno sa di avere. */
  r = await page.evaluate(() => {
    const sel = document.getElementById('log-storico');
    return { opzioni: [...sel.options].map((o) => o.textContent),
             gruppo: (sel.querySelector('optgroup') || {}).label,
             spento: sel.disabled };
  });
  ok('la stampa compare nel menu a tendina, sotto il suo titolo',
     r.opzioni.length === 2 && r.gruppo === 'Log stampe recenti' && !r.spento,
     r.gruppo + ': ' + JSON.stringify(r.opzioni));
  /* `aperta` non si azzera quando una stampa finisce — ci serve li', per una
     eventuale ripresa — e chiedendo «e' quella aperta?» prima di guardare se
     ha una fine, l'ULTIMA stampa fatta restava scritta «in corso» per sempre.
     Visto a schermo prima che da un controllo: adesso c'e' anche il
     controllo. */
  ok('e una stampa finita non si legge «in corso»',
     !/in corso/.test(r.opzioni[1] || ''), r.opzioni[1]);

  r = await page.evaluate(async () => {
    const sel = document.getElementById('log-storico');
    sel.value = sel.options[1].value;
    sel.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 120));
    const nota = document.getElementById('log-nota');
    return { guardando: Log.guardando(),
             nota: nota.hidden ? '' : nota.textContent,
             righe: document.querySelectorAll('#log-view .log-line').length,
             testo: document.getElementById('log-view').textContent };
  });
  ok('scegliendola, il riquadro mostra il SUO registro',
     r.guardando && /una riga di prova durante la stampa/.test(r.testo),
     r.righe + ' righe mostrate');
  ok('e una riga dice quale stampa si sta rileggendo',
     /primo disegno/.test(r.nota) && /rileggendo/.test(r.nota), r.nota.slice(0, 90));

  /* ============ E. QUELLO CHE ARRIVA ADESSO NON ENTRA NEL RACCONTO DI IERI
     L'errore da cui nasce questo controllo e' il peggiore possibile: una riga
     di oggi attaccata in fondo al registro di una stampa di ieri non da'
     nessun errore, e racconta una bugia credibile. */
  r = await page.evaluate(async () => {
    const prima = document.querySelectorAll('#log-view .log-line').length;
    Log.add('err', 'QUESTA ARRIVA ADESSO');
    await new Promise((r) => setTimeout(r, 50));
    const dopo = document.getElementById('log-view');
    const rec = await Archivio.leggi(Log.guardando());
    return { prima, dopo: dopo.querySelectorAll('.log-line').length,
             dentro: /QUESTA ARRIVA ADESSO/.test(dopo.textContent),
             nelRecord: rec.righe.some((l) => /QUESTA ARRIVA ADESSO/.test(l.text)) };
  });
  ok('una riga nuova non si attacca al registro che si sta rileggendo',
     r.dopo === r.prima && r.dentro === false,
     r.prima + ' righe prima, ' + r.dopo + ' dopo');
  ok('e nemmeno nel record su disco della stampa gia` chiusa',
     r.nelRecord === false);

  /* ============ F. «SVUOTA» NON TOCCA L'ARCHIVIO ============
     E' il pulsante che il 2026-12-19 lasciava credere di avere in mano tutto
     quello che c'era. */
  r = await page.evaluate(async () => {
    const b = document.getElementById('btn-log-clear');
    const bloccato = b.disabled;
    b.click();
    await new Promise((r) => setTimeout(r, 80));
    return { bloccato, righe: document.querySelectorAll('#log-view .log-line').length,
             archivio: (await Archivio.elenco()).length };
  });
  ok('rileggendo una stampa, «Svuota» e` bloccato', r.bloccato === true);
  ok('e premendolo l’archivio resta dov’e`',
     r.archivio === 1 && r.righe > 0,
     r.archivio + ' stampe in archivio, ' + r.righe + ' righe a schermo');

  /* ============ G. TORNARE IN DIRETTA ============ */
  r = await page.evaluate(async () => {
    const sel = document.getElementById('log-storico');
    sel.value = '';
    sel.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 80));
    return { guardando: Log.guardando(),
             nota: document.getElementById('log-nota').hidden,
             dentro: /QUESTA ARRIVA ADESSO/.test(
               document.getElementById('log-view').textContent),
             svuota: document.getElementById('btn-log-clear').disabled };
  });
  ok('tornando in diretta si rivede il registro di adesso',
     r.guardando === null && r.nota === true && r.dentro === true,
     'nota nascosta: ' + r.nota);
  ok('e «Svuota» torna a funzionare', r.svuota === false);

  /* ============ H. I FILTRI VALGONO ANCHE SULL'ARCHIVIO ============
     Una stampa archiviata si legge con le stesse domande di una in corso: «fa
     vedere solo gli errori» deve valere anche li', se no il filtro racconta
     di guardare una cosa e ne guarda un'altra. */
  r = await page.evaluate(async () => {
    const sel = document.getElementById('log-storico');
    sel.value = sel.options[1].value;
    sel.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 120));
    const tutte = document.querySelectorAll('#log-view .log-line').length;
    const f = document.getElementById('log-f-msg');
    f.checked = false;
    f.dispatchEvent(new Event('change'));
    const senzaMsg = document.querySelectorAll('#log-view .log-line').length;
    f.checked = true;
    f.dispatchEvent(new Event('change'));
    return { tutte, senzaMsg,
             tornate: document.querySelectorAll('#log-view .log-line').length };
  });
  ok('spegnendo un filtro, l’archivio ne mostra di meno',
     r.senzaMsg < r.tutte && r.tornate === r.tutte,
     r.tutte + ' righe, ' + r.senzaMsg + ' senza i messaggi di macchina');

  await page.evaluate(() => Log.vaiInDiretta());

  /* ============ I. IL TETTO DELLE RIGHE DI UNA STAMPA ============
     Senza, una stampa lunga con il registro dettagliato acceso scriverebbe
     megabyte su disco a ogni riscrittura. Si tengono le ULTIME, perche' una
     stampa che si rompe lo fa in fondo -- e quante ne sono state buttate resta
     scritto, perche' un registro tagliato che non lo dice e' un registro che
     mente. */
  await svuota();
  r = await page.evaluate(async (prog) => {
    Sender.avvia(prog, 'tetto');
    await new Promise((r) => setTimeout(r, 120));
    const tetto = Archivio.TETTO;
    for (let k = 0; k < tetto + 150; k++) Log.add('msg', 'riga numero ' + k);
    await Archivio.scriviOra();
    const rec = await Archivio.leggi((await Archivio.elenco())[0].id);
    return { tetto, quante: rec.righe.length, tagliate: rec.tagliate,
             prima: rec.righe[0].text, ultima: rec.righe[rec.righe.length - 1].text };
  }, PROGRAMMA(true));
  ok('il registro di una stampa non cresce senza fine',
     r.quante === r.tetto, r.quante + ' righe tenute su ' + (r.tetto + 150) + ' dette');
  ok('e quelle che restano sono le ULTIME, non le prime',
     r.ultima === 'riga numero ' + (r.tetto + 149) && r.prima !== 'riga numero 0',
     'da «' + r.prima + '» a «' + r.ultima + '»');
  ok('e il record dice quante ne ha buttate via', r.tagliate >= 150,
     r.tagliate + ' righe tagliate');

  await page.evaluate(() => Jog.interrompi());
  await page.waitForTimeout(400);

  /* ============ J. UNA RIPRESA CONTINUA LO STESSO RACCONTO ============
     Due record per una stampa sola sarebbero due meta' di cui nessuna si
     capisce, e la prima resterebbe scritta «finita» mentre la stampa stava
     ripartendo. */
  await svuota();
  await page.evaluate((prog) => {
    const vero = Api.sendMuto;
    let n = 0, caduta = false;
    Api.sendMuto = function (riga) {
      if (!caduta && ++n === 9) {
        caduta = true;
        return Promise.reject(new Error('collegamento caduto'));
      }
      return vero(riga);
    };
    Sender.avvia(prog, 'ripresa');
  }, PROGRAMMA(false));
  await page.waitForTimeout(400);
  r = await elenco();
  ok('una stampa caduta lascia il suo record, con l’esito «errore»',
     r.length === 1 && r[0].stato === 'errore' && r[0].fine > 0,
     r.length + ' record, stato «' + (r[0] || {}).stato + '»');
  const primoId = r.length ? r[0].id : null;

  await page.evaluate(() => { State.set('azzerata', true); return Sender.riparti(); });
  await page.waitForTimeout(600);
  r = await elenco();
  ok('ripresa, il racconto continua in quello stesso record e non in uno nuovo',
     r.length === 1 && r[0].id === primoId,
     r.length + ' record in archivio');
  ok('e l’esito finale e` quello della ripresa, non quello della caduta',
     r.length === 1 && r[0].stato === 'fine' && r[0].fine > 0,
     'stato «' + (r[0] || {}).stato + '»');

  /* ============ K. LA PAGINA SI CHIUDE A META' STAMPA ============
     E' il caso vero, quello del 2026-12-19. Il record resta senza fine, e
     l'archivio dice quello che sa -- «interrotta» -- invece di inventare un
     esito che nessuno ha visto. */
  await svuota();
  await page.evaluate(async (prog) => {
    Sender.avvia(prog, 'pagina chiusa a meta');
    await new Promise((r) => setTimeout(r, 120));
    await Archivio.scriviOra();
  }, PROGRAMMA(true));
  await page.reload();
  await page.waitForTimeout(500);
  r = await page.evaluate(async () => {
    const tutte = await Archivio.elenco();
    return { quante: tutte.length,
             nome: (tutte[0] || {}).nome,
             fine: (tutte[0] || {}).fine,
             esito: tutte.length ? Archivio.esito(tutte[0]) : '—',
             etichetta: tutte.length ? Archivio.etichetta(tutte[0]) : '—',
             menu: [...document.getElementById('log-storico').options]
                     .map((o) => o.textContent) };
  });
  ok('ricaricata la pagina, il registro della stampa a meta` c’e` ancora',
     r.quante === 1 && r.nome === 'pagina chiusa a meta', r.quante + ' record');
  ok('e si legge «interrotta», non un esito che nessuno ha visto',
     r.fine === null && r.esito === 'interrotta', r.etichetta);
  ok('e il menu la propone da solo, senza ricaricare niente a mano',
     r.menu.length === 2 && /interrotta/.test(r.menu[1]), JSON.stringify(r.menu));

  r = await page.evaluate(async () => {
    const sel = document.getElementById('log-storico');
    sel.value = sel.options[1].value;
    sel.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 150));
    return { righe: document.querySelectorAll('#log-view .log-line').length,
             testo: document.getElementById('log-view').textContent,
             copia: await Log.daCopiare() };
  });
  ok('e le sue righe si rileggono dalla pagina nuova',
     r.righe > 0 && /Invio|Penna|penna|Foglio/.test(r.testo), r.righe + ' righe');
  ok('e si copiano via con l’intestazione di quale stampa erano',
     /# Stampa/.test(r.copia) && /pagina chiusa a meta/.test(r.copia) &&
     /interrotta/.test(r.copia),
     r.copia.split('\n')[0] + ' | ' + r.copia.split('\n')[1]);

  /* ============ L. L'ELENCO RESTA LEGGIBILE ============
     Trenta stampe sono gia' un menu lungo; senza potatura diventerebbero
     trecento, ed e' un altro modo di non ritrovare le cose. */
  await svuota();
  r = await page.evaluate(async () => {
    const quante = Archivio.STAMPE + 5;
    for (let k = 0; k < quante; k++) {
      await Archivio.metti({ id: 'finta-' + k, numero: k, nome: 'finta ' + k,
                             inizio: Date.now() - k * 60000, fine: Date.now(),
                             stato: 'fine', fatte: 1, totale: 1, fogli: 1,
                             tagliate: 0, righe: [] });
    }
    const prima = (await Archivio.elenco()).length;
    await Archivio.pulisci();
    const dopo = await Archivio.elenco();
    return { quante, prima, dopo: dopo.length, tetto: Archivio.STAMPE,
             /* Quelle che restano devono essere le PIU` RECENTI: potare le
                ultime arrivate invece delle vecchie sarebbe peggio di non
                potare affatto. */
             piuRecente: dopo[0] ? dopo[0].nome : '—' };
  });
  ok('oltre il tetto le stampe piu` vecchie se ne vanno',
     r.dopo === r.tetto, r.prima + ' prima, ' + r.dopo + ' dopo (tetto ' + r.tetto + ')');
  ok('e quelle che restano sono le piu` recenti', r.piuRecente === 'finta 0',
     'la prima e` «' + r.piuRecente + '»');

  /* Una stampa vecchia di piu' di GIORNI se ne va anche se ce ne sono poche:
     un registro di tre mesi fa non e' quello che si sta cercando. */
  await svuota();
  r = await page.evaluate(async () => {
    const vecchia = Date.now() - (Archivio.GIORNI + 2) * 24 * 3600 * 1000;
    await Archivio.metti({ id: 'vecchia', nome: 'vecchia', inizio: vecchia,
                           fine: vecchia + 1000, stato: 'fine', righe: [] });
    await Archivio.metti({ id: 'nuova', nome: 'nuova', inizio: Date.now(),
                           fine: Date.now() + 1000, stato: 'fine', righe: [] });
    await Archivio.pulisci();
    return (await Archivio.elenco()).map((v) => v.nome);
  });
  ok('e quelle oltre i ' + '90' + ' giorni se ne vanno comunque',
     r.length === 1 && r[0] === 'nuova', JSON.stringify(r));

  await svuota();
  ok('nessun errore in pagina', errori.length === 0, errori.join(' | ').slice(0, 300));

  await browser.close();
  console.log(guai ? '\n' + guai + ' cose da sistemare' : '\ntutto a posto');
  process.exit(guai ? 1 : 0);
})();
