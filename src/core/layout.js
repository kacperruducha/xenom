// Grid layout: one row = one octave, starting at the root note.
// Rows are offset by half a circle (honeycomb packing). Row 0 is the lowest octave and is drawn at the bottom.

const ROW_HEIGHT = Math.sqrt(3) / 2; // honeycomb row distance, in units of circle spacing

/**
 * @param {object} tuning  from createTuning()
 * @param {object} opts
 * @param {number} opts.root        root degree (0 … N−1); every row starts here
 * @param {number} [opts.lowOctave=1]
 * @param {number} [opts.highOctave=7]  last full row; one extra circle (the next root) sits above it
 */
export function createLayout(tuning, { root = 0, lowOctave = 1, highOctave = 7 } = {}) {
  const N = tuning.divisions;
  const cells = [];
  const fullRows = highOctave - lowOctave + 1;

  for (let r = 0; r < fullRows; r++) {
    const octave = lowOctave + r;
    for (let col = 0; col < N; col++) {
      cells.push({ row: r, col, octave, step: octave * N + root + col });
    }
  }
  // The closing root note on top (C8 when the root is C).
  cells.push({ row: fullRows, col: 0, octave: highOctave + 1, step: (highOctave + 1) * N + root });

  const rows = fullRows + 1;
  const byRow = Array.from({ length: rows }, () => []);
  for (const c of cells) byRow[c.row].push(c);

  const geo = { spacing: 0, x0: 0, y0: 0 };

  return {
    cells,
    rows,
    columns: N,
    get spacing() { return geo.spacing; },

    /** Place cells inside a box (CSS pixels). Leaves room around the edges for magnification. */
    fit(left, top, width, height) {
      const unitsW = N - 1 + 0.5 + 2.2;              // columns + honeycomb offset + side margins
      const unitsH = (rows - 1) * ROW_HEIGHT + 2.2;  // rows + top/bottom margins
      const spacing = Math.max(8, Math.min(width / unitsW, height / unitsH, 120));
      const gridW = (N - 1 + 0.5) * spacing;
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
