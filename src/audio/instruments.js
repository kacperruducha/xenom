// Sound recipes. Each instrument builds one note and returns { release(t, fast) -> endTime }.
// Every instrument takes an exact frequency, so any tuning (12, 31, 53 … per octave) plays in tune.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function osc(ctx, type, freq, t, detune = 0) {
  const o = ctx.createOscillator();
  if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
  o.frequency.setValueAtTime(freq, t);
  if (detune) o.detune.setValueAtTime(detune, t);
  return o;
}

function gain(ctx, value = 0) {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

/** Freeze a parameter at its current value at time t (works where cancelAndHoldAtTime is missing). */
function hold(param, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
  else { const v = param.value; param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
}

/** Smoothly fade a gain to silence. Returns the time it is effectively silent. */
function fadeOut(param, t, seconds) {
  hold(param, t);
  param.setTargetAtTime(0, t, seconds / 5);
  return t + seconds;
}

function stopAll(nodes, when) {
  for (const n of nodes) { try { n.stop(when); } catch { /* already stopped */ } }
}

/** Let the engine bend this voice: `pitch` outputs cents (glide, MIDI pitch bend) into every detune param. */
function bend(pitch, ...params) {
  if (pitch) for (const p of params) pitch.connect(p);
}

const waveCache = new WeakMap();
function periodicWave(ctx, name, amplitudes) {
  let m = waveCache.get(ctx);
  if (!m) waveCache.set(ctx, (m = new Map()));
  if (!m.has(name)) {
    const real = new Float32Array(amplitudes.length + 1);
    const imag = new Float32Array(amplitudes.length + 1);
    amplitudes.forEach((a, i) => { imag[i + 1] = a; });
    m.set(name, ctx.createPeriodicWave(real, imag));
  }
  return m.get(name);
}

// ---------------------------------------------------------------------------------------------

/** Electric piano: two-operator FM (1:1) with a short metallic tine at the start. */
const velvetKeys = {
  id: 'velvet-keys',
  name: 'Velvet Keys',
  play({ ctx, out, freq: f, velocity: v, t, pitch }) {
    const amp = gain(ctx); amp.connect(out);
    const car = osc(ctx, 'sine', f, t);
    const car2 = osc(ctx, 'sine', f, t, 3);         // slight detune = warmth
    const mod = osc(ctx, 'sine', f, t);
    const modAmt = gain(ctx);
    mod.connect(modAmt);
    modAmt.connect(car.frequency);
    modAmt.connect(car2.frequency);
    const brightness = (0.6 + 1.9 * v * v) * clamp(Math.pow(262 / f, 0.35), 0.35, 1.6);
    modAmt.gain.setValueAtTime(f * brightness, t);
    modAmt.gain.setTargetAtTime(f * brightness * 0.22, t, 0.18);

    const mix = gain(ctx, 0.5);
    car.connect(mix); car2.connect(mix); mix.connect(amp);

    const nodes = [car, car2, mod];
    bend(pitch, car.detune, car2.detune, mod.detune);
    if (f * 14 < 15000) {                            // tine "ping"
      const tine = osc(ctx, 'sine', f * 14, t);
      const tg = gain(ctx);
      tg.gain.setValueAtTime(0.12 * v, t);
      tg.gain.setTargetAtTime(0, t, 0.012);
      tine.connect(tg).connect(amp);
      bend(pitch, tine.detune);
      nodes.push(tine);
    }

    const peak = 0.35 + 0.65 * v;
    const decay = 1.6 * clamp(Math.pow(262 / f, 0.45), 0.25, 2.2);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.003);
    amp.gain.setTargetAtTime(peak * 0.25, t + 0.003, decay);
    amp.gain.setTargetAtTime(0, t + 0.003 + decay * 2, decay * 2.5);

    nodes.forEach(n => n.start(t));
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 0.28);
        stopAll(nodes, end);
        return end;
      },
    };
  },
};

