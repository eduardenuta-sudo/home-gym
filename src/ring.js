// Rotella segmentata del timer: 60 segmenti su 270°, dal blu al viola, al rosa, all'arancio.

const STOPS = [
  [0, [61, 139, 255]], [0.3, [138, 91, 255]], [0.55, [214, 59, 212]],
  [0.78, [255, 45, 111]], [1, [255, 150, 30]],
];

const colorAt = (t) => {
  for (let i = 0; i < STOPS.length - 1; i++) {
    const [t0, c0] = STOPS[i];
    const [t1, c1] = STOPS[i + 1];
    if (t <= t1) {
      const u = (t - t0) / (t1 - t0);
      return c0.map((v, k) => Math.round(v + (c1[k] - v) * u));
    }
  }
  return STOPS[STOPS.length - 1][1];
};

const N = 60;
const SIZE = 240;

export const createRing = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  svg.setAttribute('width', '100%');
  svg.classList.add('ring');
  const c = SIZE / 2;
  const lines = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const ang = ((135 + 270 * t) * Math.PI) / 180;
    const l = document.createElementNS(ns, 'line');
    l.setAttribute('x1', (c + c * 0.78 * Math.cos(ang)).toFixed(1));
    l.setAttribute('y1', (c + c * 0.78 * Math.sin(ang)).toFixed(1));
    l.setAttribute('x2', (c + c * 0.97 * Math.cos(ang)).toFixed(1));
    l.setAttribute('y2', (c + c * 0.97 * Math.sin(ang)).toFixed(1));
    l.setAttribute('stroke-width', (SIZE / 70).toFixed(1));
    l.setAttribute('stroke-linecap', 'round');
    svg.append(l);
    lines.push({ el: l, color: `rgb(${colorAt(t).join(',')})`, t });
  }
  // fraction 0..1: quanti segmenti restano accesi
  const set = (fraction) => {
    for (const { el, color, t } of lines) el.setAttribute('stroke', t <= fraction ? color : '#34363c');
  };
  set(1);
  return { el: svg, set };
};
