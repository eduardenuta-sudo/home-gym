// Service worker: tiene in cache i file dell'app per l'uso offline. Non tocca mai i dati (IndexedDB).
const CACHE = 'allenamento-v31';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'src/app.js', 'src/db.js', 'src/domain.js', 'src/backup.js', 'src/timer.js', 'src/alarm.js',
  'src/ring.js', 'src/wheel.js', 'src/ui.js', 'src/keep-awake.js', 'src/intro.js', 'src/autochiusura.js',
  'src/forza.js', 'src/confronto.js', 'src/grafico.js', 'src/views/progressi.js', 'src/views/esercizio.js', 'src/views/muscoli.js', 'src/schegge.js', 'src/rotta.js', 'src/unione.js', 'src/muscoli.js', 'img/home-schegge.png', 'img/inizia-gym-sagoma.png', 'img/archivio-gym-sagoma.png', 'img/crea-gym.png', 'img/crea-gym-sagoma.png', 'img/progressi-gym.png', 'img/progressi-gym-sagoma.png', 'img/backup-gym.png', 'img/backup-gym-sagoma.png',
  'src/views/home.js', 'src/views/inizia.js', 'src/views/allenamento.js', 'src/views/storico-popup.js',
  'src/views/crea.js', 'src/views/archivio.js', 'src/views/visualizza.js', 'src/views/backup.js',
  'img/home-gym.png', 'img/inizia-gym.png', 'img/archivio-gym.png', 'img/home-gym-sagoma.png', 'img/home-gym-vetri.png', 'img/home-cielo.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

// Alla prima installazione di una versione si scaricano tutti i file, freschi (non quelli tenuti dal browser).
// La nuova versione aspetta che l'app venga chiusa prima di subentrare: così non si mescolano file vecchi e nuovi.
// IMPORTANTE: a ogni pubblicazione alzare CACHE, altrimenti l'aggiornamento non arriva mai.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

// Prima la copia salvata (l'app si apre subito, anche senza segnale); la rete solo per quello che non c'è.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(e.request)) ?? fetch(e.request);
  })());
});
