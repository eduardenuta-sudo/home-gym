// Service worker: tiene in cache i file dell'app per l'uso offline. Non tocca mai i dati (IndexedDB).
const CACHE = 'allenamento-v25';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'src/app.js', 'src/db.js', 'src/domain.js', 'src/backup.js', 'src/timer.js', 'src/alarm.js',
  'src/ring.js', 'src/wheel.js', 'src/ui.js', 'src/keep-awake.js', 'src/intro.js', 'src/autochiusura.js',
  'src/views/home.js', 'src/views/inizia.js', 'src/views/allenamento.js', 'src/views/storico-popup.js',
  'src/views/crea.js', 'src/views/archivio.js', 'src/views/visualizza.js', 'src/views/backup.js',
  'img/home-gym.png', 'img/inizia-gym.png', 'img/archivio-gym.png', 'img/home-gym-sagoma.png', 'img/home-gym-vetri.png', 'img/home-cielo.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

// Prima la rete (così non si mescolano file vecchi e nuovi), con la cache come ripiego:
// se la rete non risponde entro 2,5 secondi o non c'è, si usa la copia salvata.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([
        fetch(e.request),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2500)),
      ]);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      throw err;
    }
  })());
});
