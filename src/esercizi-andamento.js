// Andamento di forza di ogni esercizio per la schermata «Esercizi»: % rispetto alla media delle prime 3 volte. Logica pura.
import { exerciseHits } from './confronto.js';
import { gruppoMuscolo } from './ruoli.js';

const giorno = (iso) => Date.parse(iso) / 86_400_000;

// Solo le volte dell'ultima modalità usata e dello stesso tipo (con peso / corpo libero): così non si mescolano mele e pere.
export const andamentoEsercizi = ({ sessions, exercises }) => {
  const out = [];
  for (const ex of exercises) {
    const tutte = exerciseHits(sessions, ex.id);
    const ultima = tutte.at(-1);
    if (!ultima) continue;
    const hits = tutte.filter((h) => h.mode === ultima.mode && h.perf.bodyweight === ultima.perf.bodyweight);
    const base = hits.slice(0, 3).reduce((s, h) => s + h.perf.score, 0) / Math.min(3, hits.length);
    const punti = hits.map((h) => ({ x: giorno(h.session.date), y: base > 0 ? (h.perf.score / base - 1) * 100 : 0 }));
    out.push({
      id: ex.id, nome: ex.name, modalita: ultima.mode, gruppo: gruppoMuscolo(ex.muscleTarget) ?? 'Altro',
      ultima: ultima.session.date, punti, attuale: punti.length > 1 ? punti.at(-1).y : 0,
    });
  }
  return out;
};
