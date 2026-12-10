// Quali volte di un esercizio mettere a confronto: scheda di adesso e scheda scorsa. Logica pura.
import { historyIds } from './domain.js';
import { performance, judge, equivalence, nextGoal, mergeEntries, isSetDone, judgeVolume } from './forza.js';

// Tutte le volte in cui l'esercizio ha almeno una serie fatta (allenamento in corso compreso), dalla più vecchia.
export const exerciseHits = (sessions, exerciseId) =>
  sessions
    .flatMap((session) => mergeEntries(session.entries.filter((e) => e.exerciseId === exerciseId))
      .map((entry) => ({ session, entry, mode: entry.mode ?? '', perf: performance(entry.sets) }))
      .filter((hit) => hit.perf))
    .sort((a, b) => (a.session.date === b.session.date ? a.session.startedAt - b.session.startedAt : a.session.date < b.session.date ? -1 : 1));

// Numero del ciclo di una scheda a una certa data: ogni "Rifai" (pausa chiusa) ne apre uno nuovo.
export const cycleIndex = (scheda, isoDate) => (scheda?.pauses ?? []).filter((p) => p.to != null && p.to <= isoDate).length;

export const comparison = ({ exerciseId, mode, schedaId, sessions, schede }) => {
  const hits = exerciseHits(sessions, exerciseId);
  const modes = [...new Set(hits.map((h) => h.mode))];
  const usedMode = mode ?? hits.at(-1)?.mode ?? '';
  const all = hits.filter((h) => h.mode === usedMode);
  const byId = new Map(schede.map((s) => [s.id, s]));
  const active = (id) => byId.get(id)?.status === 'active';

  const choices = [...new Set(all.map((h) => h.session.schedaId).filter(active))];
  if (schedaId && !choices.includes(schedaId)) choices.push(schedaId);
  if (choices.length === 0 && all.length > 0) choices.push(all.at(-1).session.schedaId);
  const chosen = schedaId ?? all.findLast((h) => choices.includes(h.session.schedaId))?.session.schedaId ?? null;

  const ofScheda = (id) => all.filter((h) => h.session.schedaId === id);
  const cycleOf = (h) => cycleIndex(byId.get(h.session.schedaId), h.session.date);
  const lastCycle = (list) => {
    if (list.length === 0) return null;
    const n = Math.max(...list.map(cycleOf));
    return list.filter((h) => cycleOf(h) === n);
  };

  const scheda = byId.get(chosen);
  const nowCycle = cycleIndex(scheda, '9999-12-31');
  const current = ofScheda(chosen).filter((h) => cycleOf(h) === nowCycle);

  // La scorsa, nell'ordine: ciclo precedente della stessa scheda; scheda da cui è stata copiata; ultima scheda non più attiva.
  const findPrevious = () => {
    const same = lastCycle(ofScheda(chosen).filter((h) => cycleOf(h) < nowCycle));
    if (same) return same;
    if (scheda) {
      for (const id of historyIds(scheda, schede).slice(1)) {
        const parent = lastCycle(ofScheda(id));
        if (parent) return parent;
      }
    }
    const before = current[0]?.session.date;
    const old = all.filter((h) => h.session.schedaId !== chosen && !active(h.session.schedaId) && (!before || h.session.date < before));
    const last = old.at(-1);
    return last ? old.filter((h) => h.session.schedaId === last.session.schedaId && cycleOf(h) === cycleOf(last)) : null;
  };
  const previous = all.length > 0 ? findPrevious() : null;

  // Stessa volta contro stessa volta della scorsa (o la sua ultima); senza scorsa, la volta precedente.
  const n = current.length;
  const last = current.at(-1);
  const ref = n === 0 ? null : previous ? previous[Math.min(n, previous.length) - 1] : current[n - 2] ?? null;
  // Allenamento aperto ed esercizio non ancora completo: il punto si vede, ma non si giudica (finora ci sono solo alcune serie).
  const inCorso = !!last && last.session.endedAt == null && !last.entry.sets.every(isSetDone);
  const giudicare = ref && !inCorso;
  const goalFrom = (inCorso ? current[n - 2] : last) ?? previous?.at(-1);

  return {
    mode: usedMode,
    modes,
    schedaId: chosen,
    choices,
    current,
    previous,
    previousSchedaId: previous?.[0].session.schedaId ?? null,
    ref,
    inCorso,
    result: giudicare ? judge(last.perf, ref.perf) : null,
    volumeResult: giudicare ? judgeVolume(last.perf, ref.perf) : null,
    record: previous ? Math.max(...previous.map((h) => h.perf.score)) : null,
    recordHit: previous ? previous.reduce((a, b) => (b.perf.score > a.perf.score ? b : a)) : null,
    equivalence: giudicare ? equivalence(last.perf, ref.perf) : null,
    goal: goalFrom ? nextGoal(goalFrom.perf) : null,
    goalFrom: goalFrom ?? null,
    all,
  };
};
