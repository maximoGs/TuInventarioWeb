let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, durationMs: number, type: OscillatorType = 'sine', delayMs = 0, gainVal = 0.12) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delayMs / 1000;
  const end = start + durationMs / 1000;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(gainVal, start);
  gain.gain.exponentialRampToValueAtTime(0.001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(end);
}

/** Beep limpio tipo lector láser de supermercado */
export function playScanSuccess(enabled = true) {
  if (!enabled) return;
  playTone(1480, 75, 'triangle', 0, 0.15);
}

/** Doble tono ascendente cuando detecta un código nuevo para crear */
export function playScanNewItem(enabled = true) {
  if (!enabled) return;
  playTone(880, 70, 'sine', 0, 0.13);
  playTone(1320, 95, 'sine', 85, 0.13);
}

/** Alerta grave cuando no hay stock o hay un error */
export function playScanWarning(enabled = true) {
  if (!enabled) return;
  playTone(260, 120, 'sawtooth', 0, 0.12);
  playTone(210, 160, 'sawtooth', 140, 0.12);
}

/** Confirmación armónica al cerrar un movimiento o venta */
export function playConfirmSuccess(enabled = true) {
  if (!enabled) return;
  playTone(1046.5, 80, 'sine', 0, 0.11);
  playTone(1318.5, 130, 'sine', 80, 0.12);
}
