// Rotella a scorrimento, come quella del timer dell'iPhone: scorre e si ferma sul numero.
const ITEM = 40;

export const wheel = (max, initial, label) => {
  const list = document.createElement('div');
  list.className = 'wheel';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', label);
  for (let i = 0; i <= max; i++) {
    const d = document.createElement('div');
    d.className = 'wi';
    d.textContent = String(i);
    list.append(d);
  }
  const band = document.createElement('div');
  band.className = 'wheel-band';
  const lbl = document.createElement('div');
  lbl.className = 'wheel-lbl';
  lbl.textContent = label;
  const el = document.createElement('div');
  el.className = 'wheel-col';
  el.append(list, band, lbl);
  const value = () => Math.min(max, Math.max(0, Math.round(list.scrollTop / ITEM)));
  // Va chiamato dopo che la rotella è nella pagina (serve la misura).
  const ready = () => { list.scrollTop = initial * ITEM; };
  return { el, value, ready };
};
