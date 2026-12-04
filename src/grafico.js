// Grafico a linee in SVG, come stringa. Logica pura. Il bagliore è fatto con tratti sovrapposti (su iPhone senza filtri).

const W = 340, H = 300, L = 44, R = 14, T = 16, B = 30, MARGINE_X = 8;
const FUCSIA = '#ff2bd6';

const tondo = (n) => Math.round(n * 1e6) / 1e6;
const testo = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const numero = (n) => String(n).replace('.', ',');

// Estremi tondi con un po' di margine e da 4 a 7 tacche, anche con un valore solo o tutti uguali.
export const scale = (values) => {
  const v = values.length ? values : [0];
  const min = Math.min(...v);
  const max = Math.max(...v);
  const ampiezza = max - min || Math.max(Math.abs(max) * 0.2, 4);
  const da = min >= 0 ? Math.max(0, min - ampiezza * 0.15) : min - ampiezza * 0.15;
  const a = max + ampiezza * 0.15;
  for (let potenza = 10 ** Math.floor(Math.log10(a - da) - 2); ; potenza *= 10) {
    for (const base of [1, 2, 2.5, 5]) {
      const passo = base * potenza;
      const lo = tondo(Math.floor(da / passo) * passo);
      let n = Math.ceil(tondo((a - lo) / passo));
      if (n > 6) continue;
      n = Math.max(n, 3);
      const ticks = Array.from({ length: n + 1 }, (_, i) => tondo(lo + i * passo));
      return { lo, hi: ticks.at(-1), ticks };
    }
  }
};

export const pickLabels = (labels, max = 6) =>
  labels.length <= max ? labels : Array.from({ length: max }, (_, i) => labels[Math.round((i * (labels.length - 1)) / (max - 1))]);

const f = ([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`;

// Un comando per ogni tratto. Curva monotona: morbida, ma non va mai oltre i valori veri.
const tratti = (xy) => {
  const d = xy.slice(1).map(([x, y], i) => (x === xy[i][0] ? null : (y - xy[i][1]) / (x - xy[i][0])));
  const t = xy.map((_, i) => {
    if (i === 0) return d[0] ?? 0;
    if (i === xy.length - 1) return d[i - 1] ?? 0;
    const [a, b] = [d[i - 1], d[i]];
    return a == null || b == null || a * b <= 0 ? 0 : 2 / (1 / a + 1 / b);
  });
  return d.map((pendenza, i) => {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[i + 1];
    if (pendenza == null) return `L${f([x2, y2])}`;
    const h = (x2 - x1) / 3;
    return `C${f([x1 + h, y1 + t[i] * h])} ${f([x2 - h, y2 - t[i + 1] * h])} ${f([x2, y2])}`;
  });
};

export const curvePath = (xy) => (xy.length ? `M${f(xy[0])}${tratti(xy).join('')}` : '');

const STRATI = {
  piena: [[14, 0.07], [8, 0.14], [5, 0.28], [2.8, 1]],
  sottile: [[6, 0.16], [2.4, 0.95]],
  tratteggio: [[5, 0.16], [2.2, 0.9]],
};

const SFONDO = '#0b0c10';

const disegnaSerie = ({ color, thin, points }, X, Y, raggio = thin ? 3.2 : 4.2) => {
  const xy = points.map((p) => [X(p.x), Y(p.y)]);
  const comandi = tratti(xy);
  // Tratti vicini dello stesso tipo in un percorso solo, così il bagliore non si accumula sui punti.
  const pezzi = [];
  comandi.forEach((c, i) => {
    const dashed = !!points[i + 1].dashedBefore;
    const ultimo = pezzi.at(-1);
    if (ultimo && ultimo.dashed === dashed) ultimo.d += c;
    else pezzi.push({ dashed, d: `M${f(xy[i])}${c}` });
  });
  const linee = pezzi.map(({ dashed, d }) => STRATI[dashed ? 'tratteggio' : thin ? 'sottile' : 'piena']
    .map(([w, o]) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-opacity="${o}" stroke-linecap="round"${dashed ? ' stroke-dasharray="4 7"' : ''}/>`).join('')).join('');
  const punti = xy.map(([x, y], i) => (points[i].ghost ? '' : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${raggio}" fill="${points[i].vuoto ? SFONDO : '#fff'}" stroke="${color}" stroke-width="2.4"/>`)).join('');
  return linee + punti;
};

// series: [{ color, thin, points: [{ x, y, dashedBefore, ghost, vuoto }] }] (ghost: solo collegamento, senza pallino; vuoto: pallino vuoto, per i valori stimati) (l'ultima sta sopra) · xLabels: [{ x, text }] · target: { y, label }
export const lineChart = ({ series, xLabels, target, formatoY = numero }) => {
  const tutti = series.flatMap((s) => s.points);
  const xs = [...tutti.map((p) => p.x), ...xLabels.map((l) => l.x)];
  const x0 = xs.length ? Math.min(...xs) : 0;
  const x1 = xs.length ? Math.max(...xs) : 0;
  const { lo, hi, ticks } = scale([...tutti.map((p) => p.y), ...(target ? [target.y] : [])]);
  const X = (x) => (x1 === x0 ? (L + W - R) / 2 : L + MARGINE_X + ((x - x0) / (x1 - x0)) * (W - L - R - 2 * MARGINE_X));
  const Y = (y) => T + ((hi - y) / (hi - lo)) * (H - T - B);

  const griglia = ticks.map((v) => `<line x1="${L}" y1="${Y(v).toFixed(1)}" x2="${W - R}" y2="${Y(v).toFixed(1)}" stroke="#7fe9ff" stroke-opacity=".1"/>`
    + `<text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="g-ax">${testo(formatoY(v))}</text>`).join('');
  const asseX = xLabels.map((l) => `<text x="${X(l.x).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="g-ax">${testo(l.text)}</text>`).join('');
  const soglia = target
    ? `<line x1="${L}" y1="${Y(target.y).toFixed(1)}" x2="${W - R}" y2="${Y(target.y).toFixed(1)}" stroke="${FUCSIA}" stroke-width="2" stroke-dasharray="3 5"/>`
      + `<text x="${L + 4}" y="${(Y(target.y) - 7).toFixed(1)}" class="g-rec">${testo(target.label)}</text>`
    : '';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Grafico dei progressi">${griglia}${soglia}${asseX}${series.map((s) => `<g class="serie" data-id="${testo(s.id ?? '')}">${disegnaSerie(s, X, Y)}</g>`).join('')}</svg>`;
};

// Grafico piccolo per i riquadri: solo la linea (viewBox 150×94), niente assi; la riga dello zero se c'è.
export const miniChart = ({ points, color }) => {
  const xs = points.map((p) => p.x);
  const x0 = xs.length ? Math.min(...xs) : 0;
  const x1 = xs.length ? Math.max(...xs) : 0;
  const { lo, hi } = scale([...points.map((p) => p.y), 0]);
  const X = (x) => (x1 === x0 ? 75 : 12 + ((x - x0) / (x1 - x0)) * 126);
  const Y = (y) => 12 + ((hi - y) / (hi - lo)) * 68;
  const zero = lo < 0 && hi > 0
    ? `<line x1="12" y1="${Y(0).toFixed(1)}" x2="138" y2="${Y(0).toFixed(1)}" stroke="#7fe9ff" stroke-opacity=".28"/>` : '';
  return `<svg viewBox="0 0 150 94" width="100%" aria-hidden="true">${zero}${disegnaSerie({ color, thin: true, points }, X, Y, 2.6)}</svg>`;
};

