// Quali muscoli accendere sull'omino, e con che colore. Logica pura: niente DOM, niente database.
// Livelli: 0 = non allenato (grigio, come la pelle), 1 = intermedio (arancione), 2 = allenato (verde).
import { giorno } from './muscoli.js';
import { isSetDone } from './domain.js';

export const GIORNI = 10;       // gli allenamenti che contano per l'omino grande
const SERIE_VERDE = 10;         // da qui in su è verde, come nella vista Serie

// Più fini dei gruppi dell'app: sull'omino le gambe non sono un pezzo solo. Per parole chiave, nell'ordine.
const REGOLE = [
  ['femorali', /femoral|ischiocrural/], ['petto', /pettoral/], ['tricipiti', /tricipit/],
  ['avambracci', /brachiorad|avambracc/], ['bicipiti', /bicipit|brachial/], ['deltoidi', /deltoid/],
  [null, /sottospinat|sovraspinat|piccolo rotondo/], ['trapezio', /trapezio/], ['dorsali', /dorsal|romboid|rotond/],
  ['quadricipiti', /quadricip/], ['glutei', /glute|piriform/], ['polpacci', /polpacc|gastrocnem|soleo/],
  ['adduttori', /adduttor|gracil|pettine/], ['addome', /addom|obliqu|psoas/],
];
const CAPI = [['delt-ant', /anterior/], ['delt-lat', /medio|medial|lateral/], ['delt-post', /posterior/]];

export const muscoliOmino = (nome) => {
  const t = String(nome ?? '').toLowerCase();
  const m = REGOLE.find(([, rx]) => rx.test(t))?.[0];
  if (!m) return [];
  if (m !== 'deltoidi') return [m];
  const capi = CAPI.filter(([, rx]) => rx.test(t)).map(([k]) => k);
  return capi.length ? capi : CAPI.map(([k]) => k);   // «Deltoidi» senza altro: tutti e tre
};

// Peso di ogni muscolo in un esercizio: primari 1, secondari `f` (come in ruoli.js).
const pesi = (esercizio, f) => {
  const primari = esercizio.ruoli?.primari ?? [esercizio.muscleTarget];
  const secondari = esercizio.ruoli?.secondari ?? esercizio.synergists ?? [];
  const out = new Map();
  for (const [lista, peso] of [[primari, 1], [secondari, f]]) {
    for (const nome of lista) for (const m of muscoliOmino(nome)) if ((out.get(m) ?? 0) < peso) out.set(m, peso);
  }
  return out;
};

// Omino grande: le serie fatte negli ultimi `giorni` giorni, oggi compreso.
export const livelliRecenti = ({ sessions, exercises, oggi, f, giorni = GIORNI }) => {
  const perId = new Map(exercises.map((e) => [e.id, pesi(e, f)]));
  const fine = giorno(oggi);
  const serie = {};
  for (const s of sessions) {
    const d = giorno(s.date);
    if (!(d <= fine && d > fine - giorni)) continue;
    for (const entry of s.entries) {
      const fatte = entry.sets.filter(isSetDone).length;
      if (fatte === 0 || (s.endedAt == null && fatte !== entry.sets.length)) continue;   // esercizio a metà: non conta ancora
      for (const [m, peso] of perId.get(entry.exerciseId) ?? []) serie[m] = (serie[m] ?? 0) + fatte * peso;
    }
  }
  return Object.fromEntries(Object.entries(serie).map(([m, n]) => [m, n >= SERIE_VERDE ? 2 : 1]));
};

// Omino di una scheda: verde se un suo esercizio allena il muscolo direttamente, arancione se lo fa solo di rimbalzo.
export const livelliScheda = (scheda, exercises) => {
  const perId = new Map(exercises.map((e) => [e.id, pesi(e, 0.5)]));
  const out = {};
  for (const i of scheda.items) {
    if (i.hidden) continue;
    for (const [m, peso] of perId.get(i.exerciseId) ?? []) out[m] = Math.max(out[m] ?? 0, peso === 1 ? 2 : 1);
  }
  return out;
};
