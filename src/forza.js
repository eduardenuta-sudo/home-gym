// Calcolo dei progressi sulle serie di un esercizio. Logica pura: niente DOM, niente database.

// Corpo libero: senza kg il peso è 1, così c'è comunque un valore (reps x 1) per la progressione.
export const BODYWEIGHT_KG = 1;
export const effectiveKg = (set) => set.kg ?? BODYWEIGHT_KG;
export const isSetDone = (set) => set != null && set.reps != null && Number.isFinite(set.reps);

const MAX_REPS_FORZA = 5;   // forza: nessuna serie allenante supera queste reps
const BANDA_PCT = 2;        // entro ±2% il punteggio è "stabile"
const GRADINI = [8, 10, 12]; // massa: tutte le serie a 8, poi a 10, poi a 12, poi si aumenta il peso

// Forza stimata di una serie (formula di Epley): peso e ripetizioni insieme.
export const estimate1rm = (kg, reps) => kg * (1 + reps / 30);

const somma = (v) => v.reduce((a, b) => a + b, 0);

// Un esercizio registrato due volte nello stesso allenamento (capita nello storico importato) vale come uno, per modalità.
export const mergeEntries = (entries) => {
  const uniti = new Map();
  for (const e of entries) {
    const chiave = JSON.stringify([e.exerciseId, e.mode ?? '']);
    const x = uniti.get(chiave);
    uniti.set(chiave, x ? { ...x, sets: [...x.sets, ...e.sets], nextKg: [...(x.nextKg ?? []), ...(e.nextKg ?? [])] } : e);
  }
  return [...uniti.values()];
};

// Nei progressi un peso vuoto o scritto 0 è corpo libero (vale 1).
const pesoDi = (set) => (set.kg > 0 ? set.kg : BODYWEIGHT_KG);

// Prestazione di un esercizio in un giorno. Contano solo le serie con il peso più alto (le più leggere sono riscaldamento).
// Forza: vale l'ultima serie, tirata al massimo. Massa: la media di tutte.
export const performance = (sets) => {
  const fatte = sets.filter(isSetDone);
  if (fatte.length === 0) return null;
  const kg = Math.max(...fatte.map(pesoDi));
  const lavoro = fatte.filter((s) => pesoDi(s) === kg);
  const reps = lavoro.map((s) => s.reps);
  const kind = Math.max(...reps) <= MAX_REPS_FORZA ? 'forza' : 'massa';
  const stime = reps.map((r) => estimate1rm(kg, r));
  return {
    kg,
    bodyweight: lavoro.every((s) => !(s.kg > 0)),
    reps,
    kind,
    score: kind === 'forza' ? stime.at(-1) : somma(stime) / stime.length,
    volume: Math.round(somma(reps) * kg * 100) / 100,
  };
};

const segno = (n) => (n > 1e-9 ? 'better' : n < -1e-9 ? 'worse' : 'same');

// Giudizio sul solo volume di lavoro (vista "Volume" di Progressi): non entra nei riepiloghi né nei muscoli.
export const judgeVolume = (cur, prev) => {
  if (!(prev.volume > 0) || cur.bodyweight !== prev.bodyweight) return { verdict: 'same', pct: null };
  const pct = ((cur.volume - prev.volume) / prev.volume) * 100;
  return { verdict: pct > BANDA_PCT ? 'better' : pct < -BANDA_PCT ? 'worse' : 'same', pct };
};

// Giudizio di `cur` rispetto a `prev`, nell'ordine fissato dal progetto.
export const judge = (cur, prev) => {
  // Tra corpo libero e pesi una percentuale non vorrebbe dire niente.
  const confrontabili = prev.score > 0 && cur.bodyweight === prev.bodyweight;
  const pct = confrontabili ? ((cur.score - prev.score) / prev.score) * 100 : null;
  if (cur.kg === prev.kg) {
    const serie = cur.reps.length - prev.reps.length;
    if (serie === 0) {
      const delta = somma(cur.reps) - somma(prev.reps);
      return { verdict: segno(delta), reason: 'reps', delta, pct };
    }
    // Numero di serie diverso: migliorato solo con più serie e le migliori non più corte; peggiorato solo al contrario; se no, alla pari.
    const n = Math.min(cur.reps.length, prev.reps.length);
    const migliori = (reps) => somma([...reps].sort((a, b) => b - a).slice(0, n));
    const reps = migliori(cur.reps) - migliori(prev.reps);
    const verdict = serie > 0 && reps >= 0 ? 'better' : serie < 0 && reps <= 0 ? 'worse' : 'same';
    return { verdict, reason: 'sets', delta: serie, pct };
  }
  if (cur.kind === 'massa' && cur.kg > prev.kg && cur.reps.every((r) => r >= GRADINI[0])) {
    return { verdict: 'better', reason: 'weight', delta: null, pct };
  }
  const verdict = pct == null ? segno(cur.score - prev.score) : pct > BANDA_PCT ? 'better' : pct < -BANDA_PCT ? 'worse' : 'same';
  return { verdict, reason: 'score', delta: null, pct };
};

export const nextGoal = (perf) => {
  if (perf.kind !== 'massa') return null;
  const target = GRADINI.find((g) => perf.reps.some((r) => r < g));
  if (target == null) return { ready: true };
  return { target, missing: somma(perf.reps.map((r) => Math.max(0, target - r))), sets: perf.reps.length };
};

// Tra una volta di forza e una di massa: a quante ripetizioni, col peso della massa, equivale la volta di forza.
export const equivalence = (cur, ref) => {
  if (cur.kind === ref.kind) return null;
  const [forza, massa, of] = cur.kind === 'forza' ? [cur, ref, 'cur'] : [ref, cur, 'ref'];
  if (massa.bodyweight || massa.kg <= 0) return null;
  const reps = Math.round(30 * (forza.score / massa.kg - 1));
  return reps >= 1 ? { of, reps, kg: massa.kg } : null;
};

export const sessionVerdict = (results) => {
  if (results.length === 0) return null;
  const saldo = results.filter((r) => r.verdict === 'better').length - results.filter((r) => r.verdict === 'worse').length;
  return saldo > 0 ? 'better' : saldo < 0 ? 'worse' : 'same';
};
