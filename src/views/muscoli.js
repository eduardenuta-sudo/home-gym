// Andamento dei muscoli in tre viste: Linee, Riquadri, Classifica.
import { h, icon, todayIso } from '../ui.js';
import { COLORI, giorno } from '../muscoli.js';
import { andamentoTonnellaggio, serieSettimanali } from '../muscoli-ton.js';
import { leggiPeso, salvaPeso, DELTOIDI } from '../ruoli.js';
import { formatDate } from '../domain.js';
import { lineChart, miniChart, pickLabels } from '../grafico.js';
import { ripristinaVetri } from '../intro.js';

let ultimaVista = 'linee';   // tornando da un riquadro si ritrova la vista in cui si era

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

const arrotondato = (v) => Math.round(v);
const percentuale = (v) => {
  const n = arrotondato(v);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`;
};
const freccia = (v) => {
  const n = arrotondato(v);
  const nome = n > 0 ? 'arrowUp' : n < 0 ? 'arrowDown' : 'equal';
  return h('span', { class: `mus-fr ${n > 0 ? 'su' : n < 0 ? 'giu' : ''}` }, icon(nome));
};
const fermoDa = (a) => (a.fermo ? `fermo da ${MESI[Number(a.fermo.da.slice(5, 7)) - 1]}` : null);

// Punti di un muscolo per il grafico: il pallino solo sull'ultimo (vuoto se è una stima), il tratteggio sui punti stimati.
const punti = (a) => a.punti.map((p, i, tutti) => ({
  x: p.x, y: p.y, dashedBefore: p.tipo === 'stima',
  ghost: i !== tutti.length - 1, vuoto: i === tutti.length - 1 && p.tipo === 'stima',
}));

const etichetteMesi = (dati, oggi) => {
  const xs = dati.flatMap((a) => a.punti.map((p) => p.x));
  const da = Math.min(...xs);
  const a = Math.max(...xs, giorno(oggi));
  const lungo = a - da > 400;
  const out = [];
  const inizio = new Date(da * 86_400_000);
  for (let y = inizio.getUTCFullYear(), m = inizio.getUTCMonth() + 1; ; m++) {
    if (m > 11) { m = 0; y += 1; }
    const x = giorno(`${y}-${String(m + 1).padStart(2, '0')}-01`);
    if (x > a) break;
    out.push({ x, text: lungo ? `${String(m + 1).padStart(2, '0')}/${String(y).slice(2)}` : MESI[m] });
  }
  return pickLabels(out);
};

export const renderMuscoli = async ({ db, navigate }) => {
  const [exercises, sessions] = await Promise.all([db.getAll('exercises'), db.getAll('sessions')]);
  const oggi = todayIso();
  const stato = { vista: ultimaVista, isolato: null, aperto: null, f: await leggiPeso(db) };
  let dati = [];
  let serie = [];
  const calcola = () => {
    dati = andamentoTonnellaggio({ sessions, exercises, oggi, f: stato.f });
    serie = serieSettimanali({ sessions, exercises, oggi, f: stato.f });
  };
  calcola();
  const corpo = h('div', { class: 'prog-corpo' });

  const scelta = (voci, attiva, scegli, cls) => h('div', { class: cls },
    voci.map(([valore, testo]) => h('button', { class: `prog-chip${valore === attiva ? ' on' : ''}`, 'aria-pressed': String(valore === attiva), onclick: () => { scegli(valore); disegna(); } }, testo)));

  const valore = (a) => h('span', { class: 'mus-val' }, freccia(a.attuale), percentuale(a.attuale));

  // I tre deltoidi stanno sotto una voce «Spalle» che si apre. Da chiusa mostra tre valori, mai un totale: nasconderebbe quello scarso.
  const testaSpalle = (voci) => h('button', { class: `ser-riga mus-spalle${stato.spalle ? ' aperta' : ''}`, style: '--c:#ffe600', 'aria-expanded': String(!!stato.spalle),
    onclick: () => { stato.spalle = !stato.spalle; if (!stato.spalle && DELTOIDI.includes(stato.isolato)) stato.isolato = null; disegna(); } },
  h('div', { class: 'mus-r1' }, h('span', { class: 'mus-nome' }, 'Spalle'), h('span', { class: 'ser-apri' }, icon('chevronDown'))),
  h('div', { class: 'ser-tre' }, DELTOIDI.map((d) => {
    const v = voci(d);
    return h('div', { class: v.ok ? 'ok' : 'poco' }, h('small', {}, d.replace('Delt. ', '')), h('b', {}, v.testo));
  })));
  // `elenco`: voci con `gruppo`. I deltoidi diventano la testa (più le loro righe, se aperta), al posto del primo.
  const conSpalle = (elenco, riga, voci) => {
    const capi = DELTOIDI.map((d) => elenco.find((a) => a.gruppo === d)).filter(Boolean);
    const primo = elenco.findIndex((a) => DELTOIDI.includes(a.gruppo));
    return elenco.flatMap((a, i) => {
      if (!DELTOIDI.includes(a.gruppo)) return [riga(a)];
      if (i !== primo) return [];
      return [testaSpalle(voci), stato.spalle ? h('div', { class: 'ser-sotto' }, capi.map(riga)) : null];
    });
  };
  const variazione = (d) => {
    const a = dati.find((x) => x.gruppo === d);
    return a ? { testo: percentuale(a.attuale), ok: arrotondato(a.attuale) >= 0 } : { testo: '—', ok: false };
  };

  const linee = () => {
    const svg = h('div', { class: 'prog-grafico', html: lineChart({
      series: dati.map((a) => ({ id: a.gruppo, color: COLORI[a.gruppo], points: punti(a) })),
      xLabels: etichetteMesi(dati, oggi), target: null, formatoY: (v) => (v === 0 ? '0%' : `${v > 0 ? '+' : '−'}${String(Math.abs(v)).replace('.', ',')}%`),
    }) });
    const aggiorna = () => {
      const s = svg.querySelector('svg');
      s.classList.toggle('focus', stato.isolato != null);
      s.querySelectorAll('.serie').forEach((g) => g.classList.toggle('on', g.dataset.id === stato.isolato));
      chips.querySelectorAll('.mus-chip').forEach((c) => c.classList.toggle('on', c.dataset.g === stato.isolato));
    };
    const chip = (a) => h('button', {
      class: 'mus-chip', 'data-g': a.gruppo, style: `--c:${COLORI[a.gruppo]}`,
      onclick: () => { stato.isolato = stato.isolato === a.gruppo ? null : a.gruppo; aggiorna(); },
    }, h('span', { class: 'mus-ch1' }, h('i', {}), h('b', {}, a.gruppo), valore(a)), fermoDa(a) ? h('small', {}, fermoDa(a)) : null);
    const chips = h('div', { class: 'mus-chips' }, conSpalle(dati, chip, variazione));
    aggiorna();   // tornando alla vista (da un'altra) l'isolamento scelto si ritrova uguale
    return [svg, chips];
  };

  const riquadri = () => h('div', { class: 'mus-griglia' }, conSpalle(dati, (a) => h('button', {
    class: 'mus-tile', style: `--c:${COLORI[a.gruppo]}`, 'aria-label': `Esercizi: ${a.gruppo}`,
    onclick: (e) => { e.currentTarget.classList.add('premuto'); setTimeout(() => navigate(`#/progressi/${encodeURIComponent(a.gruppo)}`), 260); },
  }, h('span', { class: 'mus-nome' }, a.gruppo), fermoDa(a) ? h('small', {}, fermoDa(a)) : null,
  valore(a), h('div', { class: 'mus-mini', html: miniChart({ color: COLORI[a.gruppo], points: punti(a) }) })), variazione));

  const classifica = () => {
    const ordinati = [...dati].sort((x, y) => y.attuale - x.attuale);
    const max = Math.max(...ordinati.map((a) => Math.abs(a.attuale)), 1);
    return h('div', {}, conSpalle(ordinati, (a) => {
      const metà = (Math.abs(a.attuale) / max) * 49;
      return h('div', { class: 'mus-riga', style: `--c:${COLORI[a.gruppo]}` },
        h('div', { class: 'mus-r1' }, h('span', { class: 'mus-nome' }, a.gruppo, fermoDa(a) ? h('small', {}, ` ${fermoDa(a)}`) : null), valore(a)),
        h('div', { class: 'mus-barra' }, h('i', { style: `width:${metà.toFixed(1)}%;${a.attuale >= 0 ? 'left:50%' : 'right:50%'}` })));
    }, variazione));
  };

  // Serie effettive a settimana (1 per il muscolo principale, `f` per i sinergici), sulla scala 0–20 del libro. A 20 arriva la coppa.
  const MAX_SERIE = 20;
  const COPPA = '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M9 4h14v8a7 7 0 0 1-14 0z" fill="#ffd21a"/><path d="M9 7H4v2a6 6 0 0 0 6 6M23 7h5v2a6 6 0 0 1-6 6" fill="none" stroke="#ffd21a" stroke-width="2.4"/><path d="M14 18h4v5h-4zM9 23h14v5H9z" fill="#ffd21a"/></svg>';
  const virgola = (n) => String(n).replace('.', ',');
  const ultimaSett = (g) => g.settimane.filter((x) => !x.parziale).at(-1) ?? g.settimane.at(-1);
  const vistaSerie = () => h('div', {}, conSpalle(serie, rigaSerie, (d) => {
    const v = ultimaSett(serie.find((g) => g.gruppo === d))?.serie ?? 0;
    return { testo: virgola(v), ok: v >= 10 };
  }));
  const rigaSerie = (g) => {
    const col = COLORI[g.gruppo];
    const w = ultimaSett(g);
    if (!w) return h('div', { class: 'ser-riga', style: `--c:${col}` }, h('div', { class: 'mus-r1' }, h('span', { class: 'mus-nome' }, g.gruppo), h('b', {}, '0 serie')), h('p', { class: 'txt mute ser-nota' }, 'Nessun esercizio per questo muscolo.'));
    const aperto = stato.aperto === g.gruppo;
    const storico = g.settimane.slice(-8);
    return h('button', { class: 'ser-riga', style: `--c:${col}`, 'aria-expanded': String(aperto), onclick: () => { stato.aperto = aperto ? null : g.gruppo; disegna(); } },
      h('div', { class: 'mus-r1' }, h('span', { class: 'mus-nome' }, g.gruppo, h('small', {}, ` sett. dal ${formatDate(w.inizio)}${w.parziale ? ' (in corso)' : giorno(oggi) - giorno(w.inizio) > 20 ? ' · ferma' : ''}`)), h('b', { class: 'ser-val' }, `${virgola(w.serie)} serie`)),
      w.serie >= MAX_SERIE
        ? [h('div', { class: 'ser-pieno' }, h('div', { class: 'ser-barra' }), h('span', { class: 'ser-coppa', html: COPPA })), h('div', { class: 'ser-super' }, 'SUPER ALLENATO')]
        : h('div', { class: 'ser-barra' }, h('i', { class: 'val', style: `width:${((w.serie / MAX_SERIE) * 100).toFixed(1)}%` })),
      h('div', { class: 'ser-storico', 'aria-hidden': 'true' }, storico.map((x) => h('i', { title: `${formatDate(x.inizio)}: ${virgola(x.serie)}`, style: `height:${Math.max(2, Math.min(100, (x.serie / MAX_SERIE) * 100)).toFixed(0)}%${x.parziale ? ';opacity:.45' : ''}` }))),
      aperto ? h('ul', { class: 'ser-elenco' }, w.esercizi.map((e) => h('li', {}, `${e.nome}: ${virgola(e.serie)}`))) : null);
  };

  const disegna = () => {
    corpo.replaceChildren(...[
      h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/progressi') }, icon('chevronLeft'), 'Progressi')),
      h('div', { class: 'inizia-tit prog-tit' }, h('span', { class: 'gymtxt' }, 'Muscoli')),
      dati.length === 0 ? h('p', { class: 'txt mute prog-sub' }, 'Registra qualche allenamento per vedere i muscoli.') : null,
      dati.length === 0 ? null : scelta([['linee', 'Linee'], ['riquadri', 'Riquadri'], ['classifica', 'Classifica'], ['serie', 'Serie']], stato.vista, (v) => { stato.vista = ultimaVista = v; }, 'prog-tabs mus-tabs'),
      dati.length === 0 ? null : h('p', { class: 'txt mute prog-sub mus-spiega' }, stato.vista === 'serie'
        ? `Serie a settimana: 1 per il muscolo principale, ${virgola(stato.f)} per i sinergici. Il verde comincia a 10 serie, il traguardo è 20 (dal libro).`
        : `Tonnellaggio settimanale per muscolo, rispetto alle prime settimane. I sinergici contano ${virgola(stato.f)}.`),
      dati.length === 0 ? null : h('div', { class: 'mus-peso' }, h('span', {}, 'Peso dei sinergici'), scelta([[0.5, '0,5'], [0.3, '0,3']], stato.f, (v) => { stato.f = v; salvaPeso(db, v).catch(() => {}); calcola(); }, 'prog-tabs mus-pesochip')),
      dati.length === 0 ? null : (stato.vista === 'linee' ? linee() : stato.vista === 'riquadri' ? riquadri() : stato.vista === 'serie' ? vistaSerie() : classifica()),
    ].flat().filter((x) => x != null));
  };
  disegna();

  const el = h('div', {}, h('div', { class: 'home-cielo' }));
  ripristinaVetri(el, 'giallo');
  el.append(corpo);
  document.body.classList.add('verde');
  return { el, destroy: () => document.body.classList.remove('verde') };
};
