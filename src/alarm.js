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
let uscito = false; // si è usciti dall'app dopo aver creato l'audio: iOS può lasciarlo muto anche se dice «running»
const live = new Set(); // oscillatori programmati e non ancora finiti

// L'allarme è un file audio: su iPhone, sbloccato una volta con un tocco, suona anche dopo essere usciti e rientrati senza toccare
// lo schermo, e non ferma la musica (provato il 26/12/2026). Il motore audio (ctx) resta come riserva.
let file = null;
let sbloccato = false;
let giro = 0; // cambia a ogni bip e allo stop: un ripiego in ritardo non deve suonare

// Lo stesso suono di realBeep, calcolato: onda quadra (armoniche dispari sotto i 22 kHz) e volume che sale in 8 ms e scende in 15.
const LIVELLO = 1.0715; // stesso volume dell'onda quadra del browser (misurato)
const onda = (t) => {
  let y = 0;
  for (let k = 1; k * ALARM.freq < 22050; k += 2) y += Math.sin(2 * Math.PI * k * ALARM.freq * t) / k;
  return y;
};
const volume = (t) => {
  const giu = ALARM.beepSec - 0.015, min = 0.0001;
  if (t < 0.008) return min * (ALARM.volume / min) ** (t / 0.008);
  return t < giu ? ALARM.volume : ALARM.volume * (min / ALARM.volume) ** ((t - giu) / 0.015);
};

// Mezzo secondo di suono in formato WAV: i tre bip, oppure silenzio (per lo sblocco).
const wav = (muto) => {
  const rate = 44100, n = rate * ALARM.activeSec;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const testo = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  testo(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); testo(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); testo(36, 'data'); v.setUint32(40, n * 2, true);
  if (!muto) for (const b of beepTimes()) for (let i = 0; i < ALARM.beepSec * rate; i += 1) {
    v.setInt16(44 + (Math.round(b * rate) + i) * 2, Math.max(-1, Math.min(1, onda(i / rate) * volume(i / rate) * LIVELLO)) * 32767, true);
  }
  return URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }));
};

const sbloccaFile = () => {
  if (sbloccato || !window.Audio) return;
  if (!file) { file = new window.Audio(); file.src = wav(true); }
  file.play().then(() => { if (!sbloccato) { sbloccato = true; file.src = wav(false); } }).catch(() => { /* serve un tocco: si riprova al prossimo */ });
};

// Il suono va "sbloccato" con un tocco dell'utente. Su iPhone il motore audio può fermarsi
// (si sospende o si "interrompe") dopo un po' o dopo altri tocchi: per questo lo si risveglia
// a ogni tocco durante l'allenamento, e se si è chiuso se ne crea uno nuovo.
export const unlockAudio = () => {
  try {
    // 'transient': l'allarme suona SOPRA la musica degli altri (che si abbassa e poi riprende) senza fermarla.
    // (Con 'playback' iOS ferma la musica di YouTube Music, Spotify ecc.)
    if (navigator.audioSession) navigator.audioSession.type = 'transient';
    const AC = window.AudioContext || window.webkitAudioContext;
    if (uscito && ctx && navigator.userActivation?.isActive) { ctx.close().catch(() => {}); ctx = null; }   // al primo tocco dopo il rientro: motore nuovo
    if (!ctx || ctx.state === 'closed') { ctx = new AC(); uscito = false; }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    sbloccaFile();
  } catch { /* nessun audio disponibile */ }
};

export const audioUscito = () => { if (ctx) uscito = true; };

// Libera l'audio quando non serve (timer fermo o allarme finito): la musica degli altri non viene disturbata.
export const releaseAudio = () => { try { if (ctx && ctx.state === 'running') ctx.suspend(); } catch { /* niente */ } };

export const audioState = () => ctx?.state ?? 'none';

// Un "secondo" di allarme: tre bip nella prima metà, onda quadra (più tagliente di un'onda dolce).
export const realBeep = () => {
  if (!ctx) return;
  if (ctx.state !== 'running') { ctx.resume().catch(() => { /* serve un tocco */ }); }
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
  giro += 1;
  if (sbloccato) file.pause();
  for (const osc of live) { try { osc.onended = null; osc.stop(); } catch { /* già finito */ } }
  live.clear();
};

// Un secondo di allarme dal file; se non parte (rifiutato, o fermo da 0,4 s) suona il motore audio.
export const suona = () => {
  giro += 1;
  const mio = giro;
  if (!sbloccato) { realBeep(); return; }
  const riserva = () => { clearTimeout(t); if (mio === giro) { giro += 1; realBeep(); } };
  const t = setTimeout(riserva, 400);
  file.currentTime = 0;
  file.play().then(() => clearTimeout(t), riserva);
};

export const ringReal = (seconds, onEnd) =>
  ringFor(seconds, {
    onEnd,
    silence: silenceAlarm,
    beep: suona,
    schedule: (fn, ms) => setTimeout(fn, ms),
    cancel: (h) => clearTimeout(h),
  });
