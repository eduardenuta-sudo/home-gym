// Apertura della Home e di "Scegli scheda": si parte dal nero (il petto della sagoma, vicinissimo). La sagoma si allontana verso un muro di vetro verde,
// intero e di un colore solo; quando lo raggiunge, il muro si spacca partendo dal petto, e sono i suoi stessi pezzi a volare a raggiera
// verso i bordi diventando le schegge (ritagliate dalla foto): le vicine si fermano prima e restano grandi, le lontane vanno oltre e
// si rimpiccioliscono. Restano sparse dietro la figura (anche quando si torna alla Home).
import { SCHEGGE } from './schegge.js';

const SLAM = 360;            // ms: istante dell'urto (la sagoma arriva sul muro)
const HOLD = 30;             // ms: il vetro crepato resta un attimo fermo prima di esplodere
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (p) => 1 - (1 - p) ** 3;
const VOLO = 3;              // velocità del volo dei pezzi: tutta l'apertura dura circa un secondo
const liscio = (v) => { const x = clamp(v, 0, 1); return x * x * (3 - 2 * x); };

// Curva dell'avvicinamento al muro (la stessa di prima: cubic-bezier(.55, 0, 1, .45), parte piano e arriva di colpo).
const curva = (p) => {
  const b = (u, a, c) => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * c + u ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const u = (lo + hi) / 2; if (b(u, .55, 1) < p) lo = u; else hi = u; }
  return b(lo, 0, .45);
};
// Ingrandimento della sagoma al punto p (0 → 1) del suo allontanamento, partendo da `max`. Con max più grande di 7 (quello della
// Home) l'andamento resta lo stesso a occhio.
export const zoomSagoma = (p, max) => (7 - 6 * curva(clamp(p, 0, 1))) ** (Math.log(max) / Math.log(7));
// Orologio dell'apertura: se il telefono si blocca un attimo, il tempo avanza al massimo di un fotogramma lento e niente viene saltato.
export const passo = (t, trascorsi) => t + clamp(trascorsi, 0, 50);


let finali = null;           // frammenti e schegge nella posizione finale, per ridisegnarli alle visite successive

// Ogni colore di pagina ha il suo muro (il colore delle schegge più vicine), le sue crepe e il suo foglio di schegge.
const tinta = (muro, crepa, src) => ({ muro, crepa, foglio: typeof Image === 'undefined' ? null : Object.assign(new Image(), { src }) });
const TINTE = {
  verde: tinta('rgb(0,233,106)', 'rgba(225,255,238,.95)', 'img/home-schegge.png'),
  viola: tinta('rgb(127,70,219)', 'rgba(228,221,240,.95)', 'img/home-schegge-viola.png'),
  giallo: tinta('rgb(233,183,0)', 'rgba(255,248,225,.95)', 'img/home-schegge-giallo.png'),
  azzurro: tinta('rgb(0,124,233)', 'rgba(225,241,255,.95)', 'img/home-schegge-azzurro.png'),
};
const foglioPronto = ({ foglio }) => (foglio ? foglio.decode().catch(() => {}) : Promise.resolve());
const path = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };

// Disegna tutti i pezzi a un certo punto del volo (p = 1: posizione finale). Ogni pezzo parte come tassello del muro
// e, allontanandosi, si rimpicciolisce e prende la forma di una scheggia della foto: stesso colore, nessuno stacco.
const drawPieces = (ctx, { cells }, s, { muro, foglio }) => {
  for (const c of cells) {
    const p = ease(clamp((s - c.delay) / c.dur, 0, 1));
    const forma = liscio((p - .3) / .45);                    // da tassello (0) a scheggia (1)
    const k = c.sc / (c.sc + (1 - c.sc) * p);                // prospettiva: da grandezza piena a quella finale
    ctx.save();
    ctx.translate(c.cx + (c.tx - c.cx) * p, c.cy + (c.ty - c.cy) * p); ctx.rotate(c.rot * p);
    ctx.scale(1 - .55 * Math.abs(Math.sin(c.giro * p)) * (1 - p), 1);   // si gira mentre vola; alla fine è piatto
    if (forma < 1) {
      ctx.save(); ctx.globalAlpha = 1 - forma; ctx.scale(k, k);
      path(ctx, c.pts); ctx.fillStyle = muro; ctx.fill();
      ctx.strokeStyle = p > 0 ? muro : TINTE.verde.crepa; ctx.lineWidth = (p > 0 ? 1 : 1.4) / k; ctx.stroke();   // ancora fermo: si vede la crepa
      ctx.restore();
    }
    if (forma > 0) {
      const [sx, sy, w, h] = c.pezzo, z = (c.lato * k) / Math.max(w, h);
      ctx.globalAlpha = forma * (1 + (c.a - 1) * p);
      ctx.drawImage(foglio, sx, sy, w, h, (-w * z) / 2, (-h * z) / 2, w * z, h * z);
    }
    ctx.restore();
  }
};

