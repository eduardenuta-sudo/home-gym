import { h, icon } from '../ui.js';
import { formatDate } from '../domain.js';
import { exerciseHits } from '../confronto.js';
import { playIntro, ripristinaVetri } from '../intro.js';

const PETTO = [.597, .522];   // il petto nella figura (img/progressi-gym.png)
const VICINO = 20;            // ingrandimento di partenza della sagoma: lo schermo è tutto nero
let introFatta = false;       // come nelle altre pagine: l'apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const gruppo = (ex) => (ex.muscleTarget || '').split('(')[0].trim() || 'Altro';

// Elenco degli esercizi con almeno una volta registrata, divisi per muscolo.
export const renderProgressi = async ({ db, navigate }) => {
  const [exercises, sessions] = await Promise.all([db.getAll('exercises'), db.getAll('sessions')]);
  const gruppi = new Map();
  for (const ex of [...exercises].sort((a, b) => a.name.localeCompare(b.name, 'it'))) {
    const ultima = exerciseHits(sessions, ex.id).at(-1);
    if (!ultima) continue;
    const g = gruppo(ex);
    if (!gruppi.has(g)) gruppi.set(g, []);
    gruppi.get(g).push({ ex, data: ultima.session.date });
  }

  // Il pulsante si abbassa e solo dopo si cambia schermata, come nelle altre pagine.
  const voce = ({ ex, data }) => {
    const b = h('button', { class: 'btn3d scheda3d prog-es' },
      h('span', { class: 'gymtxt' }, ex.name),
      h('span', { class: 's' }, `Ultima volta: ${formatDate(data)}`));
    b.addEventListener('click', () => { b.classList.add('premuto'); setTimeout(() => navigate(`#/esercizio/${encodeURIComponent(ex.id)}`), 260); });
    return b;
  };

  const corpo = h('div', { class: 'prog-corpo' },
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('div', { class: 'hero-inizia' },
      h('img', { class: 'fig', src: 'img/progressi-gym.png', alt: '', width: 760, height: 824 }),
      h('img', { class: 'sag', src: 'img/progressi-gym-sagoma.png', alt: '', width: 760, height: 824 })),   // solo il disegno nero: serve all'apertura
    h('div', { class: 'inizia-tit prog-tit' }, h('span', { class: 'gymtxt' }, 'Progressi')),
    gruppi.size === 0 ? h('p', { class: 'txt mute' }, 'Registra un allenamento per vedere i progressi.') : null,
    [...gruppi.keys()].sort((a, b) => a.localeCompare(b, 'it')).map((g) => h('div', {},
      h('div', { class: 'cap prog-gruppo' }, g),
      gruppi.get(g).map(voce))));

  const apertura = !introFatta && !riduciMoto();
  introFatta = true;
  const el = h('div', { class: apertura ? 'intro' : '' }, h('div', { class: 'home-cielo' }));
  if (!apertura) ripristinaVetri(el);
  el.append(corpo);
  document.body.classList.add('verde');
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (apertura) playIntro(el, PETTO, VICINO);
  return { el, destroy: () => document.body.classList.remove('verde') };
};
