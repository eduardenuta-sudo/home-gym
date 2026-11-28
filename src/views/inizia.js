import { h, icon } from '../ui.js';
import { formatDate, lastSession } from '../domain.js';

export const renderInizia = async ({ db, navigate }) => {
  const [schede, sessions] = await Promise.all([db.getAll('schede'), db.getAll('sessions')]);
  const active = schede.filter((s) => s.status === 'active').sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));
  const el = h('div', {},
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('h1', {}, 'Quale scheda?'));
  if (active.length === 0) {
    el.append(h('p', { class: 'txt mute' }, 'Non hai schede attive. Creane una dalla home, oppure riattivala dall\'archivio.'));
  }
  for (const s of active) {
    const last = lastSession(sessions, s.id);
    el.append(h('button', { class: 'scheda-btn', onclick: () => navigate(`#/allenamento/${encodeURIComponent(s.id)}`) },
      h('span', { class: 't' }, s.name),
      h('span', { class: 's' }, last ? `Ultimo allenamento: ${formatDate(last.date)}` : 'Mai allenata')));
  }
  return el;
};
