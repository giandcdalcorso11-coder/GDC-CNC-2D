/* Pausa e interruzione di un programma in corso.
 *
 * Il movimento manuale, l'origine e la penna stanno in js/panel.js: sono un
 * componente solo, montato in più posti, perché due copie dello stesso
 * pannello prima o poi divergono. Qui restano i due comandi che riguardano un
 * programma in corso, non il movimento a mano.
 *
 * I due pulsanti NON mandano più comandi crudi alla macchina. Un `!` sparato
 * mentre il Sender continua ad alimentare metterebbe la macchina in feed hold
 * lasciando però la coda che si riempie, e un reset butterebbe via il `G92`
 * insieme al disegno — cioè l'origine presa a mano, che costa una procedura
 * intera rifare. Passano dal Sender, che sa se c'è una stampa e come fermarla
 * senza perdere il riferimento. */
/* DAL 2026-11-28 I DUE PULSANTI STANNO IN DUE POSTI: nella colonna dei
 * controlli e dentro alla tab della stampa. La duplicazione è voluta — in
 * colonna si raggiungono da qualunque pagina, nella tab stanno accanto al
 * percorso che avanza — ma quello che si duplica sono i PULSANTI, non quello
 * che fanno e nemmeno quello che dicono. Azione ed etichetta vivono qui, in
 * un posto solo, e tutti e due i posti le chiedono a questo modulo.
 *
 * È la stessa regola già scritta qui sopra per il pannello del movimento, e
 * il motivo per cui vale anche qui è che l'etichetta NON è costante: quel
 * pulsante si chiama «Pausa» o «Riprendi» a seconda dello stato, e due copie
 * della regola sono due posti in cui un giorno uno dice Pausa e l'altro
 * Riprendi — sulla stessa macchina, nello stesso momento. */
var Jog = (function () {

  /* Il pulsante grande non fa sempre la stessa cosa. Riprendere da un CAMBIO
     PENNA non è riprendere da una pausa: in mezzo c'è una penna diversa, che
     non sporge dai morsetti quanto quella di prima, e le quote del G-code che
     resta sono quelle di prima. Si passa dal popup che rimisura. */
  function pausa() {
    var st = Sender.stato();
    if (st === 'cambio') Popup.cambioPenna();
    else if (st === 'pausa') Sender.riprendi();
    else Sender.pausa();
  }

  function interrompi() { Sender.interrompi(); }

  /* Come si chiama adesso, e se si può premere. Li chiedono qui tutti e due
     i posti in cui quei pulsanti compaiono. */
  function etichetta() {
    var st = Sender.stato();
    return (st === 'pausa' || st === 'cambio') ? 'Riprendi' : 'Pausa';
  }

  function attivi() { return Sender.inCorso(); }

  function init() {
    document.getElementById('btn-abort').addEventListener('click', interrompi);
    document.getElementById('btn-pause').addEventListener('click', pausa);
  }

  return { init: init, pausa: pausa, interrompi: interrompi,
           etichetta: etichetta, attivi: attivi };
})();
