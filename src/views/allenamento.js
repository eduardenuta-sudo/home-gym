import { h, icon, modal, confirmBox, toast, todayIso, mmss } from '../ui.js';
import {
  formatDate, formatDuration, formatKg, formatSet, isEntryDone, kgToCopy, lastSession, summarize, isSetDone, lastBoxState, lastDone, newSession,
  parseKg, tonnage, addSet, removeLastSet, trainingElapsedMs,
} from '../domain.js';
import { createTimer, toSeconds } from '../timer.js';
import { ringReal, unlockAudio, releaseAudio } from '../alarm.js';
import { createRing } from '../ring.js';
import { wheel } from '../wheel.js';
import { enableKeepAwake, disableKeepAwake } from '../keep-awake.js';
import { openHistory } from './storico-popup.js';
import { ripristinaVetri } from '../intro.js';

const DAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MIN_REST = 10;

export const renderAllenamento = async ({ db, params, navigate }) => {
  const scheda0 = await db.get('schede', params.id);
  if (!scheda0) return h('p', { class: 'txt' }, 'Scheda non trovata.');
  const [exList, allSessions] = await Promise.all([db.getAll('exercises'), db.getAll('sessions')]);
  const exById = new Map(exList.map((e) => [e.id, e]));
  const root = h('div', {});
  const cleanup = [];
  // Stessa grafica della Home: cielo scuro con le stelle e i frammenti di vetro dietro, bordi nel verde delle immagini.
  const outer = h('div', {}, h('div', { class: 'home-cielo' }));
  ripristinaVetri(outer);
  outer.append(root);
  document.body.classList.add('verde');
  const destroy = () => { cleanup.forEach((f) => f()); disableKeepAwake(); document.body.classList.remove('verde'); };

  const draft = allSessions.find((s) => s.schedaId === scheda0.id && s.endedAt == null);
  const closed = allSessions.filter((s) => s.endedAt != null);

  const begin = (session, isNew) => {
    root.replaceChildren(workout({ db, scheda: scheda0, session, isNew, exById, closed, allSessions, navigate, cleanup }));
    enableKeepAwake();
  };

  if (draft && params.resume) {
    begin(draft, false); // "Riprendi" dalla home o all'apertura dell'app: si riparte subito
  } else if (draft) {
    root.append(
      h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate('#/inizia') }, icon('chevronLeft'), 'Indietro')),
      h('div', { class: 'cap' }, scheda0.name),
      h('h1', {}, 'Allenamento lasciato aperto'),
      h('p', { class: 'txt' }, `Hai un allenamento del ${formatDate(draft.date)} che non hai terminato.`),
      h('div', { class: 'row2' },
        h('button', { class: 'btn-pink', onclick: async () => {
          if (await confirmBox('Scartare?', 'L\'allenamento non terminato verrà cancellato e ne inizierai uno nuovo.', 'Scarta', 'btn-pink')) {
            await db.del('sessions', draft.id);
            begin(newSession(scheda0, closed, todayIso(), Date.now()), true);
          }
        } }, 'Scarta'),
        h('button', { class: 'btn-solid', onclick: () => begin(draft, false) }, 'Riprendi')));
  } else {
    begin(newSession(scheda0, closed, todayIso(), Date.now()), true);
  }
  return { el: outer, destroy };
};

