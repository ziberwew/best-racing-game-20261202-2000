export function createAudio() {
  let engineOscillator = null;
  let engineHarmonic = null;
  let engineGain = null;
  let engineFilter = null;
  let engineContext = null;

  function tone(freq, dur, type, gain, delay = 0) {
    const ctx = api.ctx;
    if (!api.enabled || !ctx || ctx.state !== 'running') return;
    try {
      const oscillator = ctx.createOscillator();
      const envelope = ctx.createGain();
      const start = ctx.currentTime + Math.max(0, delay);
      const duration = Math.max(0.025, Number(dur) || 0.1);
      oscillator.type = ['sine', 'square', 'triangle', 'sawtooth'].includes(type) ? type : 'sine';
      oscillator.frequency.setValueAtTime(Math.max(30, Number(freq) || 440), start);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, Math.min(0.16, gain)), start + 0.008);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(envelope);
      envelope.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.025);
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
      };
    } catch {
      // Audio is optional, including in browsers without usable audio output.
    }
  }

  const api = {
    ctx: null,
    enabled: true,

    ensure() {
      if (!api.enabled || typeof window === 'undefined') return null;
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return null;
      try {
        if (!api.ctx || api.ctx.state === 'closed') api.ctx = new AudioContext();
        if (api.ctx.state === 'suspended') {
          const resumed = api.ctx.resume();
          if (resumed?.catch) resumed.catch(() => {});
        }
        return api.ctx;
      } catch {
        return null;
      }
    },

    beep(freq = 440, dur = 0.1, type = 'sine', gain = 0.045) {
      tone(freq, dur, type, gain);
    },

    engine(speedNorm = 0) {
      const ctx = api.ctx;
      if (!ctx || ctx.state !== 'running') return;
      const speed = Math.max(0, Math.min(1.5, Number(speedNorm) || 0));
      if (!api.enabled || speedNorm < 0) {
        if (engineGain && engineContext === ctx) {
          engineGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        }
        return;
      }
      try {
        if (!engineOscillator || engineContext !== ctx) {
          engineContext = ctx;
          engineOscillator = ctx.createOscillator();
          engineHarmonic = ctx.createOscillator();
          engineFilter = ctx.createBiquadFilter();
          engineGain = ctx.createGain();
          engineOscillator.type = 'sawtooth';
          engineHarmonic.type = 'triangle';
          engineFilter.type = 'lowpass';
          engineFilter.Q.value = 0.55;
          engineGain.gain.value = 0.0001;
          engineOscillator.connect(engineFilter);
          engineHarmonic.connect(engineFilter);
          engineFilter.connect(engineGain);
          engineGain.connect(ctx.destination);
          engineOscillator.start();
          engineHarmonic.start();
        }
        const now = ctx.currentTime;
        engineOscillator.frequency.setTargetAtTime(42 + speed * 112, now, 0.075);
        engineHarmonic.frequency.setTargetAtTime(63 + speed * 168, now, 0.075);
        engineFilter.frequency.setTargetAtTime(180 + speed * 780, now, 0.09);
        engineGain.gain.setTargetAtTime(speed > 0.01 ? 0.009 + speed * 0.012 : 0.0001, now, 0.08);
      } catch {
        // A disappearing or suspended output device must not interrupt play.
      }
    },

    countBeep(n) {
      tone(420 + Math.max(0, 5 - n) * 45, 0.095, 'square', 0.025);
    },

    goBeep() {
      tone(740, 0.15, 'triangle', 0.055);
      tone(1110, 0.28, 'triangle', 0.045, 0.09);
    },

    overtakeBeep() {
      tone(659.25, 0.075, 'sine', 0.04);
      tone(987.77, 0.14, 'sine', 0.04, 0.065);
    },

    finishFanfare() {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        tone(frequency, index === 3 ? 0.62 : 0.21, 'triangle', 0.06, index * 0.15);
      });
      tone(523.25, 0.55, 'sine', 0.035, 0.45);
      tone(783.99, 0.55, 'sine', 0.035, 0.45);
    }
  };
  return api;
}
