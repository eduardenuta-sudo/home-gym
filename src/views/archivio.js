import { h, icon } from '../ui.js';
import { formatDate, archivedOn, isEntryDone, avgDurationSec, durationText } from '../domain.js';
import { muscoliAllenati } from '../muscoli.js';
import { playIntro, ripristinaVetri } from '../intro.js';

const PETTO = [.5, .528];     // il petto dell'atleta nella figura (img/archivio-gym.png)
const VICINO = 26;            // ingrandimento di partenza della sagoma: lo schermo è tutto nero
let introFatta = false;       // come nelle altre pagine: l'apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const renderArchivio = async ({ db, navigate }) => {
  const [schede, sessions, exercises] = await Promise.all([db.getAll('schede'), db.getAll('sessions'), db.getAll('exercises')]);
  // In alto l'ultima archiviata; a parità di giorno, la creata più di recente.
  const archived = schede.filter((s) => s.status === 'archived')
    .sort((a, b) => archivedOn(b).localeCompare(archivedOn(a)) || b.createdAt.localeCompare(a.createdAt));
  const exById = new Map(exercises.map((e) => [e.id, e]));
  // Muscoli allenati: gli esercizi della scheda e quelli fatti davvero negli allenamenti di quella scheda.
  const muscoliDi = (s) => {
    const ids = new Set(s.items.map((i) => i.exerciseId));
    for (const x of sessions) if (x.schedaId === s.id) for (const e of x.entries) if (isEntryDone(e)) ids.add(e.exerciseId);
    return muscoliAllenati([...ids].map((id) => exById.get(id)).filter(Boolean));
  };
  // Stessa grafica della pagina "Quale scheda?": cielo con le stelle, frammenti di vetro sparsi, immagine con contorno verde.
  const el = h('div', { class: introFatta || riduciMoto() ? '' : 'intro' }, h('div', { class: 'home-cielo' }));
  introFatta = true;
  el.append(
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('div', { class: 'hero-inizia' },
      h('img', { class: 'fig', src: 'img/archivio-gym.png', alt: '', width: 760, height: 739 }),
      h('img', { class: 'sag', src: 'img/archivio-gym-sagoma.png', alt: '', width: 760, height: 739 })),   // solo il disegno nero: serve all'apertura
    h('div', { class: 'inizia-tit' }, h('span', { class: 'gymtxt' }, 'Archivio')));
  if (archived.length === 0) el.append(h('p', { class: 'txt mute' }, 'Nessuna scheda archiviata.'));
  for (const s of archived) {
    const last = sessions.filter((x) => x.schedaId === s.id && x.endedAt != null).map((x) => x.date).sort().pop();
    const durata = avgDurationSec(sessions, s.id);
    const muscoli = muscoliDi(s);
    // Un solo pulsante 3D per scheda, come in "Scegli scheda": si abbassa e solo dopo si apre la scheda (da guardare, rinominare, modificare o rifare).
    const b = h('button', { class: 'btn3d scheda3d' },
      h('span', { class: 'gymtxt' }, s.name),
      h('span', { class: 's' },
        muscoli.length ? muscoli.join(' · ') : null, muscoli.length ? h('br') : null,
        durata ? `Durata media: ${durationText(durata)}` : null, durata ? h('br') : null,
        last ? `Ultimo allenamento: ${formatDate(last)}` : 'Mai allenata'));
    b.addEventListener('click', () => { b.classList.add('premuto'); setTimeout(() => navigate(`#/visualizza/${encodeURIComponent(s.id)}`), 260); });
    el.append(b);
  }
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (el.classList.contains('intro')) playIntro(el, PETTO, VICINO); else ripristinaVetri(el);
  return el;
};
