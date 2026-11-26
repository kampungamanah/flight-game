// All sound is synthesised with WebAudio — no audio files, no network.
// An engine drone follows the throttle, wind follows the speed, and short
// blips mark rings, landings, warnings and the mission fanfare.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = new AudioContext();
    } catch {
      return false;
    }
    // Engine: two detuned saws through a low-pass, pitch follows the throttle.
    engineOsc = context.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = context.createOscillator();
    engineOsc2.type = 'sawtooth';
    engineOsc2.detune.value = 9;
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(context.destination);
    engineOsc.start();
    engineOsc2.start();
    // Wind: looped noise through a band-pass, gain follows the airspeed.
    const noiseLength = context.sampleRate * 2;
    const noiseBuffer = context.createBuffer(1, noiseLength, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
    windSource = context.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;
    windFilter = context.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = context.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(context.destination);
    windSource.start();
    return true;
  }

  /** Call from a user gesture: browsers keep audio locked until then. */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    started = true;
  }

  /** Per-frame engine and wind levels from the plane's throttle and speed. */
  function update(throttle, speedMs, playing) {
    if (!context || !started) return;
    const now = context.currentTime;
    const engineLevel = muted || !playing ? 0 : 0.028 + throttle * 0.05;
    engineGain.gain.setTargetAtTime(engineLevel, now, 0.1);
    const rpm = 55 + throttle * 75;
    engineOsc.frequency.setTargetAtTime(rpm, now, 0.1);
    engineOsc2.frequency.setTargetAtTime(rpm * 1.5, now, 0.1);
    const windLevel = muted || !playing ? 0 : Math.min(0.09, speedMs * 0.0011);
    windGain.gain.setTargetAtTime(windLevel, now, 0.15);
    windFilter.frequency.setTargetAtTime(400 + speedMs * 12, now, 0.15);
  }

  function blip(frequency, duration, type, volume, when = 0) {
    if (!context || !started || muted) return;
    const now = context.currentTime + when;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  return {
    unlock,
    update,
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    ring() {
      blip(880, 0.28, 'sine', 0.22);
      blip(1318, 0.34, 'sine', 0.18, 0.09);
    },
    land() {
      blip(140, 0.22, 'triangle', 0.3);
      blip(523, 0.3, 'sine', 0.16, 0.08);
    },
    hard() {
      blip(90, 0.35, 'sawtooth', 0.25);
    },
    crash() {
      blip(70, 0.7, 'sawtooth', 0.3);
      blip(55, 0.9, 'triangle', 0.25, 0.1);
    },
    warn() {
      blip(660, 0.12, 'square', 0.1);
    },
    fanfare() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((note, i) => blip(note, 0.4, 'triangle', 0.2, i * 0.13));
    },
  };
}
