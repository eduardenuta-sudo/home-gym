// Progressi di un esercizio: questa scheda contro la scorsa. Si usa come schermata e come finestra durante l'allenamento.
import { h, icon, modal, todayIso } from '../ui.js';
import { formatDate, formatKg } from '../domain.js';
import { comparison } from '../confronto.js';
import { lineChart, pickLabels } from '../grafico.js';
import { ripristinaVetri } from '../intro.js';

const VERDE = '#39ff9a';
const GIALLO = '#ffd21a';
const PAUSA_GIORNI = 14;
const ICONE = { better: 'arrowUp', worse: 'arrowDown', same: 'equal' };

const giorno = (iso) => Date.parse(iso) / 86_400_000;
const uno = (n) => formatKg(Math.round(n * 10) / 10);
const segnato = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${uno(Math.abs(n))}`;
const ripetizioni = (n) => (Math.abs(n) === 1 ? 'ripetizione' : 'ripetizioni');
const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const peso = (perf) => (perf.bodyweight ? 'corpo libero' : `${formatKg(perf.kg)} kg`);

const titolo = (result) => {
  const { reason, delta, pct, verdict } = result;
  if (reason === 'reps') return delta === 0 ? 'Uguale' : `${segnato(delta)} ${ripetizioni(delta)}`;
  if (reason === 'sets') return verdict === 'same' ? 'Alla pari' : `${Math.abs(delta)} serie in ${delta > 0 ? 'più' : 'meno'}`;
  if (reason === 'weight') return 'Peso aumentato';
  if (pct == null) return verdict === 'worse' ? 'Peso diminuito' : verdict === 'better' ? 'Peso aumentato' : 'Uguale';
  return `${segnato(Math.round(pct))}%`;
};

const grafico = (c, vista, misura) => {
  const valore = (hit) => (misura === 'forza' ? hit.perf.score : hit.perf.volume);
  if (vista === 'confronto') {
    const punti = (hits) => hits.map((hit, i) => ({ x: i + 1, y: valore(hit) }));
    const quante = Math.max(c.current.length, c.previous?.length ?? 0);
    return lineChart({
      series: [
        ...(c.previous ? [{ color: GIALLO, thin: true, points: punti(c.previous) }] : []),
        { color: VERDE, points: punti(c.current) },
      ],
      xLabels: pickLabels(Array.from({ length: quante }, (_, i) => ({ x: i + 1, text: `${i + 1}ª` }))),
      target: misura === 'forza' && c.record != null ? { y: c.record, label: `da superare ${peso(c.recordHit.perf)} × ${c.recordHit.perf.reps.join(', ')} (${MESI[Number(c.recordHit.session.date.slice(5, 7)) - 1]})` } : null,
    });
  }
  // Nel tempo: tutte le volte in ordine di data, a tratti dello stesso colore; il collegamento tra un colore e l'altro resta unito.
  const adesso = new Set(c.current);
  const punti = c.all.map((hit, i) => {
    const x = giorno(hit.session.date);
    return { x, y: valore(hit), dashedBefore: i > 0 && x - giorno(c.all[i - 1].session.date) > PAUSA_GIORNI };
  });
  const series = [];
  c.all.forEach((hit, i) => {
    const color = adesso.has(hit) ? VERDE : GIALLO;
    if (series.at(-1)?.color !== color) series.push({ color, points: i > 0 ? [{ ...punti[i - 1], ghost: true }] : [] });
    series.at(-1).points.push(punti[i]);
  });
  const da = punti[0].x;
  const a = punti.at(-1).x;
  const anni = c.all[0].session.date.slice(0, 4) !== c.all.at(-1).session.date.slice(0, 4);
  const etichetta = (x) => {
    const [y, m, d] = new Date(Math.round(x) * 86_400_000).toISOString().slice(0, 10).split('-');
    return { x, text: anni ? `${m}/${y.slice(2)}` : `${d}/${m}` };
  };
  const xs = a === da ? [da] : [0, 1, 2, 3].map((i) => da + ((a - da) * i) / 3);
  return lineChart({ series, xLabels: xs.map(etichetta), target: null });
};

// Il riquadro parla della stessa misura scelta per il grafico, e lo dice.
const esito = (c, misura) => {
  if (c.inCorso) {
    return h('div', { class: 'prog-box' }, h('span', {}, 'Allenamento in corso: il giudizio arriva quando completi l\'esercizio.'));
  }
  if (!c.result) {
    return h('div', { class: 'prog-box' },
      h('span', {}, c.current.length === 0 ? 'Nessuna volta ancora in questa scheda.' : 'Primo dato: il confronto parte dalla prossima volta.'));
  }
  const contro = c.previous ? `rispetto alla ${c.previous.indexOf(c.ref) + 1}ª volta della scheda scorsa` : 'rispetto alla volta precedente';
  if (misura === 'volume') {
    const v = c.volumeResult;
    return h('div', { class: `prog-box e-${v.verdict}` },
      h('div', { class: 'prog-esito' }, icon(ICONE[v.verdict]), h('b', {}, v.pct == null ? 'Non confrontabile' : `${segnato(Math.round(v.pct))}%`)),
      h('span', {}, `volume, ${contro}`));
  }
  const { verdict, reason, pct } = c.result;
  const eq = c.equivalence;
  return h('div', { class: `prog-box e-${verdict}` },
    h('div', { class: 'prog-esito' }, icon(ICONE[verdict]), h('b', {}, titolo(c.result))),
    reason === 'weight' && pct != null ? h('span', {}, `${segnato(Math.round(pct))}% di massimale`) : null,
    h('span', {}, `forza, ${contro}`),
    eq ? h('span', { class: 'eq' }, `${eq.of === 'cur' ? (c.current.at(-1).session.date === todayIso() ? 'Oggi' : 'L\'ultima volta') : 'L\'altra volta'} vale circa ${eq.reps} ${ripetizioni(eq.reps)} con ${formatKg(eq.kg)} kg`) : null);
};

const volta = (cls, intestazione, hit) => h('div', { class: `prog-volta ${cls}` },
  h('span', {}, `${intestazione} · ${formatDate(hit.session.date)}`),
  h('b', {}, `${peso(hit.perf)} · ${hit.perf.reps.join(', ')}`),
  h('span', {}, `volume di lavoro ${formatKg(hit.perf.volume)} kg`));

const traguardo = (c) => {
  if (!c.goal) return null;
  const da = c.goalFrom;
  let testo;
  if (c.goal.ready) {
    const previsti = (da.entry.nextKg ?? []).filter((k) => k != null && k > da.perf.kg);
    testo = `Pronto per aumentare il peso${previsti.length ? `: ${formatKg(Math.max(...previsti))} kg` : ''}`;
  } else {
    const { missing, sets, target } = c.goal;
    testo = `${missing === 1 ? 'Manca 1 ripetizione' : `Mancano ${missing} ripetizioni`} per ${sets}×${target}`;
  }
  return h('div', { class: 'prog-meta' }, testo);
};

export const exercisePanel = ({ exercise, sessions, schede, schedaId, mode }) => {
  const stato = { schedaId, mode, vista: 'confronto', misura: 'forza' };
  const el = h('div', { class: 'prog' });
  const nomeScheda = (id) => schede.find((s) => s.id === id)?.name ?? 'Scheda';

  const scelta = (voci, attiva, scegli, cls = 'prog-sel') => h('div', { class: cls },
    voci.map(([valore, testo]) => h('button', { class: `prog-chip${valore === attiva ? ' on' : ''}`, 'aria-pressed': String(valore === attiva), onclick: () => { scegli(valore); disegna(); } }, testo)));

  const disegna = () => {
    const c = comparison({ exerciseId: exercise.id, mode: stato.mode, schedaId: stato.schedaId, sessions, schede });
    const modalita = c.modes.length > 1 || (c.all.length === 0 && c.modes.length > 0)
      ? scelta(c.modes.map((m) => [m, m || 'Nessuna modalità']), c.mode, (m) => { stato.mode = m; stato.schedaId = undefined; })
      : null;
    const testa = [
      h('div', { class: 'inizia-tit prog-tit' }, h('span', { class: 'gymtxt' }, exercise.name)),
      c.choices.length > 1 ? scelta(c.choices.map((id) => [id, nomeScheda(id)]), c.schedaId, (id) => { stato.schedaId = id; }) : null,
      modalita,
    ];
    let corpo;
    if (c.all.length === 0) {
      corpo = [h('p', { class: 'txt mute prog-sub' }, c.modes.length ? 'Ancora nessun dato con questa modalità.' : 'Nessun dato per questo esercizio.')];
    } else {
      const ultima = c.current.at(-1);
      const gialle = stato.vista === 'confronto' ? !!c.previous : c.all.length > c.current.length;
      const svg = h('div', { class: 'prog-grafico', html: grafico(c, stato.vista, stato.misura) });
      corpo = [
        scelta([['confronto', 'Confronto'], ['tempo', 'Nel tempo']], stato.vista, (v) => { stato.vista = v; }, 'prog-tabs'),
        scelta([['forza', 'Forza'], ['volume', 'Volume']], stato.misura, (v) => { stato.misura = v; }),
        h('p', { class: 'prog-sub' }, stato.misura === 'forza' ? 'massimale stimato in kg' : 'volume di lavoro in kg'),
        svg,
        h('div', { class: 'prog-leg' },
          ultima ? h('span', {}, h('i', { class: 'v' }), 'Questa scheda') : null,
          gialle ? h('span', {}, h('i', { class: 'g' }), stato.vista === 'confronto' ? 'Scheda scorsa' : 'Le altre volte') : null),
        esito(c, stato.misura),
        ultima ? volta('ora', ultima.session.date === todayIso() ? 'Oggi' : `${c.current.length}ª volta`, ultima) : null,
        c.ref ? volta('rif', c.previous ? `Scheda scorsa, ${c.previous.indexOf(c.ref) + 1}ª volta` : 'Volta precedente', c.ref) : null,
        !ultima && c.previous ? volta('rif', 'Scheda scorsa, ultima volta', c.previous.at(-1)) : null,
        traguardo(c),
      ];
    }
    el.replaceChildren(...[...testa, ...corpo].filter(Boolean));
  };

  disegna();
  return el;
};

export const openExerciseProgress = (args, { onClose } = {}) => {
  const body = h('div', {}, exercisePanel(args));
  const m = modal(body, { onClose });
  body.append(h('div', { class: 'row2' }, h('button', { class: 'btn-solid', onclick: () => m.close() }, 'Chiudi')));
};

export const renderEsercizio = async ({ db, params, navigate }) => {
  const [exercises, sessions, schede] = await Promise.all([db.getAll('exercises'), db.getAll('sessions'), db.getAll('schede')]);
  const exercise = exercises.find((e) => e.id === params.id);
  const corpo = h('div', {},
    h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/progressi') }, icon('chevronLeft'), 'Progressi')),
    exercise ? exercisePanel({ exercise, sessions, schede }) : h('p', { class: 'txt mute' }, 'Nessun dato per questo esercizio.'));
  const el = h('div', {}, h('div', { class: 'home-cielo' }));
  ripristinaVetri(el, 'giallo');
  el.append(corpo);
  document.body.classList.add('verde');
  return { el, destroy: () => document.body.classList.remove('verde') };
};
