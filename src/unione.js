// Unione di "Shoulder press" e "Military press" in un esercizio solo con due modalità. Pura: nessun accesso a database o DOM.
import { isEntryDone } from './domain.js';

const NOME = 'Shoulder press (military)';
const trova = (exercises, nome) => exercises.find((e) => e.name.trim().toLowerCase() === nome);

// Allenamento che li ha entrambi: si toglie la riga rimasta vuota e senza nota; le serie fatte restano tutte.
const senzaDoppioneVuoto = (entries, id) => {
  const doppi = entries.filter((e) => e.exerciseId === id);
  if (doppi.length < 2) return entries;
  const vuota = (e) => !isEntryDone(e) && !e.note;
  const tenute = doppi.filter((e) => !vuota(e));
  const restano = new Set(tenute.length ? tenute : [doppi[0]]);
  return entries.filter((e) => e.exerciseId !== id || restano.has(e));
};

// Restituisce i dati uniti, oppure null se non c'è niente da fare (già uniti, o manca uno dei due).
export const unisciShoulder = (data) => {
  const shoulder = trova(data.exercises, 'shoulder press');
  const military = trova(data.exercises, 'military press');
  if (!shoulder || !military) return null;
  const id = shoulder.id;
  const nostro = (x) => x === id || x === military.id;

  const altre = [...(shoulder.modes ?? []), ...(military.modes ?? [])].filter((m) => m !== 'seduto');
  const unito = { ...shoulder, name: NOME, modes: [...new Set(['bilanciere', 'manubri', ...altre])] };
  const exercises = data.exercises.filter((e) => e.id !== military.id).map((e) => (e.id === id ? unito : e));

  const sessions = data.sessions.map((s) => {
    if (!s.entries.some((e) => nostro(e.exerciseId))) return s;
    const entries = s.entries.map((e) => {
      if (e.exerciseId === military.id) return { ...e, exerciseId: id, mode: e.mode || 'bilanciere' };
      if (e.exerciseId === id) return { ...e, mode: !e.mode || e.mode === 'seduto' ? 'manubri' : e.mode };
      return e;
    });
    return { ...s, entries: senzaDoppioneVuoto(entries, id) };
  });

  const schede = data.schede.map((s) => {
    const voci = s.items.filter((i) => nostro(i.exerciseId));
    if (voci.length === 0) return s;
    const tenuta = [...voci].sort((a, b) => Number(!!a.hidden) - Number(!!b.hidden) || a.order - b.order)[0];
    return { ...s, items: s.items.filter((i) => !nostro(i.exerciseId) || i === tenuta).map((i) => (i === tenuta ? { ...i, exerciseId: id } : i)) };
  });

  const timer = data.meta?.runningTimer;
  const meta = timer?.exerciseId === military.id ? { ...data.meta, runningTimer: { ...timer, exerciseId: id } } : data.meta;
  return { ...data, exercises, schede, sessions, meta };
};
