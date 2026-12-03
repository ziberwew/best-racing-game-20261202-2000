// Suara WebAudio: dengung mesin, blip overtake, bip countdown, fanfare.
// Semua guard: tanpa gestur pengguna tidak ada AudioContext, dan di
// headless (tanpa audio) semua panggilan jadi no-op yang aman.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let enabled = false;

  function ensure() {
    if (enabled) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      enabled = true;
      return true;
    } catch {
      return false;
    }
  }

  // Dengung mesin mengikuti kecepatan (0..1).
  function engine(level, boosting) {
    if (!enabled || !ctx) return;
    const now = ctx.currentTime;
    engineOsc.frequency.setTargetAtTime(55 + level * 165 + (boosting ? 40 : 0), now, 0.08);
    engineGain.gain.setTargetAtTime(0.02 + level * 0.05, now, 0.1);
  }

  function blip(freq, dur = 0.09, vol = 0.12, type = 'sine') {
    if (!enabled || !ctx) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {
      // Abaikan: audio tidak pernah boleh mematikan game.
    }
  }

  function countdownBeep(final) {
    blip(final ? 880 : 440, final ? 0.3 : 0.12, 0.15, 'square');
  }

  function overtake() {
    blip(660, 0.07, 0.1);
    setTimeout(() => blip(990, 0.09, 0.1), 70);
  }

  function fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => blip(f, 0.22, 0.14, 'triangle'), i * 130);
    });
  }

  return { ensure, engine, blip, countdownBeep, overtake, fanfare };
}
