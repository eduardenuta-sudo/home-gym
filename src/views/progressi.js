import { h, icon } from '../ui.js';
import { formatDate } from '../domain.js';
import { exerciseHits } from '../confronto.js';
import { playIntro, ripristinaVetri } from '../intro.js';
import { gruppoDi } from '../muscoli.js';
import { GRUPPI_MUSCOLI, primarioDi } from '../ruoli.js';

const PETTO = [0.391, 0.659];   // il petto nella figura (img/progressi-gym.png)
const VICINO = 64;            // ingrandimento di partenza della sagoma: lo schermo è tutto nero
let introFatta = false;       // come nelle altre pagine: l'apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const gruppo = (ex) => (ex.muscleTarget || '').split('(')[0].trim() || 'Altro';

// Elenco degli esercizi con almeno una volta registrata, divisi per muscolo.
// Con `params.gruppo` (aperto da un riquadro di Muscoli) mostra solo gli esercizi di quel gruppo, senza figura né apertura.
export const renderProgressi = async ({ db, params = {}, navigate }) => {
  const filtrato = params.gruppo != null;
  const [exercises, sessions] = await Promise.all([db.getAll('exercises'), db.getAll('sessions')]);
  const gruppi = new Map();
  for (const ex of [...exercises].sort((a, b) => a.name.localeCompare(b.name, 'it'))) {
    if (filtrato && !(GRUPPI_MUSCOLI.includes(params.gruppo) ? primarioDi(ex, params.gruppo) : gruppoDi(ex.muscleTarget) === params.gruppo)) continue;
    const ultima = exerciseHits(sessions, ex.id).at(-1);
    if (!ultima) continue;
    const g = gruppo(ex);
    if (!gruppi.has(g)) gruppi.set(g, []);
    gruppi.get(g).push({ ex, data: ultima.session.date });
  }

  // Pulsanti verso Muscoli ed Esercizi (sotto il titolo): si abbassano e poi si cambia schermata, come gli altri.
  const verso = (testo, hash) => {
    const b = h('button', { class: 'btn3d prog-mus' }, h('span', { class: 'gymtxt' }, testo));
    b.addEventListener('click', () => { b.classList.add('premuto'); setTimeout(() => navigate(hash), 260); });
    return b;
  };

  // Il pulsante si abbassa e solo dopo si cambia schermata, come nelle altre pagine.
  const voce = ({ ex, data }) => {
    const b = h('button', { class: 'btn3d scheda3d prog-es' },
      h('span', { class: 'gymtxt' }, ex.name),
      h('span', { class: 's' }, `Ultima volta: ${formatDate(data)}`));
    b.addEventListener('click', () => { b.classList.add('premuto'); setTimeout(() => navigate(`#/esercizio/${encodeURIComponent(ex.id)}`), 260); });
    return b;
  };

  const corpo = h('div', { class: 'prog-corpo' },
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate(filtrato ? '#/muscoli' : '#/') }, icon('chevronLeft'), filtrato ? 'Muscoli' : 'Home')),
    filtrato ? null : h('div', { class: 'hero-inizia' },
      h('img', { class: 'fig', src: 'img/progressi-gym.png', alt: '', width: 760, height: 801 }),
      h('img', { class: 'sag', src: 'img/progressi-gym-sagoma.png', alt: '', width: 760, height: 801 })),   // solo il disegno nero: serve all'apertura
    h('div', { class: 'inizia-tit prog-tit' }, h('span', { class: 'gymtxt' }, filtrato ? params.gruppo : 'Progressi')),
    filtrato || gruppi.size === 0 ? null : verso('Muscoli', '#/muscoli'),
    filtrato || gruppi.size === 0 ? null : verso('Esercizi', '#/esercizi'),
    gruppi.size === 0 ? h('p', { class: 'txt mute' }, 'Registra un allenamento per vedere i progressi.') : null,
    (filtrato ? [...gruppi.keys()] : []).sort((a, b) => a.localeCompare(b, 'it')).map((g) => h('div', {},
      h('div', { class: 'cap prog-gruppo' }, g),
      gruppi.get(g).map(voce))));

  const apertura = !filtrato && !introFatta && !riduciMoto();
  if (!filtrato) introFatta = true;
  const el = h('div', { class: apertura ? 'intro' : '' }, h('div', { class: 'home-cielo' }));
  if (!apertura) ripristinaVetri(el, 'giallo');
  el.append(corpo);
  document.body.classList.add('verde');
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (apertura) playIntro(el, PETTO, VICINO, 'giallo');
  return { el, destroy: () => document.body.classList.remove('verde') };
};
