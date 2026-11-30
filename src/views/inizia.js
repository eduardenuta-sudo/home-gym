import { h, icon, confirmBox, todayIso } from '../ui.js';
import { formatDate, lastSession, lastCompleteSession, closedAloneText, archiveScheda, historyIds } from '../domain.js';
import { ripristinaVetri } from '../intro.js';

// Sotto il nome della scheda: l'ultimo allenamento; se è stato chiuso da solo per inattività, lo dice e aggiunge l'ultimo completo.
const righe = (last, complete) => {
  const t = !last ? ['Mai allenata']
    : !last.autoClosed ? [`Ultimo allenamento: ${formatDate(last.date)}`]
    : [`Ultimo allenamento: ${formatDate(last.date)}`, closedAloneText(last).replace(/^./, (c) => c.toUpperCase()),
       complete ? `Ultimo allenamento completo: ${formatDate(complete.date)}` : 'Nessun allenamento completo'];
  return t.flatMap((x, i) => (i ? [h('br'), x] : [x]));
};

export const renderInizia = async ({ db, navigate }) => {
  const [schede, sessions] = await Promise.all([db.getAll('schede'), db.getAll('sessions')]);
  const active = schede.filter((s) => s.status === 'active').sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));
  // Stessa grafica della Home: cielo con le stelle, immagine con contorno verde, pulsanti 3D.
  const el = h('div', {}, h('div', { class: 'home-cielo' }));
  ripristinaVetri(el);   // i frammenti di vetro sparsi dietro, come nella Home
  el.append(
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('div', { class: 'hero-inizia' }, h('img', { src: 'img/inizia-gym.png', alt: '', width: 708, height: 760 })),
    h('div', { class: 'inizia-tit' }, h('span', { class: 'gymtxt' }, 'Scegli scheda')));
  if (active.length === 0) {
    el.append(h('p', { class: 'txt mute' }, 'Non hai schede attive. Creane una dalla home, oppure riattivala dall\'archivio.'));
  }
  for (const s of active) {
    const hist = historyIds(s, schede);   // se la scheda è nata da un'altra, ne mostra anche gli allenamenti
    const last = lastSession(sessions, hist);
    const b = h('button', { class: 'btn3d scheda3d' },
      h('span', { class: 'gymtxt' }, s.name),
      h('span', { class: 's' }, ...righe(last, lastCompleteSession(sessions, hist))));
    // Il pulsante si abbassa e solo dopo si cambia schermata, come nella Home.
    b.addEventListener('click', () => { b.classList.add('premuto'); setTimeout(() => navigate(`#/allenamento/${encodeURIComponent(s.id)}`), 260); });
    const arch = h('button', { class: 'mini-btn arch-btn', onclick: async () => {
      if (!(await confirmBox('Sposta in archivio?', `«${s.name}» va in archivio con il suo storico: potrai riattivarla quando vuoi.`, 'Sposta in archivio', 'btn-pink'))) return;
      await db.put('schede', archiveScheda(s, todayIso()));
      b.remove(); arch.remove();   // stessa pagina: l'indirizzo non cambia, quindi tolgo io la scheda dall'elenco
    } }, 'Sposta in archivio');
    el.append(b, arch);
  }
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  return el;
};
