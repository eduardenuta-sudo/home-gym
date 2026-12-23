import { h, icon, modal, confirmBox, toast, todayIso, mmss, uid } from '../ui.js';
import {
  formatDate, formatDuration, formatKg, formatSet, isEntryDone, summarize, isSetDone, lastBoxState, lastDone, lastDoneAnywhere, newSession,
  parseKg, tonnage, addSet, removeLastSet, trainingElapsedMs, historyIds, proposedFrom, newEntry, replaceExercise, riprendiPausa, cambiaModalita,
} from '../domain.js';
import { createTimer, toSeconds } from '../timer.js';
import { ringReal, unlockAudio, releaseAudio } from '../alarm.js';
import { createRing } from '../ring.js';
import { wheel } from '../wheel.js';
import { enableKeepAwake, disableKeepAwake } from '../keep-awake.js';
import { openHistory } from './storico-popup.js';
import { ripristinaVetri } from '../intro.js';
import { openExerciseProgress } from './esercizio.js';
import { apriLibreria, esercizioDaLibreria } from './libreria.js';
import { famigliaDi } from '../famiglia-di.js';
import { segnaFatte, completaGiro } from '../riposo.js';
import { blocchi, unisci, separa, conCompagno } from '../superserie.js';

const DAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MIN_REST = 10;

export const renderAllenamento = async ({ db, params, navigate }) => {
  const scheda0 = await db.get('schede', params.id);
  if (!scheda0) return h('p', { class: 'txt' }, 'Scheda non trovata.');
  const [exList, allSessions, allSchede] = await Promise.all([db.getAll('exercises'), db.getAll('sessions'), db.getAll('schede')]);
  const hist = historyIds(scheda0, allSchede);   // la scheda e, se è nata da un'altra, quelle da cui discende (storico condiviso)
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
    root.replaceChildren(workout({ db, scheda: scheda0, session, isNew, exById, closed, allSessions, allSchede, hist, navigate, cleanup }));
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
            begin(newSession(scheda0, closed, todayIso(), Date.now(), hist), true);
          }
        } }, 'Scarta'),
        h('button', { class: 'btn-solid', onclick: () => begin(draft, false) }, 'Riprendi')));
  } else {
    begin(newSession(scheda0, closed, todayIso(), Date.now(), hist), true);
  }
  return { el: outer, destroy };
};

