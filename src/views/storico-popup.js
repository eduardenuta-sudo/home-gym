import { h, modal } from '../ui.js';
import { formatDate, formatKg, formatSet, isEntryDone, isSetDone, tonnage } from '../domain.js';

// Tutti gli allenamenti fatti di un esercizio, in quella scheda, dal più recente.
export const openHistory = ({ schedaId, exercise, sessions }) => {
  const items = sessions
    .filter((s) => [].concat(schedaId).includes(s.schedaId) && s.endedAt != null)
    .sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1))
    .map((s) => ({ s, e: s.entries.find((x) => x.exerciseId === exercise.id && isEntryDone(x)) }))
    .filter((x) => x.e);

  const body = h('div', {},
    h('div', { class: 'cap' }, 'Storico'),
    h('h3', {}, exercise.name.toUpperCase()));
  if (items.length === 0) body.append(h('p', { class: 'txt mute' }, 'Nessun allenamento precedente.'));
  for (const { s, e } of items) {
    body.append(h('div', { class: 'hist-item' },
      h('div', { class: 'tt' }, `L'allenamento del ${formatDate(s.date)}${e.mode ? ` · ${e.mode}` : ''} · ${formatKg(tonnage(e.sets))} kg`),
      h('div', { class: 'chips' }, e.sets.filter(isSetDone).map((x) =>
        h('span', { class: 'chip' }, h('small', {}, 'reps'), formatSet(x.reps, x.kg), h('small', {}, 'kg')))),
      e.note ? h('div', { class: 'nt' }, `“${e.note}”`) : null));
  }
  const m = modal(body);
  body.append(h('div', { class: 'row2' }, h('button', { class: 'btn-solid', onclick: () => m.close() }, 'Chiudi')));
  return m;
};
