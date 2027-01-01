// L'omino in 3D che ruota e respira, con i muscoli colorati. Un solo motore grafico disegna tutti gli omini della pagina,
// uno alla volta, e copia ciascuno sulla sua tela: l'iPhone regge pochi motori aperti insieme.
const RAD = Math.PI / 180;
const GIRO = 0.55;             // velocità: un giro in circa 11 secondi
const PAUSA = 10_000;          // dopo il tocco resta fermo 10 secondi, poi riprende a girare
const DITO = 0.011;            // quanto gira per ogni punto di trascinamento (il piccolo il doppio: ha meno spazio)
const ATTRITO = 3;             // quanto in fretta si spegne la spinta data col dito (più alto = si ferma prima)
const SPINTA_MAX = 14;         // radianti al secondo: anche un colpo forte resta guardabile
const BATTITO = 1.5;           // secondi di una pulsazione dei muscoli allenati, dopo il tocco
const CENTRO = .84, MEZZA = .93;   // la tela inquadra da sotto il cerchio a sopra la testa
// Rosso, arancione e verde della vista Serie. `base`: muscoli che non si contano. `luce`: quanto brillano.
const TINTA = { fondo: '#1f1d1c', base: '#8a8580', osso: '#6b6660', pelle: '#8a8580', orlo: '#ffe2d6', cerchio: '#19e06a', livelli: ['#8a8580', '#ff8a00', '#19e06a'], luce: [.05, .10, .16] };

// Scheletro: padre e perno di ogni osso. 0 bacino, 1 busto, 2 testa; poi, per lato: spalla, braccio, avambraccio, coscia, gamba, piede, mano; 17-18 avambraccio basso.
const PADRE = [-1, 0, 1, 1, 3, 4, 0, 6, 7, 17, 1, 10, 11, 0, 13, 14, 18, 5, 12];
const PERNI = [[0, .95, -.02], [0, 1.02, -.03], [0, 1.44, -.03]];
[1, -1].forEach((s, l) => [[.02, 1.40, 0], [.194, 1.385, -.028], [.262, 1.10, -.045], [.097, .865, -.015], [.097, .44, -.02], [.087, .075, -.045]]
  .forEach(([x, y, z], k) => { PERNI[3 + l * 7 + k] = [x * s, y, z]; }));
PERNI[17] = [.262, 1.10, -.045]; PERNI[18] = [-.262, 1.10, -.045];

const leggi = async (T, file) => {
  const r = await fetch(file);
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const b = await r.arrayBuffer(), lung = new DataView(b).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, lung)));
  let o = 4 + lung;
  const prendi = (C, n) => { const a = new C(b.slice(o, o + n * C.BYTES_PER_ELEMENT)); o += n * C.BYTES_PER_ELEMENT; return a; };
  const allarga = (a, [lo, amp]) => Float32Array.from(a, (v, i) => lo[i % lo.length] + (v / 65535) * amp[i % lo.length]);
  const pos = allarga(prendi(Uint16Array, H.n * 3), H.pos), fibra = allarga(prendi(Uint16Array, H.n * 2), H.fibra), indici = prendi(Uint16Array, H.i);
  const geo = new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(indici, 1));
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('fibra', new T.BufferAttribute(fibra, 2));
  geo.setAttribute('normal', new T.BufferAttribute(prendi(Int8Array, H.n * 3), 3, true));
  geo.setAttribute('skinIndex', new T.BufferAttribute(prendi(Uint8Array, H.n * 4), 4));
  geo.setAttribute('skinWeight', new T.BufferAttribute(prendi(Uint8Array, H.n * 4), 4, true));
  geo.setAttribute('gruppo', new T.BufferAttribute(prendi(Uint8Array, H.n * 3), 3));
  return { geo, H };
};

