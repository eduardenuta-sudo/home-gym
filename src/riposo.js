// Quando il timer di riposo parte da solo. Logica pura. Ogni serie lo avvia al massimo una volta (campo `riposo`).
import { isSetDone } from './forza.js';

export const segnaFatte = (entries) => {
  for (const e of entries) for (const s of e.sets) if (isSetDone(s)) { s.riposo = true; s.visto = true; }
};

// `sets`: le serie del giro (una, o due in superserie). `attivo`: timer in corso o in pausa. `aMano`: avviato a mano dopo il giro precedente.
// Il riposo parte con le prime reps del giro. `mostra`: il giro è appena stato compilato tutto, si può portare il timer sullo schermo.
export const completaGiro = (sets, { attivo, aMano }) => {
  const fatte = sets.filter(isSetDone);
  const parte = !fatte.every((s) => s.riposo);   // c'è una serie fatta che non ha ancora avuto il suo riposo
  if (parte) for (const s of sets) s.riposo = true;
  const avvia = parte && !attivo && !aMano;
  const compilato = fatte.length === sets.length && !sets.every((s) => s.visto);
  if (compilato) for (const s of sets) s.visto = true;
  return { avvia, aMano: parte ? false : aMano, mostra: compilato && (avvia || attivo || (!parte && !aMano)) };
};
