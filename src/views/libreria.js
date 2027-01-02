import { h, icon, modal, uid } from '../ui.js';
import { LIBRERIA, FAMIGLIE } from '../libreria-dati.js';
import { RUOLI_LIBRO } from '../ruoli-dati.js';
import { DELTOIDI, gruppiMuscolo } from '../ruoli.js';

// Libreria degli esercizi del libro «Chinesiologia Applicata all'Allenamento».
// Ogni voce è un esercizio (es. «Panca piana») con le sue modalità (bilanciere, manubri…); ogni modalità ha la sua scheda del libro.
export const GRUPPI = ['Petto', 'Schiena', 'Spalle', 'Bicipiti', 'Tricipiti', 'Gambe', 'Addome'];

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const imgSrc = (e, n) => `img/libreria/${String(e.pagina).padStart(3, '0')}_${n}.webp`;
const scheda = (pagina) => LIBRERIA.find((e) => e.pagina === pagina) ?? null;
export const trovaFamiglia = (nome) => FAMIGLIE.find((f) => norm(f.nome) === norm(nome)) ?? null;
// Cerca per nome dell'esercizio o della modalità; restituisce coppie {fam, modalita}, una per modalità trovata.
export const cercaInLibreria = (testo) => {
  const q = norm(testo);
  if (!q) return [];
  return FAMIGLIE.flatMap((f) => {
    const tutte = norm(f.nome).includes(q);
    return f.varianti.filter((v) => tutte || norm(v.modalita).includes(q)).map((v) => ({ fam: f, modalita: v.modalita }));
  });
};
// Dati con cui l'app crea l'esercizio: muscolo e sinergici della prima modalità, modalità = tutte quelle del libro.
// Quando l'esercizio nasce dalla libreria ha solo la modalità scelta: le altre si aggiungono quando le scegli.
export const datiEsercizio = (fam, modalita) => {
  const v = fam.varianti.find((x) => norm(x.modalita) === norm(modalita)) ?? fam.varianti[0];
  const s = scheda(v.pagina);
  const r = RUOLI_LIBRO.find((x) => x.nome === fam.nome);
  return { name: fam.nome, muscleTarget: s.app.muscleTarget, synergists: s.app.synergists ?? [], modes: [v.modalita], libFamiglia: fam.nome, ...(r ? { ruoli: { primari: [...r.primari], secondari: [...r.secondari] } } : {}) };
};
// Nomi con cui l'esercizio può già esistere nell'app, dal più preciso.
export const nomiEsistenti = (fam, modalita) => {
  const v = fam.varianti.find((x) => norm(x.modalita) === norm(modalita));
  return [v?.esistente, fam.nome, ...(fam.alias ?? [])].filter(Boolean);
};

// Esercizio dell'app per una scelta della libreria: quello che hai già con quel nome (storico intatto, gli si aggiunge la modalità)
// oppure uno nuovo con muscolo e sinergici del libro (`nuovo`: va aggiunto all'elenco). Chi chiama lo salva.
export const esercizioDaLibreria = (fam, modalita, exList) => {
  const mod = modalita ?? fam.varianti[0].modalita;
  const dati = datiEsercizio(fam, mod);
  const nomi = nomiEsistenti(fam, mod).map(norm);
  let ex = exList.find((e) => e.libFamiglia === fam.nome) ?? nomi.map((n) => exList.find((e) => norm(e.name) === n)).find(Boolean);
  const nuovo = !ex;
  if (nuovo) ex = { id: uid('ex'), ...dati };
  else {
    if (!(ex.modes ?? []).some((m) => norm(m) === norm(dati.modes[0]))) ex.modes = [...(ex.modes ?? []), dati.modes[0]];
    ex.libFamiglia = ex.libFamiglia ?? fam.nome;
    if (!ex.ruoli && dati.ruoli) ex.ruoli = dati.ruoli;
  }
  return { ex, nuovo, modalita: dati.modes[0] };
};