/** Bell: inharmonic FM (3.5 : 1) plus a low hum partial; long ring. */
const crystalBell = {
  id: 'crystal-bell',
  name: 'Crystal Bell',
  play({ ctx, out, freq: f, velocity: v, t, pitch }) {
    const amp = gain(ctx); amp.connect(out);
    const car = osc(ctx, 'sine', f, t);
    const mod = osc(ctx, 'sine', f * 3.5, t);
    const modAmt = gain(ctx);
    mod.connect(modAmt).connect(car.frequency);
    const idx = f * (0.8 + 2.2 * v) * clamp(Math.pow(330 / f, 0.4), 0.3, 1.5);
    modAmt.gain.setValueAtTime(idx, t);
    modAmt.gain.setTargetAtTime(idx * 0.08, t, 0.25);
    car.connect(amp);

    const hum = osc(ctx, 'sine', f * 2.756, t);
    const hg = gain(ctx);
    hg.gain.setValueAtTime(0.18 * v, t);
    hg.gain.setTargetAtTime(0, t, 0.5);
    hum.connect(hg).connect(amp);

    const peak = 0.3 + 0.6 * v;
    const ring = 1.5 * clamp(Math.pow(330 / f, 0.35), 0.35, 2);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.002);
    amp.gain.setTargetAtTime(0, t + 0.002, ring);

    const nodes = [car, mod, hum];
    bend(pitch, car.detune, mod.detune, hum.detune);
    nodes.forEach(n => n.start(t));
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 1.4);
        stopAll(nodes, end);
        return end;
      },
    };
  },
};

/** Warm polysynth: three detuned saws and a sub, through an enveloped low-pass filter. */
const auroraSynth = {
  id: 'aurora-synth',
  sustained: true, // holds while pressed: Glide slides one voice
  name: 'Aurora Synth',
  play({ ctx, out, freq: f, velocity: v, t, pitch }) {
    const amp = gain(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.9;
    filter.connect(amp).connect(out);

    const saws = [-9, 0, 9].map(d => osc(ctx, 'sawtooth', f, t, d));
    const sawMix = gain(ctx, 0.28);
    saws.forEach(s => s.connect(sawMix));
    sawMix.connect(filter);
    const sub = osc(ctx, 'sine', f / 2, t);
    const subG = gain(ctx, 0.35);
    sub.connect(subG).connect(filter);

    const base = Math.min(f * 1.4 + 250, 16000);
    const peakCut = Math.min(f * (3 + 7 * v) + 900, 16000);
    const sustainCut = Math.min(f * 2.6 + 500, 16000);
    filter.frequency.setValueAtTime(base, t);
    filter.frequency.exponentialRampToValueAtTime(peakCut, t + 0.02);
    filter.frequency.setTargetAtTime(sustainCut, t + 0.02, 0.3);

    const peak = 0.45 + 0.4 * v;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.012);
    amp.gain.setTargetAtTime(peak * 0.7, t + 0.012, 0.25);

    const nodes = [...saws, sub];
    bend(pitch, ...saws.map(s => s.detune), sub.detune, filter.detune);
    nodes.forEach(n => n.start(t));
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 0.45);
        hold(filter.frequency, rt);
        filter.frequency.setTargetAtTime(base, rt, 0.15);
        stopAll(nodes, end);
        return end;
      },
    };
  },
};

