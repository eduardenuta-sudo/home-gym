import { h, icon, todayIso } from '../ui.js';
import { formatDate, formatKg, lastSession, newSession, reactivateScheda, historyIds } from '../domain.js';
import { ripristinaVetri } from '../intro.js';

// Una scheda dell'archivio vista come la ritroveresti se la rifacessi: tutti gli esercizi scelti, con le serie e, se è già stata
// allenata, i valori dell'ultimo allenamento già compilati (in grigio, come all'inizio di un allenamento). Solo da guardare.
export const renderVisualizza = async ({ db, params, navigate }) => {
  const scheda = await db.get('schede', params.id);
  if (!scheda) return h('p', { class: 'txt' }, 'Scheda non trovata.');
  const [exList, sessions, schede] = await Promise.all([db.getAll('exercises'), db.getAll('sessions'), db.getAll('schede')]);
  const hist = historyIds(scheda, schede);
  const exById = new Map(exList.map((e) => [e.id, e]));
  const last = lastSession(sessions, hist);
  const entries = newSession(scheda, sessions, todayIso(), Date.now(), hist).entries;   // la scheda com'è all'inizio di un nuovo allenamento

  const root = h('div', {});
  const outer = h('div', {}, h('div', { class: 'home-cielo' }));   // stessa grafica dell'allenamento: cielo, vetri, bordi verdi
  ripristinaVetri(outer);
  outer.append(root);
  document.body.classList.add('verde');
  const destroy = () => document.body.classList.remove('verde');
  let activeIdx = -1;

  const txt = (v) => (v == null ? '' : formatKg(v));
  const closedRow = (entry, idx) => {
    const ex = exById.get(entry.exerciseId);
    return h('button', { class: 'done-row', onclick: () => { activeIdx = idx; render(); } },
      h('span', {}, `${idx + 1} · ${ex?.name ?? '?'}`, entry.mode ? h('small', { class: 'rmodo' }, ` · ${entry.mode}`) : null),
      h('span', { class: 'todo' }, `${entry.sets.length} serie`));
  };

  const openCard = (entry, idx) => {
    const ex = exById.get(entry.exerciseId) ?? { name: '?', muscleTarget: '' };
    const field = (label, v, i) => h('div', { class: 'f' },
      h('input', { type: 'text', readonly: true, tabindex: '-1', inputmode: 'none', placeholder: label, class: v != null ? 'proposed' : '', 'aria-label': `${label} serie ${i + 1}`, value: txt(v) }),
      h('small', {}, label));
    return h('div', { class: 'card' },
      h('div', { class: 'hd', role: 'button', tabindex: '0', 'aria-expanded': 'true', 'aria-label': 'Chiudi l\'esercizio', onclick: () => { activeIdx = -1; render(); } },
        h('span', {}, `${idx + 1} · ${ex.name}`), h('small', {}, (ex.muscleTarget || '').split('(')[0].trim().toUpperCase())),
      h('div', { class: 'bd' },
        entry.mode ? h('p', { class: 'txt' }, 'Modalità: ', h('b', { class: 'lmodo' }, entry.mode)) : null,
        entry.sets.map((s, i) => h('div', { class: 'set' },
          h('button', { class: 'tick', tabindex: '-1', disabled: true, 'aria-label': `Serie ${i + 1}` }),
          field('reps', s.pReps, i), field('kg', s.pKg, i)))));
  };

  const render = () => {
    root.replaceChildren(
      h('div', { class: 'topbar' },
        h('button', { class: 'back', onclick: () => navigate('#/archivio') }, icon('chevronLeft'), 'Archivio'),
        h('button', { class: 'back', onclick: () => navigate('#/') }, 'Home')),   // Home sempre raggiungibile in un tocco
      h('div', { class: 'cap tit-scheda' }, scheda.name),
      h('p', { class: 'txt mute' }, last
        ? `Valori dell'ultimo allenamento (${formatDate(last.date)}). Solo da guardare.`
        : 'Mai allenata: la ritroveresti vuota. Solo da guardare.'),
      ...entries.map((entry, idx) => (idx === activeIdx ? openCard(entry, idx) : closedRow(entry, idx))),
      h('div', { class: 'row2 arch-btns' },
        h('button', { class: 'btn-line', onclick: () => navigate(`#/copia/${encodeURIComponent(scheda.id)}`) }, 'Modifica'),
        h('button', { class: 'btn-solid', onclick: async () => {
          await db.put('schede', reactivateScheda(scheda, todayIso()));
          navigate('#/inizia');
        } }, 'Rifai')));
  };
  render();
  return { el: outer, destroy };
};
