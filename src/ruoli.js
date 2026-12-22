// Gruppi muscolari e ruoli (primario / secondario) degli esercizi. Logica pura: niente DOM, niente database.
import { RUOLI_LIBRO } from './ruoli-dati.js';

export const DELTOIDI = ['Delt. anteriori', 'Delt. laterali', 'Delt. posteriori'];
export const GRUPPI_MUSCOLI = ['Petto', 'Schiena', ...DELTOIDI, 'Bicipiti', 'Tricipiti', 'Gambe', 'Addome'];

// Per parole chiave sul nome del muscolo, nell'ordine: «Femorali (Bicipite femorale)» è gambe, non braccia.
// Core ed erettori spinali sono stabilizzatori: nessun gruppo.
const REGOLE = [
  ['Gambe', /femoral/],
  ['Petto', /pettoral/],
  ['Tricipiti', /tricipit/],
  ['Bicipiti', /bicipit|brachial|brachiorad/],
  ['Spalle', /deltoid/],
  [null, /sottospinat|sovraspinat|piccolo rotondo/],   // cuffia dei rotatori: non è deltoide, non conta per nessun gruppo
  ['Schiena', /dorsal|trapezio|romboid|rotond/],
  ['Gambe', /quadricip|ischiocrural|glute|polpacc|adduttor|gastrocnem|soleo|sartori|gracil|pettine|piriform|tibial/],
  ['Addome', /addom|obliqu|ileopsoas|psoas/],
];
// Un nome può indicare più deltoidi («anteriore e medio»); «Deltoidi» senza altro vale per tutti e tre.
const CAPI = [/anterior/, /medio|medial|lateral/, /posterior/];
export const gruppiMuscolo = (nome) => {
  const t = String(nome ?? '').toLowerCase();
  const g = REGOLE.find(([, rx]) => rx.test(t))?.[0] ?? null;
  if (g !== 'Spalle') return g ? [g] : [];
  const capi = DELTOIDI.filter((_, i) => CAPI[i].test(t));
  return capi.length ? capi : [...DELTOIDI];
};
export const gruppoMuscolo = (nome) => gruppiMuscolo(nome)[0] ?? null;

// Peso di ogni gruppo in un esercizio: primari 1, secondari `f`; per un gruppo vale il peso più alto.
// Con `ruoli` (dal libro) si usano quelli; altrimenti il muscolo target conta 1 e i sinergici salvati `f`.
export const pesiEsercizio = (esercizio, f) => {
  const primari = esercizio.ruoli?.primari ?? (esercizio.muscleTarget ? [esercizio.muscleTarget] : []);
  const secondari = esercizio.ruoli?.secondari ?? esercizio.synergists ?? [];
  const pesi = new Map();
  for (const [lista, peso] of [[primari, 1], [secondari, f]]) {
    for (const nome of lista) {
      for (const g of gruppiMuscolo(nome)) if ((pesi.get(g) ?? 0) < peso) pesi.set(g, peso);
    }
  }
  return pesi;
};

// Un esercizio «è» di un gruppo se vi è primario (serve per l'elenco che si apre da un riquadro dei muscoli).
export const primarioDi = (esercizio, gruppo) => pesiEsercizio(esercizio, 0.5).get(gruppo) === 1;

// --- Ruoli dal libro per gli esercizi già nell'app -------------------------------------------------------------------

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const trovaLibro = (esercizio, libro) => libro.find((l) => [l.nome, ...(l.alias ?? [])].some((n) => norm(n) === norm(esercizio.name)));

// Dà `ruoli` (primari e secondari del libro) agli esercizi che non li hanno e che corrispondono per nome o alias.
// muscleTarget e synergists restano com'erano. Ritorna i dati nuovi, oppure null se non c'è niente da fare.
export const applicaRuoli = (data, libro = RUOLI_LIBRO) => {
  let cambiato = false;
  const exercises = data.exercises.map((e) => {
    if (e.ruoli) return e;
    const l = trovaLibro(e, libro);
    if (!l) return e;
    cambiato = true;
    return { ...e, ruoli: { primari: [...l.primari], secondari: [...l.secondari] } };
  });
  return cambiato ? { ...data, exercises } : null;
};

// Per l'approvazione: gli esercizi che riceverebbero i ruoli, con i muscoli di oggi e quelli del libro.
export const anteprimaRuoli = (data, libro = RUOLI_LIBRO) => data.exercises
  .filter((e) => !e.ruoli && trovaLibro(e, libro))
  .map((e) => {
    const l = trovaLibro(e, libro);
    return { id: e.id, nome: e.name, prima: { target: e.muscleTarget ?? '', sinergici: e.synergists ?? [] }, dopo: { primari: l.primari, secondari: l.secondari } };
  });

// --- Peso dei sinergici (impostazione, salvata in meta.pesoSinergici) ------------------------------------------------
export const PESI_AMMESSI = [0.5, 0.3];
export const leggiPeso = async (db) => {
  const v = await db.getMeta('pesoSinergici');
  return PESI_AMMESSI.includes(v) ? v : 0.5;
};
export const salvaPeso = async (db, f) => { if (PESI_AMMESSI.includes(f)) await db.setMeta('pesoSinergici', f); };
