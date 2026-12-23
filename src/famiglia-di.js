// Quale esercizio della libreria dei libri corrisponde a un esercizio dell'app (per il pulsante «i»). Logica pura.
import { FAMIGLIE } from './libreria-dati.js';

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// Cerca per `libFamiglia` (esercizi nati dalla libreria), poi per nome: nome dell'esercizio, alias o nome di una modalità.
// Restituisce { fam, modalita } (modalita = quella della scheda da aprire per prima, se si capisce) oppure null.
export const famigliaDi = (ex, mode = '') => {
  if (!ex) return null;
  const per = (nome) => FAMIGLIE.find((f) => norm(f.nome) === norm(nome));
  const fam = (ex.libFamiglia && per(ex.libFamiglia))
    ?? FAMIGLIE.find((f) => [f.nome, ...(f.alias ?? []), ...f.varianti.map((v) => v.esistente)].filter(Boolean).some((n) => norm(n) === norm(ex.name)));
  if (!fam) return null;
  const daNome = fam.varianti.find((v) => v.esistente && norm(v.esistente) === norm(ex.name));
  // Prima la modalità identica, poi quella che contiene tutte le parole scritte («Seduto» → «da seduto», «EZ» → «bilanciere EZ»).
  const parole = norm(mode).split(/\s+/).filter(Boolean);
  const daModo = parole.length
    ? fam.varianti.find((v) => norm(v.modalita) === norm(mode)) ?? fam.varianti.find((v) => parole.every((p) => norm(v.modalita).split(/\s+/).includes(p)))
    : null;
  return { fam, modalita: (daModo ?? daNome ?? fam.varianti[0]).modalita };
};
