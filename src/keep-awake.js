// Tiene lo schermo acceso durante l'allenamento (Screen Wake Lock, iOS 16.4 e successivi).
// Se il browser non la offre, l'app funziona lo stesso: lo schermo segue il blocco automatico.

let lock = null;
let wanted = false;

const acquire = async () => {
  if (!wanted || !('wakeLock' in navigator)) return;
  try {
    const l = await navigator.wakeLock.request('screen');
    if (!wanted) { l.release().catch(() => {}); return; } // si è già usciti dall'allenamento
    lock = l;
    lock.addEventListener('release', () => {
      lock = null;
      // Se il sistema lo toglie mentre l'app è ancora aperta, lo richiedo subito di nuovo.
      if (wanted && document.visibilityState === 'visible') setTimeout(acquire, 300);
    });
  } catch { /* permesso negato o batteria scarica: si prosegue senza */ }
};

// Il blocco viene rilasciato dal sistema quando la pagina non è visibile: va richiesto di nuovo al ritorno.
const onVisible = () => {
  if (document.visibilityState === 'visible' && wanted && !lock) acquire();
};

// Se la richiesta era stata rifiutata (succede), ogni tocco sullo schermo riprova: è un gesto dell'utente, quindi iOS lo accetta.
const onTouch = () => { if (wanted && !lock) acquire(); };

export const enableKeepAwake = async () => {
  wanted = true;
  document.addEventListener('visibilitychange', onVisible);
  document.addEventListener('pointerdown', onTouch, true);
  await acquire();
};

export const disableKeepAwake = () => {
  wanted = false;
  document.removeEventListener('visibilitychange', onVisible);
  document.removeEventListener('pointerdown', onTouch, true);
  lock?.release().catch(() => {});
  lock = null;
};

export const isKeepAwakeActive = () => lock != null;
