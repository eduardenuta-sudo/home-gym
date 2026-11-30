import { h, icon, todayIso } from '../ui.js';
import { formatDate, reactivateScheda } from '../domain.js';
import { ripristinaVetri } from '../intro.js';

export const renderArchivio = async ({ db, navigate }) => {
  const [schede, sessions] = await Promise.all([db.getAll('schede'), db.getAll('sessions')]);
  const archived = schede.filter((s) => s.status === 'archived')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  // Stessa grafica della pagina "Quale scheda?": cielo con le stelle, frammenti di vetro sparsi, immagine con contorno verde.
  const el = h('div', {}, h('div', { class: 'home-cielo' }));
  ripristinaVetri(el);
  el.append(
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('div', { class: 'hero-inizia' }, h('img', { src: 'img/archivio-gym.png', alt: '', width: 760, height: 739 })),
    h('div', { class: 'inizia-tit' }, h('span', { class: 'gymtxt' }, 'Archivio')));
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
      h('div', { class: 'row2 arch-btns' },
        h('button', { class: 'btn-line', onclick: () => navigate(`#/visualizza/${encodeURIComponent(s.id)}`) }, 'Visualizza'),
        h('button', { class: 'btn-solid', onclick: async () => {
          await db.put('schede', reactivateScheda(s, todayIso()));
          navigate('#/inizia');
        } }, 'Rifai'))));
  }
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  return el;
};
