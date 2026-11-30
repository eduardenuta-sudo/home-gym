import { staleAction, closeAt, closedAloneText } from './domain.js';

// Gestisce gli allenamenti lasciati aperti oltre il limite (vedi staleAction in domain.js): con serie fatte li chiude e salva,
// senza serie fatte li scarta in silenzio (nessun avviso, nessuna traccia).
// Restituisce { messaggi: avvisi per quelli chiusi, cambiato: true se è stato chiuso o scartato qualcosa }.
export const chiudiScadute = async (db, now = Date.now()) => {
  const messaggi = [];
  let cambiato = false;
  const schede = await db.getAll('schede');
  for (const s of await db.getAll('sessions')) {
    const act = staleAction(s, now);
    if (!act) continue;
    cambiato = true;
    const nome = schede.find((x) => x.id === s.schedaId)?.name ?? 'Allenamento';
    if (act.kind === 'close') {
      const closed = closeAt(s, act.end);
      await db.put('sessions', closed);
      const sc = schede.find((x) => x.id === s.schedaId);
      if (sc) await db.put('schede', { ...sc, lastTrainedAt: s.date });
      messaggi.push(`${nome} ${closedAloneText(closed)}`);
    } else {
      await db.del('sessions', s.id);
    }
    const run = await db.getMeta('runningTimer');
    if (run?.sessionId === s.id) await db.setMeta('runningTimer', null);
  }
  return { messaggi, cambiato };
};
