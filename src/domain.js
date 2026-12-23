// Logica pura dell'app: niente DOM, niente database.
import { BODYWEIGHT_KG, effectiveKg, isSetDone, performance, judge, sessionVerdict, mergeEntries } from './forza.js';
export { BODYWEIGHT_KG, effectiveKg, isSetDone };

export const parseKg = (text) => {
  if (text == null) return null;
  const t = String(text).trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const fmtNum = (n) => String(n).replace('.', ',');

export const formatSet = (reps, kg) => `${reps}x${fmtNum(kg ?? BODYWEIGHT_KG)}`;

export const formatDate = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

export const isEntryDone = (entry) => entry.sets.some(isSetDone);

export const tonnage = (sets) =>
  Math.round(sets.reduce((sum, s) => (isSetDone(s) ? sum + s.reps * effectiveKg(s) : sum), 0) * 100) / 100;

export const formatKg = (n) => String(n).replace('.', ',');

// Scheda e, se è stata salvata come nuova partendo da un'altra (parentId), le schede da cui discende: ne condivide lo storico.
export const historyIds = (scheda, schede) => {
  const ids = [scheda.id];
  let cur = scheda;
  while (cur?.parentId && !ids.includes(cur.parentId)) { ids.push(cur.parentId); cur = schede.find((x) => x.id === cur.parentId); }
  return ids;
};

// `schedaId` può essere un id o un elenco di id (scheda + schede da cui discende, vedi historyIds).
const closedSessions = (sessions, schedaId) =>
  sessions
    .filter((s) => [].concat(schedaId).includes(s.schedaId) && s.endedAt != null)
    .sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));

export const lastSession = (sessions, schedaId) => closedSessions(sessions, schedaId)[0] ?? null;
// Ultimo allenamento chiuso dall'utente (non dalla chiusura automatica per inattività).
export const lastCompleteSession = (sessions, schedaId) => closedSessions(sessions, schedaId).find((s) => !s.autoClosed) ?? null;

// `mode` (facoltativo): solo gli allenamenti fatti con quella modalità ('' = senza modalità).
export const lastDone = (sessions, schedaId, exerciseId, mode) => {
  for (const session of closedSessions(sessions, schedaId)) {
    const entry = session.entries.find((e) => e.exerciseId === exerciseId && isEntryDone(e) && (mode === undefined || (e.mode ?? '') === mode));
    if (entry) return { session, entry };
  }
  return null;
};

// Esercizio mai fatto in questa scheda (né in quelle da cui discende): l'ultima volta fatta in qualsiasi altra scheda.
export const lastDoneAnywhere = (sessions, exerciseId, mode) => {
  const tutte = [...new Set(sessions.map((s) => s.schedaId))];
  return lastDone(sessions, tutte, exerciseId, mode);
};

