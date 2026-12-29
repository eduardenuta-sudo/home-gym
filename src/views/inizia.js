import { h, icon, confirmBox, todayIso } from '../ui.js';
import { formatDate, lastSession, lastCompleteSession, closedAloneText, archiveScheda, historyIds, avgDurationSec, durationText } from '../domain.js';
import { muscoliScheda } from '../muscoli.js';
import { playIntro, ripristinaVetri } from '../intro.js';
import { creaOmino } from '../omino.js';
import { livelliRecenti, livelliScheda, GIORNI } from '../omino-muscoli.js';
import { leggiPeso } from '../ruoli.js';

const PETTO = [0.5, 0.333];   // il petto dell'omino nella sua tela
const VICINO = 20;            // ingrandimento di partenza della sagoma: lo schermo è tutto nero
let introFatta = false;       // come nella Home: l'apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Sotto il nome della scheda: l'ultimo allenamento; se è stato chiuso da solo per inattività, lo dice e aggiunge l'ultimo completo.
const righe = (last, complete) => {
  const t = !last ? ['Mai allenata']
    : !last.autoClosed ? [`Ultimo allenamento: ${formatDate(last.date)}`]
    : [`Ultimo allenamento: ${formatDate(last.date)}`, closedAloneText(last).replace(/^./, (c) => c.toUpperCase()),
       complete ? `Ultimo allenamento completo: ${formatDate(complete.date)}` : 'Nessun allenamento completo'];
  return t.flatMap((x, i) => (i ? [h('br'), x] : [x]));
};

export const renderInizia = async ({ db, navigate }) => {
  const [schede, sessions, exercises, f] = await Promise.all([db.getAll('schede'), db.getAll('sessions'), db.getAll('exercises'), leggiPeso(db)]);
  const active = schede.filter((s) => s.status === 'active').sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));
  // Stessa grafica della Home: cielo con le stelle, immagine con contorno verde, pulsanti 3D.
  const el = h('div', { class: introFatta || riduciMoto() ? '' : 'intro' }, h('div', { class: 'home-cielo' }));
  introFatta = true;
  // L'omino con i muscoli accesi dagli allenamenti recenti. Se il 3D non parte, al suo posto torna la figura disegnata.
  const figura = h('canvas', { class: 'fig omino', role: 'img', 'aria-label': `Muscoli allenati negli ultimi ${GIORNI} giorni` });
  creaOmino(figura, livelliRecenti({ sessions, exercises, oggi: todayIso(), f }), {
    riserva: () => { figura.replaceWith(h('img', { class: 'fig', src: 'img/inizia-gym.png', alt: '' })); el.querySelector('.omino-leg')?.remove(); } });
  el.append(
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('div', { class: 'hero-inizia' }, figura,
      h('img', { class: 'sag', src: 'img/omino-sagoma.png', alt: '' })),   // solo la sagoma nera: serve all'apertura
    h('div', { class: 'omino-leg' }, h('b', {}, `Muscoli allenati negli ultimi ${GIORNI} giorni`),
      h('span', { class: 'l0' }, '0 serie'), h('span', { class: 'l1' }, '1–9 serie'), h('span', { class: 'l2' }, '10+ serie')),
    h('div', { class: 'inizia-tit' }, h('span', { class: 'gymtxt' }, 'Scegli scheda')));
  if (active.length === 0) {
    el.append(h('p', { class: 'txt mute' }, 'Non hai schede attive. Creane una dalla home, oppure riattivala dall\'archivio.'));
  }
  for (const s of active) {
    const hist = historyIds(s, schede);   // se la scheda è nata da un'altra, ne mostra anche gli allenamenti
    const last = lastSession(sessions, hist);
    const muscoli = muscoliScheda(s, sessions, exercises);
    const durata = avgDurationSec(sessions, hist);
    const b = h('button', { class: 'btn3d scheda3d' },
      h('span', { class: 'gymtxt' }, s.name),
      h('span', { class: 's' },
        ...(muscoli.length ? [muscoli.join(' · '), h('br')] : []),   // stesse righe dei pulsanti dell'Archivio
        ...(durata ? [`Durata media: ${durationText(durata)}`, h('br')] : []),
        ...righe(last, lastCompleteSession(sessions, hist))));
    // Il pulsante si abbassa e solo dopo si cambia schermata, come nella Home.
    b.addEventListener('click', () => { b.classList.add('premuto'); setTimeout(() => navigate(`#/allenamento/${encodeURIComponent(s.id)}`), 260); });
    const arch = h('button', { class: 'mini-btn arch-btn', onclick: async () => {
      if (!(await confirmBox('Sposta in archivio?', `«${s.name}» va in archivio con il suo storico: potrai riattivarla quando vuoi.`, 'Sposta in archivio', 'btn-pink'))) return;
      await db.put('schede', archiveScheda(s, todayIso()));
      riga.remove();   // stessa pagina: l'indirizzo non cambia, quindi tolgo io la scheda dall'elenco
    } }, 'Sposta in archivio');
    const omino = h('canvas', { class: 'omino omino-scheda', role: 'img', 'aria-label': `Muscoli allenati da ${s.name}` });
    creaOmino(omino, livelliScheda(s, exercises), { piccola: true, riserva: () => omino.remove() });
    const riga = h('div', { class: 'riga-scheda' }, omino, h('div', { class: 'col-scheda' }, b, arch));   // l'archivio sta sotto il pulsante della sua scheda
    el.append(riga);
  }
  el.append(h('p', { class: 'mute omino-fonte' }, 'Figura: Z-Anatomy, CC BY-SA 4.0'));
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (el.classList.contains('intro')) playIntro(el, PETTO, VICINO); else ripristinaVetri(el);   // dopo l'apertura i vetri restano sparsi dietro
  return el;
};
