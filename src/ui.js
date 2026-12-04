// Piccoli attrezzi per costruire l'interfaccia. Icone sempre disegnate (SVG), mai caratteri di testo.

export const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return e;
};

const svg = (inner, size = 14, extra = '') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;

export const icons = {
  chevronRight: svg('<polyline points="5,2.5 9.5,7 5,11.5"/>'),
  chevronDown: svg('<polyline points="2.5,5 7,9.5 11.5,5"/>'),
  chevronLeft: svg('<polyline points="9,2.5 4.5,7 9,11.5"/>'),
  close: svg('<line x1="3.5" y1="3.5" x2="10.5" y2="10.5"/><line x1="10.5" y1="3.5" x2="3.5" y2="10.5"/>'),
  warning: '<svg width="22" height="22" viewBox="0 0 22 22" fill="none"><path d="M11 2.2 21 19.6H1z" fill="#ff453a" stroke="#ff453a" stroke-width="1.6" stroke-linejoin="round"/><line x1="11" y1="8.2" x2="11" y2="13.4" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="11" cy="16.3" r="1.2" fill="#fff"/></svg>',
  pencil: svg('<path d="M9.4 2.2l2.4 2.4L4.9 11.5l-3 .6.6-3z"/><line x1="8" y1="3.6" x2="10.4" y2="6"/>'),
  plus: svg('<line x1="7" y1="2.5" x2="7" y2="11.5"/><line x1="2.5" y1="7" x2="11.5" y2="7"/>'),
  check: svg('<polyline points="2.5,7.5 5.8,10.8 11.5,3.5"/>'),
  restart: svg('<path d="M2.5 7a4.5 4.5 0 1 0 1.4-3.2"/><polyline points="2.2,1.6 2.4,4.2 5,4"/>'),
  play: '<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M3.5 2.2v9.6c0 .5.5.8.9.5l7.5-4.8c.4-.3.4-.8 0-1L4.4 1.7c-.4-.3-.9 0-.9.5z"/></svg>',
  arrowUp: svg('<line x1="7" y1="12" x2="7" y2="2.5"/><polyline points="3,6.5 7,2.5 11,6.5"/>', 18),
  arrowDown: svg('<line x1="7" y1="2" x2="7" y2="11.5"/><polyline points="3,7.5 7,11.5 11,7.5"/>', 18),
  equal: svg('<line x1="2.5" y1="5" x2="11.5" y2="5"/><line x1="2.5" y1="9" x2="11.5" y2="9"/>', 18),
  bell: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13V8.5a5 5 0 0 1 10 0V13l1.2 1.5H2.8z"/><path d="M7.5 16.2a1.8 1.8 0 0 0 3 0"/></svg>',
};

export const icon = (name) => h('span', { class: 'ico', html: icons[name] });

export const todayIso = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export const uid = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Finestra sovrapposta. Ritorna { close }.
// Con la tastiera aperta (iPhone) la finestra segue l'area davvero visibile, così sta sopra la tastiera
// e il campo dove si scrive non resta nascosto.
export const modal = (content, { onClose } = {}) => {
  const overlay = h('div', { class: 'overlay' });
  const sheet = h('div', { class: 'sheet' }, content);
  overlay.append(sheet);
  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return;
    overlay.style.top = `${vv.offsetTop}px`;
    overlay.style.height = `${vv.height}px`;
    overlay.style.bottom = 'auto';
  };
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit(); }
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (vv) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); }
    overlay.classList.add('chiude');
    setTimeout(() => overlay.remove(), 350);
    onClose?.();
  };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  return { close, sheet };
};

export const confirmBox = (title, text, okLabel, okClass = 'btn-solid', cancelLabel = 'Annulla') =>
  new Promise((resolve) => {
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, title),
      h('p', { class: 'txt' }, text),
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => { resolve(false); m.close(); } }, cancelLabel),
        h('button', { class: okClass, onclick: () => { resolve(true); m.close(); } }, okLabel)),
    ), { onClose: () => resolve(false) });
  });

export const toast = (text, actionLabel, onAction, ms = 5000) => {
  const t = h('div', { class: 'toast' }, h('span', {}, text),
    actionLabel ? h('button', { onclick: () => { t.remove(); onAction?.(); } }, actionLabel) : null);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
  return t;
};
