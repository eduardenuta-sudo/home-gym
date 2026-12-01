// Passaggio da una schermata all'altra. Non si assegna l'indirizzo (location.hash): su iPhone, sulla pagina HTTP di prova,
// Safari ricaricava tutta la pagina al primo cambio. Si aggiunge la voce alla cronologia e si avvisa l'app di ridisegnare;
// il gesto "indietro" continua a funzionare.
export const navigate = (hash, w = window) => {
  if (w.location.hash === hash) return;
  w.history.pushState(null, '', hash);
  w.dispatchEvent(new w.Event('hashchange'));
};