const workout = ({ db, scheda: scheda0, session, isNew, exById, closed, allSessions, navigate, cleanup }) => {
  let scheda = scheda0;
  let saved = !isNew;
  // Si riparte dall'esercizio in cui si era rimasti; se non c'è, dal primo da fare.
  let activeIdx = Number.isInteger(session.activeIdx) && session.activeIdx < session.entries.length
    ? session.activeIdx
    : Math.max(0, session.entries.findIndex((e) => !isEntryDone(e)));
  const wrap = h('div', {});
  let alarmSec = 8;
  let ringing = null;
  const collapsedLast = new Set(); // esercizi con il riquadro dell'ultima volta chiuso (a ogni apertura è aperto)
  let timerTotal = 0;
  let silencedAt = 0; // durata con cui è partito il timer in corso (per la rotella)
  db.getMeta('alarmSec').then((v) => { if (v) alarmSec = v; });

  const persist = async () => {
    saved = true;
    session.activeIdx = activeIdx;
    session.updatedAt = Date.now();
    await db.put('sessions', session);
  };

  // Riprendendo un allenamento messo in pausa ("Continua più tardi"): il tempo riparte da dove si era fermato.
  if (session.pausedAt != null) {
    session.pausedTotal = (session.pausedTotal ?? 0) + (Date.now() - session.pausedAt);
    session.pausedAt = null;
    persist();
  }

  // Timer in corso salvato: se la pagina viene chiusa dal telefono, si può riprendere.
  const saveTimer = (exerciseId) => db.setMeta('runningTimer', { sessionId: session.id, exerciseId, endAt: timer.endsAt(), pausedLeft: timer.paused() ? timer.remaining() : null, total: timerTotal });
  const clearTimer = () => db.setMeta('runningTimer', null);
  const persistScheda = () => db.put('schede', scheda);

  // Dopo una finestra di compilazione, la schermata riprende con il titolo dell'esercizio in cima.
  const scrollToExercise = () => {
    const go = () => {
      const card = wrap.querySelector('.card');
      if (card) window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - 8 });
    };
    setTimeout(go, 60);
    setTimeout(go, 400); // di nuovo quando la tastiera è sparita del tutto
  };

  // Aprendo un altro esercizio: la pagina scorre piano fino al titolo e la scheda entra sfumando, invece di apparire di colpo.
  const openSmoothly = () => {
    const card = wrap.querySelector('.card');
    if (!card) return;
    window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - 8, behavior: 'smooth' });
    card.classList.add('entra');
  };

  const itemOf = (id) => scheda.items.find((i) => i.exerciseId === id);

  // Timer: uno solo, legato all'esercizio aperto.
  const timerUi = { onTick: () => {}, onDone: () => {} };
  const timer = createTimer({ onTick: (s) => timerUi.onTick(s), onDone: () => timerUi.onDone() });
  cleanup.push(() => { timer.stop(); ringing?.stop(); releaseAudio(); });
  const wakeAudio = () => { if (timer.running()) unlockAudio(); }; // l'audio si tocca solo con un riposo in corso: così la musica degli altri non si ferma
  document.addEventListener('pointerdown', wakeAudio, true);
  cleanup.push(() => document.removeEventListener('pointerdown', wakeAudio, true));
  const onVisible = () => { timer.check(); if (timer.running()) unlockAudio(); };
  document.addEventListener('visibilitychange', onVisible);
  cleanup.push(() => document.removeEventListener('visibilitychange', onVisible));

  // Cronometro del tempo di allenamento e totale in fondo.
  const stopwatch = h('b', {}, '0:00');
  const totalTon = h('b', {}, '0 kg');
  // Il tempo conta solo dopo "Inizia allenamento" (le bozze vecchie, senza questo campo, contano dall'avvio) e si ferma quando si esce con "Continua più tardi".
  const trainingStart = () => (session.trainingStartedAt === undefined ? session.startedAt : session.trainingStartedAt);
  const isStarted = () => trainingStart() != null;
  let askedStart = false;
  const updateTotals = () => {
    const sec = Math.floor(trainingElapsedMs(session, Date.now()) / 1000);
    stopwatch.textContent = mmss(sec);
    totalTon.textContent = `${formatKg(Math.round(session.entries.reduce((s, e) => s + tonnage(e.sets), 0) * 100) / 100)} kg`;
  };
  const clock = setInterval(updateTotals, 1000);
  cleanup.push(() => clearInterval(clock));

  const render = () => {
    // Il timer NON si ferma quando si cambia esercizio o si ridisegna: il riposo deve poter suonare.
    const d = new Date(session.date + 'T12:00:00');
    wrap.replaceChildren(
      h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: leave }, icon('chevronLeft'), 'Home')),
      h('div', { class: 'cap tit-scheda' }, scheda.name),
      h('h1', { class: 'tit-data' }, `${DAYS[d.getDay()]} ${formatDate(session.date)}`),
      isStarted() ? null : h('button', { class: 'btn-solid inizia-top', onclick: startTraining }, h('span', { class: 'it-t' }, 'Inizia allenamento'), h('span', { class: 'it-s' }, 'Start timer allenamento')),
      ...session.entries.map((entry, idx) => (idx === activeIdx ? openCard(entry, idx) : closedRow(entry, idx))),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, 'Tempo', stopwatch),
        h('div', { class: 'stat' }, 'Tonnellaggio oggi', totalTon)),
      h('button', { class: 'end', onclick: endOrPause }, 'Termina / pausa allenamento'),
      h('button', { class: 'btn-line scarta', onclick: discard }, 'Scarta allenamento'),
    );
    updateTotals();
  };

  const startTraining = async () => {
    if (isStarted()) return;
    session.trainingStartedAt = Date.now();
    await persist();
    render();
  };

  // Primo dato inserito senza aver premuto "Inizia": si chiede una volta se far partire il tempo.
  const askStart = async () => {
    if (isStarted() || askedStart) return;
    askedStart = true;
    if (await confirmBox('Inizi l\'allenamento?', 'Il tempo parte da adesso.', 'Inizia', 'btn-solid', 'Non ancora')) startTraining();
  };

  const discard = async () => {
    if (!(await confirmBox('Scartare?', 'L\'allenamento di oggi non verrà salvato.', 'Scarta', 'btn-pink'))) return;
    timer.stop();
    clearTimer();
    ringing?.stop();
    releaseAudio();
    if (saved) await db.del('sessions', session.id);
    navigate('#/');
  };

  // Tornando alla Home a metà allenamento: si chiede se chiuderlo o continuarlo più tardi (se non c'è niente di salvato, si esce e basta).
  const leave = () => {
    if (!saved) { navigate('#/'); return; }
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Esci dall\'allenamento'),
      h('p', { class: 'txt' }, 'Lo chiudi adesso o lo continui più tardi?'),
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => { m.close(); pause(); } }, 'Continua più tardi'),
        h('button', { class: 'btn-solid', onclick: () => { m.close(); finish(true); } }, 'Chiudi'))));
  };

  const pause = async () => {
    if (isStarted()) session.pausedAt = Date.now(); // il tempo si ferma e riparte quando riprendi
    await persist();
    navigate('#/');
  };

  // Pulsante in fondo: scheda completa → si termina (con conferma); scheda incompleta → si sceglie tra pausa e fine.
  const endOrPause = () => {
    if (session.entries.every(isEntryDone)) { finish(); return; }
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Scheda non completa'),
      h('p', { class: 'txt' }, 'Non hai compilato tutta la scheda. Metti l\'allenamento in pausa o lo termini così com\'è?'),
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => { m.close(); pause(); } }, 'Metti in pausa'),
        h('button', { class: 'btn-solid', onclick: () => { m.close(); finish(true); } }, 'Termina così'))));
  };

  const finish = async (skipConfirm = false) => {
    if (!skipConfirm && !(await confirmBox('Terminare?', 'L\'allenamento verrà salvato e chiuso.', 'Termina'))) return;
    timer.stop();
    clearTimer();
    ringing?.stop();
    releaseAudio();
    session.endedAt = Date.now();
    session.startedAt = session.endedAt - trainingElapsedMs(session, session.endedAt); // durata = tempo effettivo, senza le pause; mai iniziato: 0, il riepilogo non confronta il tempo
    session.pausedAt = null;
    scheda = { ...scheda, lastTrainedAt: session.date };
    await persist();
    await persistScheda();
    // Riepilogo: confronto con l'allenamento precedente di questa scheda (le sessioni chiuse caricate all'inizio).
    showSummary(summarize(session, lastSession(closed, scheda.id)), scheda.name, session.date, navigate);
  };

  const closedRow = (entry, idx) => {
    const ex = exById.get(entry.exerciseId);
    return h('button', { class: `done-row${isEntryDone(entry) ? ' fatto' : ''}`, onclick: () => { activeIdx = idx; if (saved) persist(); render(); openSmoothly(); } },
      h('span', {}, `${idx + 1} · ${ex?.name ?? '?'}`, entry.mode ? h('small', { class: 'rmodo' }, ` · ${entry.mode}`) : null),
      isEntryDone(entry) ? h('span', { class: 'ck', html: '' }, icon('check')) : h('span', { class: 'todo' }, 'da fare'));
  };

  const openCard = (entry, idx) => {
    const ex = exById.get(entry.exerciseId) ?? { id: entry.exerciseId, name: '?', muscleTarget: '' };
    const box = lastBoxState(closed, scheda.id, ex.id);
    const ld = lastDone(closed, scheda.id, ex.id);

    const todayTon = h('b', {}, '');
    const refreshTon = () => { todayTon.textContent = `${formatKg(tonnage(entry.sets))} kg`; updateTotals(); };

    // --- riquadro dell'ultima volta ---
    const last = h('div', { class: `last${collapsedLast.has(ex.id) ? ' collapsed' : ''}` });
    if (box.kind === 'none') {
      last.append(h('div', { class: 'trow' }, h('span', { class: 'tt' }, 'Primo allenamento')));
    } else {
      if (box.kind === 'skipped') {
        last.append(h('div', { class: 'warn' }, `Nell'allenamento del ${formatDate(box.skippedDate)} non è stato fatto.`));
      }
      last.append(h('div', { class: 'trow' },
        h('button', { class: 'tt-btn', 'aria-expanded': String(!collapsedLast.has(ex.id)), 'aria-label': 'Riduci o espandi il riquadro dell\'ultimo allenamento', onclick: () => {
          const c = last.classList.toggle('collapsed');
          if (c) collapsedLast.add(ex.id); else collapsedLast.delete(ex.id);
        } }, h('span', { class: 'tt' }, "L'ultimo allenamento", h('br'), ` del ${formatDate(box.date)}`, ld?.entry.mode ? [h('br'), h('b', { class: 'lmodo' }, ld.entry.mode)] : null), h('span', { class: 'fold' }, icon('chevronDown'))),
        h('button', { class: 'hist-btn', onclick: () => openHistory({ schedaId: scheda.id, exercise: ex, sessions: allSessions }) },
          'Storico', icon('chevronDown'))),
        h('div', { class: 'chips' }, box.sets.filter(isSetDone).map((s) =>
          h('span', { class: 'chip' }, h('small', {}, 'reps'), formatSet(s.reps, s.kg), h('small', {}, 'kg')))));
      if (ld?.entry.note) last.append(h('div', { class: 'lnote' }, h('span', { class: 'nl' }, 'NOTA'), ld.entry.note));
      // "Usa i pesi" copia SOLO i kg (mai le reps). Senza pesi nell'ultima volta (corpo libero) non serve.
      const copyKg = kgToCopy(box.sets);
      if (copyKg.some((v) => v != null)) {
        last.append(h('button', { class: 'btn-use', onclick: () => {
          copyKg.forEach((kg, i) => {
            if (kg == null) return;
            if (!entry.sets[i]) entry.sets.push({ reps: null, kg: null });
            entry.sets[i].kg = kg;
            entry.sets[i].kgProposed = false;
          });
          syncSetCount(entry);
          persist();
          render();
        } }, "Usa i pesi dell'ultimo allenamento"));
      }
    }

    const syncSetCount = (en) => {
      const it = itemOf(en.exerciseId);
      if (it && en.sets.length > it.setCount) {
        scheda = { ...scheda, items: scheda.items.map((x) => (x.exerciseId === en.exerciseId ? { ...x, setCount: en.sets.length } : x)) };
        persistScheda();
      }
    };

    // --- serie ---
    const setsBox = h('div', {});
    const buildSets = () => {
      setsBox.replaceChildren();
      entry.sets.forEach((set, i) => {
        const isLast = i === entry.sets.length - 1;
        const reps = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'reps', 'aria-label': `Reps serie ${i + 1}`, value: set.reps ?? '' });
        const kg = h('input', {
          type: 'text', inputmode: 'decimal', placeholder: 'kg', 'aria-label': `Kg serie ${i + 1}`,
          value: set.kg != null ? String(set.kg).replace('.', ',') : '',
          class: set.kgProposed ? 'proposed' : '',
        });
        reps.addEventListener('input', () => {
          const n = parseInt(reps.value.replace(/\D/g, ''), 10);
          set.reps = Number.isFinite(n) ? n : null;
          if (set.reps != null && set.kgProposed) { set.kgProposed = false; kg.classList.remove('proposed'); }
          persist(); refreshTon();
        });
        reps.addEventListener('change', () => { if (set.reps != null) askStart(); });
        kg.addEventListener('input', () => {
          set.kg = parseKg(kg.value);
          set.kgProposed = false;
          kg.classList.remove('proposed');
          persist(); refreshTon();
        });
        const planned = entry.nextKg?.[i] != null;
        const nx = h('button', { class: `nx${planned ? ' on' : ''}`, 'aria-label': `Peso per il prossimo allenamento, serie ${i + 1}`, onclick: () => planWeight(entry, i, buildSets) }, planned ? formatKg(entry.nextKg[i]) : icon('chevronRight'));
        const row = h('div', { class: 'set' },
          h('span', { class: 'n' }, String(i + 1)),
          h('div', { class: 'f' }, reps, h('small', {}, 'reps')),
          h('div', { class: 'f' }, kg, h('small', {}, 'kg')),
          nx);
        if (isLast && entry.sets.length > 1) {
          const sw = h('div', { class: 'set-wrap' }, row,
            h('button', { class: 'del', onclick: () => removeSet(entry, buildSets, refreshTon) }, 'Elimina'));
          attachSwipe(row, sw);
          setsBox.append(sw);
        } else {
          setsBox.append(row);
        }
      });
      setsBox.append(h('div', { class: 'set' },
        h('span', { class: 'n' }, String(entry.sets.length + 1)),
        h('button', { class: 'add', onclick: () => {
          entry.sets.push({ reps: null, kg: null });
          scheda = addSet(scheda, entry.exerciseId);
          persist(); persistScheda(); buildSets(); refreshTon();
        } }, '＋ aggiungi serie'),
        h('span', { class: 'add-pad' })));
    };

    const removeSet = (en, rebuild, refresh) => {
      const removed = en.sets.pop();
      scheda = removeLastSet(scheda, en.exerciseId);
      persist(); persistScheda(); rebuild(); refresh();
      toast('Serie eliminata', 'Annulla', () => {
        en.sets.push(removed);
        scheda = addSet(scheda, en.exerciseId);
        persist(); persistScheda(); rebuild(); refresh();
      });
    };

    // La nota sta sotto il timer. A tutta larghezza.
    const noteBox = h('div', { class: 'note-box' });
    const buildNote = () => {
      noteBox.replaceChildren();
      if (entry.note) {
        noteBox.append(h('div', { class: 'today-note' },
          h('div', { class: 'tn-head' },
            h('span', { class: 'tn-label' }, 'NOTA'),
            h('button', { class: 'tn-edit', onclick: () => editNote(entry, buildNote) }, 'modifica')),
          h('div', { class: 'tn-text' }, entry.note)));
      } else {
        noteBox.append(h('button', { class: 'add add-solo', onclick: () => editNote(entry, buildNote) }, '＋ aggiungi nota'));
      }
    };

    // --- timer ---
    const ring = createRing();
    // Il timer parte toccando il tempo grande al centro della rotella (niente pulsante "Avvia").
    const big = h('button', { class: 'big', 'aria-label': 'Avvia o metti in pausa il timer di riposo', onclick: () => tapBig() }, mmss(entry.restSec));
    const setLabel = h('b', {}, mmss(entry.restSec));
    const lbl = h('div', { class: 'lb' }, 'START');
    const showIdle = () => { big.textContent = mmss(entry.restSec); ring.set(1); };
    const pv = h('button', { class: 'pv', onclick: () => editRest() }, 'IMPOSTATO', setLabel);
    // Al centro dei pulsanti: a timer fermo un suggerimento, a timer in corso "Riavvia".
    const mid = h('div', { class: 'mid-slot' });
    // on = timer avviato (in corso o in pausa). La scritta sopra il tempo: PAUSA mentre conta, START altrimenti.
    const setMid = (on) => {
      lbl.textContent = timer.running() ? 'PAUSA' : 'START';
      if (on) mid.replaceChildren(h('button', { class: 'rs', onclick: () => startTimer(true) }, icon('restart'), 'Riavvia'));
      else mid.replaceChildren(h('span', { class: 'hint' }, 'Tocca il tempo per avviare'));
    };
    const startTimer = (force = false) => {
      if (!force && (timer.running() || Date.now() - silencedAt < 400)) return; // un tocco che ha appena zittito l'allarme non fa partire un nuovo riposo
      unlockAudio();
      ringing?.stop();
      timerTotal = entry.restSec;
      timer.start(entry.restSec); // Riavvia = di nuovo il tempo IMPOSTATO, anche se è cambiato dopo l'avvio
      saveTimer(entry.exerciseId);
      setMid(true);
    };
    // Toccando il tempo: avvia; se sta contando mette in pausa; se è in pausa riparte da dove era.
    const tapBig = () => {
      if (timer.running()) { timer.pause(); saveTimer(entry.exerciseId); setMid(true); return; }
      if (timer.paused()) { unlockAudio(); timer.resume(); saveTimer(entry.exerciseId); setMid(true); return; }
      startTimer();
    };
    setMid(false);
    timerUi.onTick = (s) => { big.textContent = mmss(s); ring.set(timerTotal > 0 ? Math.min(1, s / timerTotal) : 0); };
    timerUi.onDone = () => {
      clearTimer();
      big.textContent = '0:00'; ring.set(0);
      big.classList.add('blink'); // il tempo lampeggia per tutta la durata dell'allarme
      setMid(false);
      // Fine dell'allarme (da solo o toccando): smette di lampeggiare e torna l'ultimo tempo impostato.
      const stop = () => { silencedAt = Date.now(); ringing?.stop(); };
      const endAlarm = () => {
        releaseAudio();
        document.removeEventListener('pointerdown', stop, true);
        big.classList.remove('blink');
        showIdle();
      };
      ringing = ringReal(alarmSec, endAlarm);
      toast('Riposo finito', 'Ferma', () => ringing?.stop(), Math.max(3, alarmSec) * 1000);
      if (navigator.vibrate) navigator.vibrate(300);
      document.addEventListener('pointerdown', stop, true);
    };
    const changeRest = (delta) => {
      const next = Math.max(MIN_REST, entry.restSec + delta);
      const moved = next - entry.restSec;
      applyRest(next);
      if (moved !== 0 && (timer.running() || timer.paused())) { timer.adjust(moved); timerTotal += moved; saveTimer(entry.exerciseId); } // sposta anche il tempo che manca
    };
    const applyRest = (sec) => {
      entry.restSec = sec;
      scheda = { ...scheda, items: scheda.items.map((x) => (x.exerciseId === entry.exerciseId ? { ...x, restSec: sec } : x)) };
      setLabel.textContent = mmss(sec);
      if (!timer.running() && !timer.paused()) showIdle();
      persist(); persistScheda();
    };
    // Come il timer dell'iPhone: due rotelle (minuti e secondi) da far scorrere.
    const editRest = () => {
      const mw = wheel(59, Math.floor(entry.restSec / 60), 'min');
      const sw = wheel(59, entry.restSec % 60, 'sec');
      const err = h('div', { class: 'err' });
      const m = modal(h('div', {},
        h('div', { class: 'cap' }, 'Tempo di riposo'),
        h('div', { class: 'wheels' }, mw.el, sw.el),
        err,
        h('div', { class: 'row2' },
          h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'),
          h('button', { class: 'btn-solid', onclick: () => {
            const total = toSeconds(mw.value(), sw.value());
            if (total == null) { err.textContent = 'Scegli almeno 5 secondi.'; return; }
            timer.stop();
            clearTimer();
            releaseAudio();
            applyRest(total);
            setMid(false);
            m.close();
          } }, 'Salva'))), { onClose: scrollToExercise });
      mw.ready(); sw.ready();
    };
    const slider = h('input', { type: 'range', min: '3', max: '15', step: '1', value: String(alarmSec), 'aria-label': 'Durata allarme in secondi' });
    const sliderVal = h('span', { class: 'cur2' }, `${alarmSec} s`);
    db.getMeta('alarmSec').then((v) => { if (v) { alarmSec = v; slider.value = String(v); sliderVal.textContent = `${v} s`; } });
    slider.addEventListener('input', () => {
      alarmSec = Number(slider.value);
      sliderVal.textContent = `${alarmSec} s`;
      db.setMeta('alarmSec', alarmSec);
    });

    const card = h('div', { class: 'card' },
      h('div', { class: 'hd', role: 'button', tabindex: '0', 'aria-expanded': 'true', 'aria-label': 'Chiudi l\'esercizio', onclick: () => { activeIdx = -1; if (saved) persist(); render(); } }, h('span', {}, `${idx + 1} · ${ex.name}`), h('small', {}, (ex.muscleTarget || '').split('(')[0].trim().toUpperCase())),
      h('div', { class: 'bd' },
        h('button', { class: 'modo-btn', 'aria-label': 'Scegli la modalità dell\'esercizio', onclick: () => chooseMode(entry, ex) },
          h('span', { class: 'ml' }, 'MODALITÀ'), h('b', {}, entry.mode || 'scegli'), icon('chevronDown')),
        last,
        setsBox,
        h('div', { class: 'tons' },
          h('div', { class: 'ul' }, 'TONNELLAGGIO ULTIMO', h('b', {}, `${ld ? formatKg(tonnage(ld.entry.sets)) : 0} kg`)),
          h('div', { class: 'oggi' }, 'TONNELLAGGIO OGGI', todayTon)),
        h('div', { class: 'gauge' }, ring.el, h('div', { class: 'mid' }, lbl, big, pv)),
        h('div', { class: 'alh' }, h('span', { class: 'ic', html: '' }, icon('bell')), h('span', { class: 'lb2' }, 'ALLARME'),
          h('span', {}, '3 s'), slider, h('span', {}, '15 s'), sliderVal),
        h('div', { class: 'tctl' },
          h('button', { class: 'pm minus', onclick: () => changeRest(-10) }, '−10s'),
          mid,
          h('button', { class: 'pm plus', onclick: () => changeRest(10) }, '＋10s')),
        noteBox));
    buildSets();
    buildNote();
    refreshTon();
    ring.set(1);
    if (timer.running() || timer.paused()) {
      setMid(true);
      timerUi.onTick(timer.remaining());
    }
    return card;
  };

  // --- nota di oggi ---
  const editNote = (entry, rebuild) => {
    const ta = h('textarea', { class: 'field-line', placeholder: 'Scrivi la nota per la prossima volta' });
    ta.value = entry.note;
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Nota'),
      ta,
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn-solid', onclick: () => { entry.note = ta.value.trim(); persist(); rebuild(); m.close(); } }, 'Salva'))), { onClose: scrollToExercise });
    ta.focus();
  };

  // --- modalità dell'esercizio (es. Lat machine: presa larga, presa neutra, triangolo...) ---
  // Lo storico resta uno solo; la modalità usata si salva con l'allenamento e si vede sempre accanto ai pesi.
  const chooseMode = (entry, ex) => {
    ex.modes = ex.modes ?? [];
    const list = h('div', { class: 'modi' });
    const inp = h('input', { class: 'field-line', placeholder: 'Nuova modalità (es. presa larga)', 'aria-label': 'Nuova modalità' });
    const use = (mode) => { entry.mode = mode; persist(); render(); m.close(); };
    const draw = () => {
      list.replaceChildren(
        h('button', { class: `modo-op${entry.mode ? '' : ' on'}`, onclick: () => use('') }, 'Nessuna'),
        ...ex.modes.map((mode) => h('div', { class: 'modo-riga' },
          h('button', { class: `modo-op${entry.mode === mode ? ' on' : ''}`, onclick: () => use(mode) }, mode),
          h('button', { class: 'modo-x', 'aria-label': `Togli la modalità ${mode} dall'elenco`, onclick: async () => {
            ex.modes = ex.modes.filter((x) => x !== mode);
            await db.put('exercises', ex);
            draw();
          } }, icon('close')))));
    };
    draw();
    const add = async () => {
      const v = inp.value.trim();
      if (!v) return;
      if (!ex.modes.includes(v)) { ex.modes = [...ex.modes, v]; await db.put('exercises', ex); }
      use(v);
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Modalità'),
      h('h3', {}, ex.name.toUpperCase()),
      list,
      inp,
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn-solid', onclick: add }, 'Aggiungi e usa'))), { onClose: scrollToExercise });
  };

  // --- peso previsto per il prossimo allenamento ---
  const planWeight = (entry, i, rebuild) => {
    const cur = entry.nextKg?.[i];
    const inp = h('input', { class: 'field-line', inputmode: 'decimal', placeholder: 'kg', 'aria-label': 'Peso per il prossimo allenamento', value: cur != null ? String(cur).replace('.', ',') : '' });
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Peso per il prossimo allenamento'),
      h('p', { class: 'txt' }, `Serie ${i + 1}`),
      inp,
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn-solid', onclick: () => {
          const v = parseKg(inp.value);
          const arr = Array.from({ length: entry.sets.length }, (_, k) => entry.nextKg?.[k] ?? null);
          arr[i] = v;
          entry.nextKg = arr.some((x) => x != null) ? arr : undefined;
          persist(); rebuild(); m.close();
        } }, 'Salva'))), { onClose: scrollToExercise });
    inp.focus();
  };

  // --- scorrimento per eliminare l'ultima serie ---
  const attachSwipe = (row, wrapEl) => {
    let x0 = null;
    const base = () => (wrapEl.classList.contains('open') ? -90 : 0);
    const fine = () => { row.classList.remove('trascina'); row.style.transform = ''; };
    row.addEventListener('pointerdown', (e) => { if (e.target.tagName !== 'INPUT') x0 = e.clientX; });
    row.addEventListener('pointermove', (e) => {          // la riga segue il dito
      if (x0 == null) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) < 6) return;
      row.classList.add('trascina');
      row.style.transform = `translateX(${Math.max(-90, Math.min(0, base() + dx))}px)`;
    });
    row.addEventListener('pointercancel', () => { x0 = null; fine(); });
    row.addEventListener('pointerup', (e) => {
      if (x0 == null) return;
      const dx = e.clientX - x0;
      x0 = null;
      fine();
      if (dx < -40) wrapEl.classList.add('open');
      else if (dx > 40) wrapEl.classList.remove('open');
    });
  };

  render();

  // Riapertura dell'app: se c'era un timer in corso di questo allenamento, riparte da dove era rimasto.
  db.getMeta('runningTimer').then((st) => {
    if (!st || st.sessionId !== session.id) return;
    const idx = session.entries.findIndex((e) => e.exerciseId === st.exerciseId);
    if (idx < 0) { clearTimer(); return; }
    activeIdx = idx;
    timerTotal = st.total;
    if (st.pausedLeft != null) {
      timer.restorePaused(st.pausedLeft, st.total);
      render();
    } else if (timer.resumeAt(st.endAt, st.total)) {
      render(); // la scheda aperta ora mostra il timer in corso
    } else {
      clearTimer();
      render();
      const late = Math.max(0, Math.round((Date.now() - st.endAt) / 1000));
      toast(`Il riposo è finito da ${mmss(late)}`, 'OK', null, 8000);
    }
  });
  return wrap;
};

