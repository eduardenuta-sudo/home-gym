// IndexedDB: tutti i dati stanno sul telefono.

const NAME = 'allenamento';
const STORES = { exercises: 'id', schede: 'id', sessions: 'id', meta: 'key' };

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const txDone = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

export const openDb = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      for (const [store, keyPath] of Object.entries(STORES)) {
        if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store, { keyPath });
      }
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const idb = req.result;
      const store = (name, mode = 'readonly') => idb.transaction(name, mode).objectStore(name);
      resolve({
        getAll: (name) => wrap(store(name).getAll()),
        get: (name, id) => wrap(store(name).get(id)),
        put: (name, obj) => wrap(store(name, 'readwrite').put(obj)),
        del: (name, id) => wrap(store(name, 'readwrite').delete(id)),
        getMeta: async (key) => (await wrap(store('meta').get(key)))?.value ?? null,
        setMeta: (key, value) => wrap(store('meta', 'readwrite').put({ key, value })),
        // Sostituisce tutto in una sola transazione: se qualcosa va storto, non cambia niente.
        replaceAll: async ({ exercises, schede, sessions, meta }) => {
          const tx = idb.transaction(Object.keys(STORES), 'readwrite');
          const done = txDone(tx);
          try {
            for (const name of Object.keys(STORES)) tx.objectStore(name).clear();
            exercises.forEach((o) => tx.objectStore('exercises').put(o));
            schede.forEach((o) => tx.objectStore('schede').put(o));
            sessions.forEach((o) => tx.objectStore('sessions').put(o));
            Object.entries(meta ?? {}).forEach(([key, value]) => tx.objectStore('meta').put({ key, value }));
          } catch (e) {
            // Un put che lancia subito NON annulla da solo la transazione: senza abort() resterebbero i clear().
            tx.abort();
            done.catch(() => {});
            throw e;
          }
          await done;
        },
        exportAll: async () => {
          const metaRows = await wrap(store('meta').getAll());
          return {
            exercises: await wrap(store('exercises').getAll()),
            schede: await wrap(store('schede').getAll()),
            sessions: await wrap(store('sessions').getAll()),
            meta: Object.fromEntries(metaRows.map((r) => [r.key, r.value])),
          };
        },
      });
    };
  });
