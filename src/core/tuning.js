// Pitch model: equal division of the octave (EDO).
//
// Every note in Xenom is an integer "step". With N divisions per octave:
//   step = octave * N + degree      (degree 0 = C, octave 4 contains middle C)
// Nothing else in the app should assume 12 notes per octave.

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
// Position of each natural note on the chain of fifths, counted from C (F = one fifth below C).
const FIFTHS_FROM_C = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };
const ACCIDENTALS = { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' };

const mod = (a, n) => ((a % n) + n) % n;

/**
 * Create a tuning.
 * @param {number} divisions  steps per octave (12 = standard tuning)
 * @param {object} [opts]
 * @param {number} [opts.a4=440]  frequency of A4 in Hz
 */
export function createTuning(divisions = 12, { a4 = 440 } = {}) {
  const N = Math.round(divisions);
  if (!(N >= 5 && N <= 72)) throw new Error(`Unsupported octave division: ${divisions}`);

  // Size of the best fifth (3/2) and of a sharp (chromatic semitone) in steps.
  const fifth = Math.round(N * Math.log2(3 / 2));
  const sharp = 7 * fifth - 4 * N;

  // Degree of every natural note inside the octave.
  const natural = {};
  for (const L of LETTERS) natural[L] = mod(FIFTHS_FROM_C[L] * fifth, N);

  const a4Step = 4 * N + natural.A;

  // Name every degree once: fewest ups/downs first, then fewest accidentals, sharps before flats.
  const names = [];
  for (let degree = 0; degree < N; degree++) names.push(spell(degree));

  function spell(degree) {
    let best = null;
    for (const L of LETTERS) {
      for (let acc = -2; acc <= 2; acc++) {
        if (acc !== 0 && sharp <= 0) continue;
        // wrap = −1 / +1: the name belongs to the next / previous octave (e.g. "vC" just below C).
        for (const wrap of [0, -1, 1]) {
          const base = natural[L] + acc * sharp + wrap * N;
          const ups = degree - base;
          if (Math.abs(ups) > 3) continue;
          const score = (Math.abs(acc) > 1 ? 100 : 0) + Math.abs(ups) * 10 + Math.abs(acc) * 2
            + (acc < 0 ? 1 : 0) + (ups < 0 ? 0.5 : 0) + (wrap ? 11 : 0) // only when it saves a lot
            // F♭, E♯, C♭, B♯ read badly; where ups / downs exist (sharp ≥ 2) prefer vE, ^E, vC, ^B.
            + (sharp >= 2 && ((acc === -1 && (L === 'F' || L === 'C')) || (acc === 1 && (L === 'E' || L === 'B'))) ? 9 : 0);
          if (!best || score < best.score) best = { letter: L, acc, ups, wrap, score };
        }
      }
    }
    if (!best) return { letter: '', acc: 0, ups: 0, wrap: 0, text: String(degree) };
    const upText = best.ups > 0 ? '^'.repeat(best.ups) : 'v'.repeat(-best.ups);
    return { letter: best.letter, acc: best.acc, ups: best.ups, wrap: best.wrap, text: upText + best.letter + ACCIDENTALS[best.acc] };
  }

  return {
    divisions: N,
    fifth,
    sharp,

    /** Hz for a step. */
    frequency(step) {
      return a4 * Math.pow(2, (step - a4Step) / N);
    },

    degree(step) { return mod(step, N); },
    octave(step) { return Math.floor(step / N); },
    step(octave, degree) { return octave * N + degree; },

    /** Name of a degree inside the octave, e.g. "C♯" or "^D". */
    degreeName(degree) { return names[mod(degree, N)].text; },

    /** Octave number as written with the note name (vC5 sits just below C5, so it says 5, not 4). */
    writtenOctave(step) { return Math.floor(step / N) - names[mod(step, N)].wrap; },

    /** Full name with octave, e.g. "C♯4". */
    name(step) { return names[mod(step, N)].text + (Math.floor(step / N) - names[mod(step, N)].wrap); },

    /** Cents above C of the same octave. */
    cents(step) { return (mod(step, N) * 1200) / N; },

    /**
     * Convert a spelled interval ("1", "♭3", "#4", "b7", "^3", "v6") into steps above the root.
     * Uses the chain of fifths, so it stays musically correct in meantone tunings (19, 31 …).
     */
    interval(spec) {
      const m = /^([v^]*)([#♯b♭]*)(\d+)$/.exec(spec.trim());
      if (!m) throw new Error(`Bad interval: ${spec}`);
      const ups = [...m[1]].reduce((s, c) => s + (c === '^' ? 1 : -1), 0);
      const acc = [...m[2]].reduce((s, c) => s + (c === '#' || c === '♯' ? 1 : -1), 0);
      const number = Number(m[3]);
      const octaves = Math.floor((number - 1) / 7);
      const simple = ((number - 1) % 7) + 1;
      // Fifths above the root for the major-scale degree (1 = 0, 2 = 2, 3 = 4, 4 = −1, 5 = 1, 6 = 3, 7 = 5).
      const fifthsForDegree = [0, 2, 4, -1, 1, 3, 5][simple - 1];
      return mod(fifthsForDegree * fifth, N) + acc * sharp + ups + octaves * N;
    },
  };
}

/** Tunings offered in the app. */
export const TUNINGS = [
  { divisions: 12, name: '12 · Standard', about: 'Standard tuning: 12 equal semitones per octave' },
  { divisions: 19, name: '19 per octave', about: '19 per octave: sweeter thirds, C♯ and D♭ are different notes' },
  { divisions: 22, name: '22 per octave', about: '22 per octave: bright, wide thirds; the count echoes the 22 shrutis of Indian theory' },
  { divisions: 24, name: '24 · Quarter tones', about: '24 per octave: quarter tones, as in Arabic maqam music' },
  { divisions: 31, name: '31 per octave', about: '31 per octave: near-pure thirds and neutral intervals (Huygens, Fokker)' },
  { divisions: 53, name: '53 per octave', about: '53 per octave: almost pure fifths and thirds, used in Turkish makam theory' },
];
export const KNOWN_DIVISIONS = TUNINGS.map(t => t.divisions);
