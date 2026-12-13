// Audio engine: one AudioContext, a master bus with reverb and a limiter, and voice management.
// Instruments (src/audio/instruments.js) only build sound for one note; the engine owns routing.

import { INSTRUMENTS, findInstrument } from './instruments.js';

const MAX_VOICES = 32;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.voices = new Map();   // id -> { voice, out, panner, bend, glide, startedAt }
    this.instrument = INSTRUMENTS[0];
    this.settings = { volume: 0.8, reverb: 0.3 };
    this.bends = new Map();    // id prefix (e.g. "midi:") -> pitch bend in cents
    this.onLoad = null;        // (instrument, { progress, error }) => void, for sampled sounds
  }

  /** Create / resume the context. Must be called from a user gesture (pointerdown, keydown). */
  start() {
    if (!this.ctx) this.#build();
    if (this.ctx.state !== 'running') this.ctx.resume();
    return this.ctx;
  }

  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  #build() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    this.ctx = ctx;

    // voices -> bus -> (dry + reverb) -> tone -> limiter -> volume -> speakers
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;

    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeImpulse(ctx, 3.2);
    const reverbHighCut = ctx.createBiquadFilter();
    reverbHighCut.type = 'lowpass';
    reverbHighCut.frequency.value = 7000;
    const reverbLowCut = ctx.createBiquadFilter();
    reverbLowCut.type = 'highpass';
    reverbLowCut.frequency.value = 180;

    this.bus.connect(this.dry);
    this.bus.connect(reverbLowCut).connect(this.reverb).connect(reverbHighCut).connect(this.wet);

    const sum = ctx.createGain();
    this.dry.connect(sum);
    this.wet.connect(sum);

    // A gentle air shelf cut keeps the high register from getting harsh.
    const tone = ctx.createBiquadFilter();
    tone.type = 'highshelf';
    tone.frequency.value = 9000;
    tone.gain.value = -2;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;

    this.volume = ctx.createGain();
    sum.connect(tone).connect(limiter).connect(this.volume).connect(ctx.destination);

    this.noise = makeNoise(ctx, 2);
    this.#applySettings(true);
  }

  /** Select a sound. Sampled sounds start downloading here; playing before they finish uses what is loaded. */
  setInstrument(id) {
    const ins = findInstrument(id);
    this.instrument = ins;
    if (!ins.load) return Promise.resolve();
    const report = state => { if (this.instrument === ins) this.onLoad?.(ins, state); };
    report({ progress: ins.progress || 0 });
    return ins.load(p => report({ progress: p }))
      .then(() => report({ progress: 1 }))
      .catch(error => report({ progress: ins.progress || 0, error }));
  }

  setVolume(v) { this.settings.volume = v; this.#applySettings(); }
  setReverb(v) { this.settings.reverb = v; this.#applySettings(); }

  #applySettings(immediate = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const { volume, reverb } = this.settings;
    const set = (param, value) => immediate ? (param.value = value) : param.setTargetAtTime(value, t, 0.05);
    set(this.volume.gain, Math.pow(volume, 2) * 1.6);   // perceptual curve
    set(this.wet.gain, reverb * 0.9);
    set(this.dry.gain, 1 - reverb * 0.35);
  }

  /**
   * Start a note.
   * @param {string} id     unique per source, e.g. "pointer:1:52" or "key:KeyA"
   * @param {number} freq   Hz
   * @param {object} [o]    { velocity 0–1, pan −1…1, from: Hz to slide in from (Glide on decaying sounds) }
   */
  noteOn(id, freq, { velocity = 0.8, pan = 0, from = 0, glideTime = 0.045 } = {}) {
    const ctx = this.start();
    if (this.voices.has(id)) this.noteOff(id);
    if (this.voices.size >= MAX_VOICES) {
      const oldest = [...this.voices.entries()].sort((a, b) => a[1].startedAt - b[1].startedAt)[0];
      this.noteOff(oldest[0], 0.03);
    }

    const t = ctx.currentTime + 0.005;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    const level = ctx.createGain();
    // Loudness compensation: lows slightly up, highs down, so every register feels equally loud.
    level.gain.value = 0.32 * Math.max(0.55, Math.min(1.35, Math.pow(freq / 262, -0.18)));
    level.connect(panner).connect(this.bus);

    // A per-voice pitch offset in cents, wired by every instrument into its detune params.
    const bend = ctx.createConstantSource();
    bend.offset.value = this.#bendFor(id) + (from > 0 ? 1200 * Math.log2(from / freq) : 0);
    bend.start(t);

    const voice = this.instrument.play({ ctx, out: level, freq, velocity, t, noise: this.noise, pitch: bend });
    const v = { voice, out: level, panner, bend, freq, glide: 0, startedAt: t };
    this.voices.set(id, v);
    if (from > 0) this.#applyBend(id, v, glideTime); // slide from the previous note to this one
  }

  /** Current frequency of a voice, including glide (not pitch bend). */
  frequencyOf(id) {
    const v = this.voices.get(id);
    return v ? v.freq * Math.pow(2, v.glide / 1200) : 0;
  }

  /** Slide a sounding voice to a new frequency (portamento) instead of starting a new note. */
  glide(id, freq, time = 0.045) {
    const v = this.voices.get(id);
    if (!v) return false;
    v.glide = 1200 * Math.log2(freq / v.freq);
    this.#applyBend(id, v, time);
    return true;
  }

  /** Pitch bend in cents for every voice whose id starts with the prefix (MIDI pitch wheel). */
  setBend(prefix, cents) {
    this.bends.set(prefix, cents);
    for (const [id, v] of this.voices) if (id.startsWith(prefix)) this.#applyBend(id, v, 0.012);
  }

  #bendFor(id) {
    let c = 0;
    for (const [prefix, cents] of this.bends) if (id.startsWith(prefix)) c += cents;
    return c;
  }

  #applyBend(id, v, time) {
    const p = v.bend.offset;
    const t = this.ctx.currentTime;
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t);
    p.setTargetAtTime(v.glide + this.#bendFor(id), t, time / 3);
  }

  noteOff(id, fast = 0) {
    const v = this.voices.get(id);
    if (!v) return;
    this.voices.delete(id);
    const t = this.ctx.currentTime;
    const end = v.voice.release(t, fast);
    const ms = Math.max(50, (end - t) * 1000 + 100);
    try { v.bend.stop(end + 0.05); } catch { /* already stopped */ }
    setTimeout(() => { v.out.disconnect(); v.panner.disconnect(); v.bend.disconnect(); }, ms);
  }

  allNotesOff() {
    for (const id of [...this.voices.keys()]) this.noteOff(id);
  }
}

/** Stereo reverb impulse: a bright early part that dies quickly and a darker, longer tail. */
function makeImpulse(ctx, seconds) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  const preDelay = Math.floor(sr * 0.018);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = preDelay; i < len; i++) {
      const t = (i - preDelay) / sr;
      const white = Math.random() * 2 - 1;
      // The low-pass gets darker over time, like air absorbing high frequencies.
      const k = 0.55 * Math.exp(-t * 1.6) + 0.06;
      lp += k * (white - lp);
      const bright = white * Math.exp(-t * 9) * 0.35;
      const dark = lp * Math.exp(-t * (6.9 / seconds)) * 1.4;
      d[i] = bright + dark;
    }
    // Fade-in of the first few ms avoids a click at the reverb onset.
    for (let i = 0; i < 64; i++) d[preDelay + i] *= i / 64;
  }
  return buf;
}

function makeNoise(ctx, seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