/** Plucked nylon string: Karplus–Strong, rendered once per pitch and cached. */
const ksCache = new WeakMap();
function pluckBuffer(ctx, f, v) {
  let cache = ksCache.get(ctx);
  if (!cache) ksCache.set(ctx, (cache = new Map()));
  const bright = v > 0.75 ? 2 : v > 0.45 ? 1 : 0;
  const key = `${f.toFixed(3)}|${bright}`;
  if (cache.has(key)) return cache.get(key);

  const sr = ctx.sampleRate;
  const t60 = clamp(5 * Math.pow(110 / f, 0.55), 0.8, 7);
  const seconds = Math.min(t60 + 0.3, 6);
  const len = Math.floor(sr * seconds);
  const y = new Float32Array(len);
  // Loop filter y = g·((1−S)·a + S·b): S = 0.5 is the classic average; smaller S keeps high strings alive.
  const S = f < 300 ? 0.5 : Math.max(0.12, 0.5 - 0.13 * Math.log2(f / 300));
  const D = sr / f - S;                // the loop filter adds S samples of delay
  const i0 = Math.floor(D), fr = D - i0;
  const g = Math.pow(0.001, 1 / (f * t60));
  const k = [0.25, 0.45, 0.7][bright]; // excitation brightness
  let lp = 0;
  for (let n = 0; n < Math.min(len, i0 + 2); n++) { lp += k * ((Math.random() * 2 - 1) - lp); y[n] = lp; }
  for (let n = i0 + 2; n < len; n++) {
    const a = y[n - i0] * (1 - fr) + y[n - i0 - 1] * fr;
    const b = y[n - i0 - 1] * (1 - fr) + y[n - i0 - 2] * fr;
    y[n] = g * ((1 - S) * a + S * b);
  }
  // Remove DC and normalise.
  let prevX = 0, prevY = 0, peak = 0;
  for (let n = 0; n < len; n++) { const x = y[n]; const o = x - prevX + 0.995 * prevY; prevX = x; prevY = o; y[n] = o; peak = Math.max(peak, Math.abs(o)); }
  const norm = peak > 0 ? 0.9 / peak : 1;
  for (let n = 0; n < len; n++) y[n] *= norm;
  // Short fade at the very end.
  for (let n = 0; n < 256; n++) y[len - 1 - n] *= n / 256;

  const buf = ctx.createBuffer(1, len, sr);
  buf.copyToChannel(y, 0);
  if (cache.size > 400) cache.clear();
  cache.set(key, buf);
  return buf;
}

const nylonPluck = {
  id: 'nylon-pluck',
  name: 'Nylon Pluck',
  play({ ctx, out, freq: f, velocity: v, t, pitch }) {
    const src = ctx.createBufferSource();
    src.buffer = pluckBuffer(ctx, f, v);
    const body = ctx.createBiquadFilter();       // a little guitar-body warmth
    body.type = 'peaking'; body.frequency.value = 210; body.Q.value = 1.2; body.gain.value = 3;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass'; soft.frequency.value = Math.min(f * 10 + 2500, 14000);
    const amp = gain(ctx, (0.55 + 0.45 * v) * 1.9 * clamp(Math.pow(f / 262, 0.18), 1, 1.6));
    src.connect(body).connect(soft).connect(amp).connect(out);
    bend(pitch, src.detune, soft.detune);
    src.start(t);
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 0.35);
        stopAll([src], end);
        return end;
      },
    };
  },
};

/** Tonewheel-style organ: drawbar harmonics, gentle vibrato and a soft key click. */
const drawbarOrgan = {
  id: 'drawbar-organ',
  sustained: true, // holds while pressed: Glide slides one voice
  name: 'Drawbar Organ',
  play({ ctx, out, freq: f, velocity: v, t, pitch, noise }) {
    const wave = periodicWave(ctx, 'organ', [1, 0.75, 0.5, 0.45, 0, 0.22, 0, 0.16]);
    const o = osc(ctx, wave, f, t);
    const lfo = osc(ctx, 'sine', 6.3, t);
    const lfoAmt = gain(ctx, 7);                  // ±7 cents
    lfo.connect(lfoAmt).connect(o.detune);
    const amp = gain(ctx);
    o.connect(amp).connect(out);
    const peak = 0.55;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.006);

    const click = ctx.createBufferSource();
    click.buffer = noise;
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 2600; cf.Q.value = 0.8;
    const cg = gain(ctx);
    cg.gain.setValueAtTime(0.05 * (0.5 + v), t);
    cg.gain.setTargetAtTime(0, t, 0.004);
    click.connect(cf).connect(cg).connect(out);

    const nodes = [o, lfo, click];
    bend(pitch, o.detune);
    o.start(t); lfo.start(t); click.start(t, Math.random()); click.stop(t + 0.05);
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 0.09);
        stopAll([o, lfo], end);
        return end;
      },
    };
  },
};

