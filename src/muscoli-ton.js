// Andamento dei muscoli a tonnellaggio settimanale pesato, e serie a settimana. Logica pura: niente DOM, niente database.
// Ogni esercizio conta per i suoi muscoli con un peso (primario 1, secondario `f`): vedi pesiEsercizio.
import { GRUPPI_MUSCOLI, pesiEsercizio } from './ruoli.js';
import { giorno, isoDi, settimana, stima, ATTESA, ANTICIPO } from './muscoli.js';
import { isSetDone, tonnage } from './domain.js';

const LUNEDI = (idx) => idx * 7 - 3;   // giorno del lunedì della settimana `idx` (vedi `settimana`)
const tondo = (n) => Math.round(n * 100) / 100;

// Per gruppo e per settimana: tonnellaggio e serie pesati, ultimo giorno con dati, contributo di ogni esercizio.
const aggrega = ({ sessions, exercises, f }) => {
  const perId = new Map(exercises.map((e) => [e.id, { e, pesi: pesiEsercizio(e, f) }]));
  const gruppi = new Map();
  for (const session of sessions) {
    const d = giorno(session.date);
    if (!Number.isFinite(d)) continue;
    const w = settimana(d);
    for (const entry of session.entries) {
      const info = perId.get(entry.exerciseId);
      if (!info || info.pesi.size === 0) continue;
      const fatte = entry.sets.filter(isSetDone).length;
      if (fatte === 0) continue;
      // Allenamento ancora aperto con l'esercizio a metà (magari solo il riscaldamento): non conta ancora.
      if (session.endedAt == null && fatte !== entry.sets.length) continue;
      const ton = tonnage(entry.sets);
      for (const [g, peso] of info.pesi) {
        if (!gruppi.has(g)) gruppi.set(g, new Map());
        const sett = gruppi.get(g);
        if (!sett.has(w)) sett.set(w, { ton: 0, serie: 0, ultimo: d, esercizi: new Map() });
        const W = sett.get(w);
        W.ton += ton * peso; W.serie += fatte * peso; W.ultimo = Math.max(W.ultimo, d);
        W.esercizi.set(info.e.name, (W.esercizi.get(info.e.name) ?? 0) + fatte * peso);
      }
    }
  }
  return gruppi;
};

// Una voce per gruppo con dati: punti = variazione % del tonnellaggio settimanale rispetto alla base (media delle prime 3 settimane).
export const andamentoTonnellaggio = ({ sessions, exercises, oggi, f }) => {
  const oggiG = giorno(oggi);
  const gruppi = aggrega({ sessions, exercises, f });
  const corrente = settimana(oggiG);
  // Giorni di allenamento per settimana: la settimana in corso entra solo se ne ha almeno quanti la precedente (altrimenti è incompleta e farebbe scendere la linea).
  const giorniSett = new Map();
  for (const s of sessions) { const d = giorno(s.date); if (Number.isFinite(d)) { const w = settimana(d); giorniSett.set(w, (giorniSett.get(w) ?? new Set()).add(d)); } }
  return GRUPPI_MUSCOLI.filter((g) => gruppi.has(g)).map((gruppo) => {
    const sett = new Map(gruppi.get(gruppo));
    const precedenti = [...sett.keys()].filter((w) => w < corrente).sort((a, b) => a - b);
    if (sett.has(corrente) && precedenti.length && (giorniSett.get(corrente)?.size ?? 0) < (giorniSett.get(precedenti.at(-1))?.size ?? 0)) sett.delete(corrente);
    const ordine = [...sett.keys()].sort((a, b) => a - b);
    const primi = ordine.slice(0, 3).map((w) => sett.get(w).ton);
    const base = primi.reduce((a, b) => a + b, 0) / primi.length;
    const veri = ordine.map((w) => ({ x: sett.get(w).ultimo, y: base > 0 ? (sett.get(w).ton / base - 1) * 100 : 0, tipo: 'vero' }));
    const giorni = [...new Set(ordine.map((w) => sett.get(w).ultimo))].sort((a, b) => a - b);
    const valoreA = (x) => veri.filter((p) => p.x <= x).at(-1).y;
    const stime = [];
    giorni.forEach((d, i) => {
      const dopo = giorni[i + 1];
      if (dopo != null && dopo - d > ATTESA && veri.some((p) => p.x > d)) stime.push(...stima(valoreA(d), d, dopo - ANTICIPO));
    });
    const ultimoGiorno = giorni.at(-1);
    const fermoGiorni = oggiG - ultimoGiorno;
    if (fermoGiorni > ATTESA) stime.push(...stima(valoreA(ultimoGiorno), ultimoGiorno, oggiG));
    const punti = [...veri, ...stime].sort((a, b) => a.x - b.x);
    return { gruppo, punti, attuale: punti.at(-1).y, fermo: fermoGiorni > ATTESA ? { da: isoDi(ultimoGiorno), giorni: fermoGiorni } : null };
  });
};

// Una voce per ciascun gruppo (anche senza dati): serie effettive per settimana, con il contributo di ogni esercizio.
export const serieSettimanali = ({ sessions, exercises, oggi, f }) => {
  const corrente = settimana(giorno(oggi));
  const gruppi = aggrega({ sessions, exercises, f });
  return GRUPPI_MUSCOLI.map((gruppo) => {
    const sett = gruppi.get(gruppo) ?? new Map();
    const settimane = [...sett.keys()].sort((a, b) => a - b).map((w) => ({
      inizio: isoDi(LUNEDI(w)),
      serie: tondo(sett.get(w).serie),
      parziale: w === corrente,
      esercizi: [...sett.get(w).esercizi].map(([nome, serie]) => ({ nome, serie: tondo(serie) })).sort((a, b) => b.serie - a.serie || a.nome.localeCompare(b.nome)),
    }));
    return { gruppo, settimane };
  });
};
