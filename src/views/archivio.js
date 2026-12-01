import { h, icon, todayIso } from '../ui.js';
import { formatDate, reactivateScheda } from '../domain.js';
import { playIntro, ripristinaVetri } from '../intro.js';

const PETTO = [.5, .528];     // il petto dell'atleta nella figura (img/archivio-gym.png)
const VICINO = 26;            // ingrandimento di partenza della sagoma: lo schermo è tutto nero
let introFatta = false;       // come nelle altre pagine: l'apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const renderArchivio = async ({ db, navigate }) => {
  const [schede, sessions] = await Promise.all([db.getAll('schede'), db.getAll('sessions')]);
  const archived = schede.filter((s) => s.status === 'archived')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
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
    const pauses = s.pauses.filter((p) => p.to).map((p) => `${formatDate(p.from)} → ${formatDate(p.to)}`);
    // Stesso stile di Home e "Scegli scheda": riquadro con il nome della scheda e sotto i due pulsanti 3D.
    // Il pulsante si abbassa e solo dopo parte l'azione, così lo schiacciamento si vede.
    const tasto = (testo, azione) => {
      const b = h('button', { class: 'btn3d' }, h('span', { class: 'gymtxt' }, testo));
      b.addEventListener('click', () => { b.classList.add('premuto'); setTimeout(azione, 260); });
      return b;
    };
    el.append(
      h('div', { class: 'arch-testa' },
        h('span', { class: 'gymtxt' }, s.name),
        h('div', { class: 's' },
          `Creata il ${formatDate(s.createdAt)}`, h('br'),
          last ? `Ultimo allenamento: ${formatDate(last)}` : 'Mai allenata',
          pauses.length ? h('br') : null,
          pauses.length ? `Pause: ${pauses.join(', ')}` : null)),
      h('div', { class: 'home-small arch-riga' },
        tasto('Visualizza', () => navigate(`#/visualizza/${encodeURIComponent(s.id)}`)),
        tasto('Rifai', async () => {
          await db.put('schede', reactivateScheda(s, todayIso()));
          navigate('#/inizia');
        })));
  }
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (el.classList.contains('intro')) playIntro(el, PETTO, VICINO); else ripristinaVetri(el);
  return el;
};
