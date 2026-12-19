/* La tab Log: registro di tutto quello che passa fra interfaccia e macchina.
 *
 * Tiene in memoria un numero limitato di righe. Un plotter che disegna per
 * mezz'ora produce migliaia di messaggi, e una pagina che li conserva tutti
 * rallenta fino a diventare inusabile proprio mentre serve guardarla.
 *
 * E DA QUI SI RILEGGONO ANCHE LE STAMPE DI PRIMA. Il registro di sopra e'
 * quello che sta succedendo adesso e muore con la pagina; il menu a tendina
 * «Log stampe recenti» pesca dall'archivio su disco — vedi js/archivio.js —
 * e mette nello stesso riquadro il racconto di una stampa di ieri. Lo stesso
 * riquadro apposta: filtri, caratteri, colori e scorrimento sono gia' quelli
 * giusti per leggere delle righe di macchina, e un secondo visore sarebbe
 * una seconda cosa da tenere d'accordo con la prima. */
var Log = (function () {
  var MAX = 800;
  var lines = [];
  var view, autoscroll;

  /* QUALE REGISTRO SI STA GUARDANDO: null e' quello in diretta, altrimenti e'
     il record di una stampa archiviata. Una variabile sola, perche' tutto il
     resto del modulo deve poter rispondere alla stessa domanda nello stesso
     modo: `render` sa da dove prendere le righe, `aggiungi` sa se una riga
     nuova va mostrata, «Svuota» sa se ha senso premerlo. */
  var guardando = null;

  function ts() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' +
           ('0' + d.getMinutes()).slice(-2) + ':' +
           ('0' + d.getSeconds()).slice(-2);
  }

  /* CHI VUOLE SENTIRE LE RIGHE MENTRE NASCONO.
     Serve alle tab delle stampe: ognuna tiene il registro della SUA stampa,
     e per farlo deve sapere che cosa viene detto mentre lei è quella in
     corso. L'alternativa era che qualcuno avvolgesse `add` da fuori, cioè
     che il registro diventasse un posto in cui due moduli si scavalcano a
     vicenda senza dirselo. */
  var orecchie = [];
  function ascolta(fn) { if (typeof fn === 'function') orecchie.push(fn); }

  function add(kind, text) {
    var riga = { kind: kind, text: text, time: ts() };
    for (var o = 0; o < orecchie.length; o++) {
      /* Un ascoltatore che si rompe non deve portarsi dietro il registro:
         qui dentro passa anche il racconto dei guasti. */
      try { orecchie[o](riga); } catch (e) { /* non è affar suo */ }
    }
    lines.push({ kind: kind, text: text, time: ts() });
    if (lines.length > MAX) lines.splice(0, lines.length - MAX);
    aggiungi(riga);
  }

  /* UNA RIGA SI ATTACCA, NON SI RIFA' L'ELENCO.
     Fino al 2026-11-27 `add` chiamava `render()`, che ricostruiva l'intero
     innerHTML di tutte le 800 righe a ogni messaggio: 13,8 ms misurati, e
     `Api.send()` scrive nel registro OGNI riga di G-code -- settemila in una
     stampa, nove al secondo. Erano ventimila elementi creati e distrutti al
     secondo per tredici minuti, per mostrare una riga in piu'.
     `render()` resta, e serve ancora: quando cambiano i filtri l'elenco va
     rifatto davvero, perche' cambia quali righe si vedono. */
  function aggiungi(l) {
    if (!view) return;
    /* Guardando una stampa archiviata la riga nuova NON si attacca: finirebbe
       in fondo al racconto di una stampa di ieri come se ne facesse parte.
       Resta in `lines`, e ricompare tornando in diretta. */
    if (guardando) return;
    if (!visible(l.kind)) return;
    var vuoto = view.querySelector('.log-empty');
    if (vuoto) view.innerHTML = '';
    view.insertAdjacentHTML('beforeend', unaRiga(l));
    while (view.childElementCount > MAX) view.removeChild(view.firstChild);
    if (autoscroll && autoscroll.checked) view.scrollTop = view.scrollHeight;
  }

  function unaRiga(l) {
    return '<div class="log-line"><span class="log-time">' + l.time +
           '</span><span class="log-' + l.kind + '">' + escape(l.text) +
           '</span></div>';
  }

  function visible(kind) {
    var el = document.getElementById(
      kind === 'cmd' ? 'log-f-cmd' : kind === 'err' ? 'log-f-err' : 'log-f-msg');
    return !el || el.checked;
  }

  /* Le righe da mostrare: quelle in diretta, o quelle della stampa che si sta
     rileggendo. I filtri valgono per tutte e due — una stampa archiviata si
     legge con le stesse domande con cui si legge quella in corso. */
  function righe() {
    return guardando ? (guardando.righe || []) : lines;
  }

  function mostrate() {
    var out = [], r = righe();
    for (var i = 0; i < r.length; i++) if (visible(r[i].kind)) out.push(r[i]);
    return out;
  }

  function render() {
    if (!view) return;
    var r = mostrate(), html = '';
    for (var i = 0; i < r.length; i++) html += unaRiga(r[i]);
    view.innerHTML = html || '<p class="log-empty">' +
      (guardando ? 'Questa stampa non ha lasciato nessuna riga.'
                 : 'Nessun messaggio.') + '</p>';
    if (autoscroll && autoscroll.checked) view.scrollTop = view.scrollHeight;
  }

  function escape(s) {
    return String(s).replace(/[&<>]/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;';
    });
  }

  /* ===================== IL MENU DELLE STAMPE RECENTI =====================
   *
   * Un `<select>` e non un elenco disegnato a mano, e per una volta non e'
   * pigrizia: su un iPad il menu di sistema si apre grande, si scorre col
   * dito e si chiude da solo, cose che un finto menu fatto di `div` va
   * rifatto da capo a sbagliare. Qui dentro non c'e' niente da ritagliare.
   */

  function riempiStorico() {
    var sel = document.getElementById('log-storico');
    if (!sel || !window.Archivio) return Promise.resolve();
    return Archivio.elenco().then(function (tutte) {
      /* L'elenco si rifa' intero, quindi la scelta di adesso va rimessa a
         mano: senza, ogni fine stampa riporterebbe il menu su «In diretta»
         mentre si sta leggendo qualcos'altro. */
      var scelto = sel.value;
      var html = '<option value="">In diretta</option>';
      if (tutte.length) {
        html += '<optgroup label="Log stampe recenti">';
        for (var i = 0; i < tutte.length; i++) {
          html += '<option value="' + escape(tutte[i].id) + '">' +
                  escape(Archivio.etichetta(tutte[i])) + '</option>';
        }
        html += '</optgroup>';
      }
      sel.innerHTML = html;
      sel.disabled = !tutte.length;
      sel.title = tutte.length
        ? 'Rileggi il registro di una stampa di prima'
        : 'Ancora nessuna stampa in archivio: ci finiscono da sole, appena ne parte una';
      /* Se la stampa che si stava leggendo e' stata potata via, si torna in
         diretta invece di restare su una voce che non c'e' piu'. */
      if (scelto && sel.querySelector('option[value="' + scelto + '"]')) {
        sel.value = scelto;
      } else if (scelto) {
        sel.value = '';
        vaiInDiretta();
      }
    });
  }

  function nota(testo) {
    var el = document.getElementById('log-nota');
    if (!el) return;
    el.textContent = testo || '';
    el.hidden = !testo;
  }

  function svuotaAbilitato() {
    var b = document.getElementById('btn-log-clear');
    if (!b) return;
    b.disabled = !!guardando;
    b.title = guardando
      ? 'Svuota solo il registro in diretta: torna lì per usarlo'
      : 'Butta via le righe di adesso';
  }

  function vaiInDiretta() {
    guardando = null;
    nota('');
    svuotaAbilitato();
    render();
  }

  function apriStampa(id) {
    if (!id || !window.Archivio) { vaiInDiretta(); return Promise.resolve(); }
    return Archivio.leggi(id).then(function (rec) {
      if (!rec) {
        add('err', 'Quella stampa non c’è più nell’archivio.');
        var sel = document.getElementById('log-storico');
        if (sel) sel.value = '';
        vaiInDiretta();
        return riempiStorico();
      }
      guardando = rec;
      var n = (rec.righe || []).length;
      var parti = ['Stampa ' + (rec.numero || '?') + ' — ' +
                   (rec.nome || 'senza nome') + ', ' +
                   Archivio.quando(rec.inizio) + ', ' + Archivio.esito(rec)];
      if (rec.fine && rec.fine > rec.inizio) {
        parti.push('durata ' + Archivio.durata(rec.fine - rec.inizio));
      }
      var f = rec.fatte || 0;
      parti.push(f + (f === 1 ? ' riga' : ' righe') + ' di programma su ' +
                 (rec.totale || 0));
      parti.push(n + (n === 1 ? ' riga di registro' : ' righe di registro') +
                 (rec.tagliate ? ', le prime ' + rec.tagliate + ' non tenute' : ''));
      nota(parti.join(' · ') +
           '. Stai rileggendo: quello che la macchina dice adesso non compare qui.');
      svuotaAbilitato();
      render();
    });
  }

  /* COPIARE QUELLO CHE SI VEDE. Serve a una cosa sola e concreta: una stampa
     va storta e il registro va portato fuori di qui — in un messaggio, in un
     file, dove si chiede aiuto. Si copia quello che si VEDE, filtri compresi:
     chi ha spento «Comandi» per leggere solo gli errori sta guardando quelli,
     e sono quelli che vuole portarsi dietro. */
  function daCopiare() {
    /* Di una stampa archiviata si copia anche l'intestazione — quale
       stampa, quando, com'e' andata: incollate da qualche parte, cento righe
       di macchina senza quelle tre non dicono di che cosa si parla. Il
       registro in diretta non ne ha bisogno: chi lo copia ce l'ha davanti. */
    if (guardando && window.Archivio) return Archivio.testo(guardando, mostrate());
    return mostrate().map(function (l) {
      return l.time + '  ' + l.text;
    }).join('\n');
  }

  function copia() {
    var t = daCopiare();
    if (!t) return Promise.resolve(false);
    function alVecchio() {
      /* Dove la scrittura negli appunti non e' concessa — succede su
         `file://` in qualche browser, e in una finestra senza il permesso —
         resta la strada vecchia: un'area di testo fuori campo, selezionata e
         copiata. Brutta, ma e' quella che funziona dappertutto. */
      var a = document.createElement('textarea');
      a.value = t;
      a.setAttribute('readonly', '');
      a.style.position = 'fixed';
      a.style.left = '-9999px';
      document.body.appendChild(a);
      a.select();
      var fatto = false;
      try { fatto = document.execCommand('copy'); } catch (e) { fatto = false; }
      document.body.removeChild(a);
      return fatto;
    }
    var p;
    try {
      p = (navigator.clipboard && navigator.clipboard.writeText)
            ? navigator.clipboard.writeText(t).then(function () { return true; },
                                                    function () { return alVecchio(); })
            : Promise.resolve(alVecchio());
    } catch (e) { p = Promise.resolve(alVecchio()); }
    return p.then(function (fatto) {
      var righe = t.split('\n').length;
      add(fatto ? 'msg' : 'err', fatto
        ? 'Copiate negli appunti ' + righe + ' righe di registro.'
        : 'Questo browser non concede alla pagina di scrivere negli appunti: ' +
          'il registro si seleziona a mano.');
      return fatto;
    });
  }

  /* Entrando nella tab Log l'elenco si rinfresca: una stampa finita mentre si
     era altrove deve essere già lì, senza dover ricaricare la pagina. */
  function apri() { riempiStorico(); }

  function init() {
    view = document.getElementById('log-view');
    autoscroll = document.getElementById('log-autoscroll');

    ['log-f-cmd', 'log-f-msg', 'log-f-err'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', render);
    });

    document.getElementById('btn-log-clear').addEventListener('click', function () {
      /* Svuota il registro in diretta, e solo quello: l'archivio su disco non
         si tocca da qui. Era il pulsante che il 2026-12-19 lasciava credere
         di avere in mano tutto quello che c'era. */
      if (guardando) return;
      lines = [];
      render();
    });

    var copiaBtn = document.getElementById('btn-log-copia');
    if (copiaBtn) copiaBtn.addEventListener('click', function () { copia(); });

    var sel = document.getElementById('log-storico');
    if (sel) {
      sel.addEventListener('change', function () {
        if (!sel.value) vaiInDiretta();
        else apriStampa(sel.value);
      });
    }

    /* L'archivio avvisa quando l'elenco cambia davvero: una stampa che nasce,
       una che finisce. Non a ogni scrittura — le riscritture di mezzo non
       cambiano niente di quello che il menu mostra, e rifarlo a ogni respiro
       vorrebbe dire un menu che si richiude in mano. */
    if (window.Archivio) Archivio.cambiato(riempiStorico);

    document.getElementById('log-send').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = document.getElementById('log-input');
      var v = input.value.trim();
      if (!v) return;
      /* La console della WebUI di FluidNC, incollando con Ctrl+V, in alcuni
         browser aggiunge una "v" in fondo alla riga: un comando così viene
         rifiutato con error:2 e sembra un guasto. Qui la togliamo. */
      v = v.replace(/([\d.])v$/, '$1');
      Api.send(v);
      input.value = '';
    });

    svuotaAbilitato();
    riempiStorico();
    render();
  }

  return { add: add, init: init, render: render, ascolta: ascolta,
           apri: apri, riempiStorico: riempiStorico,
           apriStampa: apriStampa, vaiInDiretta: vaiInDiretta,
           copia: copia, daCopiare: daCopiare,
           /* Per il banco: che cosa si sta guardando, e che cosa si vede. */
           guardando: function () { return guardando ? guardando.id : null; },
           mostrate: mostrate };
})();