const makeCanvas = (el) => {
  const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
  const cv = Object.assign(document.createElement('canvas'), { className: 'intro-vetro', width: W * dpr, height: H * dpr });
  cv.style.width = `${W}px`; cv.style.height = `${H}px`;   // misura fissa: non si stira se cambia l'altezza della finestra
  el.querySelector('.home-cielo').after(cv);   // dietro la figura, i titoli e i pulsanti
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
  return { cv, ctx, W, H };
};

// Visite successive alla Home: le schegge sono già sparse dietro la figura.
export const ripristinaVetri = (el, colore = 'verde') => {
  const t = TINTE[colore], { foglio } = t;
  if (!finali) return;
  const { cv, ctx } = makeCanvas(el);
  // Si disegnano subito, così compaiono già accese insieme alla pagina (e con la sua stessa dissolvenza), non un attimo dopo.
  const disegna = () => drawPieces(ctx, finali, 99, t);
  if (foglio.complete && foglio.naturalWidth) disegna(); else foglioPronto(t).then(disegna);
};

// La parte della sagoma ingrandita che cade nello schermo: [sorgente x, y, w, h, schermo x, y, w, h], o null se è tutta fuori.
// Così il telefono non deve mai disegnare un'immagine più grande dello schermo.
export const ritaglio = (img, fig, [ix, iy], z, W, H) => {
  const x = ix + (fig.left - ix) * z, y = iy + (fig.top - iy) * z, w = fig.width * z, h = fig.height * z;
  const dx = Math.max(x, 0), dy = Math.max(y, 0), dw = Math.min(x + w, W) - dx, dh = Math.min(y + h, H) - dy;
  if (dw <= 0 || dh <= 0) return null;
  const kx = img.naturalWidth / w, ky = img.naturalHeight / h;
  return [(dx - x) * kx, (dy - y) * ky, dw * kx, dh * ky, dx, dy, dw, dh];
};