// Materiale: colore per muscolo, striature delle fibre, bordo in controluce, sfumatura verso la pelle a polsi, caviglie e collo.
const materiale = (T, U, N) => {
  const mat = new T.MeshStandardMaterial({ roughness: .46, metalness: .12, side: T.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 fibra;attribute vec3 gruppo;varying vec2 vF;varying vec3 vG;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=fibra;vG=gruppo;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vF;varying vec3 vG;uniform vec3 uC[${N}];uniform float uE[${N}];uniform vec3 uM[4];uniform vec3 uB;
float h2(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.35);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fib(vec2 f){return .62*vn(vec2(f.x*620.,f.y*9.))+.38*vn(vec2(f.x*1500.+7.,f.y*22.));}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
int g=int(vG.x+.5),m=int(vG.y+.5);float pl=m==3?0.:smoothstep(0.,1.,clamp(vG.z/255.,0.,1.));float fb=m==1?mix(fib(vF),.55,pl*.75):.55;
vec3 col=g>0?uC[g]:uM[m];diffuseColor.rgb=mix(col*(m==1?mix(.5,1.22,fb):1.),uM[3]*mix(.82,1.08,fb),pl);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(m==3)roughnessFactor=.58;if(m==2)roughnessFactor=.7;roughnessFactor=mix(roughnessFactor,.58,pl);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float orlo=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.2);totalEmissiveRadiance+=uB*orlo*(m==0?0.:.34);if(g>0)totalEmissiveRadiance+=col*uE[g]*(.55+.6*fb)*(1.-pl);`);
  };
  return mat;
};

const crea = async () => {
  const [T, grande, piccolo] = await import('./three.module.min.js').then(async (T) => [T, ...await Promise.all([leggi(T, 'modelli/omino-grande.bin'), leggi(T, 'modelli/omino-piccolo.bin')])]);
  const { gruppi, polso } = grande.H, N = gruppi.length;
  const U = { uC: { value: gruppi.map(() => new T.Color()) }, uE: { value: new Float32Array(N) }, uM: { value: [TINTA.fondo, TINTA.base, TINTA.osso, TINTA.pelle].map((c) => new T.Color(c)) }, uB: { value: new T.Color(TINTA.orlo) } };
  const colori = TINTA.livelli.map((c) => new T.Color(c));

  // Scheletro
  const perni = PERNI.slice();
  perni[9] = polso; perni[16] = [-polso[0], polso[1], polso[2]];
  const ossa = perni.map(() => new T.Bone());
  ossa.forEach((x, i) => { const p = PADRE[i], q = perni[i], r = p < 0 ? [0, 0, 0] : perni[p]; x.position.set(q[0] - r[0], q[1] - r[1], q[2] - r[2]); if (p >= 0) ossa[p].add(x); });
  const asse = [1, -1].map((s, l) => new T.Vector3(...perni[9 + l * 7]).sub(new T.Vector3(...perni[5 + l * 7])).normalize());

  const scena = new T.Scene(), giro = new T.Group(), mat = materiale(T, U, N);
  scena.add(giro); giro.add(ossa[0]); giro.updateMatrixWorld(true);
  const scheletro = new T.Skeleton(ossa);
  const corpi = [grande, piccolo].map(({ geo }) => { const c = new T.SkinnedMesh(geo, mat); c.bind(scheletro, new T.Matrix4()); c.frustumCulled = false; giro.add(c); return c; });
  const luce = (c, i, x, y, z) => { const l = new T.DirectionalLight(c, i); l.position.set(x, y, z); scena.add(l); };
  scena.add(new T.HemisphereLight('#dfe9ff', '#0a0c0b', 1));
  luce('#ffffff', 3.1, -1.6, 2.6, 2.6); luce('#ffffff', .7, 2.4, .6, 1.8); luce(TINTA.orlo, 1.5, 2.2, 1.6, -2.4); luce(TINTA.orlo, 1.1, -2.4, 1.2, -2.2);

  const cerchio = new T.Mesh(new T.RingGeometry(.298, .314, 72), new T.MeshBasicMaterial({ color: TINTA.cerchio, transparent: true, opacity: .8, side: T.DoubleSide }));
  cerchio.rotation.x = -Math.PI / 2; scena.add(cerchio);

  const ren = new T.WebGLRenderer({ antialias: true, alpha: true });
  ren.setPixelRatio(1); ren.toneMapping = T.NeutralToneMapping; ren.toneMappingExposure = .92;
  ren.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());   // l'iPhone può toglierlo in sottofondo: al rientro si rifà da solo
  const cam = new T.PerspectiveCamera(24, 1, .1, 20);
  let largo = 0, alto = 0;

  // Posa a riposo: respiro, testa che si guarda intorno, braccia rilassate con i palmi verso le gambe.
  const posa = (t) => {
    const respiro = Math.sin(t * 1.7);
    ossa[1].rotation.set(respiro * .7 * RAD, Math.sin(t * .55) * .03, 0); ossa[1].scale.setScalar(1 + respiro * .006);
    ossa[2].rotation.y = Math.sin(t * .42) * .16;
    [[1, 3], [-1, 10]].forEach(([s, B], l) => {
      const f = Math.sin(t * 1.1 + s) * 1.4 * (t ? 1 : 0);
      ossa[B].rotation.z = s * respiro * .8 * RAD;
      ossa[B + 1].rotation.set(f * RAD, 0, s * 4 * RAD);
      ossa[B + 2].rotation.x = (f - 9) * RAD;
      ossa[17 + l].quaternion.setFromAxisAngle(asse[l], s * 66 * RAD);
      ossa[B + 6].rotation.x = -4 * RAD;
    });
  };

  // Disegna un omino sulla sua tela. `battito` (0–1): quanto si abbassa il colore dei muscoli allenati (sono già al massimo: più accesi non si noterebbe).
  const disegna = (cv, livelli, piccola, angolo, t, battito = 0) => {
    const w = cv.width, h = cv.height;
    if (w > largo || h > alto) { largo = Math.max(largo, w); alto = Math.max(alto, h); ren.setSize(largo, alto, false); }
    gruppi.forEach((g, i) => { if (!g) return; const l = livelli[g] ?? 0; const k = l ? 1 - battito * .5 : 1; U.uC.value[i].copy(colori[l]).multiplyScalar(k); U.uE.value[i] = TINTA.luce[l]; });
    corpi[0].visible = !piccola; corpi[1].visible = piccola;
    posa(t); giro.rotation.y = angolo;
    cam.aspect = w / h; cam.position.set(0, CENTRO + .16, MEZZA / Math.tan(12 * RAD)); cam.lookAt(0, CENTRO, 0); cam.updateProjectionMatrix();
    ren.setViewport(0, 0, w, h); ren.setScissor(0, 0, w, h); ren.setScissorTest(true);
    ren.render(scena, cam);
    const x = cv.getContext('2d');
    x.clearRect(0, 0, w, h);
    x.drawImage(ren.domElement, 0, alto - h, w, h, 0, 0, w, h);   // la vista sta in basso a sinistra
  };
  return { disegna, cerchio, perso: () => ren.getContext().isContextLost() };
};

let promessa = null;
// Carica il motore e i modelli in anticipo, così la schermata Inizia li trova pronti. Se fallisce si riprova la volta dopo.
export const preparaOmino = () => (promessa ??= crea().catch((e) => { promessa = null; throw e; }));

const viste = new Set();
let motore = null, gira = false, prima = 0, conta = 0;
const fermo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Un passo nel tempo: gira da solo, tranne mentre lo si tocca e nei 10 secondi dopo. Riparte dolcemente.
// Lasciandolo con una spinta continua a girare e rallenta; i 10 secondi contano da quando si è fermato.
export const avanza = (v, dt, ora) => {
  if (v.dito == null && v.spinta !== 0) {
    v.angolo += v.spinta * dt;
    v.spinta *= Math.exp(-dt * ATTRITO);
    if (Math.abs(v.spinta) < .04) v.spinta = 0;
    v.fermoFino = ora + PAUSA;
  }
  const toccato = v.dito != null || ora < v.fermoFino;
  v.vel = toccato ? 0 : v.vel + (GIRO - v.vel) * Math.min(1, dt * 2);
  v.angolo += v.vel * dt;
  v.t += dt;
  v.acceso += ((toccato ? 1 : 0) - v.acceso) * Math.min(1, dt * 5);
  v.fase = v.acceso < .01 ? 0 : v.fase + dt;   // ogni tocco comincia dal colore normale
  v.battito = v.acceso * (.5 - .5 * Math.cos((v.fase / BATTITO) * 2 * Math.PI));
};
export const nuovaVista = (piccola = false) => ({ piccola, angolo: 0, vel: GIRO, t: 0, dito: null, spinta: 0, fermoFino: 0, acceso: 0, fase: 0, battito: 0 });

// Trascinando in orizzontale si gira l'omino; in verticale la pagina scorre come sempre (touch-action in styles.css).
const ascolta = (v) => {
  const { cv } = v;
  let partito = 0, ultimo = 0;
  cv.addEventListener('pointerdown', (e) => { if (v.dito != null) return; v.dito = e.pointerId; v.spinta = 0; v.x = e.clientX; ultimo = e.timeStamp; partito = e.timeStamp; cv.setPointerCapture?.(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== v.dito) return;
    const gira = (e.clientX - v.x) * DITO * (v.piccola ? 2 : 1), dt = Math.max(1, e.timeStamp - ultimo) / 1000;
    v.angolo += gira; v.x = e.clientX; ultimo = e.timeStamp; v.fatta = false;
    v.spinta = Math.max(-SPINTA_MAX, Math.min(SPINTA_MAX, .6 * (gira / dt) + .4 * v.spinta));   // velocità del dito, senza strappi
  });
  const lascia = (e) => {
    if (e.pointerId !== v.dito) return;
    v.dito = null;
    if (e.type === 'pointercancel' || e.timeStamp - ultimo > 80 || fermo()) v.spinta = 0;   // dito già fermo prima di lasciare: nessuna spinta
    v.fermoFino = e.type === 'pointercancel' && e.timeStamp - partito < 300 ? 0 : performance.now() + PAUSA;   // stava solo scorrendo la pagina
  };
  cv.addEventListener('pointerup', lascia);
  cv.addEventListener('pointercancel', lascia);
};

const misura = (v) => {
  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(v.cv.clientWidth * dpr), h = Math.round(v.cv.clientHeight * dpr);
  if (!w || !h) return false;
  if (v.cv.width !== w || v.cv.height !== h) { v.cv.width = w; v.cv.height = h; v.fatta = false; }
  return true;
};

const ciclo = (ora) => {
  const dt = Math.min(.05, (ora - prima) / 1000);
  prima = ora; conta += 1;
  let k = 0;
  for (const v of viste) {
    if (!v.cv.isConnected) { if (v.inPagina || ora - v.nata > 10_000) viste.delete(v); continue; }   // pagina cambiata: non si disegna più
    v.inPagina = true;
    const turno = v.piccola && v.dito == null ? (conta + k++) % 2 === 0 : true;   // i piccoli a fotogrammi alterni, per non scaldare il telefono
    const apertura = v.cv.closest('.intro:not(.urto)');         // durante l'apertura si vede solo la sagoma: basta una posa pronta
    if (!v.cv.closest('.intro') && !fermo()) avanza(v, dt, ora);
    if (v.fatta && (!turno || apertura || fermo() || !v.visibile)) continue;
    if (motore.perso() || !misura(v)) continue;
    motore.disegna(v.cv, v.livelli, v.piccola, v.angolo, v.t, v.battito);
    v.fatta = true; v.cv.classList.add('pronto');
  }
  if (viste.size) requestAnimationFrame(ciclo); else gira = false;
};

// Una tela con l'omino. `livelli`: { muscolo: 0 grigio, 1 arancione, 2 verde }; quelli che mancano sono grigi.
// `riserva`: chiamata se il 3D non parte su questo telefono.
export const creaOmino = (cv, livelli, { piccola = false, riserva } = {}) => {
  const v = { ...nuovaVista(piccola), cv, livelli, nata: performance.now(), visibile: true, fatta: false, inPagina: false };
  ascolta(v);
  new IntersectionObserver((e) => { v.visibile = e.at(-1).isIntersecting; }).observe(cv);
  preparaOmino().then((m) => {
    motore = m; viste.add(v); v.nata = performance.now();
    if (!gira) { gira = true; prima = performance.now(); requestAnimationFrame(ciclo); }
  }).catch((e) => { console.error(e); riserva?.(); });
};
