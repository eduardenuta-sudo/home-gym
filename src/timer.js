// Timer di riposo. Conta con l'orologio (differenza di now), non con il numero di tick:
// così non si ferma se si cambia app o se lo schermo si rallenta.

export const toSeconds = (minutes, seconds) => {
  if (![minutes, seconds].every(Number.isInteger)) return null;
  if (minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) return null;
  const total = minutes * 60 + seconds;
  return total >= 5 ? total : null;
};

export const createTimer = ({ onTick, onDone, now = Date.now, tickMs = 250 }) => {
  let endAt = null;
  let startSeconds = 0;
  let handle = null;
  let finished = false;
  let pausedLeft = null; // secondi che mancavano quando si è messo in pausa (null = non in pausa)

  const remaining = () => (pausedLeft != null ? pausedLeft : endAt == null ? startSeconds : Math.max(0, Math.ceil((endAt - now()) / 1000)));
  const running = () => endAt != null;

  const check = () => {
    if (endAt == null) return;
    onTick(remaining());
    if (now() >= endAt && !finished) {
      finished = true;
      endAt = null;
      startSeconds = 0;
      if (handle != null) { clearInterval(handle); handle = null; }
      onDone();
    }
  };

  const begin = (seconds) => {
    startSeconds = seconds;
    endAt = now() + seconds * 1000;
    pausedLeft = null;
    finished = false;
    if (handle != null) clearInterval(handle);
    if (typeof setInterval === 'function') handle = setInterval(check, tickMs);
    onTick(seconds);
  };

  return {
    start: begin,
    restart: () => begin(startSeconds),
    stop: () => {
      endAt = null;
      pausedLeft = null;
      if (handle != null) { clearInterval(handle); handle = null; }
    },
    // Cambia il tempo che manca (usato da −10s / ＋10s a timer in corso).
    adjust: (deltaSec) => {
      if (pausedLeft != null) { pausedLeft = Math.max(1, pausedLeft + deltaSec); onTick(pausedLeft); return; }
      if (endAt == null) return;
      endAt = Math.max(now() + 1000, endAt + deltaSec * 1000);
      onTick(remaining());
    },
    // Per salvare il timer in corso: l'istante di scadenza (ms) o null se fermo.
    endsAt: () => endAt,
    // Pausa: ferma il tempo che manca; resume lo fa ripartire da lì.
    pause: () => {
      if (endAt == null) return false;
      pausedLeft = Math.max(1, remaining());
      endAt = null;
      if (handle != null) { clearInterval(handle); handle = null; }
      return true;
    },
    resume: () => {
      if (pausedLeft == null) return false;
      endAt = now() + pausedLeft * 1000;
      pausedLeft = null;
      finished = false;
      if (handle != null) clearInterval(handle);
      if (typeof setInterval === 'function') handle = setInterval(check, tickMs);
      onTick(remaining());
      return true;
    },
    paused: () => pausedLeft != null,
    // Ripristina una pausa salvata (pagina chiusa e riaperta).
    restorePaused: (leftSeconds, totalSeconds) => {
      endAt = null;
      startSeconds = totalSeconds;
      pausedLeft = Math.max(1, leftSeconds);
      finished = false;
      if (handle != null) { clearInterval(handle); handle = null; }
      onTick(pausedLeft);
    },
    // Riparte da una scadenza salvata (pagina chiusa e riaperta). false se è già scaduta.
    resumeAt: (endAtMs, totalSeconds) => {
      if (endAtMs <= now()) return false;
      startSeconds = totalSeconds;
      pausedLeft = null;
      endAt = endAtMs;
      finished = false;
      if (handle != null) clearInterval(handle);
      if (typeof setInterval === 'function') handle = setInterval(check, tickMs);
      onTick(remaining());
      return true;
    },
    remaining,
    running,
    check,
  };
};
