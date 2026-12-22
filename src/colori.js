// Il colore di ogni pagina: serve a capire dove si è. Inizia e allenamento restano verdi.
const COLORI = [
  [/^#\/(crea|modifica|copia)\b/, 'viola'],
  [/^#\/(progressi|muscoli|esercizi|esercizio)\b/, 'giallo'],
  [/^#\/(archivio|visualizza|backup)\b/, 'azzurro'],
];
export const coloreDi = (hash) => COLORI.find(([re]) => re.test(hash))?.[1] ?? 'verde';