/** Wide, slowly breathing pad: two detuned glassy oscillators split left / right. */
const glassPad = {
  id: 'glass-pad',
  sustained: true, // holds while pressed: Glide slides one voice
  name: 'Glass Pad',
  play({ ctx, out, freq: f, velocity: v, t, pitch }) {
    const amps = Array.from({ length: 24 }, (_, i) => { const n = i + 1; return (n % 2 ? 1 : 0.55) / Math.pow(n, 1.35); });
    const wave = periodicWave(ctx, 'glass', amps);
    const l = osc(ctx, wave, f, t, -7);
    const r = osc(ctx, wave, f, t, 7);
    const air = osc(ctx, 'sine', f * 2, t, 2);
    const merger = ctx.createChannelMerger(2);
    l.connect(merger, 0, 0);
    r.connect(merger, 0, 1);
    const airG = gain(ctx, 0.12);
    air.connect(airG); airG.connect(merger, 0, 0); airG.connect(merger, 0, 1);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.Q.value = 0.5;
    const cut = Math.min(f * (3 + 4 * v) + 600, 14000);
    filter.frequency.setValueAtTime(cut, t);
    const lfo = osc(ctx, 'sine', 0.18 + Math.random() * 0.08, t);
    const lfoAmt = gain(ctx, cut * 0.25);
    lfo.connect(lfoAmt).connect(filter.frequency);

    const amp = gain(ctx);
    merger.connect(filter).connect(amp).connect(out);
    const peak = 0.5;
    amp.gain.setValueAtTime(0, t);
    amp.gain.setTargetAtTime(peak, t, 0.22);

    const nodes = [l, r, air, lfo];
    bend(pitch, l.detune, r.detune, air.detune, filter.detune);
    nodes.forEach(n => n.start(t));
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 1.8);
        stopAll(nodes, end);
        return end;
      },
    };
  },
};

/** Breathy whistle: resonant filtered noise around the pitch, a soft sine core and delayed vibrato. */
const whisperWind = {
  id: 'whisper-wind',
  sustained: true, // holds while pressed: Glide slides one voice
  name: 'Whisper Wind',
  play({ ctx, out, freq: f, velocity: v, t, pitch, noise }) {
    const src = ctx.createBufferSource();
    src.buffer = noise; src.loop = true;
    const bp1 = ctx.createBiquadFilter(); bp1.type = 'bandpass'; bp1.Q.value = 28;
    const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.Q.value = 28;
    bp1.frequency.setValueAtTime(f, t); bp2.frequency.setValueAtTime(f, t);
    const makeup = gain(ctx, 26 * clamp(Math.pow(440 / f, 0.5), 0.35, 2.8)); // noise band widens with pitch
    src.connect(bp1).connect(bp2).connect(makeup);

    const core = osc(ctx, 'sine', f, t);
    const coreG = gain(ctx, 0.22);
    core.connect(coreG);

    // Vibrato fades in after the attack, on both the noise band and the core.
    const lfo = osc(ctx, 'sine', 5.2, t);
    const depth = gain(ctx, 0);
    depth.gain.setValueAtTime(0, t);
    depth.gain.setTargetAtTime(9, t + 0.35, 0.25);   // cents
    lfo.connect(depth);
    depth.connect(core.detune); depth.connect(bp1.detune); depth.connect(bp2.detune);

    const amp = gain(ctx);
    makeup.connect(amp); coreG.connect(amp); amp.connect(out);
    const peak = 0.4 + 0.4 * v;
    amp.gain.setValueAtTime(0, t);
    amp.gain.setTargetAtTime(peak, t, 0.045);

    const nodes = [src, core, lfo];
    bend(pitch, core.detune, bp1.detune, bp2.detune);
    src.start(t, Math.random() * 1.5); core.start(t); lfo.start(t);
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 0.55);
        stopAll(nodes, end);
        return end;
      },
    };
  },
};

