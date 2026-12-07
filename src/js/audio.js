// Subtle, pleasant Web Audio chime feedback for punch actions (opt-in/toggleable)
let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playPunchChime(type = 'in', enabled = true) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const patterns = {
    in: [523.25, 659.25, 783.99],       // C5 -> E5 -> G5 ascending
    out: [783.99, 659.25, 523.25],      // G5 -> E5 -> C5 warm close
    breakStart: [587.33, 493.88],       // D5 -> B4 gentle pause
    breakEnd: [493.88, 587.33],         // B4 -> D5 resume
    error: [220, 196],
  };
  const notes = patterns[type] || patterns.in;
  const now = ctx.currentTime;

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.075);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
    gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.075 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.075);
    osc.stop(now + idx * 0.075 + 0.21);
  });
}
