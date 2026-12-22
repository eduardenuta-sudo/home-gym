// Andamento di forza degli esercizi: Riquadri (per muscolo) e Classifica. Toccando un esercizio si apre la sua pagina.
import { h, icon } from '../ui.js';
import { COLORI } from '../muscoli.js';
import { andamentoEsercizi } from '../esercizi-andamento.js';
import { formatDate } from '../domain.js';
import { miniChart } from '../grafico.js';
import { ripristinaVetri } from '../intro.js';

let ultimaVista = 'riquadri';
const GRIGIO = '#9aa7b5';
const colore = (g) => COLORI[g] ?? GRIGIO;
const percentuale = (v) => { const n = Math.round(v); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`; };
const freccia = (v) => {
  const n = Math.round(v);
  return h('span', { class: `mus-fr ${n > 0 ? 'su' : n < 0 ? 'giu' : ''}` }, icon(n > 0 ? 'arrowUp' : n < 0 ? 'arrowDown' : 'equal'));
};
const valore = (a) => (a.punti.length < 2 ? h('span', { class: 'mus-val' }, 'primo dato') : h('span', { class: 'mus-val' }, freccia(a.attuale), percentuale(a.attuale)));

export const renderEsercizi = async ({ db, navigate }) => {
  const [exercises, sessions] = await Promise.all([db.getAll('exercises'), db.getAll('sessions')]);
  const dati = andamentoEsercizi({ sessions, exercises }).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  const stato = { vista: ultimaVista };
  const corpo = h('div', { class: 'prog-corpo' });
  const apri = (a) => (e) => { e.currentTarget.classList.add('premuto'); setTimeout(() => navigate(`#/esercizio/${encodeURIComponent(a.id)}`), 260); };
  const nome = (a) => (a.modalita ? `${a.nome} · ${a.modalita}` : a.nome);

  const riquadri = () => {
    const gruppi = [...new Set(dati.map((a) => a.gruppo))].sort((a, b) => a.localeCompare(b, 'it'));
    return gruppi.map((g) => h('div', {},
      h('div', { class: 'cap prog-gruppo' }, g),
      h('div', { class: 'mus-griglia' }, dati.filter((a) => a.gruppo === g).map((a) => h('button', {
        class: 'mus-tile', style: `--c:${colore(g)}`, onclick: apri(a),
      }, h('span', { class: 'mus-nome mus-es' }, nome(a)), valore(a),
      h('div', { class: 'mus-mini', html: miniChart({ color: colore(g), points: a.punti.map((p, i, t) => ({ ...p, ghost: i !== t.length - 1 })) }) }))))));
  };

  const classifica = () => {
    const ordinati = [...dati].sort((x, y) => y.attuale - x.attuale);
    const max = Math.max(...ordinati.map((a) => Math.abs(a.attuale)), 1);
    return h('div', {}, ordinati.map((a) => h('button', { class: 'mus-riga es-riga', style: `--c:${colore(a.gruppo)}`, onclick: apri(a) },
      h('div', { class: 'mus-r1' }, h('span', { class: 'mus-nome' }, nome(a), h('small', {}, ` ${formatDate(a.ultima)}`)), valore(a)),
      h('div', { class: 'mus-barra' }, h('i', { style: `width:${((Math.abs(a.attuale) / max) * 49).toFixed(1)}%;${a.attuale >= 0 ? 'left:50%' : 'right:50%'}` })))));
  };

  const disegna = () => corpo.replaceChildren(...[
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/progressi') }, icon('chevronLeft'), 'Progressi')),
    h('div', { class: 'inizia-tit prog-tit' }, h('span', { class: 'gymtxt' }, 'Esercizi')),
    dati.length === 0 ? h('p', { class: 'txt mute prog-sub' }, 'Registra un allenamento per vedere i progressi.') : null,
    dati.length === 0 ? null : h('div', { class: 'prog-tabs' }, [['riquadri', 'Riquadri'], ['classifica', 'Classifica']].map(([v, t]) => h('button', {
      class: `prog-chip${v === stato.vista ? ' on' : ''}`, 'aria-pressed': String(v === stato.vista), onclick: () => { stato.vista = ultimaVista = v; disegna(); },
    }, t))),
    dati.length === 0 ? null : h('p', { class: 'txt mute prog-sub mus-spiega' }, 'Forza stimata rispetto alle prime volte, per l\'ultima modalità usata. Tocca un esercizio per il dettaglio.'),
    dati.length === 0 ? null : (stato.vista === 'riquadri' ? riquadri() : classifica()),
  ].flat().filter((x) => x != null));
  disegna();

  const el = h('div', {}, h('div', { class: 'home-cielo' }));
  ripristinaVetri(el, 'giallo');
  el.append(corpo);
  document.body.classList.add('verde');
  return { el, destroy: () => document.body.classList.remove('verde') };
};
