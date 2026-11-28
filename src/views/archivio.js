import { h, icon, todayIso } from '../ui.js';
import { formatDate, reactivateScheda } from '../domain.js';

export const renderArchivio = async ({ db, navigate }) => {
  const [schede, sessions] = await Promise.all([db.getAll('schede'), db.getAll('sessions')]);
  const archived = schede.filter((s) => s.status === 'archived')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const el = h('div', {},
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('h1', {}, 'Archivio'));
  if (archived.length === 0) el.append(h('p', { class: 'txt mute' }, 'Nessuna scheda archiviata.'));
  for (const s of archived) {
    const last = sessions.filter((x) => x.schedaId === s.id && x.endedAt != null).map((x) => x.date).sort().pop();
    const pauses = s.pauses.filter((p) => p.to).map((p) => `${formatDate(p.from)} → ${formatDate(p.to)}`);
    el.append(h('div', { class: 'arch-card' },
      h('div', { class: 't' }, s.name),
      h('div', { class: 's' },
        `Creata il ${formatDate(s.createdAt)}`, h('br'),
        last ? `Ultimo allenamento: ${formatDate(last)}` : 'Mai allenata',
        pauses.length ? h('br') : null,
        pauses.length ? `Pause: ${pauses.join(', ')}` : null),
      h('button', { class: 'btn-solid', style: 'width:100%', onclick: async () => {
        await db.put('schede', reactivateScheda(s, todayIso()));
        navigate('#/inizia');
      } }, 'Rifai')));
  }
  return el;
};
