// Apertura della Home: la sagoma nera, grande, sbatte contro una lastra di vetro verde (dietro di lei) e la manda in frantumi.
// I frammenti non cadono: si spargono dietro la figura, rimpiccioliti come stelle, e restano lì (anche quando si torna alla Home).
const SLAM = 792;            // ms: istante dell'urto (coincide con la fine dello schiacciamento in styles.css)
const HOLD = 75;             // ms: il vetro crepato resta un attimo fermo prima di esplodere
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (p) => 1 - (1 - p) ** 3;

let finali = null;           // frammenti e schegge nella posizione finale, per ridisegnarli alle visite successive

const grad = (ctx, H, a, k = 1) => {   // sfumatura del vetro: dal verde intenso a quello dei pulsanti
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(0,255,87,${.3 * a * k})`); g.addColorStop(1, `rgba(25,211,138,${.24 * a * k})`);
  return g;
};
const path = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };

// Disegna tutti i pezzi a un certo punto del volo (p = 1: posizione finale).
const drawPieces = (ctx, H, { cells, bits }, s) => {
  for (const c of cells) {
    const p = ease(clamp((s - c.delay) / c.dur, 0, 1)), sc = 1 + (c.sc - 1) * p;
    ctx.save();
    ctx.translate(c.cx + (c.tx - c.cx) * p, c.cy + (c.ty - c.cy) * p); ctx.rotate(c.rot * p); ctx.scale(sc, sc);
    path(ctx, c.pts); ctx.fillStyle = grad(ctx, H, 1, 1 + (c.a - 1) * p); ctx.fill();
    ctx.strokeStyle = `rgba(190,255,220,${.75 - .3 * p})`; ctx.lineWidth = 1.2 / sc; ctx.stroke();
    ctx.restore();
  }
  for (const b of bits) {
    const p = ease(clamp((s - b.delay) / b.dur, 0, 1)), sc = 1 + (b.sc - 1) * p;
    ctx.save(); ctx.globalAlpha = 1 + (b.a - 1) * p;
    ctx.translate(b.x + (b.tx - b.x) * p, b.y + (b.ty - b.y) * p); ctx.rotate(b.r + b.w * p); ctx.scale(sc, sc);
    ctx.fillStyle = b.col; ctx.shadowColor = '#00ff57'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(0, -b.s); ctx.lineTo(b.s * .6, b.s * .5); ctx.lineTo(-b.s * .5, b.s * .3); ctx.closePath(); ctx.fill();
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

// Visite successive alla Home: i frammenti sono già sparsi dietro la figura.
export const ripristinaVetri = (el) => {
  if (!finali) return;
  const { cv, ctx, H } = makeCanvas(el);
  cv.classList.add('vetri-in');   // compaiono con una dissolvenza leggera
  drawPieces(ctx, H, finali, 99);
};

export const playIntro = (el) => {
  const start = () => {
    if (!el.isConnected) return requestAnimationFrame(start);   // aspetta che la Home sia in pagina
    const { cv, ctx, W, H } = makeCanvas(el);

    // Punto d'urto: il petto della sagoma nella sua posizione finale.
    const hero = el.querySelector('.hero').getBoundingClientRect();
    const ix = hero.left + hero.width / 2, iy = hero.top + 46 + (hero.width * 700 / 613) * 0.42;

    // Lastra divisa in celle a raggiera (vertici condivisi, quindi senza buchi).
    const D = Math.hypot(Math.max(ix, W - ix), Math.max(iy, H - iy)) * 1.05;
    const radii = [0, .07, .16, .3, .5, 1.05], N = 18;
    const grid = radii.map((r, i) => Array.from({ length: N }, (_, j) => {
      if (i === 0) return [ix, iy];
      const a = ((j + rnd(-.3, .3)) / N) * Math.PI * 2, rr = D * r * (i === radii.length - 1 ? 1 : rnd(.85, 1.15));
      return [ix + Math.cos(a) * rr, iy + Math.sin(a) * rr];
    }));
    // Dove va a fermarsi un pezzo: lungo la sua direzione dal punto d'urto, a una distanza qualsiasi fino al bordo dello schermo.
    // Così i frammenti si spargono su tutta la schermata, uguali per tutte le schermate (nessun cambio di disposizione passando dall'una all'altra).
    const meta = (x, y) => {
      const dx = x - ix, dy = y - iy, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const maxT = Math.min(ux > 0 ? (W - 10 - ix) / ux : ux < 0 ? (10 - ix) / ux : Infinity, uy > 0 ? (H - 10 - iy) / uy : uy < 0 ? (10 - iy) / uy : Infinity);
      const t = Math.max(d, maxT * rnd(.2, 1));
      return [ix + ux * t, iy + uy * t];
    };
    const cells = [];
    for (let i = 0; i < radii.length - 1; i++) for (let j = 0; j < N; j++) {
      const j2 = (j + 1) % N, q = [grid[i][j], grid[i][j2], grid[i + 1][j2], grid[i + 1][j]];
      const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
      const pts = q.map(([x, y]) => [x - cx, y - cy]), size = Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));
      const [tx, ty] = meta(cx, cy);
      cells.push({ pts, cx, cy, tx, ty, rot: rnd(-3, 3), sc: Math.min(1, rnd(6, 18) / size), a: rnd(.5, 1.1), delay: rnd(0, .15), dur: rnd(1.2, 1.8) });
    }
    // Piccole schegge luminose che schizzano dal punto d'urto e restano come stelle.
    const bits = Array.from({ length: 90 }, () => {
      const t = Math.random(), a = rnd(0, Math.PI * 2), [tx, ty] = meta(ix + Math.cos(a), iy + Math.sin(a));
      return { x: ix, y: iy, tx, ty,
        r: rnd(0, 6), w: rnd(-6, 6), s: rnd(4, 11), sc: rnd(.3, .8), a: rnd(.45, 1), delay: rnd(0, .12), dur: rnd(.9, 1.5),
        col: `rgb(${Math.round(t * 25)},${Math.round(255 - t * 44)},${Math.round(87 + t * 51)})` };
    });
    const pezzi = { cells, bits }, FLY = 1850;

    const pane = () => {   // lastra verde con un riflesso in diagonale
      ctx.fillStyle = grad(ctx, H, 1, .9); ctx.fillRect(0, 0, W, H);
      const r = ctx.createLinearGradient(0, 0, W, H * .6);
      r.addColorStop(.25, 'rgba(255,255,255,0)'); r.addColorStop(.4, 'rgba(255,255,255,.1)'); r.addColorStop(.5, 'rgba(255,255,255,0)');
      ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
    };

    document.documentElement.style.overflow = 'hidden';   // la sagoma grande non deve far scorrere la pagina
    el.classList.add('go');
    const t0 = performance.now();
    let scossa = false;
    const frame = (now) => {
      const t = now - t0;
      ctx.clearRect(0, 0, W, H);
      if (t < SLAM) { pane(); return requestAnimationFrame(frame); }
      if (!scossa) { scossa = true; el.classList.add('scossa'); }
      const fl = Math.max(0, 1 - (t - SLAM) / 217);   // lampo all'urto
      const s = (t - SLAM - HOLD) / 1000 * 1.44;   // volo dei frammenti: 44% più veloce dell'originale (due ritocchi del 20%)
      if (s < 0) {   // vetro crepato, fermo
        pane(); ctx.strokeStyle = 'rgba(210,255,230,.85)'; ctx.lineWidth = 1.2;
        for (const c of cells) { path(ctx, c.pts.map(([x, y]) => [x + c.cx, y + c.cy])); ctx.stroke(); }
      } else drawPieces(ctx, H, pezzi, s);
      if (fl > 0) {
        const g = ctx.createRadialGradient(ix, iy, 0, ix, iy, 260);
        g.addColorStop(0, `rgba(220,255,235,${.9 * fl})`); g.addColorStop(1, 'rgba(0,255,87,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      if (s * 1000 < FLY) return requestAnimationFrame(frame);
      finali = pezzi;   // fine: i frammenti restano dove sono
      document.documentElement.style.overflow = '';
      el.classList.remove('intro', 'go', 'scossa');
    };
    requestAnimationFrame(frame);
  };
  start();
};
