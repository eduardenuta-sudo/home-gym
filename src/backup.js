// Formato del backup e CSV. Pure: nessun accesso a database o DOM.

const FORMAT = 'allenamento-backup';
const VERSION = 1;

export const buildBackup = ({ exercises, schede, sessions, meta }, nowIso) => ({
  format: FORMAT,
  version: VERSION,
  exportedAt: nowIso,
  exercises, schede, sessions, meta: { ...(meta ?? {}), lastBackupAt: nowIso },   // la data sta nel file: importandolo la ritrovi (il triangolo rosso non torna)
});

// Un file senza data dell'ultimo backup (fatto da una versione precedente): vale la data in cui è stato esportato.
export const withBackupDate = (meta, exportedAt) => ({ ...(meta ?? {}), lastBackupAt: meta?.lastBackupAt ?? exportedAt });

export const parseBackup = (text) => {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('Il file non è leggibile: non sembra un file di backup.');
  }
  if (!obj || obj.format !== FORMAT) throw new Error('Questo non è un file di backup di Allenamento.');
  if (typeof obj.version !== 'number' || obj.version > VERSION) {
    throw new Error('Il backup viene da una versione più nuova dell\'app: aggiorna l\'app prima di importarlo.');
  }
  for (const k of ['exercises', 'schede', 'sessions']) {
    if (!Array.isArray(obj[k])) throw new Error('Il backup è incompleto: mancano dei dati.');
  }
  const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
  const hasId = (r) => isObj(r) && typeof r.id === 'string' && r.id !== '';
  const bad = () => new Error('Il backup contiene dati danneggiati: non è stato importato niente.');
  if (!obj.exercises.every(hasId)) throw bad();
  if (!obj.schede.every((s) => hasId(s) && Array.isArray(s.items) && Array.isArray(s.pauses))) throw bad();
  if (!obj.sessions.every((s) => hasId(s) && typeof s.date === 'string' && Array.isArray(s.entries))) throw bad();
  if (obj.meta != null && !isObj(obj.meta)) throw bad();
  return { exercises: obj.exercises, schede: obj.schede, sessions: obj.sessions, meta: obj.meta ?? {} };
};

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toStoricoCsv = (sessions, exercises, schede) => {
  const exById = new Map(exercises.map((e) => [e.id, e]));
  const scById = new Map(schede.map((s) => [s.id, s]));
  const rows = ['data,scheda,esercizio,muscolo_target,muscoli_sinergici,set_n,reps,kg'];
  const ordered = sessions
    .filter((s) => s.endedAt != null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startedAt - b.startedAt));
  for (const session of ordered) {
    const scheda = scById.get(session.schedaId)?.name ?? '';
    for (const entry of session.entries) {
      const ex = exById.get(entry.exerciseId);
      entry.sets.forEach((set, i) => {
        if (set.reps == null) return;
        rows.push([
          session.date, scheda, ex?.name ?? '', ex?.muscleTarget ?? '',
          (ex?.synergists ?? []).join(', '), i + 1, set.reps, set.kg ?? 1, // corpo libero: peso 1
        ].map(csvCell).join(','));
      });
    }
  }
  return rows.join('\n') + '\n';
};
