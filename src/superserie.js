// Superserie: due esercizi vicini, il primo porta `conSuccessivo`. Vale per gli esercizi di una scheda (items) e di un allenamento (entries).
// Logica pura: ogni funzione restituisce copie.

// Gli esercizi visibili raggruppati: blocchi di uno o di due.
export const blocchi = (list) => {
  const vis = list.filter((x) => !x.hidden);
  const out = [];
  for (let i = 0; i < vis.length; i += 1) {
    if (vis[i].conSuccessivo && vis[i + 1]) { out.push([vis[i], vis[i + 1]]); i += 1; }
    else out.push([vis[i]]);
  }
  return out;
};

const senza = ({ conSuccessivo, ...x }) => x;

export const normalizza = (list) => {
  const primi = new Set(blocchi(list).filter((b) => b.length === 2).map((b) => b[0]));
  return list.map((x) => (primi.has(x) ? x : senza(x)));
};

const rinumera = (list) => list.map((x, i) => (x.order === undefined ? x : { ...x, order: i + 1 }));

// Il blocco (nell'elenco già normalizzato) che contiene l'esercizio.
const bloccoDi = (list, id) => blocchi(list).find((b) => b.some((x) => x.exerciseId === id && !x.hidden));

// Porta l'esercizio con meno serie al numero dell'altro (scheda: setCount; allenamento: sets).
const pareggia = (x, a, b) => {
  if (x.sets) {
    const n = Math.max(a.sets.length, b.sets.length);
    return { ...x, sets: [...x.sets, ...Array.from({ length: n - x.sets.length }, () => ({ reps: null, kg: null }))] };
  }
  return { ...x, setCount: Math.max(a.setCount, b.setCount) };
};

export const unisci = (list, idA, idB) => {
  const pulito = normalizza(list);
  const ba = bloccoDi(pulito, idA);
  const bb = bloccoDi(pulito, idB);
  if (idA === idB || ba?.length !== 1 || bb?.length !== 1) return list;
  const [a, b] = [ba[0], bb[0]];
  const out = pulito.filter((x) => x !== b);
  out.splice(out.indexOf(a), 1, { ...pareggia(a, a, b), conSuccessivo: true }, { ...pareggia(b, a, b), restSec: a.restSec });
  return rinumera(out);
};

export const separa = (list, id) => {
  const primo = bloccoDi(normalizza(list), id)?.[0].exerciseId;
  return normalizza(list).map((x) => (x.exerciseId === primo ? senza(x) : x));
};

export const spostaBlocco = (list, id, delta) => {
  const pulito = normalizza(list);
  const gruppi = blocchi(pulito);
  const i = gruppi.findIndex((b) => b.some((x) => x.exerciseId === id));
  const j = i + delta;
  if (i < 0 || j < 0 || j >= gruppi.length) return list;
  [gruppi[i], gruppi[j]] = [gruppi[j], gruppi[i]];
  const vis = gruppi.flat();
  let k = 0;
  return rinumera(pulito.map((x) => (x.hidden ? x : vis[k++])));   // i nascosti restano dov'erano
};

// Rimette un esercizio nascosto: resta al suo posto, ma se cadrebbe in mezzo a una coppia va in fondo.
export const riporta = (list, id) => {
  const x = list.find((i) => i.exerciseId === id);
  const prima = list.slice(0, list.indexOf(x)).filter((i) => !i.hidden).at(-1);
  const out = list.map((i) => (i === x ? { ...i, hidden: false } : i));
  if (prima?.conSuccessivo) out.push(...out.splice(list.indexOf(x), 1));
  return rinumera(out);
};

// Unisce ad `idA` un esercizio che può non esserci ancora, nell'allenamento (`entries`) e nella scheda (`items`): lo aggiunge dove manca.
export const conCompagno = ({ entries, items }, idA, entry, item) => {
  const idB = item.exerciseId;
  const ordinati = [...items].sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  const inScheda = ordinati.some((i) => i.exerciseId === idB && !i.hidden);
  const scheda = inScheda ? ordinati
    : [...ordinati.filter((i) => i.exerciseId !== idB), { ...item, hidden: false, order: Math.max(0, ...ordinati.map((i) => i.order ?? 0)) + 1 }];
  const allenamento = entries.some((e) => e.exerciseId === idB) ? entries : [...entries, entry];
  return { entries: unisci(allenamento, idA, idB), items: unisci(scheda, idA, idB) };
};
