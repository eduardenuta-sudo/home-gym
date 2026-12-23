// Andamento per gruppo muscolare. Logica pura: niente DOM, niente database.
import { exerciseHits } from './confronto.js';
import { isSetDone } from './forza.js';
import { DELTOIDI, gruppiMuscolo } from './ruoli.js';

export const GRUPPI = ['Petto', 'Schiena', 'Gambe', 'Spalle', 'Braccia', 'Addome', 'Altro'];
export const COLORI = {
  Petto: '#00e5ff', Schiena: '#ff2bd6', Gambe: '#39ff14', Spalle: '#ffe600', Braccia: '#ff6a00', Addome: '#8f5bff', Altro: '#b4bac4',
  Bicipiti: '#ff6a00', Tricipiti: '#3d8bff',
  'Delt. anteriori': '#ffe600', 'Delt. laterali': '#ff4d6d', 'Delt. posteriori': '#c9ff3b',
};

const GIORNO_MS = 86_400_000;
export const ATTESA = 14;       // giorni senza allenare prima che parta il calo stimato
const CALO_SETT = 1;     // punti persi a settimana
const CALO_MAX = 20;     // il calo non va oltre
export const ANTICIPO = 9;      // la stima finisce qualche giorno prima della ripresa, poi la linea piena sale al valore vero

export const giorno = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / GIORNO_MS);
export const isoDi = (g) => new Date(g * GIORNO_MS).toISOString().slice(0, 10);
export const settimana = (g) => Math.floor((g + 3) / 7);   // lunedì–domenica

// Per parole chiave, nell'ordine: "Femorali (Bicipite femorale)" deve finire nelle gambe, non nelle braccia.
const REGOLE = [
  ['Petto', /pettoral/],
  ['Schiena', /dorsal|trapezio|romboid/],
  ['Gambe', /quadricip|femoral|ischiocrural|glute|polpacc|adduttor|gastrocnem/],
  ['Spalle', /deltoid/],
  ['Braccia', /bicipit|tricipit|brachioradial|brachiale/],
  ['Addome', /addom|obliqu/],
];
export const gruppoDi = (muscleTarget) => {
  const t = String(muscleTarget ?? '').toLowerCase();
  return REGOLE.find(([, rx]) => rx.test(t))?.[0] ?? 'Altro';
};

// Muscoli allenati da un elenco di esercizi, per le schede dell'archivio: i gruppi, con le braccia divise in bicipiti e tricipiti.
export const muscoliAllenati = (esercizi) => {
  const nomi = new Set();
  for (const e of esercizi) {
    const g = gruppoDi(e.muscleTarget);
    if (g === 'Altro') continue;
    if (g === 'Spalle') {   // i deltoidi allenati davvero: i primari del libro, se ci sono
      for (const m of e.ruoli?.primari ?? [e.muscleTarget]) for (const d of gruppiMuscolo(m)) if (DELTOIDI.includes(d)) nomi.add(d);
      continue;
    }
    nomi.add(g !== 'Braccia' ? g : /tricipit/i.test(e.muscleTarget) ? 'Tricipiti' : 'Bicipiti');
  }
  const ordine = ['Petto', 'Schiena', 'Gambe', ...DELTOIDI, 'Bicipiti', 'Tricipiti', 'Addome'];
  return ordine.filter((n) => nomi.has(n));
};

// Muscoli di una scheda: gli esercizi che contiene e quelli fatti davvero nei suoi allenamenti.
export const muscoliScheda = (scheda, sessions, exercises) => {
  const ids = new Set(scheda.items.map((i) => i.exerciseId));
  for (const x of sessions) if (x.schedaId === scheda.id) for (const e of x.entries) if (e.sets.some(isSetDone)) ids.add(e.exerciseId);
  return muscoliAllenati(exercises.filter((e) => ids.has(e.id)));
};

// Punti tratteggiati di un muscolo fermo: piatti per ATTESA giorni, poi calo di CALO_SETT a settimana fino a CALO_MAX.
export const stima = (v, ultimo, fine) => {
  const inizio = ultimo + ATTESA;
  if (fine <= inizio) return [];
  const punti = [{ x: inizio, y: v, tipo: 'stima' }];
  const fondo = inizio + (CALO_MAX / CALO_SETT) * 7;
  if (fondo < fine) punti.push({ x: fondo, y: v - CALO_MAX, tipo: 'stima' });
  punti.push({ x: fine, y: v - Math.min(CALO_MAX, ((fine - inizio) / 7) * CALO_SETT), tipo: 'stima' });
  return punti;
};