// Gli esercizi per le spalle divisi per deltoide, secondo il muscolo primario di ogni modalità (chi ne allena due sta in tutte e due);
// quelli senza deltoide fra i primari sono per la cuffia dei rotatori. `voci`: coppie {f, v} (famiglia e variante).
export const sezioniSpalle = (voci) => {
  const capi = ({ v }) => String(scheda(v.pagina)?.muscoli?.primario ?? '').split(',').flatMap(gruppiMuscolo).filter((g) => DELTOIDI.includes(g));
  return [
    ...DELTOIDI.map((d) => ({ titolo: d.replace('Delt.', 'Deltoidi'), voci: voci.filter((x) => capi(x).includes(d)) })),
    { titolo: 'Cuffia dei rotatori', voci: voci.filter((x) => capi(x).length === 0) },
  ].filter((s) => s.voci.length);
};

const box = (titolo, ...kids) => h('div', { class: 'lib-box' }, titolo ? h('h2', { class: 'lib-h' }, titolo) : null, ...kids);
const righe = (voci) => voci.map((v) => h('p', {}, v.e ? h('b', {}, `${v.e}: `) : null, v.t));

// Corpo della scheda di una modalità.
const corpo = (e) => {
  const m = e.muscoli ?? {};
  const mus = [['primario', 'Primario'], ['secondario', 'Secondari'], ['stabilizzatori', 'Stabilizzatori']]
    .filter(([k]) => m[k]).map(([k, lab]) => h('p', {}, h('b', { class: 'lib-m' }, `${lab}: `), m[k]));
  const due = e.immagini === 2;
  const figura = (n, didascalia) => h('div', { class: `lib-im${e.omino ? ' omino' : ''}` }, h('img', { src: imgSrc(e, n), alt: `${e.nome}: ${didascalia}`, loading: 'lazy' }), h('span', {}, didascalia));
  return [
    e.tipo ? h('p', { class: 'txt mute' }, e.tipo) : null,
    e.nota ? h('p', { class: 'txt mute lib-nota' }, e.nota) : null,
    box(null, ...mus),
    box(null, h('div', { class: due ? 'lib-imgs' : 'lib-imgs uno' }, due ? [figura(0, 'Posizione iniziale'), figura(1, 'Posizione finale')] : [figura(0, 'Posizione')]),
      e.avviso_immagini ? h('p', { class: 'txt mute lib-nota' }, `Attenzione: ${e.avviso_immagini}`) : null),
    box('Esecuzione', h('ul', {}, ...e.esecuzione.map((x) => h('li', {}, x))), e.esecuzione_nota ? h('p', { class: 'mute' }, e.esecuzione_nota) : null),
    e.movimenti?.length ? box('Movimenti articolari', ...righe(e.movimenti)) : null,
    e.reclutamento?.length ? box('Reclutamento muscolare', ...righe(e.reclutamento)) : null,
    e.errori?.length ? box('Errori comuni', h('ul', {}, ...e.errori.map((x) => h('li', {}, h('b', {}, x.t), x.d ? `: ${x.d}` : '')))) : null,
    h('p', { class: 'lib-fonte' }, e.fonte ?? `Fonte: Chinesiologia Applicata all'Allenamento, pag. ${e.pagina_stampata} · ${e.nome}`),
  ];
};

// Scheda di una modalità di un esercizio (es. «Panca piana · manubri»). `sceglie`, se c'è, aggiunge «Aggiungi alla scheda».
export const schedaEsercizio = (fam, { indietro, sceglie, modalita, testoIndietro = 'Libreria', testoScegli = 'Aggiungi alla scheda' } = {}) => {
  const v = fam.varianti.find((x) => norm(x.modalita) === norm(modalita)) ?? fam.varianti[0];
  const e = scheda(v.pagina);
  return h('div', { class: 'lib' },
    indietro ? h('button', { class: 'back', onclick: indietro }, icon('chevronLeft'), testoIndietro) : null,
    h('div', { class: 'cap' }, fam.gruppo),
    h('h1', { class: 'lib-tit' }, fam.nome, fam.varianti.length > 1 || v.modalita ? h('small', { class: 'lib-mod' }, ` · ${v.modalita}`) : null),
    ...corpo(e).filter(Boolean),
    sceglie ? h('button', { class: 'btn3d', onclick: () => sceglie(fam, v.modalita) }, h('span', { class: 'gymtxt' }, testoScegli)) : null);
};

