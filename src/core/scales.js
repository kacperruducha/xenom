// Scales written as spelled intervals above the root, so they work in any tuning
// (see tuning.interval). "chromatic" is special: every step of the tuning.

export const SCALE_GROUPS = [
  {
    group: 'Basic',
    scales: [
      { id: 'chromatic', name: 'Chromatic', intervals: null },
      { id: 'major', name: 'Major (Ionian)', intervals: '1 2 3 4 5 6 7' },
      { id: 'minor', name: 'Natural Minor (Aeolian)', intervals: '1 2 b3 4 5 b6 b7' },
      { id: 'harmonic-minor', name: 'Harmonic Minor', intervals: '1 2 b3 4 5 b6 7' },
      { id: 'melodic-minor', name: 'Melodic Minor', intervals: '1 2 b3 4 5 6 7' },
    ],
  },
  {
    group: 'Modes',
    scales: [
      { id: 'dorian', name: 'Dorian', intervals: '1 2 b3 4 5 6 b7' },
      { id: 'phrygian', name: 'Phrygian', intervals: '1 b2 b3 4 5 b6 b7' },
      { id: 'lydian', name: 'Lydian', intervals: '1 2 3 #4 5 6 7' },
      { id: 'mixolydian', name: 'Mixolydian', intervals: '1 2 3 4 5 6 b7' },
      { id: 'locrian', name: 'Locrian', intervals: '1 b2 b3 4 b5 b6 b7' },
      { id: 'lydian-dominant', name: 'Lydian Dominant', intervals: '1 2 3 #4 5 6 b7' },
    ],
  },
  {
    group: 'Pentatonic & Blues',
    scales: [
      { id: 'major-pentatonic', name: 'Major Pentatonic', intervals: '1 2 3 5 6' },
      { id: 'minor-pentatonic', name: 'Minor Pentatonic', intervals: '1 b3 4 5 b7' },
      { id: 'egyptian', name: 'Egyptian (Suspended)', intervals: '1 2 4 5 b7' },
      { id: 'blues', name: 'Blues', intervals: '1 b3 4 b5 5 b7' },
      { id: 'major-blues', name: 'Major Blues', intervals: '1 2 b3 3 5 6' },
      { id: 'bebop-dominant', name: 'Bebop Dominant', intervals: '1 2 3 4 5 6 b7 7' },
    ],
  },
  {
    group: 'Symmetric',
    scales: [
      { id: 'whole-tone', name: 'Whole Tone', intervals: '1 2 3 #4 #5 b7' },
      { id: 'dim-hw', name: 'Diminished (Half–Whole)', intervals: '1 b2 #2 3 #4 5 6 b7' },
      { id: 'dim-wh', name: 'Diminished (Whole–Half)', intervals: '1 2 b3 4 b5 #5 6 7' },
      { id: 'augmented', name: 'Augmented', intervals: '1 #2 3 5 #5 7' },
    ],
  },
  {
    group: 'World & Exotic',
    scales: [
      { id: 'hungarian-minor', name: 'Hungarian Minor (Gypsy)', intervals: '1 2 b3 #4 5 b6 7' },
      { id: 'double-harmonic', name: 'Double Harmonic (Arabic)', intervals: '1 b2 3 4 5 b6 7' },
      { id: 'phrygian-dominant', name: 'Phrygian Dominant (Hijaz)', intervals: '1 b2 3 4 5 b6 b7' },
      { id: 'persian', name: 'Persian', intervals: '1 b2 3 4 b5 b6 7' },
      { id: 'neapolitan-minor', name: 'Neapolitan Minor', intervals: '1 b2 b3 4 5 b6 7' },
      { id: 'neapolitan-major', name: 'Neapolitan Major', intervals: '1 b2 b3 4 5 6 7' },
      { id: 'hirajoshi', name: 'Hirajōshi (Japan)', intervals: '1 2 b3 5 b6' },
      { id: 'in-sen', name: 'In Sen (Japan)', intervals: '1 b2 4 5 b7' },
    ],
  },
];

export const SCALES = SCALE_GROUPS.flatMap(g => g.scales);

export function findScale(id) {
  return SCALES.find(s => s.id === id) || SCALES[0];
}

/**
 * Set of degrees (0 … N−1, relative to the root) that belong to the scale in this tuning.
 * Returns null for the chromatic scale (= everything plays).
 */
export function scaleDegrees(scale, tuning) {
  if (!scale.intervals) return null;
  const N = tuning.divisions;
  return new Set(scale.intervals.split(/\s+/).map(i => ((tuning.interval(i) % N) + N) % N));
}

/** Scales that make sense in a tuning. Non-12 tunings get only the chromatic scale for now (SPEC.md, v3). */
export function scalesFor(tuning) {
  if (tuning.divisions === 12) return SCALE_GROUPS;
  return [{ group: 'Basic', scales: [SCALES[0]] }];
}