// `oggi` = data ISO. Restituisce, per ogni gruppo con dati, i punti (x = giorno, y = punti percentuali dal primo dato).
export const andamentoMuscoli = ({ sessions, exercises, oggi }) => {
  const oggiG = giorno(oggi);
  const gruppi = new Map();
  for (const e of exercises) {
    const g = gruppoDi(e.muscleTarget);
    for (const hit of exerciseHits(sessions, e.id)) {
      const d = giorno(hit.session.date);
      if (!Number.isFinite(d)) continue;
      // Allenamento ancora aperto con l'esercizio a metà (magari solo il riscaldamento): non conta ancora.
      if (hit.session.endedAt == null && !hit.entry.sets.every(isSetDone)) continue;
      if (!gruppi.has(g)) gruppi.set(g, { giorni: new Set(), settimane: new Map() });
      const G = gruppi.get(g);
      G.giorni.add(d);
      const w = settimana(d);
      if (!G.settimane.has(w)) G.settimane.set(w, { ultimo: d, serie: new Map() });
      const W = G.settimane.get(w);
      W.ultimo = Math.max(W.ultimo, d);
      const chiave = `${e.id}\u0000${hit.mode}`;
      const gia = W.serie.get(chiave);
      if (!gia || hit.perf.score > gia.score) W.serie.set(chiave, { score: hit.perf.score, corpoLibero: hit.perf.bodyweight });
    }
  }

  return GRUPPI.filter((g) => gruppi.has(g)).map((nome) => {
    const { giorni, settimane } = gruppi.get(nome);
    const giorniOrdinati = [...giorni].sort((a, b) => a - b);
    // Punti veri: media geometrica dei rapporti di ogni esercizio col suo valore della settimana precedente con dati.
    let indice = 100;
    const precedente = new Map();
    const veri = [{ x: giorniOrdinati[0], y: 0, tipo: 'vero' }];
    for (const w of [...settimane.keys()].sort((a, b) => a - b)) {
      const { ultimo, serie } = settimane.get(w);
      const logs = [];
      for (const [chiave, migliore] of serie) {
        const prima = precedente.get(chiave);
        // Tra corpo libero e pesi un rapporto non vorrebbe dire niente: si riparte da lì.
        if (prima && prima.score > 0 && migliore.score > 0 && prima.corpoLibero === migliore.corpoLibero) logs.push(Math.log(migliore.score / prima.score));
        if (migliore.score > 0) precedente.set(chiave, migliore);
      }
      if (logs.length > 0) {
        indice *= Math.exp(logs.reduce((a, b) => a + b, 0) / logs.length);
        veri.push({ x: ultimo, y: indice - 100, tipo: 'vero' });
      }
    }
    // Pause: tra due allenamenti consecutivi del gruppo, o dall'ultimo a oggi, oltre ATTESA giorni.
    const valoreA = (x) => veri.filter((p) => p.x <= x).at(-1).y;
    const stime = [];
    giorniOrdinati.forEach((d, i) => {
      const dopo = giorniOrdinati[i + 1];
      // La pausa si disegna solo se dopo ci sono dati veri a cui arrivare: altrimenti il valore resta l'ultimo vero.
      if (dopo != null && dopo - d > ATTESA && veri.some((p) => p.x > d)) stime.push(...stima(valoreA(d), d, dopo - ANTICIPO));
    });
    const ultimoGiorno = giorniOrdinati.at(-1);
    const giorniFermo = oggiG - ultimoGiorno;
    if (giorniFermo > ATTESA) stime.push(...stima(valoreA(ultimoGiorno), ultimoGiorno, oggiG));
    const punti = [...veri, ...stime].sort((a, b) => a.x - b.x);
    return {
      gruppo: nome,
      punti,
      attuale: punti.at(-1).y,
      fermo: giorniFermo > ATTESA ? { da: isoDi(ultimoGiorno), giorni: giorniFermo } : null,
    };
  });
};
