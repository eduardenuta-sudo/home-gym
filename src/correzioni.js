// Correzione una tantum dei dati (l'utente, 20/12/2026): tre sedute di ottobre hanno le serie pesanti della Lat machine
// scritte sotto «Pull down». Pura e ripetibile: dopo la prima volta non trova più niente.
const SEDUTE = new Set(['imp2_ii2_2026-10-01', 'imp2_ii2_2026-10-09', 'imp2_ii2_2026-10-19']);
const SOGLIA_KG = 40;   // il Pull down vero sta sui 12–14 kg; quelle serie hanno 60–64 kg
const trova = (exercises, nome) => exercises.find((e) => e.name.trim().toLowerCase() === nome);

export const correggiLatMachine = (data) => {
  const lat = trova(data.exercises, 'lat machine');
  const pull = trova(data.exercises, 'pull down');
  if (!lat || !pull) return null;
  let cambiato = false;
  const sessions = data.sessions.map((s) => {
    if (!SEDUTE.has(s.id)) return s;
    const entries = s.entries.map((e) => {
      if (e.exerciseId !== pull.id || !e.sets.length || !e.sets.every((x) => x.kg >= SOGLIA_KG)) return e;
      cambiato = true;
      return { ...e, exerciseId: lat.id };
    });
    return { ...s, entries };
  });
  return cambiato ? { ...data, sessions } : null;
};

// 09/07/2026: in quella seduta peso e ripetizioni sono scritti al contrario (Lat machine: «50 rip. con 4 kg» = 50 kg × 4;
// Curl EZ: «24 rip. con 8 kg» = 24 kg × 8). Si scambiano solo le serie con il peso minore delle ripetizioni, e solo lì.
const SEDUTA_LUGLIO = 'imp2_ii2_2026-07-09';
const SCAMBIO = [['lat machine', (x) => x.reps >= 50 && x.kg < 10], ['curl bicipiti', (x) => x.reps === 24 && x.kg < 24]];

export const correggiScambioLuglio = (data) => {
  const sessione = data.sessions.find((s) => s.id === SEDUTA_LUGLIO);
  if (!sessione) return null;
  let cambiato = false;
  const regole = SCAMBIO.map(([nome, test]) => [trova(data.exercises, nome)?.id, test]).filter(([id]) => id);
  const entries = sessione.entries.map((e) => {
    const regola = regole.find(([id]) => id === e.exerciseId);
    if (!regola) return e;
    return { ...e, sets: e.sets.map((x) => { if (!regola[1](x)) return x; cambiato = true; return { ...x, reps: x.kg, kg: x.reps }; }) };
  });
  return cambiato ? { ...data, sessions: data.sessions.map((s) => (s.id === SEDUTA_LUGLIO ? { ...s, entries } : s)) } : null;
};