// Finestra con l'elenco degli esercizi; toccandone uno si apre la scheda. Con `soloEsercizio` si apre direttamente quella scheda.
// Con `soloEsercizio`, «indietroA» è la scritta del pulsante indietro (la scheda da cui si arriva), che chiude la finestra.
export const apriLibreria = ({ sceglie, soloEsercizio, modalita, indietroA, testoScegli } = {}) => {
  let gruppo = null;
  let sezione = null;   // in «Spalle»: il deltoide aperto
  let testo = '';
  const sheet = h('div', { class: 'lib-sheet' });
  const m = modal(sheet);
  const chiudi = () => m.close();
  const apri = (fam, mod) => {
    sheet.replaceChildren(schedaEsercizio(fam, {
      testoScegli, indietro: soloEsercizio ? chiudi : disegna, modalita: mod, testoIndietro: soloEsercizio && indietroA ? indietroA : undefined,
      sceglie: sceglie ? (x, mod) => { chiudi(); sceglie(x, mod); } : null,
    }));
    m.sheet.scrollTop = 0;
  };
  const input = h('input', { class: 'input', placeholder: 'Cerca un esercizio', 'aria-label': 'Cerca un esercizio', oninput: (ev) => { testo = ev.target.value; lista(); } });
  const catene = h('div', { class: 'lib-gruppi' });
  const elenco = h('div', {});
  const lista = () => {
    catene.replaceChildren(...[null, ...GRUPPI].map((g) => h('button', { class: g === gruppo ? 'lib-chip on' : 'lib-chip', onclick: () => { gruppo = g; sezione = null; lista(); } }, g ?? 'Tutti')));
    const q = norm(testo);
    // Una riga per ogni modalità: «Panca piana · bilanciere», «Panca piana · manubri»…
    const trovati = FAMIGLIE.filter((f) => !gruppo || f.gruppo === gruppo)
      .flatMap((f) => f.varianti.map((v) => ({ f, v })))
      .filter(({ f, v }) => !q || norm(`${f.nome} ${v.modalita}`).includes(q));
    const riga = ({ f, v }) => {
      const e = scheda(v.pagina);
      return h('button', { class: `lib-riga${e.omino ? ' omino' : ''}`, onclick: () => apri(f, v.modalita) },
        h('img', { src: imgSrc(e, e.immagini === 2 ? 1 : 0), alt: '', loading: 'lazy' }),
        h('span', { class: 'lib-nm' }, `${f.nome} · ${v.modalita}`, h('small', {}, `${f.gruppo} · ${e.muscoli?.primario ?? ''}`)),
        icon('chevronRight'));
    };
    // «Spalle» si apre sui tre deltoidi; cercando per nome si vede l'elenco unico.
    const righeElenco = gruppo === 'Spalle' && !q
      ? sezioniSpalle(trovati).flatMap((s) => [
        h('button', { class: `lib-sez${sezione === s.titolo ? ' on' : ''}`, 'aria-expanded': String(sezione === s.titolo), onclick: () => { sezione = sezione === s.titolo ? null : s.titolo; lista(); } },
          h('b', {}, s.titolo), h('small', {}, `${s.voci.length}`), icon('chevronDown')),
        ...(sezione === s.titolo ? s.voci.map(riga) : [])])
      : trovati.map(riga);
    elenco.replaceChildren(...(righeElenco.length ? righeElenco : [h('p', { class: 'txt mute' }, 'Nessun esercizio trovato.')]));
  };
  const disegna = () => {
    sheet.replaceChildren(
      h('div', { class: 'lib-top' }, h('div', { class: 'cap' }, `Libreria esercizi · ${LIBRERIA.length}`), h('button', { class: 'mini-btn', onclick: chiudi }, 'Chiudi')),
      input, catene, elenco);
    lista();
    m.sheet.scrollTop = 0;
  };
  if (soloEsercizio) apri(soloEsercizio, modalita); else disegna();
  return { close: chiudi };
};
