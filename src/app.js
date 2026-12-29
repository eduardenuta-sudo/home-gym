import { openDb } from './db.js';
import { coloreDi } from './colori.js';
import { renderHome } from './views/home.js';
import { renderInizia } from './views/inizia.js';
import { renderAllenamento } from './views/allenamento.js';
import { renderCrea } from './views/crea.js';
import { renderArchivio } from './views/archivio.js';
import { renderVisualizza } from './views/visualizza.js';
import { renderBackup } from './views/backup.js';
import { renderProgressi } from './views/progressi.js';
import { renderEsercizio } from './views/esercizio.js';
import { renderMuscoli } from './views/muscoli.js';
import { correggiLatMachine, correggiScambioLuglio } from './correzioni.js';
import { renderEsercizi } from './views/esercizi.js';
import { h, toast } from './ui.js';
import { chiudiScadute } from './autochiusura.js';
import { navigate } from './rotta.js';
import { unisciShoulder } from './unione.js';
import { applicaRuoli } from './ruoli.js';
import { preparaOmino } from './omino.js';

const routes = [
  [/^#\/inizia$/, renderInizia],
  [/^#\/allenamento\/(.+)$/, renderAllenamento, ['id']],
  [/^#\/riprendi\/(.+)$/, renderAllenamento, ['id'], { resume: true }],
  [/^#\/crea$/, renderCrea],
  [/^#\/modifica\/(.+)$/, renderCrea, ['id']],
  [/^#\/copia\/(.+)$/, renderCrea, ['id'], { copy: true }],
  [/^#\/archivio$/, renderArchivio],
  [/^#\/visualizza\/(.+)$/, renderVisualizza, ['id']],
  [/^#\/backup$/, renderBackup],
  [/^#\/progressi$/, renderProgressi],
  [/^#\/progressi\/(.+)$/, renderProgressi, ['gruppo']],
  [/^#\/muscoli$/, renderMuscoli],
  [/^#\/esercizi$/, renderEsercizi],
  [/^#\/esercizio\/(.+)$/, renderEsercizio, ['id']],
];


// Immagini delle aperture delle altre pagine, chieste appena la prima schermata è pronta e tenute lì: al tocco non si aspetta la rete.
let pronte = [];
const preparaImmagini = () => { pronte = ['img/home-schegge-viola.png', 'img/home-schegge-giallo.png', 'img/home-schegge-azzurro.png', 'img/omino-sagoma.png', 'img/archivio-gym.png', 'img/archivio-gym-sagoma.png', 'img/crea-gym.png', 'img/crea-gym-sagoma.png', 'img/progressi-gym.png', 'img/progressi-gym-sagoma.png', 'img/backup-gym.png', 'img/backup-gym-sagoma.png'].map((src) => Object.assign(new Image(), { src })); };

let current = null;

// Se qualcosa si rompe, lo si vede a schermo invece di restare muti.
const showError = (root, err) => {
  root.replaceChildren(
    h('div', { class: 'cap' }, 'Qualcosa non va'),
    h('p', { class: 'txt' }, 'Si è verificato un errore. Se continua, mandami questa scritta:'),
    h('p', { class: 'txt', style: 'color:var(--yellow);word-break:break-word' }, String(err?.stack ?? err).slice(0, 400)),
    h('div', { class: 'row2' },
      h('button', { class: 'btn-line', onclick: () => { location.hash = '#/'; location.reload(); } }, 'Ricarica'),
      h('button', { class: 'btn-solid', onclick: () => { location.hash = '#/'; } }, 'Home')));
};

const start = async () => {
  const root = document.getElementById('app');
  let db;
  try {
    db = await openDb();
  } catch {
    root.replaceChildren(h('p', { class: 'txt' }, 'Impossibile aprire il database del telefono. Prova a chiudere e riaprire l\'app.'));
    return;
  }
  window.__db = db; // utile per verifiche e per l'importazione

  // Shoulder press e Military press diventano un esercizio solo (una volta: poi non trova più niente da unire).
  // replaceAll è una sola transazione: se fallisce i dati restano com'erano e l'app si apre comunque.
  try {
    const dati = await db.exportAll();
    const uniti = unisciShoulder(dati) ?? dati;
    const lat = correggiLatMachine(uniti) ?? uniti;   // tre sedute con la Lat machine scritta come Pull down
    const corretti = correggiScambioLuglio(lat) ?? lat;   // 09/07: peso e ripetizioni scambiati
    const nuovi = applicaRuoli(corretti) ?? (corretti !== dati ? corretti : null);   // ruoli muscolari dal libro (campo in più, non toglie niente)
    if (nuovi) await db.replaceAll(nuovi);
  } catch (e) { console.error(e); }

  // Allenamenti lasciati aperti da oltre mezz'ora: si chiudono da soli, all'ora dell'ultimo valore inserito.
  const { messaggi: chiusi } = await chiudiScadute(db);

  // All'apertura dell'app, se c'è un allenamento lasciato aperto da poco, si riparte da lì
  // (senza passare dalla home). Il pulsante "Home" resta sempre disponibile.
  if (!location.hash || location.hash === '#/') {
    const RECENT_MS = 12 * 3600 * 1000;
    const drafts = (await db.getAll('sessions')).filter((s) => s.endedAt == null && s.pausedAt == null && Date.now() - (s.updatedAt ?? s.startedAt) < RECENT_MS); // in pausa ("Continua più tardi"): si parte dalla Home
    drafts.sort((x, y) => (y.updatedAt ?? y.startedAt) - (x.updatedAt ?? x.startedAt));
    // replaceState: non scatta "hashchange", così la schermata si disegna una volta sola.
    if (drafts[0]) history.replaceState(null, '', `#/riprendi/${encodeURIComponent(drafts[0].schedaId)}`);
  }

  // Archiviazione persistente: evita che Safari svuoti i dati di un sito non usato.
  navigator.storage?.persist?.().catch(() => {});

  let turno = 0;
  const render = async () => {
    turno += 1;
    const mio = turno;   // se intanto si va altrove, questa schermata arriva tardi e non si mostra
    current?.destroy?.();
    current = null;
    document.querySelectorAll('.overlay, .toast').forEach((e) => e.remove());
    const hash = location.hash || '#/';
    let view = renderHome;
    let params = {};
    for (const [re, fn, names = [], extra = {}] of routes) {
      const m = hash.match(re);
      if (m) { view = fn; names.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); }); Object.assign(params, extra); break; }
    }
    try {
      const out = await view({ db, params, navigate: (h) => navigate(h) });
      if (mio !== turno) {
        out?.destroy?.();
        document.body.classList.toggle('verde', !!current?.destroy);   // il tema è della schermata che si vede: chi lo usa ha un destroy
        return;
      }
      current = out?.el ? out : { el: out };
      const swap = () => { document.body.classList.toggle('verde', !!current?.destroy); document.body.dataset.colore = coloreDi(hash); root.replaceChildren(current.el); window.scrollTo(0, 0); };
      // Cambio di schermata morbido: la nuova entra sfumando sopra la vecchia (View Transitions, iOS 18+), senza scatti.
      // Dove non c'è, la nuova schermata entra comunque con la sua animazione.
      if (current.el.classList?.contains('intro')) {
        swap();   // la pagina ha la sua apertura: si cambia di colpo, senza dissolvenze che la ritardano
      } else if (document.startViewTransition && root.firstChild && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await document.startViewTransition(swap).updateCallbackDone.catch(() => {});
      } else {
        swap();
        current.el.classList?.add('pagina-entra');
      }
    } catch (err) {
      if (mio === turno) showError(root, err);
    }
  };

  window.addEventListener('unhandledrejection', (e) => showError(root, e.reason));
  window.addEventListener('hashchange', render);
  await render();
  preparaImmagini();
  setTimeout(() => preparaOmino().catch(() => {}), 2000);   // dopo l'apertura della Home, per non rallentarla
  chiusi.forEach((t) => toast(t, 'OK', null, 8000));

  // Con l'app già aperta si controlla SOLO al rientro (dopo il blocco del telefono o un altro programma): mai mentre la si sta guardando.
  const controllaScadute = async () => {
    const { messaggi, cambiato } = await chiudiScadute(db);
    if (!cambiato) return;
    history.replaceState(null, '', '#/'); // senza "hashchange": si ridisegna una volta sola
    await render();
    messaggi.forEach((t) => toast(t, 'OK', null, 8000));
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) controllaScadute(); });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
};

start();
