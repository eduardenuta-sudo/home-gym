import { h, icon, confirmBox, modal } from '../ui.js';
import { buildBackup, parseBackup, toStoricoCsv, withBackupDate } from '../backup.js';
import { formatDate } from '../domain.js';
import { unisciShoulder } from '../unione.js';
import { correggiLatMachine, correggiScambioLuglio } from '../correzioni.js';
import { applicaRuoli } from '../ruoli.js';
import { playIntro, ripristinaVetri } from '../intro.js';

const PETTO = [0.559, 0.468];   // il petto nella figura (img/backup-gym.png)
const VICINO = 37;            // ingrandimento di partenza della sagoma: lo schermo è tutto nero
let introFatta = false;       // come nelle altre pagine: l'apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const download = (name, text, type) => {
  const blob = new Blob([text], { type });
  const file = new File([blob], name, { type });
  return { blob, file };
};

// Su iPhone si usa il foglio di condivisione (così il file va in iCloud Drive); altrove si scarica.
const deliver = async (name, text, type) => {
  const { blob, file } = download(name, text, type);
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  return true;
};

const isDevHost = () => /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);

export const renderBackup = async ({ db, navigate }) => {
  const last = await db.getMeta('lastBackupAt');
  const msg = h('p', { class: 'txt' });
  // Pulsante 3D come nelle altre pagine. L'azione parte subito nel tocco: su iPhone condivisione e scelta del file lo richiedono.
  const tasto = (testo, azione) => h('button', { class: 'btn3d', onclick: azione }, h('span', { class: 'gymtxt' }, testo));
  const el = h('div', { class: 'bk-corpo' },
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/') }, icon('chevronLeft'), 'Home')),
    h('div', { class: 'hero-inizia' },
      h('img', { class: 'fig', src: 'img/backup-gym.png', alt: '', width: 760, height: 921 }),
      h('img', { class: 'sag', src: 'img/backup-gym-sagoma.png', alt: '', width: 760, height: 921 })),   // solo il disegno nero: serve all'apertura
    h('div', { class: 'inizia-tit' }, h('span', { class: 'gymtxt' }, 'Backup')),
    h('p', { class: 'txt mute' }, 'I tuoi dati stanno solo su questo telefono. Il backup è un file: salvalo in iCloud Drive dal foglio di condivisione.'),
    h('p', { class: 'txt', style: 'color:var(--yellow)' }, last ? `Ultimo backup: ${formatDate(last.slice(0, 10))}` : 'Nessun backup fatto finora.'),
    tasto('Esporta backup', async () => {
      const data = await db.exportAll();
      const iso = new Date().toISOString();
      const ok = await deliver(`allenamento-backup-${iso.slice(0, 10)}.json`, JSON.stringify(buildBackup(data, iso)), 'application/json');
      if (ok) { await db.setMeta('lastBackupAt', iso); msg.textContent = 'Backup esportato.'; }
    }),
    tasto('Importa backup', () => input.click()),
    tasto('Esporta CSV dello storico', async () => {
      const d = await db.exportAll();
      await deliver(`allenamento-storico-${new Date().toISOString().slice(0, 10)}.csv`, toStoricoCsv(d.sessions, d.exercises, d.schede), 'text/csv');
    }),
    devBox(),
    msg);

  // Solo per provare l'app: carica dati inventati (compare solo sul server di casa, non sull'app pubblicata).
  function devBox() {
    if (!isDevHost()) return null;
    return h('div', {},
      h('h2', { class: 'gymtxt' }, 'Per provare'),
      h('p', { class: 'txt mute' }, 'Dati di prova inventati (Full body 1 e 2, con qualche allenamento). Sostituiscono tutto quello che c\'è ora.'),
      h('div', { class: 'row2' }, h('button', { class: 'btn-line', onclick: async () => {
        const ok = await confirmBox('Caricare i dati di prova?', 'Sostituiscono TUTTI i dati di questa app con dati inventati.', 'Carica', 'btn-pink');
        if (!ok) return;
        try {
          const data = await (await fetch('dev/dati-prova.json')).json();
          await db.replaceAll(parseBackup(JSON.stringify(data)));
          navigate('#/inizia');
        } catch { msg.textContent = 'Non sono riuscito a caricare i dati di prova.'; }
      } }, 'Carica dati di prova')));
  }

  const input = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    let data;
    try {
      const testo = await file.text();
      data = parseBackup(testo);
      data.meta = withBackupDate(data.meta, JSON.parse(testo).exportedAt);
    } catch (e) {
      msg.textContent = e.message; // dati esistenti intatti
      return;
    }
    const ok = await confirmBox('Importare il backup?',
      'Attenzione: l\'importazione SOSTITUISCE tutti i dati che hai ora su questo telefono con quelli del file.', 'Sostituisci tutto', 'btn-pink');
    if (!ok) return;
    try {
      const unito = unisciShoulder(data) ?? data;
      const lat = correggiLatMachine(unito) ?? unito;
      const uniti = correggiScambioLuglio(lat) ?? lat;   // anche un backup vecchio entra già unito e con i ruoli dal libro
      await db.replaceAll(applicaRuoli(uniti) ?? uniti);
      msg.textContent = 'Backup importato.';
    } catch {
      msg.textContent = 'Importazione non riuscita: i dati di prima sono rimasti.';
    }
  });
  el.append(input);
  // Stessa grafica delle altre pagine: cielo con le stelle e frammenti di vetro dietro, bordi e scritte nel verde del tema.
  const apertura = !introFatta && !riduciMoto();
  introFatta = true;
  const outer = h('div', { class: apertura ? 'intro' : '' }, h('div', { class: 'home-cielo' }));
  if (!apertura) ripristinaVetri(outer, 'azzurro');
  outer.append(el);
  document.body.classList.add('verde');
  await Promise.all([...outer.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  if (apertura) playIntro(outer, PETTO, VICINO, 'azzurro');
  return { el: outer, destroy: () => document.body.classList.remove('verde') };
};
