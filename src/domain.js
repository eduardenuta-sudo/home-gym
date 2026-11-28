// Logica pura dell'app: niente DOM, niente database.

export const parseKg = (text) => {
  if (text == null) return null;
  const t = String(text).trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const fmtNum = (n) => String(n).replace('.', ',');

// Corpo libero: senza kg il peso è 1, così c'è comunque un valore (reps x 1) per la progressione.
export const BODYWEIGHT_KG = 1;
export const effectiveKg = (set) => set.kg ?? BODYWEIGHT_KG;

export const formatSet = (reps, kg) => `${reps}x${fmtNum(kg ?? BODYWEIGHT_KG)}`;

export const formatDate = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

export const isSetDone = (set) => set != null && set.reps != null && Number.isFinite(set.reps);
export const isEntryDone = (entry) => entry.sets.some(isSetDone);

export const tonnage = (sets) =>
  Math.round(sets.reduce((sum, s) => (isSetDone(s) ? sum + s.reps * effectiveKg(s) : sum), 0) * 100) / 100;

// Pesi da copiare da un allenamento precedente: solo i kg, mai le reps.
export const kgToCopy = (sets) => sets.map((s) => (isSetDone(s) ? effectiveKg(s) : null));

export const formatKg = (n) => String(n).replace('.', ',');

const closedSessions = (sessions, schedaId) =>
  sessions
    .filter((s) => s.schedaId === schedaId && s.endedAt != null)
    .sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));

export const lastSession = (sessions, schedaId) => closedSessions(sessions, schedaId)[0] ?? null;

export const lastDone = (sessions, schedaId, exerciseId) => {
  for (const session of closedSessions(sessions, schedaId)) {
    const entry = session.entries.find((e) => e.exerciseId === exerciseId && isEntryDone(e));
    if (entry) return { session, entry };
  }
  return null;
};

export const lastBoxState = (sessions, schedaId, exerciseId) => {
  const ld = lastDone(sessions, schedaId, exerciseId);
  if (!ld) return { kind: 'none' };
  const last = lastSession(sessions, schedaId);
  const skippedInLast =
    last && last.id !== ld.session.id &&
    last.entries.some((e) => e.exerciseId === exerciseId && !isEntryDone(e));
  if (skippedInLast) {
    return { kind: 'skipped', skippedDate: last.date, date: ld.session.date, sets: ld.entry.sets };
  }
  return { kind: 'done', date: ld.session.date, sets: ld.entry.sets };
};

// Pesi proposti per l'allenamento dopo: se l'utente ha previsto almeno un peso,
// le serie con peso previsto prendono quello, le altre copiano i kg usati.
export const proposedKg = (lastEntry) => {
  const next = lastEntry.nextKg ?? [];
  const hasPlan = next.some((v) => v != null);
  return lastEntry.sets.map((s, i) => (hasPlan ? (next[i] ?? s.kg ?? null) : null));
};

// Tempo di allenamento in ms: conta da "Inizia allenamento", non avanza mentre l'allenamento è in pausa (pausedAt) e
// toglie le pause già fatte (pausedTotal). Bozze vecchie senza trainingStartedAt: contano dall'avvio.
export const trainingElapsedMs = (s, now) => {
  const start = s.trainingStartedAt === undefined ? s.startedAt : s.trainingStartedAt;
  if (start == null) return 0;
  return Math.max(0, (s.pausedAt ?? now) - start - (s.pausedTotal ?? 0));
};

export const newSession = (scheda, sessions, today, now) => {
  const items = scheda.items.filter((i) => !i.hidden).sort((a, b) => a.order - b.order);
  const entries = items.map((item) => {
    const ld = lastDone(sessions, scheda.id, item.exerciseId);
    const kgs = ld ? proposedKg(ld.entry) : [];
    const sets = Array.from({ length: item.setCount }, (_, i) =>
      kgs[i] != null ? { reps: null, kg: kgs[i], kgProposed: true } : { reps: null, kg: null });
    return { exerciseId: item.exerciseId, sets, note: '', restSec: item.restSec, mode: ld?.entry.mode ?? '' }; // modalità: parte da quella dell'ultima volta
  });
  // trainingStartedAt: null finché non si preme "Inizia allenamento" (il cronometro non parte); le bozze vecchie (undefined) contano come già iniziate.
  return { id: `s_${now}`, schedaId: scheda.id, date: today, startedAt: now, trainingStartedAt: null, endedAt: null, entries };
};

const withItem = (scheda, exerciseId, fn) => ({
  ...scheda,
  items: scheda.items.map((i) => (i.exerciseId === exerciseId ? fn(i) : i)),
});

export const addSet = (scheda, exerciseId) =>
  withItem(scheda, exerciseId, (i) => ({ ...i, setCount: i.setCount + 1 }));

export const removeLastSet = (scheda, exerciseId) =>
  withItem(scheda, exerciseId, (i) => ({ ...i, setCount: Math.max(1, i.setCount - 1) }));

export const archiveScheda = (scheda, today) => ({
  ...scheda,
  status: 'archived',
  pauses: [...scheda.pauses, { from: today, to: null }],
});

export const reactivateScheda = (scheda, today) => ({
  ...scheda,
  status: 'active',
  pauses: scheda.pauses.map((p) => (p.to == null ? { ...p, to: today } : p)),
});

export const formatDuration = (sec) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

const SAME_BAND_PCT = 2; // entro ±2% il tonnellaggio è "stabile"

// Riepilogo di fine allenamento e giudizio rispetto all'allenamento precedente della stessa scheda.
// Il confronto usa solo gli esercizi fatti in entrambi, così saltarne uno non falsa il giudizio.
export const summarize = (session, previous) => {
  const doneEntries = session.entries.filter(isEntryDone);
  const tonnageOf = (entries) => entries.reduce((t, e) => t + tonnage(e.sets), 0);
  const setsOf = (entries) => entries.reduce((n, e) => n + e.sets.filter(isSetDone).length, 0);
  const durationOf = (s) => Math.max(0, Math.floor(((s.endedAt ?? s.startedAt) - s.startedAt) / 1000));
  const result = {
    durationSec: durationOf(session),
    tonnage: Math.round(tonnageOf(doneEntries) * 100) / 100,
    sets: setsOf(doneEntries),
    exercises: doneEntries.length,
    compare: null,
  };
  if (!previous) return result;

  const prevDone = previous.entries.filter(isEntryDone);
  const common = doneEntries.filter((e) => prevDone.some((p) => p.exerciseId === e.exerciseId));
  const prevCommon = common.map((e) => prevDone.find((p) => p.exerciseId === e.exerciseId));
  const curT = tonnageOf(common);
  const prevT = tonnageOf(prevCommon);
  const pct = prevT > 0 ? ((curT - prevT) / prevT) * 100 : null;
  let verdict = null;
  if (common.length > 0 && pct != null) verdict = pct > SAME_BAND_PCT ? 'better' : pct < -SAME_BAND_PCT ? 'worse' : 'same';
  result.compare = {
    verdict,
    commonExercises: common.length,
    tonnagePct: pct,
    tonnageDelta: Math.round((result.tonnage - tonnageOf(prevDone)) * 100) / 100,
    setsDelta: result.sets - setsOf(prevDone),
    durationDelta: durationOf(previous) > 0 ? result.durationSec - durationOf(previous) : null, // storico importato: durata ignota
    improved: common.filter((e, i) => tonnage(e.sets) > tonnage(prevCommon[i].sets)).length,
    worsened: common.filter((e, i) => tonnage(e.sets) < tonnage(prevCommon[i].sets)).length,
  };
  return result;
};