export const lastBoxState = (sessions, schedaId, exerciseId) => {
  const ld = lastDone(sessions, schedaId, exerciseId) ?? lastDoneAnywhere(sessions, exerciseId);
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

// Valori proposti (in grigio) per la serie i di un esercizio: quelli che l'utente ha previsto con le freccette (reps e kg) nell'ultima
// volta in cui l'ha fatto; dove non ha previsto niente, quelli dell'ultima volta.
export const proposedSet = (lastEntry, i) => {
  const s = lastEntry.sets[i];
  const done = s != null && isSetDone(s);
  return { pReps: lastEntry.nextReps?.[i] ?? (done ? s.reps : null), pKg: lastEntry.nextKg?.[i] ?? (done ? s.kg : null) };
};

// Tempo di allenamento in ms: conta da "Inizia allenamento", non avanza mentre l'allenamento è in pausa (pausedAt) e
// toglie le pause già fatte (pausedTotal). Bozze vecchie senza trainingStartedAt: contano dall'avvio.
export const trainingElapsedMs = (s, now) => {
  const start = s.trainingStartedAt === undefined ? s.startedAt : s.trainingStartedAt;
  if (start == null) return 0;
  return Math.max(0, (s.pausedAt ?? now) - start - (s.pausedTotal ?? 0));
};

// Allenamento lasciato aperto (app chiusa o telefono bloccato): se è passata mezz'ora dall'ultimo valore inserito,
// con almeno una serie fatta va chiuso da solo all'ora dell'ultimo inserimento ({ kind: 'close', end });
// senza nessuna serie fatta è abbandonato e va scartato ({ kind: 'discard' }). Altrimenti null.
// Non tocca gli allenamenti messi in pausa di proposito ("Continua più tardi" / "Metti in pausa").
export const STALE_MS = 30 * 60 * 1000;
export const staleAction = (s, now, limitMs = STALE_MS) => {
  if (s.endedAt != null || s.pausedAt != null) return null;
  const last = s.lastInputAt ?? s.updatedAt ?? s.startedAt; // bozze vecchie senza lastInputAt: ultimo salvataggio
  if (now - last < limitMs) return null;
  return s.entries.some(isEntryDone) ? { kind: 'close', end: last } : { kind: 'discard' };
};
// Stessa regola di "Termina": durata = tempo effettivo di allenamento fino a `end`, senza le pause.
export const closeAt = (s, end) => ({ ...s, endedAt: end, startedAt: end - trainingElapsedMs(s, end), pausedAt: null, autoClosed: true });
// Si riprende un allenamento in pausa: il tempo riparte da dov'era e la mezz'ora di inattività si conta da adesso, non da prima della pausa.
export const riprendiPausa = (s, now) => ({ ...s, pausedTotal: (s.pausedTotal ?? 0) + (now - s.pausedAt), pausedAt: null, lastInputAt: now });
export const closedAloneText = (s) => {
  const min = Math.round((s.endedAt - s.startedAt) / 60000);
  return `chiuso da solo dopo ${min === 1 ? '1 minuto' : `${min} minuti`}`;
};

// Esercizio di un allenamento nuovo: serie vuote con i valori proposti dall'ultima volta (in questa scheda o, se non c'è, in un'altra).
// `scelta`: modalità scelta apposta adesso (sostituzione dalla libreria): vale su quella dell'ultima volta.
export const newEntry = (item, sessions, historyOf, scelta) => {
  const qui = lastDone(sessions, historyOf, item.exerciseId, scelta);
  const modalita = scelta ?? item.mode;
  let ld = qui ?? lastDoneAnywhere(sessions, item.exerciseId);
  // Esercizio aggiunto dalla libreria con una modalità scelta (item.mode): la prima volta in questa scheda si guardano gli allenamenti fatti
  // con quella modalità (prima in questa scheda, poi in tutte); se lo storico non ha mai usato modalità, valgono quelli senza modalità.
  // Altrimenti niente valori proposti: i pesi di un'altra modalità non c'entrano.
  if (!qui && modalita) {
    const conModalita = sessions.some((x) => x.entries.some((e) => e.exerciseId === item.exerciseId && isEntryDone(e) && (e.mode ?? '') !== ''));
    ld = lastDone(sessions, historyOf, item.exerciseId, modalita) ?? lastDoneAnywhere(sessions, item.exerciseId, modalita)
      ?? (conModalita ? null : lastDoneAnywhere(sessions, item.exerciseId, ''));
  }
  const sets = Array.from({ length: item.setCount }, (_, i) => ({ reps: null, kg: null, ...(ld ? proposedSet(ld.entry, i) : {}) }));
  return { exerciseId: item.exerciseId, sets, note: '', restSec: item.restSec, mode: scelta ?? qui?.entry.mode ?? item.mode ?? ld?.entry.mode ?? '', // modalità: parte da quella dell'ultima volta
    ...(item.conSuccessivo ? { conSuccessivo: true } : {}) };   // superserie con l'esercizio dopo
};

// Cambio di modalità a metà allenamento: le serie ancora da fare prendono i valori dell'ultima volta in quella modalità (in questa scheda o,
// se non c'è, in un'altra); mai fatta: restano vuote. Serie fatte e kg già scritti a mano non si toccano.
export const cambiaModalita = (entry, mode, sessions, historyOf) => {
  if ((entry.mode ?? '') === mode) return entry;
  const ld = lastDone(sessions, historyOf, entry.exerciseId, mode) ?? lastDoneAnywhere(sessions, entry.exerciseId, mode);
  const sets = entry.sets.map((s, i) => (isSetDone(s) ? s : { ...s, ...(ld ? proposedSet(ld.entry, i) : { pReps: null, pKg: null }) }));
  return { ...entry, mode, sets };
};

// Sostituisce un esercizio della scheda con un altro, nella stessa posizione e con le stesse serie. Il vecchio resta tra i nascosti
// (consultabile in "Esercizi tolti") se ha storico; il suo storico non si tocca mai.
export const replaceExercise = (scheda, oldId, newId, keepOld, mode) => {
  const old = scheda.items.find((i) => i.exerciseId === oldId);
  const items = scheda.items.filter((i) => i.exerciseId !== newId || i.exerciseId === oldId)   // un eventuale nuovo già nascosto riprende il posto
    .map((i) => (i === old ? { ...old, exerciseId: newId, hidden: false, mode } : i));   // la modalità del vecchio non vale per il nuovo
  const { conSuccessivo, ...tolto } = old;   // la copia nascosta non resta in superserie
  return { ...scheda, items: keepOld ? [...items, { ...tolto, hidden: true }] : items };
};

export const newSession = (scheda, sessions, today, now, historyOf = scheda.id) => {
  const items = scheda.items.filter((i) => !i.hidden).sort((a, b) => a.order - b.order);
  const entries = items.map((item) => newEntry(item, sessions, historyOf));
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

// Quando la scheda è stata archiviata: l'inizio della pausa ancora aperta; per schede senza, l'ultimo allenamento, poi la creazione.
export const archivedOn = (scheda) =>
  scheda.pauses.find((p) => p.to == null)?.from ?? scheda.lastTrainedAt ?? scheda.createdAt;

// Durata media (in secondi) degli allenamenti chiusi di una scheda; contano solo quelli con una durata registrata.
export const avgDurationSec = (sessions, schedaId) => {
  const durate = sessions.filter((x) => [].concat(schedaId).includes(x.schedaId) && x.endedAt != null && x.endedAt > x.startedAt).map((x) => (x.endedAt - x.startedAt) / 1000);
  return durate.length ? durate.reduce((a, b) => a + b, 0) / durate.length : null;
};
export const durationText = (sec) => {
  const min = Math.round(sec / 60);
  const h = Math.floor(min / 60), m = min % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
};

// Da dove vengono i valori precompilati di un esercizio: `ld` = lastDone(...). own: dall'ultimo allenamento di questa stessa scheda;
// altrimenti da una scheda da cui discende. previsioni: l'utente aveva previsto reps o kg con le freccette.
export const proposedFrom = (ld, schedaId) => (ld ? {
  own: ld.session.schedaId === schedaId,
  schedaId: ld.session.schedaId,
  previsioni: [...(ld.entry.nextReps ?? []), ...(ld.entry.nextKg ?? [])].some((v) => v != null),
} : null);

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

// Riepilogo di fine allenamento e giudizio rispetto agli allenamenti passati della stessa scheda (`history` = sessioni chiuse).
// Ogni esercizio fatto oggi si confronta con l'ULTIMA VOLTA in cui è stato fatto davvero (anche se in un allenamento chiuso da solo
// con pochi esercizi); quelli mai fatti prima restano fuori dal confronto. Il tempo si confronta con l'ultimo allenamento completo.
export const summarize = (session, history = [], historyOf = session.schedaId) => {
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
  const past = (history ?? []).filter((x) => x.id !== session.id);
  if (closedSessions(past, historyOf).length === 0) return result;

  // Volte passate in cui l'esercizio è stato fatto davvero nella stessa modalità, dalla più recente: [0] = ultima volta, [1] = quella prima.
  const hitsOf = ({ exerciseId, mode }) => closedSessions(past, historyOf)
    .map((x) => ({ date: x.date, entry: x.entries.find((e) => e.exerciseId === exerciseId && (e.mode ?? '') === (mode ?? '') && isEntryDone(e)) }))
    .filter((x) => x.entry);
  const pairsAt = (k) => doneEntries.map((e) => ({ cur: e, hit: hitsOf(e)[k] })).filter((p) => p.hit);
  const pairs = pairsAt(0).map((p) => ({ cur: p.cur, prev: p.hit.entry }));
  const curT = tonnageOf(pairs.map((p) => p.cur));
  const prevT = tonnageOf(pairs.map((p) => p.prev));
  const pct = prevT > 0 ? ((curT - prevT) / prevT) * 100 : null;
  // Giudizio: stesso calcolo di Progressi, ogni esercizio contro l'ultima volta fatta nella stessa modalità.
  const judged = mergeEntries(doneEntries).flatMap((cur) => {
    for (const x of closedSessions(past, historyOf)) {
      const hit = mergeEntries(x.entries).find((e) => e.exerciseId === cur.exerciseId && (e.mode ?? '') === (cur.mode ?? '') && isEntryDone(e));
      if (hit) return [judge(performance(cur.sets), performance(hit.sets))];
    }
    return [];
  });
  const full = lastCompleteSession(past, historyOf);
  result.compare = {
    verdict: sessionVerdict(judged),
    commonExercises: judged.length,
    tonnagePct: pct,
    tonnageDelta: Math.round((curT - prevT) * 100) / 100,
    setsDelta: setsOf(pairs.map((p) => p.cur)) - setsOf(pairs.map((p) => p.prev)),
    durationDelta: full && durationOf(full) > 0 ? result.durationSec - durationOf(full) : null, // storico importato: durata ignota
    improved: judged.filter((r) => r.verdict === 'better').length,
    worsened: judged.filter((r) => r.verdict === 'worse').length,
  };
  // Confronti per la schermata di riepilogo: con l'ultima volta e con quella prima, ognuno sui soli esercizi che hanno quella volta.
  const round2 = (n) => Math.round(n * 100) / 100;
  const baselineAt = (k) => {
    const ps = pairsAt(k);
    if (ps.length === 0) return null;
    const cur = ps.map((p) => p.cur);
    const prev = ps.map((p) => p.hit.entry);
    return {
      date: ps.map((p) => p.hit.date).sort().at(-1),   // se le volte sono di giorni diversi: la più recente
      exercises: ps.length,
      tonnagePrev: round2(tonnageOf(prev)),
      tonnageDelta: round2(tonnageOf(cur) - tonnageOf(prev)),
      setsPrev: setsOf(prev),
      setsDelta: setsOf(cur) - setsOf(prev),
      extraSets: ps.filter((p) => setsOf([p.cur]) > setsOf([p.hit.entry])).map((p) => ({ exerciseId: p.cur.exerciseId, extra: setsOf([p.cur]) - setsOf([p.hit.entry]) })),
    };
  };
  result.compare.baselines = [0, 1].map(baselineAt).filter(Boolean);
  // Il tempo si confronta con gli ultimi due allenamenti completi (non chiusi da soli, con durata nota).
  result.compare.durations = closedSessions(past, historyOf).filter((x) => !x.autoClosed && durationOf(x) > 0).slice(0, 2)
    .map((x) => ({ date: x.date, sec: durationOf(x), deltaSec: result.durationSec - durationOf(x) }));
  return result;
};
