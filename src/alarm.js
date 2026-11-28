// Allarme del timer: un beep al secondo per la durata scelta (3-15 s).

export const ringFor = (seconds, { beep, schedule, cancel, onEnd, silence }) => {
  let handle = null;
  let left = Math.max(0, Math.floor(seconds));
  let ended = false;
  const end = () => { if (!ended) { ended = true; onEnd?.(); } };
  const step = () => {
    handle = null;
    if (left <= 0) { end(); return; }
    beep();
    left -= 1;
    handle = schedule(step, 1000); // anche dopo l'ultimo bip: la fine (che libera l'audio) arriva a secondo finito, non subito
  };
  if (left > 0) handle = schedule(step, 0); else end();
  return { stop: () => { left = 0; if (handle != null) cancel(handle); handle = null; silence?.(); end(); } };
};

// Suono dell'allarme: acuto e forte. Ogni secondo: tre bip nella prima metà (ti-ti-ti), silenzio nella seconda.
export const ALARM = { freq: 2000, volume: 0.9, beepSec: 0.08, beeps: 3, activeSec: 0.5 };

// Istanti (in secondi, dentro ogni secondo) in cui parte ciascun bip.
export const beepTimes = () => Array.from({ length: ALARM.beeps }, (_, i) => (i * ALARM.activeSec) / ALARM.beeps);

let ctx = null;
const live = new Set(); // oscillatori programmati e non ancora finiti

// Il suono va "sbloccato" con un tocco dell'utente. Su iPhone il motore audio può fermarsi
// (si sospende o si "interrompe") dopo un po' o dopo altri tocchi: per questo lo si risveglia
// a ogni tocco durante l'allenamento, e se si è chiuso se ne crea uno nuovo.
export const unlockAudio = () => {
  try {
    // 'transient': l'allarme suona SOPRA la musica degli altri (che si abbassa e poi riprende) senza fermarla.
    // (Con 'playback' iOS ferma la musica di YouTube Music, Spotify ecc.)
    if (navigator.audioSession) navigator.audioSession.type = 'transient';
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx || ctx.state === 'closed') ctx = new AC();
    if (ctx.state !== 'running') ctx.resume();
  } catch { /* nessun audio disponibile */ }
};

// Libera l'audio quando non serve (timer fermo o allarme finito): la musica degli altri non viene disturbata.
export const releaseAudio = () => { try { if (ctx && ctx.state === 'running') ctx.suspend(); } catch { /* niente */ } };

export const audioState = () => ctx?.state ?? 'none';

// Un "secondo" di allarme: tre bip nella prima metà, onda quadra (più tagliente di un'onda dolce).
export const realBeep = () => {
  if (!ctx) return;
  if (ctx.state !== 'running') { try { ctx.resume(); } catch { /* serve un tocco */ } }
  const t0 = ctx.currentTime;
  for (const at of beepTimes()) {
    const start = t0 + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = ALARM.freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(ALARM.volume, start + 0.008);
    gain.gain.setValueAtTime(ALARM.volume, start + ALARM.beepSec - 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + ALARM.beepSec);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + ALARM.beepSec + 0.01);
    live.add(osc);
    osc.onended = () => live.delete(osc);
  }
};

// Ferma subito i bip già programmati ma non ancora suonati: altrimenti restano congelati e suonano al prossimo risveglio dell'audio.
export const silenceAlarm = () => {
  for (const osc of live) { try { osc.onended = null; osc.stop(); } catch { /* già finito */ } }
  live.clear();
};

export const ringReal = (seconds, onEnd) =>
  ringFor(seconds, {
    onEnd,
    silence: silenceAlarm,
    beep: realBeep,
    schedule: (fn, ms) => setTimeout(fn, ms),
    cancel: (h) => clearTimeout(h),
  });
