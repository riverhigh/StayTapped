let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playChime(kind: 'info' | 'warning' | 'success' | 'critical') {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playTone = (freq: number, start: number, duration: number, type: OscillatorType = 'sine', gainPeak = 0.12) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  };

  if (kind === 'critical') {
    playTone(880, now, 0.18, 'square', 0.11);
    playTone(620, now + 0.2, 0.18, 'square', 0.11);
    playTone(880, now + 0.4, 0.22, 'square', 0.11);
  } else if (kind === 'warning') {
    // Crisp hospitality bell chime (new order / new request)
    playTone(587.33, now, 0.24, 'triangle', 0.14);
    playTone(880, now + 0.14, 0.36, 'triangle', 0.12);
  } else if (kind === 'success') {
    playTone(523.25, now, 0.18, 'sine', 0.11);
    playTone(659.25, now + 0.1, 0.18, 'sine', 0.11);
    playTone(783.99, now + 0.2, 0.3, 'sine', 0.1);
  } else {
    playTone(659.25, now, 0.16, 'sine', 0.07);
  }
}