const signed = (n, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${String(Math.abs(n)).replace('.', ',')}${unit}`;
const signedDuration = (sec) => `${sec > 0 ? '+' : sec < 0 ? '−' : ''}${formatDuration(Math.abs(sec))}`;

// Riepilogo di fine allenamento: tempo, tonnellaggio, serie e giudizio rispetto all'allenamento precedente.
const showSummary = (sum, name, date, navigate) => {
  const c = sum.compare;
  const VERDICT = {
    better: { cls: 'v-better', icon: 'arrowUp', title: 'Migliorato', text: 'Hai fatto meglio dell\'allenamento precedente.' },
    worse: { cls: 'v-worse', icon: 'arrowDown', title: 'Peggiorato', text: 'Hai fatto meno dell\'allenamento precedente.' },
    same: { cls: 'v-same', icon: 'equal', title: 'Stabile', text: 'Praticamente come l\'allenamento precedente.' },
  };
  const v = c?.verdict ? VERDICT[c.verdict] : null;
  const stat = (label, value, delta) => h('div', { class: 'sum-stat' },
    h('span', { class: 'sl' }, label), h('b', {}, value), delta ? h('span', { class: 'sd' }, delta) : null);

  const body = h('div', {},
    h('div', { class: 'cap' }, 'Allenamento concluso'),
    h('h3', {}, `${name} · ${formatDate(date)}`),
    v
      ? h('div', { class: `verdict ${v.cls}` }, icon(v.icon), h('div', {}, h('b', {}, v.title), h('span', {}, v.text)))
      : h('div', { class: 'verdict v-none' }, h('div', {}, h('b', {}, c ? 'Nessun confronto' : 'Primo allenamento'),
        h('span', {}, c ? 'Non hai fatto esercizi in comune con l\'allenamento precedente.' : 'È il primo di questa scheda: dal prossimo vedrai il confronto.'))),
    h('div', { class: 'sum-grid' },
      stat('Tempo', formatDuration(sum.durationSec), c && c.durationDelta != null ? `${signedDuration(c.durationDelta)} dall'ultimo` : null),
      stat('Tonnellaggio', `${String(sum.tonnage).replace('.', ',')} kg`, c ? `${signed(c.tonnageDelta, ' kg')} dall'ultimo` : null),
      stat('Serie fatte', String(sum.sets), c ? `${signed(c.setsDelta)} dall'ultimo` : null)),
    c && c.verdict
      ? h('p', { class: 'sum-note' },
        `Confronto su ${c.commonExercises} esercizi fatti in entrambi gli allenamenti: ${signed(Math.round(c.tonnagePct * 10) / 10, '%')} di tonnellaggio. In miglioramento: ${c.improved}, in calo: ${c.worsened}.`)
      : null);
  let closed = false;
  const go = () => { if (!closed) { closed = true; navigate('#/'); } };
  const m = modal(body, { onClose: go });
  body.append(h('div', { class: 'row2' }, h('button', { class: 'btn-solid', onclick: () => m.close() }, 'Chiudi')));
};
