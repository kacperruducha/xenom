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
        const base = natural[L] + acc * sharp;
        const ups = degree - base;
        if (Math.abs(ups) > 3) continue;
        if (base + ups < 0 || base + ups >= N) continue; // keep the letter inside this octave
        const score = (Math.abs(acc) > 1 ? 100 : 0) + Math.abs(ups) * 10 + Math.abs(acc) * 2
          + (acc < 0 ? 1 : 0) + (ups < 0 ? 0.5 : 0);
        if (!best || score < best.score) best = { letter: L, acc, ups, score };
      }
    }
    if (!best) return { letter: '', acc: 0, ups: 0, text: String(degree) };
    const upText = best.ups > 0 ? '^'.repeat(best.ups) : 'v'.repeat(-best.ups);
    return { letter: best.letter, acc: best.acc, ups: best.ups, text: upText + best.letter + ACCIDENTALS[best.acc] };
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

    /** Full name with octave, e.g. "C♯4". */
    name(step) { return names[mod(step, N)].text + Math.floor(step / N); },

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

/** Octave divisions the app knows about (only 12 is exposed in the UI for now, see SPEC.md). */
export const KNOWN_DIVISIONS = [12, 19, 22, 24, 31, 53];
