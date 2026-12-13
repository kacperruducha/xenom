// Grid layouts on a honeycomb: rows are offset by half a circle. Row 0 is drawn at the bottom.
//
// Two kinds:
// - "octaves": one row = one octave, starting at the root note (the original Xenom layout).
// - "iso": an isomorphic layout. Two numbers define it: how many steps a circle to the right adds,
//   and how many a circle up-right adds (up-left adds the difference). Every chord and scale then has
//   the same shape everywhere on the grid (Wicki-Hayden, harmonic table, Jankó … or your own).
//
// Every cell: { row, col, degree, octave, band, step }. `degree` = steps above the root inside the octave;
// `band` = octave counted from the root (0 = lowest), used for the color.

const ROW_HEIGHT = Math.sqrt(3) / 2; // honeycomb row distance, in units of circle spacing
const mod = (a, n) => ((a % n) + n) % n;

/** Preset layouts, written as spelled intervals so they adapt to every tuning (see tuning.interval). */
export const LAYOUTS = [
  { id: 'octaves', name: 'Octave rows', about: 'One row = one octave, every note in order (the original Xenom layout)' },
  { id: 'wicki', name: 'Wicki-Hayden', right: '2', upRight: '5',
    about: 'Right = whole tone, up-right = fifth, up-left = fourth. Scales run along rows; used on concertinas' },
  { id: 'harmonic', name: 'Harmonic table', right: '#1', upRight: '3',
    about: 'Up-right = major third, up-left = minor third: every major or minor chord is a small triangle' },
  { id: 'janko', name: 'Jankó', right: '2', upRight: '#1',
    about: 'Right = whole tone, up-right = semitone: like the Jankó keyboard, the same fingering in every key' },
  { id: 'fifths', name: 'Fifths & thirds', right: '5', upRight: '3',
    about: 'Right = fifth, up-right = major third: the "tonnetz" lattice of harmony theory' },
  { id: 'custom', name: 'Custom…', about: 'Your own layout: choose how many steps right and up-right add' },
];
export const findLayout = id => LAYOUTS.find(l => l.id === id) || LAYOUTS[0];

/** Steps for a preset in this tuning, e.g. Wicki-Hayden in 31 per octave → right 5, up-right 18. */
export function layoutSteps(layout, tuning) {
  return { right: tuning.interval(layout.right), upRight: tuning.interval(layout.upRight) };
}

/**
 * One row per octave.
 * @param {object} tuning  from createTuning()
 * @param {object} opts
 * @param {number} opts.root        root degree (0 … N−1); every row starts here
 * @param {number} [opts.lowOctave=1]
 * @param {number} [opts.highOctave=7]  top row
 * @param {Set<number>|null} [opts.only]  "In Key": keep only these degrees (relative to the root)
 */
export function createLayout(tuning, { root = 0, lowOctave = 1, highOctave = 7, only = null } = {}) {
  const N = tuning.divisions;
  const cells = [];
  const rows = highOctave - lowOctave + 1;
  const degrees = [...Array(N).keys()].filter(d => !only || only.has(d));

  for (let r = 0; r < rows; r++) {
    const octave = lowOctave + r;
    degrees.forEach((degree, col) => {
      cells.push({ row: r, col, degree, octave, band: r, step: octave * N + root + degree });
    });
  }
  return grid('octaves', cells, rows, degrees.length);
}

/**
 * Isomorphic layout on a fixed honeycomb of `cols` × `rows`. The middle circle is the root in octave 4.
 * Notes outside C1 … B7 (shifted by the root) and, with In key, outside the scale are left out.
 */
export function createIsoLayout(tuning, { root = 0, right, upRight, only = null, cols = 16, rows = 11 } = {}) {
  const N = tuning.divisions;
  // Axial coordinate along the row: moving up-right keeps q, so pitch = q·right + row·upRight.
  const q = (col, row) => col - Math.floor(row / 2);
  const rc = Math.floor(rows / 2), cc = Math.floor((cols - 1) / 2);
  const base = 4 * N + root - (q(cc, rc) * right + rc * upRight);
  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const step = base + q(col, row) * right + row * upRight;
      const rel = step - root;
      if (rel < N || rel >= 8 * N) continue;
      const degree = mod(rel, N);
      if (only && !only.has(degree)) continue;
      cells.push({ row, col, degree, octave: Math.floor(step / N), band: Math.floor(rel / N) - 1, step });
    }
  }
  return grid('iso', cells, rows, cols);
}

/** Shared geometry: placing cells on the honeycomb and finding the cell under a point. */
function grid(kind, cells, rows, columns) {
  const byRow = Array.from({ length: rows }, () => []);
  for (const c of cells) byRow[c.row].push(c);
  const geo = { spacing: 0, x0: 0, y0: 0 };

  return {
    kind,
    cells,
    rows,
    columns,
    get spacing() { return geo.spacing; },

    /** Place cells inside a box (CSS pixels). Leaves room around the edges for magnification. */
    fit(left, top, width, height) {
      const unitsW = columns - 1 + 0.5 + 2.2;          // columns + honeycomb offset + side margins
      const unitsH = (rows - 1) * ROW_HEIGHT + 2.2;    // rows + top/bottom margins
      const spacing = Math.max(8, Math.min(width / unitsW, height / unitsH, 130));
      const gridW = (columns - 1 + 0.5) * spacing;
      const gridH = (rows - 1) * ROW_HEIGHT * spacing;
      geo.spacing = spacing;
      geo.x0 = left + (width - gridW) / 2;
      geo.y0 = top + (height - gridH) / 2 + gridH; // y of row 0 (bottom)
      for (const c of cells) {
        c.x = geo.x0 + (c.col + (c.row % 2) * 0.5) * spacing;
        c.y = geo.y0 - c.row * ROW_HEIGHT * spacing;
      }
    },

    /** The cell under a point, using the un-magnified grid. Null if the point is between circles or outside. */
    hit(x, y) {
      if (!geo.spacing) return null;
      const s = geo.spacing;
      const approxRow = Math.round((geo.y0 - y) / (ROW_HEIGHT * s));
      let best = null, bestD = Infinity;
      for (let r = approxRow - 1; r <= approxRow + 1; r++) {
        const row = byRow[r];
        if (!row) continue;
        for (const c of row) {
          const d = Math.hypot(c.x - x, c.y - y);
          if (d < bestD) { bestD = d; best = c; }
        }
      }
      return bestD <= s * 0.5 ? best : null;
    },
  };
}