const workout = ({ db, scheda: scheda0, session, isNew, exById, closed, allSessions, allSchede, hist, navigate, cleanup }) => {
  let scheda = scheda0;
  let saved = !isNew;
  // Si riparte dall'esercizio in cui si era rimasti; se non c'è, dal primo da fare.
  let activeIdx = Number.isInteger(session.activeIdx) && session.activeIdx < session.entries.length
    ? session.activeIdx
    : Math.max(0, session.entries.findIndex((e) => !isEntryDone(e)));
  // Di una superserie si apre sempre il primo dei due (activeIdx punta a lui).
  const inizioBlocco = (i) => (i < 0 ? i : session.entries.indexOf(blocchi(session.entries).find((b) => b.includes(session.entries[i]))[0]));
  activeIdx = inizioBlocco(activeIdx);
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

  // Bozze create prima di questa versione: il kg grigio (kgProposed) diventa un valore proposto (pKg).
  for (const en of session.entries) for (const st of en.sets) {
    if (st.kgProposed) { if (st.reps == null) { st.pKg = st.kg; st.kg = null; } delete st.kgProposed; }
  }
  segnaFatte(session.entries);   // le serie già fatte non riavviano il timer se si correggono

  // Riprendendo un allenamento messo in pausa ("Continua più tardi"): il tempo riparte da dove si era fermato.
  if (session.pausedAt != null) {
    Object.assign(session, riprendiPausa(session, Date.now()));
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

  // Quando il timer parte da solo lo si porta sullo schermo, in basso (sopra restano le serie). Se si sta ancora scrivendo si aspetta
  // che la tastiera si chiuda, per non spostare il campo sotto le dita.
  const mostraTimer = () => setTimeout(() => {
    if (document.activeElement?.matches('input[type="text"]')) { document.addEventListener('focusout', mostraTimer, { once: true }); return; }
    const ruota = wrap.querySelector('.gauge');
    const comandi = wrap.querySelector('.tctl');
    if (!ruota || !comandi) return;
    const { bottom } = comandi.getBoundingClientRect();
    if (ruota.getBoundingClientRect().top >= 0 && bottom <= window.innerHeight) return;   // si vede già: la pagina non si muove
    window.scrollBy({ top: bottom - window.innerHeight + 12, behavior: 'smooth' });
  }, 350);
  cleanup.push(() => document.removeEventListener('focusout', mostraTimer));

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

  // "Allenamento iniziato": compare solo subito dopo aver premuto "Inizia allenamento", resta 15 secondi, poi sfuma e libera lo spazio.
  const iniziato = h('div', { class: 'iniziato' }, h('span', { class: 'gymtxt' }, 'Allenamento iniziato'));
  let bannerOn = false;
  const showBanner = () => {
    bannerOn = true;
    const t1 = setTimeout(() => iniziato.classList.add('esce'), 15000);
    const t2 = setTimeout(() => { bannerOn = false; iniziato.remove(); }, 15700);
    cleanup.push(() => { clearTimeout(t1); clearTimeout(t2); });
  };

  const render = () => {
    // Il timer NON si ferma quando si cambia esercizio o si ridisegna: il riposo deve poter suonare.
    const d = new Date(session.date + 'T12:00:00');
    wrap.replaceChildren(
      h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: leave }, icon('chevronLeft'), 'Home')),
      h('div', { class: 'cap tit-scheda' }, scheda.name),
      h('h1', { class: 'tit-data' }, `${DAYS[d.getDay()]} ${formatDate(session.date)}`),
      ...(isStarted() ? (bannerOn ? [iniziato] : []) : [h('div', { class: 'inizia-box' }, h('span', { class: 'inizia-alone' }),   // alone colorato dietro il pulsante
        h('button', { class: 'btn-solid inizia-top', onclick: startTraining }, h('span', { class: 'it-t' }, 'Inizia allenamento'), h('span', { class: 'it-s' }, 'Start timer allenamento')))]),
      ...blocchi(session.entries).map((g, n) => (session.entries.indexOf(g[0]) === activeIdx ? openCard(g, n) : closedRow(g, n))),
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
    showBanner();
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

  // Tornando alla Home a metà allenamento: si chiede se continuarlo più tardi, salvarlo o scartarlo (se non c'è niente di salvato, si esce e basta).
  const leave = () => {
    if (!saved) { navigate('#/'); return; }
    const iniziato = isStarted();   // mai iniziato: non c'è niente da continuare più tardi
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Esci dall\'allenamento'),
      h('p', { class: 'txt' }, iniziato ? 'Lo continui più tardi, lo salvi adesso o lo scarti?' : 'Lo salvi adesso o lo scarti?'),
      h('div', { class: 'row2' },
        iniziato ? h('button', { class: 'btn-line', onclick: () => { m.close(); pause(); } }, 'Continua più tardi') : null,
        h('button', { class: 'btn-solid', onclick: () => { m.close(); finish(true); } }, 'Salva')),
      h('div', { class: 'row2' }, h('button', { class: 'btn-pink', onclick: () => { m.close(); discard(); } }, 'Scarta'))));   // Scarta chiede ancora conferma: non si cancella per sbaglio
  };

  const pause = async () => {
    session.pausedAt = Date.now(); // il tempo si ferma e riparte quando riprendi
    await persist();
    navigate('#/');
  };

  // Pulsante in fondo: scheda completa → si termina (con conferma); scheda incompleta → si sceglie tra pausa e fine.
  const endOrPause = () => {
    if (session.entries.every(isEntryDone)) { finish(); return; }
    const iniziato = isStarted();
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Scheda non completa'),
      h('p', { class: 'txt' }, `Non hai compilato tutta la scheda. ${iniziato ? 'Metti l\'allenamento in pausa o lo termini' : 'Lo termini'} così com'è?`),
      h('div', { class: 'row2' },
        iniziato ? h('button', { class: 'btn-line', onclick: () => { m.close(); pause(); } }, 'Metti in pausa') : null,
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
    showSummary(summarize(session, closed, hist), scheda.name, session.date, navigate, exById);
  };

  const nomeDi = (entry) => exById.get(entry.exerciseId)?.name ?? '?';

  const closedRow = (group, n) => {
    const entry = group[0];
    const coppia = group.length === 2;
    const ex = exById.get(entry.exerciseId);
    const apri = () => { activeIdx = session.entries.indexOf(entry); if (saved) persist(); render(); openSmoothly(); };
    const f = coppia ? null : famigliaDi(ex, entry.mode);
    const fatto = group.every(isEntryDone);
    // Non è un <button>: dentro c'è il pulsante «i», e un pulsante dentro un altro non è ammesso.
    return h('div', { class: `done-row${fatto ? ' fatto' : ''}`, role: 'button', tabindex: '0', onclick: apri,
      onkeydown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); apri(); } } },
      h('span', {}, `${n + 1} · ${group.map(nomeDi).join(' + ')}`, !coppia && entry.mode ? h('small', { class: 'rmodo' }, ` · ${entry.mode}`) : null),
      h('span', { class: 'dx' },
        f ? h('button', { class: 'info-es', 'aria-label': 'Informazioni sull\'esercizio', onclick: (e) => { e.stopPropagation(); apriLibreria({ soloEsercizio: f.fam, modalita: f.modalita, indietroA: `Scheda ${scheda.name}` }); } }, 'i') : null,
        fatto ? h('span', { class: 'ck', html: '' }, icon('check')) : h('span', { class: 'todo' }, 'da fare')));
  };

  // Ciò che è proprio di un esercizio: dati dell'ultima volta, riquadro, modalità e Progressi, «i», nota.
  const parteDi = (entry) => {
    const ex = exById.get(entry.exerciseId) ?? { id: entry.exerciseId, name: '?', muscleTarget: '' };
    const box = lastBoxState(closed, hist, ex.id);
    const ld = lastDone(closed, hist, ex.id) ?? lastDoneAnywhere(closed, ex.id);   // mai fatto in questa scheda: l'ultima volta in un'altra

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
        h('button', { class: 'hist-btn', onclick: () => openHistory({ schedaId: hist, exercise: ex, sessions: allSessions }) },
          'Storico', icon('chevronDown'))),
        h('div', { class: 'chips' }, box.sets.filter(isSetDone).map((s) =>
          h('span', { class: 'chip' }, h('small', {}, 'reps'), formatSet(s.reps, s.kg), h('small', {}, 'kg')))));
      // Solo quando i valori proposti vengono da una scheda precedente (l'esercizio non è mai stato fatto in questa): altrimenti niente.
      const fonte = proposedFrom(ld, scheda0.id);
      if (fonte && !fonte.own) {
        last.append(h('div', { class: 'lfonte altra' }, `Valori dalla scheda «${allSchede.find((x) => x.id === fonte.schedaId)?.name ?? 'precedente'}»`));
      }
      if (ld?.entry.note) last.append(h('div', { class: 'lnote' }, h('span', { class: 'nl' }, 'NOTA'), ld.entry.note));
    }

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
    buildNote();

    // Cerchietto «i»: la scheda del libro per questo esercizio, in una finestra (non chiude la scheda).
    const info = famigliaDi(ex, entry.mode) ? h('button', { class: 'info-es', 'aria-label': 'Informazioni sull\'esercizio', onclick: (e) => { e.stopPropagation(); const f = famigliaDi(ex, entry.mode); apriLibreria({ soloEsercizio: f.fam, modalita: f.modalita, indietroA: `Scheda ${scheda.name}` }); } }, 'i') : null;
    const fila = h('div', { class: 'modo-fila' },
      h('button', { class: 'modo-btn', 'aria-label': 'Scegli la modalità dell\'esercizio', onclick: () => chooseMode(entry, ex) },
        h('span', { class: 'ml' }, 'MODALITÀ'), h('b', {}, entry.mode || 'scegli'), icon('chevronDown')),
      // Finestra, non cambio di schermata: allenamento e timer restano dove sono.
      h('button', { class: 'modo-btn prog-btn', onclick: () => openExerciseProgress(
        { exercise: ex, sessions: [...closed, session], schede: allSchede.map((s) => (s.id === scheda.id ? scheda : s)), schedaId: scheda.id, mode: entry.mode ?? '' },
        { onClose: scrollToExercise }) }, h('span', { class: 'ml' }, 'PROGRESSI')));
    return { entry, ex, ld, last, noteBox, info, fila };
  };

  const openCard = (group, n) => {
    const coppia = group.length === 2;
    const first = group[0];
    const parti = group.map(parteDi);

    const todayTon = h('b', {}, '');
    const refreshTon = () => { todayTon.textContent = `${formatKg(Math.round(group.reduce((s, e) => s + tonnage(e.sets), 0) * 100) / 100)} kg`; updateTotals(); };
    const giri = () => Math.max(...group.map((e) => e.sets.length));

    // --- serie ---
    const setsBox = h('div', {});
    // Una riga: la serie i dell'esercizio `entry`; `num` è ciò che si legge nel cerchio (1, oppure 1A / 1B).
    const riga = (entry, i, num) => {
        const set = entry.sets[i];
        const txt = (v) => (v == null ? '' : String(v).replace('.', ','));
        const reps = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'reps', 'aria-label': `Reps serie ${num}` });
        const kg = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'kg', 'aria-label': `Kg serie ${num}` });
        const tick = h('button', { class: 'tick', 'aria-label': `Serie ${num}: segna come fatta con i valori proposti` });
        // Riga fatta (reps scritte): numeri verdi. Altrimenti: i valori proposti in grigio (i kg scritti a mano prima delle reps non sono grigi).
        const fill = () => {
          const ok = isSetDone(set);
          reps.value = ok ? String(set.reps) : txt(set.pReps);
          kg.value = txt(set.kg ?? (ok ? null : set.pKg));
        };
        const look = () => {
          const ok = isSetDone(set);
          reps.classList.toggle('proposed', !ok);
          kg.classList.toggle('proposed', !ok && set.kg == null);
          tick.classList.toggle('on', ok);
          tick.replaceChildren(ok || coppia ? num : '');   // vuoto da spuntare (in superserie si legge 1A, 1B); spuntato: il numero sul verde
        };
        const changed = () => { session.lastInputAt = Date.now(); persist(); look(); refreshTon(); };
        // Spunta: i valori grigi diventano veri. Toglierla: la riga non conta più e i valori tornano grigi.
        tick.addEventListener('click', () => {
          if (isSetDone(set)) {
            set.riposo = true;   // tolta e rimessa: il timer non riparte
            set.pReps = set.reps; set.pKg = set.kg; set.reps = null; set.kg = null;
            fill(); changed();
          } else if (set.pReps == null) {
            reps.focus();   // niente da confermare: si scrive a mano
          } else {
            set.reps = set.pReps; set.kg = set.kg ?? set.pKg ?? null;
            unlockAudio();
            fill(); changed(); riposa(i); askStart();
          }
        });
        // Toccando un campo (grigio o verde) il valore si azzera subito e si scrive quello nuovo. Se si esce senza scrivere niente, torna quello di prima.
        let scritto = false;
        for (const f of [reps, kg]) {
          f.addEventListener('focus', () => { scritto = false; f.value = ''; });
          f.addEventListener('blur', () => { if (!scritto) fill(); });
          f.addEventListener('keydown', () => { if (!set.riposo) unlockAudio(); });   // l'iPhone vuole un gesto per poter suonare
        }
        reps.addEventListener('input', () => {
          scritto = true;
          const n = parseInt(reps.value.replace(/\D/g, ''), 10);
          if (Number.isFinite(n)) {
            if (!isSetDone(set)) set.kg = set.kg ?? set.pKg ?? null;   // scrivendo si fa la riga: il kg proposto si registra con lei
            set.reps = n;
          } else {
            if (isSetDone(set)) { set.riposo = true; set.pKg = set.kg; set.kg = null; }
            set.reps = null; set.pReps = null;
          }
          changed();
        });
        reps.addEventListener('change', () => { if (set.reps != null) { riposa(i); askStart(); } });
        kg.addEventListener('input', () => {
          scritto = true;
          const v = parseKg(kg.value);
          set.kg = v;
          if (!isSetDone(set)) {
            if (v == null) set.pKg = null;
            else if (set.pReps != null) set.reps = set.pReps;   // kg scritto con reps proposte: la riga è fatta
          }
          changed();
        });
        kg.addEventListener('change', () => { if (set.reps != null) { riposa(i); askStart(); } });
        fill(); look();
        const arrow = (field) => {
          const v = (field === 'reps' ? entry.nextReps : entry.nextKg)?.[i];
          return h('button', { class: `nx${v != null ? ' on' : ''}`, 'aria-label': `${field === 'reps' ? 'Reps' : 'Peso'} per il prossimo allenamento, serie ${num}`, onclick: () => planValue(entry, i, buildSets, field) },
            v != null ? formatKg(v) : icon('chevronRight'));
        };
        return h('div', { class: 'set' },
          tick,
          h('div', { class: 'f' }, reps, h('small', {}, 'reps')),
          arrow('reps'),
          h('div', { class: 'f' }, kg, h('small', {}, 'kg')),
          arrow('kg'));
    };

    const buildSets = () => {
      setsBox.replaceChildren();
      const tot = giri();
      for (let i = 0; i < tot; i += 1) {
        const righe = group.map((e, k) => (e.sets[i] ? riga(e, i, coppia ? `${i + 1}${'AB'[k]}` : String(i + 1)) : null)).filter(Boolean);
        if (i === tot - 1 && tot > 1) {
          const row = righe.pop();
          const sw = h('div', { class: 'set-wrap' }, row,
            h('button', { class: 'del', onclick: () => removeGiro() }, 'Elimina'));
          attachSwipe(row, sw);
          setsBox.append(...righe, sw, h('div', { class: 'hint-del' }, icon('chevronLeft'), coppia ? 'trascina per cancellare il giro' : 'trascina per cancellare'));   // dice che l'ultima serie si può cancellare
        } else {
          setsBox.append(...righe);
        }
        if (coppia && i < tot - 1) setsBox.append(h('div', { class: 'ss-giro' }));
      }
      setsBox.append(h('div', { class: 'set' },
        h('span', { class: 'n' }, String(tot + 1)),
        h('button', { class: 'add', onclick: () => {
          for (const e of group) { e.sets.push({ reps: null, kg: null }); scheda = addSet(scheda, e.exerciseId); }
          persist(); persistScheda(); buildSets(); refreshTon();
        } }, '＋ aggiungi serie'),
        h('span', { class: 'add-pad' })));
    };

    // Toglie l'ultima serie (in superserie: l'ultimo giro), con «Annulla».
    const removeGiro = () => {
      const tot = giri();
      const tolte = group.filter((e) => e.sets.length === tot).map((e) => ({ e, set: e.sets.pop() }));
      for (const { e } of tolte) scheda = removeLastSet(scheda, e.exerciseId);
      persist(); persistScheda(); buildSets(); refreshTon();
      toast('Serie eliminata', 'Annulla', () => {
        for (const { e, set } of tolte) { e.sets.push(set); scheda = addSet(scheda, e.exerciseId); }
        persist(); persistScheda(); buildSets(); refreshTon();
      });
    };

    // --- timer ---
    const ring = createRing();
    // Il timer parte toccando il tempo grande al centro della rotella (niente pulsante "Avvia").
    const big = h('button', { class: 'big', 'aria-label': 'Avvia o metti in pausa il timer di riposo', onclick: () => tapBig() }, mmss(first.restSec));
    const setLabel = h('b', {}, mmss(first.restSec));
    const lbl = h('div', { class: 'lb' }, 'START');
    const showIdle = () => { big.textContent = mmss(first.restSec); ring.set(1); };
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
      timerTotal = first.restSec;
      timer.start(first.restSec); // Riavvia = di nuovo il tempo IMPOSTATO, anche se è cambiato dopo l'avvio
      saveTimer(first.exerciseId);
      setMid(true);
    };
    // Serie completata: il riposo parte da solo (vedi riposo.js).
    const riposa = (i) => {
      const r = completaGiro(group.map((e) => e.sets[i]).filter(Boolean), { attivo: timer.running() || timer.paused(), aMano: !!session.riposoAMano });
      session.riposoAMano = r.aMano;
      if (r.avvia) startTimer(true);
      // In superserie il timer conta già dopo il primo esercizio; la pagina si sposta solo a compilazione finita.
      if (r.mostra && (timer.running() || timer.paused())) mostraTimer();
      persist();
    };
    // Avvio a mano da timer fermo, prima di compilare la serie: completandola non ne parte un secondo.
    // «Riavvia» invece riprende un riposo già contato e non conta come avvio a mano.
    const avviaAMano = () => {
      if (Date.now() - silencedAt < 400) return;
      session.riposoAMano = true;
      startTimer();
      persist();
    };
    // Toccando il tempo: avvia; se sta contando mette in pausa; se è in pausa riparte da dove era.
    const tapBig = () => {
      if (timer.running()) { timer.pause(); saveTimer(first.exerciseId); setMid(true); return; }
      if (timer.paused()) { unlockAudio(); timer.resume(); saveTimer(first.exerciseId); setMid(true); return; }
      avviaAMano();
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
      const next = Math.max(Math.min(MIN_REST, first.restSec), first.restSec + delta);   // sotto i 10 s (scelti con le rotelle) −10s non deve allungare
      const moved = next - first.restSec;
      applyRest(next);
      if (moved !== 0 && (timer.running() || timer.paused())) { timer.adjust(moved); timerTotal += moved; saveTimer(first.exerciseId); } // sposta anche il tempo che manca
    };
    const applyRest = (sec) => {
      for (const e of group) e.restSec = sec;   // superserie: un recupero solo per la coppia
      scheda = { ...scheda, items: scheda.items.map((x) => (group.some((e) => e.exerciseId === x.exerciseId) ? { ...x, restSec: sec } : x)) };
      setLabel.textContent = mmss(sec);
      if (!timer.running() && !timer.paused()) showIdle();
      persist(); persistScheda();
    };
    // Come il timer dell'iPhone: due rotelle (minuti e secondi) da far scorrere.
    const editRest = () => {
      const mw = wheel(59, Math.floor(first.restSec / 60), 'min');
      const sw = wheel(59, first.restSec % 60, 'sec');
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
    // Mentre si trascina, il valore compare in un fumetto sopra il dito (la scritta a destra resta nascosta sotto la mano).
    const bubble = h('span', { class: 'al-bolla', 'aria-hidden': 'true' });
    const slBox = h('span', { class: 'al-box' }, slider, bubble);
    const showBubble = () => {
      bubble.textContent = `${slider.value} s`;
      slBox.style.setProperty('--p', (slider.value - slider.min) / (slider.max - slider.min));
      bubble.classList.add('on');
    };
    const hideBubble = () => bubble.classList.remove('on');
    slider.addEventListener('pointerdown', showBubble);
    for (const ev of ['pointerup', 'pointercancel', 'change', 'blur']) slider.addEventListener(ev, hideBubble);
    db.getMeta('alarmSec').then((v) => { if (v) { alarmSec = v; slider.value = String(v); sliderVal.textContent = `${v} s`; } });
    slider.addEventListener('input', () => {
      alarmSec = Number(slider.value);
      sliderVal.textContent = `${alarmSec} s`;
      showBubble();
      db.setMeta('alarmSec', alarmSec);
    });

    const chiudi = () => { activeIdx = -1; if (saved) persist(); render(); };
    const [a] = parti;
    const muscolo = (ex) => (ex.muscleTarget || '').split('(')[0].trim().toUpperCase();
    const titolo = (p, k) => h('div', { class: 'ss-nome' }, h('b', {}, `${'AB'[k]} · ${p.ex.name}`), p.info);
    const sostBtn = (p) => h('button', { class: 'sost-btn', onclick: () => sostituisci(p.entry, session.entries.indexOf(p.entry), p.ex) },
      coppia ? `Sostituisci «${p.ex.name}»` : 'Sostituisci esercizio');
    const liberi = blocchi(session.entries).filter((g) => g.length === 1 && g[0] !== first);
    const card = h('div', { class: 'card' },
      h('div', { class: 'hd', role: 'button', tabindex: '0', 'aria-expanded': 'true', 'aria-label': 'Chiudi l\'esercizio', onclick: chiudi },
        h('span', {}, coppia ? `${n + 1} · Superserie` : `${n + 1} · ${a.ex.name}`),
        coppia ? null : a.info,   // cerchietto «i» al centro della riga
        h('small', {}, coppia ? '' : muscolo(a.ex))),
      h('div', { class: 'bd' },
        coppia ? parti.map((p, k) => h('div', { class: 'ss-es' }, titolo(p, k), p.fila, p.last)) : [a.fila, a.last],
        setsBox,
        h('div', { class: 'tons' },
          h('div', { class: 'ul' }, 'TONNELLAGGIO ULTIMO', h('b', {}, `${formatKg(Math.round(parti.reduce((s, p) => s + (p.ld ? tonnage(p.ld.entry.sets) : 0), 0) * 100) / 100)} kg`)),
          h('div', { class: 'oggi' }, 'TONNELLAGGIO OGGI', todayTon)),
        h('div', { class: 'gauge' }, ring.el, h('div', { class: 'mid' }, lbl, big, pv)),
        h('div', { class: 'tctl' },
          h('button', { class: 'pm minus', onclick: () => changeRest(-10) }, '−10s'),
          mid,
          h('button', { class: 'pm plus', onclick: () => changeRest(10) }, '＋10s')),
        h('div', { class: 'alh' }, h('span', { class: 'ic', html: '' }, icon('bell')), h('span', { class: 'lb2' }, 'ALLARME'),
          h('span', {}, '3 s'), slBox, h('span', {}, '15 s'), sliderVal),
        coppia ? parti.map((p, k) => h('div', { class: 'ss-es' }, titolo({ ...p, info: null }, k), p.noteBox, sostBtn(p))) : [a.noteBox, sostBtn(a)],
        coppia ? h('button', { class: 'sost-btn', onclick: () => sciogli(first) }, 'Separa')
          : h('button', { class: 'sost-btn', onclick: () => scegliCompagno(first, liberi.map((g) => g[0])) }, 'Unisci in superserie')));   // anche senza esercizi liberi: se ne può aggiungere uno
    buildSets();
    refreshTon();
    ring.set(1);
    if (timer.running() || timer.paused()) {
      setMid(true);
      timerUi.onTick(timer.remaining());
    }
    return card;
  };

  // --- superserie in palestra ---
  // Vale per l'allenamento di oggi e resta nella scheda, finché non si separano a mano.
  const applicaCoppia = async (fn) => {
    const r = fn({ entries: session.entries, items: [...scheda.items].sort((x, y) => x.order - y.order) });
    session.entries = r.entries;
    scheda = { ...scheda, items: r.items };
    await persistScheda();
    if (saved) await persist();
  };
  // Unisce e riapre il riquadro della coppia.
  const uniscoE = async (entry, fn) => {
    activeIdx = -1;
    await applicaCoppia(fn);
    activeIdx = inizioBlocco(session.entries.findIndex((e) => e.exerciseId === entry.exerciseId));
    if (saved) await persist();
    render();
  };
  const scegliCompagno = (entry, altri) => {
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Unisci in superserie'),
      h('p', { class: 'txt' }, `Con «${nomeDi(entry)}»:`),
      h('div', { class: 'modi' }, altri.map((altro) => h('button', { class: 'modo-op', onclick: () => {
        m.close();
        uniscoE(entry, (d) => ({ entries: unisci(d.entries, entry.exerciseId, altro.exerciseId), items: unisci(d.items, entry.exerciseId, altro.exerciseId) }));
      } }, nomeDi(altro)))),
      h('button', { class: 'btn3d', onclick: () => { m.close(); nuovoCompagno(entry); } }, h('span', { class: 'gymtxt' }, 'Nuovo esercizio')),
      h('div', { class: 'row2' }, h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'))), { onClose: scrollToExercise });
  };
  // Un esercizio che non è ancora nell'allenamento: si aggiunge alla scheda con le stesse serie del compagno, già unito.
  const nuovoCompagno = (entry) => {
    const occupato = (id) => id === entry.exerciseId || blocchi(session.entries).some((g) => g.length === 2 && g.some((e) => e.exerciseId === id));
    scegliEsercizio({
      titolo: 'Nuovo esercizio',
      testo: `Si aggiunge a questa scheda, in superserie con «${nomeDi(entry)}».`,
      conferma: 'Aggiungi',
      escluso: occupato,
      scegli: async (nuovo, modalita, chiudi) => {
        if (occupato(nuovo.id)) { toast(`«${nuovo.name}» è già ${nuovo.id === entry.exerciseId ? 'questo esercizio' : 'in una superserie'}`, 'OK', null, 5000); return; }
        const vecchio = scheda.items.find((i) => i.exerciseId === nuovo.id);
        const item = vecchio && !vecchio.hidden ? vecchio
          : { exerciseId: nuovo.id, setCount: entry.sets.length, restSec: entry.restSec, hidden: false, ...(modalita ? { mode: modalita } : {}) };
        chiudi();
        await uniscoE(entry, (d) => conCompagno(d, entry.exerciseId, newEntry(item, closed, hist, modalita), item));
      },
    });
  };
  const sciogli = async (entry) => {
    await applicaCoppia((d) => ({ entries: separa(d.entries, entry.exerciseId), items: separa(d.items, entry.exerciseId) }));
    activeIdx = session.entries.findIndex((e) => e.exerciseId === entry.exerciseId);
    if (saved) await persist();
    render();
  };

  // --- sostituire l'esercizio (es. Affondi → Leg curl) ---
  // Vale solo per questa scheda, da adesso in poi: stessa posizione e stesse serie. Lo storico dell'esercizio vecchio non si tocca e
  // resta in Progressi; quello nuovo riparte dai suoi valori (se l'hai già fatto in un'altra scheda, dall'ultima volta).
  // Finestra per scegliere un esercizio: dalla libreria (per gruppo muscolare, come in Crea) o scrivendone il nome.
  // `escluso`: id da non suggerire. `scegli(esercizio, modalità, chiudi)` decide che cosa farne.
  const scegliEsercizio = ({ titolo, testo, conferma, escluso, scegli }) => {
    const input = h('input', { class: 'input', placeholder: 'Nome del nuovo esercizio', 'aria-label': 'Nome del nuovo esercizio' });
    const sug = h('div', { class: 'suggest' });
    const extra = h('div', {});
    const norm = (t) => t.trim().toLowerCase();
    const tutti = () => [...exById.values()];
    const refresh = () => {
      const q = norm(input.value);
      sug.replaceChildren(...tutti().filter((e) => q && norm(e.name).includes(q) && !escluso(e.id)).slice(0, 6)
        .map((e) => h('button', { onclick: () => fatto(e) }, e.name)));
      extra.replaceChildren();
      if (q && !tutti().some((e) => norm(e.name) === q)) {
        extra.append(h('p', { class: 'txt mute' }, 'Esercizio nuovo: che muscolo lavora?'),
          h('input', { class: 'input', id: 'sost-target', placeholder: 'Muscolo target (es. Femorali)' }));
      }
    };
    input.addEventListener('input', refresh);
    const fatto = (ex, modalita) => scegli(ex, modalita, () => m.close());
    const crea = async () => {
      const v = input.value.trim();
      if (!v) return;
      let nuovo = tutti().find((e) => norm(e.name) === norm(v));
      if (!nuovo) {
        const target = extra.querySelector('#sost-target')?.value.trim();
        if (!target) { extra.querySelector('#sost-target')?.focus(); return; }
        nuovo = { id: uid('ex'), name: v, muscleTarget: target, synergists: [], modes: [] };
        await db.put('exercises', nuovo);
        exById.set(nuovo.id, nuovo);
      }
      fatto(nuovo);
    };
    const daLibreria = async (fam, modalita) => {
      const r = esercizioDaLibreria(fam, modalita, tutti());
      await db.put('exercises', r.ex);
      exById.set(r.ex.id, r.ex);
      fatto(r.ex, r.modalita);
    };
    const sfoglia = h('button', { class: 'btn3d', onclick: () => apriLibreria({ sceglie: daLibreria, testoScegli: 'Usa questo esercizio' }) },
      h('span', { class: 'gymtxt' }, 'Scegli dalla libreria degli esercizi'));
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, titolo),
      h('p', { class: 'txt mute' }, testo),
      sfoglia, input, sug, extra, h('div', { style: 'height:8px' }),
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn-solid', onclick: crea }, conferma))), { onClose: scrollToExercise });
  };
  const giaInScheda = (id) => scheda.items.some((i) => i.exerciseId === id && !i.hidden);

  // --- sostituire l'esercizio (es. Affondi → Leg curl) ---
  // Vale solo per questa scheda, da adesso in poi: stessa posizione e stesse serie. Lo storico dell'esercizio vecchio non si tocca e
  // resta in Progressi; quello nuovo riparte dai suoi valori (se l'hai già fatto in un'altra scheda, dall'ultima volta).
  const sostituisci = (entry, idx, ex) => scegliEsercizio({
    titolo: `Sostituisci «${ex.name}»`,
    testo: 'Solo in questa scheda, da adesso. Lo storico dell\'esercizio che togli resta in Progressi.',
    conferma: 'Sostituisci',
    escluso: giaInScheda,
    scegli: async (nuovo, modalita, chiudi) => {
      // Lo stesso esercizio con un'altra modalità: cambia solo la modalità di oggi.
      if (nuovo.id === ex.id) { if (modalita) { Object.assign(entry, cambiaModalita(entry, modalita, closed, hist)); if (saved) await persist(); chiudi(); render(); } return; }
      if (giaInScheda(nuovo.id)) { toast(`«${nuovo.name}» è già nella scheda`, 'OK', null, 5000); return; }
      if (isEntryDone(entry) && !(await confirmBox('Sostituire?', `Hai già fatto delle serie di «${ex.name}» oggi: verranno tolte da questo allenamento.`, 'Sostituisci', 'btn-pink'))) return;
      const haStorico = closed.some((x) => x.entries.some((e) => e.exerciseId === ex.id && isEntryDone(e)));
      scheda = replaceExercise(scheda, ex.id, nuovo.id, haStorico, modalita);
      const item = scheda.items.find((i) => i.exerciseId === nuovo.id && !i.hidden);
      // La superserie resta anche se la bozza è di prima dell'ultima modifica alla scheda.
      session.entries[idx] = { ...newEntry(item, closed, hist, modalita), ...(entry.conSuccessivo ? { conSuccessivo: true } : {}) };
      await persistScheda();
      if (saved) await persist();   // la bozza si salva da sola solo se l'allenamento era già iniziato
      chiudi();
      render();
    },
  });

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
    const use = (mode) => { Object.assign(entry, cambiaModalita(entry, mode, closed, hist)); persist(); render(); m.close(); };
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

  // --- reps o peso previsti per il prossimo allenamento ---
  const planValue = (entry, i, rebuild, field) => {
    const isReps = field === 'reps';
    const key = isReps ? 'nextReps' : 'nextKg';
    const cur = entry[key]?.[i];
    const inp = h('input', { class: 'field-line', inputmode: isReps ? 'numeric' : 'decimal', placeholder: isReps ? 'reps' : 'kg', 'aria-label': isReps ? 'Reps per il prossimo allenamento' : 'Peso per il prossimo allenamento', value: cur != null ? String(cur).replace('.', ',') : '' });
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, isReps ? 'Reps per il prossimo allenamento' : 'Peso per il prossimo allenamento'),
      h('p', { class: 'txt' }, `Serie ${i + 1}`),
      inp,
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn-solid', onclick: () => {
          const n = parseInt(inp.value.replace(/\D/g, ''), 10);
          const v = isReps ? (Number.isFinite(n) ? n : null) : parseKg(inp.value);
          const arr = Array.from({ length: entry.sets.length }, (_, k) => entry[key]?.[k] ?? null);
          arr[i] = v;
          entry[key] = arr.some((x) => x != null) ? arr : undefined;
          persist(); rebuild(); m.close();
        } }, 'Salva'))), { onClose: scrollToExercise });
    inp.focus();
  };

  // --- scorrimento per eliminare l'ultima serie ---
  const attachSwipe = (row, wrapEl) => {
    let x0 = null, y0 = 0, drag = false, recent = false;
    const base = () => (wrapEl.classList.contains('open') ? -90 : 0);
    const fine = () => { row.classList.remove('trascina'); row.style.transform = ''; };
    // Lo scorrimento parte da qualsiasi punto della riga (anche sopra i campi reps e kg): conta un gesto orizzontale deciso;
    // un gesto verticale resta lo scorrimento della pagina e un tocco semplice resta un tocco (scrivere nei campi).
    row.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; drag = false; });
    row.addEventListener('pointermove', (e) => {          // la riga segue il dito
      if (x0 == null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (!drag) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        drag = true;
        row.classList.add('trascina');
        try { row.setPointerCapture(e.pointerId); } catch { /* non supportato: si segue comunque il dito */ }
      }
      row.style.transform = `translateX(${Math.max(-90, Math.min(0, base() + dx))}px)`;
    });
    row.addEventListener('pointercancel', () => { x0 = null; drag = false; fine(); });
    row.addEventListener('pointerup', (e) => {
      if (x0 == null) return;
      const dx = e.clientX - x0;
      const era = drag;
      x0 = null; drag = false;
      fine();
      if (!era) return;
      if (dx < -40) wrapEl.classList.add('open');
      else if (dx > 40) wrapEl.classList.remove('open');
      recent = true;
      setTimeout(() => { recent = false; }, 400);
    });
    // Dopo uno scorrimento il campo non deve prendere il cursore (si azzererebbe il valore).
    row.addEventListener('focusin', (e) => { if (drag || recent) e.target.blur(); }, true);
  };

  render();

  // Riapertura dell'app: se c'era un timer in corso di questo allenamento, riparte da dove era rimasto.
  db.getMeta('runningTimer').then((st) => {
    if (!st || st.sessionId !== session.id) return;
    const idx = session.entries.findIndex((e) => e.exerciseId === st.exerciseId);
    if (idx < 0) { clearTimer(); return; }
    activeIdx = inizioBlocco(idx);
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
const showSummary = (sum, name, date, navigate, exById) => {
  const c = sum.compare;
  const VERDICT = {
    better: { cls: 'v-better', icon: 'arrowUp', title: 'Migliorato', text: 'Hai fatto meglio dell\'ultima volta.' },
    worse: { cls: 'v-worse', icon: 'arrowDown', title: 'Peggiorato', text: 'Hai fatto meno dell\'ultima volta.' },
    same: { cls: 'v-same', icon: 'equal', title: 'Stabile', text: 'Praticamente come l\'ultima volta.' },
  };
  const v = c?.verdict ? VERDICT[c.verdict] : null;
  // Riga di confronto: a sinistra il dato di oggi (bianco, neutro), al centro un grafichino che sale o scende rispetto all'ultima volta,
  // a destra le differenze con le due volte precedenti (verde se meglio, rosso se peggio; il tempo resta neutro).
  const short = (iso) => { const [y, m, d] = iso.split('-'); return y === date.slice(0, 4) ? `${+d}/${+m}` : `${+d}/${+m}/${y}`; };
  const trend = (delta, neutral) => (neutral || delta === 0 ? 'zero' : delta > 0 ? 'up' : 'down');
  // Saetta: freccia a zigzag in su (migliorato) o in giù (calo), con la percentuale sopra. Colore = quello del confronto (il tempo resta neutro).
  const SAETTA = {
    up: 'M5 35 L19 23 L26 29 L44 11 M34 11 H44 V21',
    down: 'M5 9 L19 21 L26 15 L44 33 M34 33 H44 V23',
    flat: 'M5 20 H44 M37 13 L44 20 L37 27',
  };
  const pctText = (ratio) => {
    const p = ratio * 100;
    const v = Math.abs(p) < 10 ? Math.round(Math.abs(p) * 10) / 10 : Math.round(Math.abs(p));
    return `${v === 0 ? '' : p > 0 ? '+' : '−'}${String(v).replace('.', ',')}%`;
  };
  const spark = (ratio, cls) => {
    const dir = Math.abs(ratio * 100) < 0.05 ? 'flat' : ratio > 0 ? 'up' : 'down';
    return h('div', { class: `sr-mid ${cls}` },
      h('span', { class: 'sp-pct' }, pctText(ratio)),
      h('span', { class: 'sp-arrow', html: `<svg viewBox="0 0 50 40" width="50" height="40" aria-hidden="true"><path d="${SAETTA[dir]}"/></svg>` }));
  };
  const statRow = (label, value, items, ratio, neutral, extra) => {
    // items: [{ text, delta, date }]
    const first = items[0];
    return h('div', { class: 'sum-row' },
      h('div', { class: 'sr-l' }, h('span', { class: 'sl' }, label), h('b', {}, value)),
      first && ratio != null ? spark(ratio, trend(first.delta, neutral)) : h('div', { class: 'sr-mid' }),
      h('div', { class: 'sr-r' }, items.map((it) => h('div', { class: 'sr-d' },
        h('span', { class: `dv ${trend(it.delta, neutral)}` }, it.text), h('span', { class: 'dc' }, `rispetto al ${short(it.date)}`)))),
      extra ?? null);
  };
  const NUM = ['', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];
  const extraText = (b) => {
    const parts = (b?.extraSets ?? []).map((x) => `${NUM[x.extra] ?? x.extra} serie in più di ${(exById?.get(x.exerciseId)?.name ?? 'un esercizio').toLowerCase()}`);
    if (parts.length === 0) return null;
    const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`;
    return h('p', { class: 'sum-extra' }, `Hai fatto ${joined}.`);
  };
  const bl = c?.baselines ?? [];
  const du = c?.durations ?? [];
  const ratio = (delta, prev) => (prev > 0 ? delta / prev : null);   // senza un valore di partenza non c'è percentuale

  const body = h('div', {},
    h('div', { class: 'cap' }, 'Allenamento concluso'),
    h('h3', {}, `${name} · ${formatDate(date)}`),
    v
      ? h('div', { class: `verdict ${v.cls}` }, icon(v.icon), h('div', {}, h('b', {}, v.title), h('span', {}, v.text)))
      : h('div', { class: 'verdict v-none' }, h('div', {}, h('b', {}, c ? 'Nessun confronto' : 'Primo allenamento'),
        h('span', {}, c ? 'Nessun esercizio da confrontare con la stessa modalità.' : 'È il primo di questa scheda: dal prossimo vedrai il confronto.'))),
    h('div', { class: 'sum-grid' },
      statRow('Tempo', formatDuration(sum.durationSec), du.map((d) => ({ text: signedDuration(d.deltaSec), delta: d.deltaSec, date: d.date })), ratio(du[0]?.deltaSec, du[0]?.sec), true),
      statRow('Tonnellaggio', `${String(sum.tonnage).replace('.', ',')} kg`, bl.map((b) => ({ text: signed(b.tonnageDelta, ' kg'), delta: b.tonnageDelta, date: b.date })), ratio(bl[0]?.tonnageDelta, bl[0]?.tonnagePrev), false),
      statRow('Serie fatte', String(sum.sets), bl.map((b) => ({ text: signed(b.setsDelta), delta: b.setsDelta, date: b.date })), ratio(bl[0]?.setsDelta, bl[0]?.setsPrev), false, extraText(bl[0]))),
    c && c.verdict
      ? h('p', { class: 'sum-note' },
        `Confronto su ${c.commonExercises === 1 ? '1 esercizio' : `${c.commonExercises} esercizi`}, ognuno con l'ultima volta nella stessa modalità. In miglioramento: ${c.improved}, in calo: ${c.worsened}.`)
      : null);
  let closed = false;
  const go = () => { if (!closed) { closed = true; navigate('#/'); } };
  const m = modal(body, { onClose: go });
  body.append(h('div', { class: 'row2' }, h('button', { class: 'btn-solid', onclick: () => m.close() }, 'Chiudi')));
};