/** Strange metallic voice: ring modulation by an irrational ratio, a tiny pitch drop, slow drift. */
const ringAlien = {
  id: 'ring-alien',
  sustained: true, // holds while pressed: Glide slides one voice
  name: 'Ring Alien',
  play({ ctx, out, freq: f, velocity: v, t, pitch }) {
    const car = osc(ctx, 'triangle', f * 1.035, t);
    car.frequency.setTargetAtTime(f, t, 0.025);
    const ringMod = osc(ctx, 'sine', f * Math.SQRT2, t);
    const drift = osc(ctx, 'sine', 0.35, t);
    const driftAmt = gain(ctx, 18);               // cents of slow drift on the modulator
    drift.connect(driftAmt).connect(ringMod.detune);

    const ring = gain(ctx, 0);                    // carrier × modulator
    car.connect(ring);
    ringMod.connect(ring.gain);
    const ringLevel = gain(ctx);
    ringLevel.gain.setValueAtTime(0.9 * v + 0.2, t);
    ringLevel.gain.setTargetAtTime(0.25, t, 0.5);
    const dryLevel = gain(ctx, 0.55);
    ring.connect(ringLevel); car.connect(dryLevel);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = Math.min(f * 8 + 1500, 15000); filter.Q.value = 2;
    const amp = gain(ctx);
    ringLevel.connect(filter); dryLevel.connect(filter); filter.connect(amp).connect(out);
    const peak = 0.55 + 0.35 * v;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.006);
    amp.gain.setTargetAtTime(peak * 0.55, t + 0.006, 0.35);

    const nodes = [car, ringMod, drift];
    bend(pitch, car.detune, ringMod.detune, filter.detune);
    nodes.forEach(n => n.start(t));
    return {
      release(rt, fast) {
        const end = fadeOut(amp.gain, rt, fast || 0.5);
        stopAll(nodes, end);
        return end;
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------
// Sampled instruments: recordings in samples/<folder>/<note>.mp3 (credits in samples/CREDITS.md).
// Each note plays the nearest recording, retuned by playback rate, so every tuning stays in tune.

const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "Ds4" / "Fs3" / "C5" -> frequency of that note in standard 12-tone tuning (A4 = 440 Hz). */
function noteFrequency(name) {
  const m = /^([A-G])(s|b)?(-?\d)$/.exec(name);
  const semis = LETTER[m[1]] + (m[2] === 's' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (Number(m[3]) + 1) * 12 + semis;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Loudest sample value in the buffer (all channels). */
function peakOf(buffer) {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const x = buffer.getChannelData(c);
    for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
  }
  return peak;
}

/** Time where the sound really starts (MP3 files carry encoder silence; some recordings a quiet lead-in). */
function onsetOf(buffer, peak, threshold = 0.006) {
  const x = buffer.getChannelData(0);
  const scan = Math.min(x.length, Math.floor(buffer.sampleRate * 0.6));
  const limit = peak * threshold;
  for (let i = 0; i < scan; i++) {
    if (Math.abs(x[i]) > limit) return Math.max(0, i - Math.floor(buffer.sampleRate * 0.001)) / buffer.sampleRate;
  }
  return 0;
}

let decoder = null; // decoding needs no running AudioContext, so samples can load before the first click

// `onset`: share of the peak where playback starts; raise it for slow-swelling recordings (flute).
function sampled({ id, name, folder, notes, level = 1, release = 0.4, brightness = 1, onset = 0.006 }) {
  const zones = notes.map(n => ({ note: n, freq: noteFrequency(n), buffer: null, start: 0, norm: 1 }));
  let loading = null;

  const ins = {
    id, name, sampled: true,
    progress: 0,

    load(onProgress) {
      if (loading) return loading;
      decoder ||= new OfflineAudioContext(1, 1, 44100);
      // Middle register first, so the most played notes are ready soonest.
      const order = [...zones].sort((a, b) => Math.abs(Math.log2(a.freq / 300)) - Math.abs(Math.log2(b.freq / 300)));
      let done = 0;
      loading = Promise.all(order.map(async z => {
        if (z.buffer) { done++; return; }
        const res = await fetch(`samples/${folder}/${z.note}.mp3`);
        if (!res.ok) throw new Error(`Missing sample ${folder}/${z.note}.mp3`);
        const buf = await decoder.decodeAudioData(await res.arrayBuffer());
        // Every recording is brought to the same peak level, so neighbouring notes match.
        const peak = peakOf(buf) || 1;
        z.norm = 0.9 / peak;
        z.start = onsetOf(buf, peak, onset);
        z.buffer = buf;
        ins.progress = ++done / zones.length;
        onProgress?.(ins.progress);
      }));
      loading.catch(() => { loading = null; });
      return loading;
    },

    play({ ctx, out, freq: f, velocity: v, t, pitch }) {
      let zone = null, best = Infinity;
      for (const z of zones) {
        if (!z.buffer) continue;
        const d = Math.abs(Math.log2(f / z.freq));
        if (d < best) { best = d; zone = z; }
      }
      if (!zone) return { release: rt => rt };

      const src = ctx.createBufferSource();
      src.buffer = zone.buffer;
      src.playbackRate.value = f / zone.freq;
      // Softer touch = darker tone, like a real instrument.
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.Q.value = 0.5;
      tone.frequency.value = Math.min(20000, (1800 + 17000 * v * v) * brightness);
      const amp = gain(ctx);
      const peak = level * zone.norm * (0.35 + 0.65 * v);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(peak, t + 0.002);
      src.connect(tone).connect(amp).connect(out);
      bend(pitch, src.detune);
      src.start(t, zone.start);
      return {
        release(rt, fast) {
          const end = fadeOut(amp.gain, rt, fast || release);
          stopAll([src], end);
          return end;
        },
      };
    },
  };
  return ins;
}

const octaves = (letters, from, to) => {
  const out = [];
  for (let o = from; o <= to; o++) for (const l of letters) out.push(`${l}${o}`);
  return out;
};

const grandPiano = sampled({
  id: 'grand-piano', name: 'Grand Piano', folder: 'piano', release: 0.5, level: 1.8,
  notes: ['A0', ...octaves(['C', 'Ds', 'Fs', 'A'], 1, 7), 'C8'],
});
const cello = sampled({
  id: 'cello', name: 'Cello', sustained: true, folder: 'cello', release: 0.35, level: 1.0,
  notes: ['C2', 'Ds2', 'G2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4', 'A4', 'C5'],
});
const harp = sampled({
  id: 'harp', name: 'Concert Harp', folder: 'harp', release: 1.2, level: 1.0,
  notes: ['E1', 'G1', 'B1', 'D2', 'F2', 'A2', 'C3', 'E3', 'G3', 'B3', 'D4', 'F4', 'A4', 'C5', 'E5', 'G5', 'B5', 'D6', 'F6', 'A6', 'B6', 'D7', 'F7'],
});
const flute = sampled({
  id: 'flute', name: 'Flute', sustained: true, folder: 'flute', release: 0.25, level: 1.0, onset: 0.12,
  notes: ['C4', 'E4', 'A4', 'C5', 'E5', 'A5', 'C6', 'E6', 'A6', 'C7'],
});
const xylophone = sampled({
  id: 'xylophone', name: 'Xylophone', folder: 'xylophone', release: 0.6, level: 1.3,
  notes: ['G4', 'C5', 'G5', 'C6', 'G6', 'C7', 'G7', 'C8'],
});

export const INSTRUMENT_GROUPS = [
  { group: 'Synthesized', items: [velvetKeys, crystalBell, auroraSynth, nylonPluck, drawbarOrgan, glassPad, whisperWind, ringAlien] },
  { group: 'Sampled', items: [grandPiano, cello, harp, flute, xylophone] },
];

export const INSTRUMENTS = INSTRUMENT_GROUPS.flatMap(g => g.items);

export function findInstrument(id) {
  return INSTRUMENTS.find(i => i.id === id) || INSTRUMENTS[0];
}