// `petto`: dove sta il petto dentro l'immagine della figura (frazioni di larghezza e altezza), centro della rottura.
// `vicino`: quanto è ingrandita la sagoma alla partenza (tanto da riempire lo schermo di nero).
export const playIntro = (el, petto = [.5, .42], vicino = 7, colore = 'verde') => {
  const tema = TINTE[colore];
  const start = () => {
    if (!el.isConnected) return requestAnimationFrame(start);   // aspetta che la Home sia in pagina
    const { cv, ctx, W, H } = makeCanvas(el);

    // Punto d'urto: il petto della sagoma nella sua posizione finale.
    const hero = el.querySelector('.hero, .hero-inizia').getBoundingClientRect();
    const fig = el.querySelector('.hero-fig, .fig').getBoundingClientRect();
    const sagoma = el.querySelector('.hero-sag, .sag');
    const ix = fig.left + fig.width * petto[0], iy = fig.top + fig.height * petto[1];

    // Muro diviso in tasselli a raggiera attorno al petto (vertici condivisi, quindi senza buchi finché è intero).
    const D = Math.hypot(Math.max(ix, W - ix), Math.max(iy, H - iy)) * 1.05;
    const radii = [0, .05, .1, .16, .23, .32, .43, .58, .8, 1.05], N = 18;
    const grid = radii.map((r, i) => Array.from({ length: N }, (_, j) => {
      if (i === 0) return [ix, iy];
      const a = ((j + rnd(-.3, .3)) / N) * Math.PI * 2, rr = D * r * (i === radii.length - 1 ? 1 : rnd(.88, 1.12));
      return [ix + Math.cos(a) * rr, iy + Math.sin(a) * rr];
    }));
    // Distanza dal petto al bordo dello schermo in una direzione.
    const bordo = (ux, uy) => Math.min(ux > 0 ? (W - 10 - ix) / ux : ux < 0 ? (10 - ix) / ux : Infinity, uy > 0 ? (H - 10 - iy) / uy : uy < 0 ? (10 - iy) / uy : Infinity);
    const scala = hero.width / 613;   // le schegge finiscono alla stessa scala di quelle della foto
    const cells = [];
    for (let i = 0; i < radii.length - 1; i++) for (let j = 0; j < N; j++) {
      const j2 = (j + 1) % N, q = [grid[i][j], grid[i][j2], grid[i + 1][j2], grid[i + 1][j]];
      const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
      const pts = q.map(([x, y]) => [x - cx, y - cy]);
      const lato = 2 * Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));
      const d = Math.hypot(cx - ix, cy - iy) || 1, ux = (cx - ix) / d, uy = (cy - iy) / d, limite = bordo(ux, uy);
      const lontananza = Math.random();   // 0: vicina (si ferma prima, resta grande) · 1: lontana (va oltre, piccola)
      // Sempre verso l'esterno, in linea col petto. I tasselli già fuori schermo escono.
      let meta = d >= limite ? d + D * .25 : d + (limite - d) * clamp(lontananza * .85 + rnd(0, .15), 0, 1);
      meta = Math.max(meta, Math.min(limite, rnd(70, 140)));   // nessuna resta nascosta dietro il petto
      const pezzo = SCHEGGE[Math.floor(Math.random() * SCHEGGE.length)];
      const finale = Math.min(lato, Math.max(pezzo[2], pezzo[3]) * scala * (1.45 - 1.05 * lontananza));
      cells.push({ pts, cx, cy, lato, pezzo, tx: ix + ux * meta, ty: iy + uy * meta, sc: finale / lato, a: 1 - .5 * lontananza, lontananza,
        rot: rnd(-2.4, 2.4), giro: rnd(1.5, 4.5), delay: Math.min(.22, (d / D) * .3), dur: .65 + .85 * lontananza + rnd(0, .1) });
    }
    cells.sort((p, q) => q.lontananza - p.lontananza);   // le lontane sotto, le vicine sopra
    const pezzi = { cells }, FLY = 1900;

    const pane = () => { ctx.fillStyle = tema.muro; ctx.fillRect(0, 0, W, H); };   // il muro di vetro: pieno, un colore solo

    el.classList.remove('pagina-entra');   // niente dissolvenza d'ingresso: si parte subito dal nero
    document.documentElement.style.overflow = 'hidden';   // la sagoma grande non deve far scorrere la pagina
    // La sagoma si disegna sulla stessa tela del muro, con lo stesso orologio: così arriva sul vetro esattamente quando si rompe.
    const disegnaSagoma = (z) => {
      const r = ritaglio(sagoma, fig, [ix, iy], z, W, H);
      if (r) ctx.drawImage(sagoma, ...r);
    };
    el.classList.add('go');
    let t = 0, prima = null, urto = false;
    const frame = (now) => {
      if (prima != null) t = passo(t, now - prima);
      prima = now;
      ctx.clearRect(0, 0, W, H);
      if (t < SLAM) { pane(); disegnaSagoma(zoomSagoma(t / SLAM, vicino)); return requestAnimationFrame(frame); }
      if (!urto) { urto = true; el.classList.add('urto', 'scossa'); }   // da qui compaiono figura, titolo e pulsanti
      const s = (t - SLAM - HOLD) / 1000 * VOLO;
      if (s < 0) {   // le crepe si allargano dal petto verso i bordi, sul muro ancora fermo
        pane(); ctx.strokeStyle = tema.crepa; ctx.lineWidth = 1.4;
        const onda = D * (t - SLAM) / HOLD;
        for (const c of cells) if (Math.hypot(c.cx - ix, c.cy - iy) <= onda) { path(ctx, c.pts.map(([x, y]) => [x + c.cx, y + c.cy])); ctx.stroke(); }
      } else drawPieces(ctx, pezzi, s, tema);
      if (s * 1000 < FLY) disegnaSagoma(1);   // resta davanti ai pezzi mentre la figura vera si scopre
      if (s * 1000 < FLY) return requestAnimationFrame(frame);
      finali = pezzi;   // fine: i frammenti restano dove sono
      document.documentElement.style.overflow = '';
      el.classList.remove('intro', 'go', 'urto', 'scossa');
      ctx.clearRect(0, 0, W, H);
      drawPieces(ctx, pezzi, 99, tema);
    };
    requestAnimationFrame(frame);
  };
  foglioPronto(tema).then(start);
};
