import { h, icon, modal, confirmBox, todayIso, uid } from '../ui.js';
import { archiveScheda } from '../domain.js';
import { openHistory } from './storico-popup.js';
import { playIntro, ripristinaVetri } from '../intro.js';
import { famigliaDi } from '../famiglia-di.js';
import { blocchi, normalizza, unisci, separa, spostaBlocco, riporta } from '../superserie.js';
import { apriLibreria, cercaInLibreria, esercizioDaLibreria } from './libreria.js';

const PETTO = [0.364, 0.597];   // il petto nella figura (img/crea-gym.png)
const VICINO = 11;            // ingrandimento di partenza della sagoma: lo schermo è tutto nero
let introFatta = false;       // come nelle altre pagine: l'apertura parte una volta sola per avvio dell'app
const riduciMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const NEW_ITEM = { setCount: 4, restSec: 90, hidden: false };

// Crea una scheda nuova (#/crea), modifica una esistente (#/modifica/:id) o salva come nuova una scheda partendo da una archiviata (#/copia/:id).
export const renderCrea = async ({ db, params, navigate }) => {
  const [exList, schede, sessions] = await Promise.all([db.getAll('exercises'), db.getAll('schede'), db.getAll('sessions')]);
  const exById = new Map(exList.map((e) => [e.id, e]));
  const source = params.id ? schede.find((s) => s.id === params.id) : null;
  if (params.id && !source) return h('p', { class: 'txt' }, 'Scheda non trovata.');
  const copying = !!params.copy;   // parte dagli esercizi di una scheda archiviata e si salva come scheda nuova: l'originale non cambia
  const editing = copying ? null : source;

  let name = editing?.name ?? (copying ? `${source.name} (copia)` : '');
  let items = editing ? editing.items.map((i) => ({ ...i })) : copying ? source.items.filter((i) => !i.hidden).map((i, k) => ({ ...i, order: k + 1 })) : [];
  items = normalizza([...items].sort((a, b) => a.order - b.order));
  const el = h('div', { class: 'crea' });
  document.body.classList.add('verde');   // verde del tema (bordi e ombre), come le altre schermate
  const destroy = () => document.body.classList.remove('verde');
  // Figura e apertura solo creando una scheda nuova (non in modifica né in copia). Creata una volta: la pagina si ridisegna spesso.
  const nuova = !editing && !copying;
  const figura = nuova ? h('div', { class: 'hero-inizia' },
    h('img', { class: 'fig', src: 'img/crea-gym.png', alt: '', width: 760, height: 855 }),
    h('img', { class: 'sag', src: 'img/crea-gym-sagoma.png', alt: '', width: 760, height: 855 })) : null;

  const hasHistory = (exerciseId) =>
    editing && sessions.some((s) => s.schedaId === editing.id && s.entries.some((e) => e.exerciseId === exerciseId));

  // Toccando il nome si azzera subito e si scrive quello nuovo; se si esce senza scrivere, torna quello di prima.
  const nameInput = () => {
    let typed = false;
    const inp = h('input', { class: 'input', value: name, placeholder: 'Es. Full body 3, Petto e bicipiti', 'aria-label': 'Nome della scheda', oninput: (e) => { typed = true; name = e.target.value; } });
    inp.addEventListener('focus', () => { typed = false; inp.value = ''; });
    inp.addEventListener('blur', () => { if (!typed) inp.value = name; });
    return inp;
  };

  const draw = () => {
    // replaceChildren(null) scriverebbe la parola "null" nella pagina: le parti vuote si tolgono.
    el.replaceChildren(...[
      h('div', { class: 'topbar' }, h('button', { class: 'back', onclick: () => navigate(copying ? `#/visualizza/${encodeURIComponent(source.id)}` : '#/') }, icon('chevronLeft'), copying ? 'Scheda' : 'Home'),
        copying ? h('button', { class: 'back', onclick: () => navigate('#/') }, 'Home') : null),   // dalla copia si torna alla Home in un tocco
      figura,
      h('div', { class: 'inizia-tit' }, h('span', { class: 'gymtxt' }, editing ? 'Modifica scheda' : copying ? 'Nuova scheda' : 'Crea nuove schede')),
      editing || copying ? h('p', { class: 'txt mute crea-sub' }, copying ? `Parte da «${source.name}»` : name) : null,
      h('h2', { class: 'gymtxt' }, 'Nome della scheda'),
      nameInput(),
      h('h2', { class: 'gymtxt' }, 'Esercizi'),
      ...exerciseList(),
      addExerciseBox(),
      removedBox(),
      h('button', { class: 'btn3d crea-salva', onclick: review }, h('span', { class: 'gymtxt' }, copying ? 'Salva come nuova scheda' : 'Salva scheda')),
      editing ? h('div', { class: 'row2' }, h('button', { class: 'btn-pink', onclick: finish }, 'Scheda finita (archivia)')) : null,
      !editing && !copying ? existingList() : null,
    ].filter((x) => x != null));
  };

  // Esercizi tolti dalla scheda ma con storico: restano consultabili da qui.
  const removedBox = () => {
    if (!editing) return null;
    const gone = items.filter((i) => i.hidden && hasHistory(i.exerciseId));
    if (gone.length === 0) return null;
    return h('div', {}, h('h2', { class: 'gymtxt' }, 'Esercizi tolti'),
      ...gone.map((it) => {
        const ex = exById.get(it.exerciseId);
        return h('div', { class: 'list-row' }, h('div', { class: 'nm' }, ex?.name ?? '?'),
          h('button', { class: 'mini-btn', onclick: () => openHistory({ schedaId: editing.id, exercise: ex ?? { id: it.exerciseId, name: '?' }, sessions }) }, 'Storico'));
      }));
  };

  const move = (it, delta) => { items = spostaBlocco(items, it.exerciseId, delta); draw(); };

  // L'elenco a blocchi: un esercizio solo (con «Unisci al successivo» se anche il prossimo è libero) o una superserie con «Separa».
  const exerciseList = () => {
    const gruppi = blocchi(items);
    let n = 0;
    return gruppi.flatMap((g, i) => {
      const rows = g.map((it) => exerciseRow(it, n++, i === 0, i === gruppi.length - 1));
      if (g.length === 2) {
        return [h('div', { class: 'ss-coppia' }, h('div', { class: 'ss-tit' }, 'SUPERSERIE'), ...rows,
          h('button', { class: 'mini-btn ss-btn', onclick: () => { items = separa(items, g[0].exerciseId); draw(); } }, 'Separa'))];
      }
      const next = gruppi[i + 1];
      return next?.length === 1
        ? [...rows, h('button', { class: 'mini-btn ss-btn', onclick: () => { items = unisci(items, g[0].exerciseId, next[0].exerciseId); draw(); } }, 'Unisci al successivo')]
        : rows;
    });
  };

  const exerciseRow = (it, idx, primo, ultimo) => {
    const ex = exById.get(it.exerciseId);
    return h('div', { class: 'list-row' },
      h('div', { class: 'nm' }, `${idx + 1} · ${ex?.name ?? '?'}`, h('small', {}, ex?.muscleTarget ?? '')),
      h('button', { class: 'mini-btn', 'aria-label': 'Sposta su', disabled: primo, onclick: () => move(it, -1) }, rotate(icon('chevronDown'), 180)),
      h('button', { class: 'mini-btn', 'aria-label': 'Sposta giù', disabled: ultimo, onclick: () => move(it, 1) }, icon('chevronDown')),
      famigliaDi(ex, it.mode) ? h('button', { class: 'mini-btn', 'aria-label': 'Informazioni sull\'esercizio', onclick: () => { const f = famigliaDi(ex, it.mode); apriLibreria({ soloEsercizio: f.fam, modalita: f.modalita, indietroA: name.trim() ? `Scheda ${name.trim()}` : 'Scheda' }); } }, 'i') : null,
      editing ? h('button', { class: 'mini-btn', onclick: () => rename(ex) }, 'Rinomina') : null,
      h('button', { class: 'mini-btn danger', onclick: () => remove(it) }, 'Togli'));
  };
  const rotate = (node, deg) => { node.style.transform = `rotate(${deg}deg)`; return node; };

  const rename = (ex) => {
    const inp = h('input', { class: 'input', value: ex.name });
    const m = modal(h('div', {},
      h('div', { class: 'cap' }, 'Rinomina esercizio'), inp,
      h('div', { class: 'row2' },
        h('button', { class: 'btn-line', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn-solid', onclick: async () => {
          const v = inp.value.trim();
          if (!v) return;
          ex.name = v; // lo storico resta: l'esercizio è lo stesso, cambia solo il nome
          await db.put('exercises', ex);
          m.close(); draw();
        } }, 'Salva'))));
  };

  const remove = (it) => {
    items = separa(items, it.exerciseId);   // togliendone uno la superserie si scioglie
    if (hasHistory(it.exerciseId)) items = items.map((x) => (x.exerciseId === it.exerciseId ? { ...x, hidden: true } : x)); // nascosto, lo storico resta
    else items = items.filter((x) => x.exerciseId !== it.exerciseId);
    draw();
  };

  const addExerciseBox = () => {
    const input = h('input', { class: 'input', placeholder: 'Nome dell\'esercizio', 'aria-label': 'Nome dell\'esercizio' });
    const sug = h('div', { class: 'suggest' });
    const extra = h('div', {});
    const norm = (s) => s.trim().toLowerCase();
    const inList = (id) => items.some((i) => i.exerciseId === id && !i.hidden);

    const refresh = () => {
      const q = norm(input.value);
      sug.replaceChildren(...exList
        .filter((e) => q && norm(e.name).includes(q) && !inList(e.id))
        .slice(0, 6)
        .map((e) => h('button', { onclick: () => add(e) }, e.name)),
      ...cercaInLibreria(input.value).slice(0, 6)
        .map(({ fam, modalita }) => h('button', { class: 'sug-lib', onclick: () => addDaLibreria(fam, modalita) }, `${fam.nome} · ${modalita}${fam.varianti.length > 1 ? '' : ' · libro'}`)));
      const known = exList.find((e) => norm(e.name) === q);
      extra.replaceChildren();
      if (q && !known) {
        extra.append(
          h('p', { class: 'txt mute' }, 'Esercizio nuovo: che muscolo lavora?'),
          h('input', { class: 'input', id: 'target', placeholder: 'Muscolo target (es. Deltoide laterale)' }),
          h('div', { style: 'height:8px' }),
          h('input', { class: 'input', id: 'syn', placeholder: 'Sinergici, separati da virgola (facoltativo)' }));
      }
    };
    input.addEventListener('input', refresh);

    const add = async (ex) => {
      const existing = items.find((i) => i.exerciseId === ex.id);
      if (existing?.hidden) items = riporta(items, ex.id);
      else if (existing) { /* già nella scheda */ }
      else items.push({ exerciseId: ex.id, order: items.length + 1, ...NEW_ITEM });
      draw();
    };

    // Esercizio della libreria con la modalità scelta (es. «Panca piana · manubri»): va nell'esercizio che hai già con quel nome
    // (stessa categoria, storico intatto) e gli si aggiunge solo quella modalità; se non c'è, se ne crea uno nuovo con muscolo e sinergici del libro.
    const addDaLibreria = async (fam, modalita) => {
      const { ex, nuovo, modalita: scelta } = esercizioDaLibreria(fam, modalita, exList);
      if (nuovo) { exList.push(ex); exById.set(ex.id, ex); }
      await db.put('exercises', ex);
      if (inList(ex.id)) { alertBox(`«${ex.name}» è già nella scheda. La modalità «${scelta}» è stata aggiunta: la scegli durante l'allenamento.`); return; }
      const existing = items.find((i) => i.exerciseId === ex.id);
      if (existing) { items = riporta(items, ex.id); items.find((i) => i.exerciseId === ex.id).mode = scelta; }
      else items.push({ exerciseId: ex.id, order: items.length + 1, ...NEW_ITEM, mode: scelta });
      draw();
    };

    const campo = h('div', { style: 'display:none' }, input, sug, extra, h('div', { style: 'height:8px' }));
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addBtn.click(); } });   // il campo è sotto il pulsante: si conferma anche dalla tastiera
    const addBtn = h('button', { class: 'btn3d', onclick: async () => {
      if (campo.style.display === 'none') { campo.style.display = ''; input.focus(); return; }
      const v = input.value.trim();
      if (!v) return;
      let ex = exList.find((e) => norm(e.name) === norm(v));
      if (!ex) {
        const target = extra.querySelector('#target')?.value.trim();
        if (!target) { extra.querySelector('#target')?.focus(); return; }
        const syn = (extra.querySelector('#syn')?.value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
        ex = { id: uid('ex'), name: v, muscleTarget: target, synergists: syn };
        await db.put('exercises', ex);
        exList.push(ex); exById.set(ex.id, ex);
      }
      add(ex);
    } }, h('span', { class: 'gymtxt' }, 'Aggiungi nuovo esercizio'));
    const sfoglia = h('button', { class: 'btn3d', onclick: () => apriLibreria({ sceglie: addDaLibreria }) }, h('span', { class: 'gymtxt' }, 'Aggiungi dalla libreria degli esercizi'));
    return h('div', {}, sfoglia, addBtn, campo);
  };

  const review = async () => {
    const vis = items.filter((i) => !i.hidden);
    if (!name.trim()) return alertBox('Dai un nome alla scheda.');
    if (vis.length === 0) return alertBox('Aggiungi almeno un esercizio.');
    const ok = await confirmBox(
      editing ? 'Salvare le modifiche?' : copying ? 'Salvare come nuova scheda?' : 'Salvare la scheda?',
      `${name.trim()}: ${vis.map((i) => exById.get(i.exerciseId)?.name).join(' · ')}`, 'Salva');
    if (!ok) return;
    const ordered = normalizza(items).map((i, k) => ({ ...i, order: k + 1 }));
    const scheda = editing
      ? { ...editing, name: name.trim(), items: ordered }
      : { id: uid('sc'), name: name.trim(), createdAt: todayIso(), status: 'active', lastTrainedAt: null, pauses: [], items: ordered, ...(copying ? { parentId: source.id } : {}) };   // parentId: la nuova scheda eredita storico e valori di quella da cui nasce
    await db.put('schede', scheda);
    navigate('#/inizia');
  };

  const finish = async () => {
    if (!(await confirmBox('Scheda finita?', 'La scheda va in archivio con il suo storico: potrai rifarla quando vuoi.', 'Archivia', 'btn-pink'))) return;
    await db.put('schede', archiveScheda({ ...editing, name: name.trim() || editing.name, items }, todayIso()));
    navigate('#/archivio');
  };

  const alertBox = (text) => { const m = modal(h('div', {}, h('p', { class: 'txt' }, text), h('div', { class: 'row2' }, h('button', { class: 'btn-solid', onclick: () => m.close() }, 'OK')))); };

  const existingList = () => {
    const active = schede.filter((s) => s.status === 'active');
    if (!active.length) return null;
    return h('div', {}, h('h2', { class: 'gymtxt' }, 'Modifica una scheda esistente'),
      ...active.map((s) => h('div', { class: 'list-row' }, h('div', { class: 'nm' }, s.name),
        h('button', { class: 'mini-btn', onclick: () => navigate(`#/modifica/${encodeURIComponent(s.id)}`) }, 'Modifica'))));
  };

  draw();
  // Stessa grafica delle altre pagine: cielo con le stelle e frammenti di vetro dietro.
  const apertura = nuova && !introFatta && !riduciMoto();
  if (nuova) introFatta = true;
  const outer = h('div', { class: apertura ? 'intro' : '' }, h('div', { class: 'home-cielo' }));
  if (!apertura) ripristinaVetri(outer, 'viola');
  outer.append(el);
  if (apertura) {
    await Promise.all([...outer.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    playIntro(outer, PETTO, VICINO, 'viola');
  }
  return { el: outer, destroy };
};
