import { h, icons } from '../ui.js';
import { formatDate } from '../domain.js';
import { playIntro, ripristinaVetri } from '../intro.js';

const DAYS_ALERT = 15;
let introFatta = false; // l'animazione di apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const renderHome = async ({ db, navigate }) => {
  const [sessions, schede] = await Promise.all([db.getAll('sessions'), db.getAll('schede')]);
  const last = await db.getMeta('lastBackupAt');
  const el = h('div', { class: introFatta || riduciMoto() ? '' : 'intro' }, h('div', { class: 'home-cielo' }));
  introFatta = true; // sfondo: per primo, così sta dietro a tutto

  // Immagine di apertura con il nome dell'app.
  el.append(h('div', { class: 'hero' },
    h('img', { class: 'hero-fig', src: 'img/home-gym.png', alt: '', width: 613, height: 620 }),
    h('img', { class: 'hero-sag', src: 'img/home-gym-sagoma.png', alt: '', width: 613, height: 620 }),   // solo la sagoma nera: serve all'animazione di apertura
    h('div', { class: 'hero-titolo' },
      h('img', { src: 'img/home-gym-vetri.png', alt: '', width: 1000, height: 300 }),
      // Scritta ad arco sopra la testa: l'arco è lo stesso su cui sono disegnate le schegge.
      h('div', { class: 'hero-arco', role: 'img', 'aria-label': 'Home Gym', html:
        '<svg viewBox="0 0 1000 300" width="100%" aria-hidden="true"><defs><linearGradient id="verde-titolo" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240"><stop offset="0" stop-color="#00ff57"/><stop offset="1" stop-color="#19d38a"/></linearGradient><path id="arco" d="M100 240 Q500 -60 900 240"/></defs>' +
        '<text><textPath href="#arco" startOffset="50%" text-anchor="middle">HOME GYM</textPath></text></svg>' }))));

  // Allenamento lasciato aperto: si riprende da dove era rimasto.
  for (const d of sessions.filter((s) => s.endedAt == null)) {
    const sc = schede.find((s) => s.id === d.schedaId);
    if (!sc) continue;
    el.append(h('button', { class: 'home-big btn3d resume', onclick: (e) => { e.currentTarget.classList.add('premuto'); setTimeout(() => navigate(`#/riprendi/${encodeURIComponent(sc.id)}`), 260); } },
      h('span', { class: 't' }, 'Riprendi allenamento'),
      h('span', { class: 's' }, `${sc.name} · iniziato il ${formatDate(d.date)}`)));
  }

  // Backup: icona rossa di avvertimento se ci sono dati e l'ultimo backup è più vecchio di 15 giorni (o non c'è mai stato).
  const days = last ? Math.floor((Date.now() - Date.parse(last)) / 86_400_000) : Infinity;
  const backupAlert = sessions.length > 0 && days > DAYS_ALERT;

  // Il pulsante si abbassa e solo dopo si cambia schermata: così l'animazione dello schiacciamento si vede sempre.
  // Verso le pagine con l'apertura (Scegli scheda, Crea, Progressi, Archivio, Backup) l'attesa è minima: deve partire appena si tocca.
  const go = (btn, hash) => () => {
    btn.classList.add('premuto');
    setTimeout(() => navigate(hash), ['#/inizia', '#/crea', '#/progressi', '#/archivio', '#/backup'].includes(hash) ? 70 : 260);
  };
  const btn = (label, hash, extra = {}) => {
    const b = h('button', { class: 'btn3d', ...extra }, h('span', { class: 'gymtxt' }, label));
    b.addEventListener('click', go(b, hash));
    return b;
  };

  const backupBtn = btn('Backup', '#/backup', { 'data-colore': 'azzurro' });
  if (backupAlert) backupBtn.prepend(h('span', { class: 'avviso', role: 'img', 'aria-label': 'Backup non fatto da più di 15 giorni', html: icons.warning }));
  const small = h('div', { class: 'home-small' }, btn('Archivio', '#/archivio', { 'data-colore': 'azzurro' }), backupBtn);
  const big = (label, hash, colore) => { const b = btn(label, hash, colore ? { 'data-colore': colore } : {}); b.classList.add('home-big'); return b; };

  el.append(
    big('Inizia allenamento', '#/inizia'),
    big('Crea nuove schede', '#/crea', 'viola'),
    big('Progressi', '#/progressi', 'giallo'),
    small,
  );
  // Le immagini sono già pronte quando la Home compare: niente comparsa a pezzi.
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (el.classList.contains('intro')) playIntro(el, [.495, .704], 16); else ripristinaVetri(el);
  return el;
};
