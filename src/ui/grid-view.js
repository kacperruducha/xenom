// Canvas view of the circle grid: colors per octave, smooth honeycomb magnification, glow and ripples.

// Octave colors, violet (lowest octave) to red.
// Dark: Apple dark-mode system colors, bright enough for black note names on every circle.
// Light: deeper tones of the same rainbow, so white note names stay readable on a white page.
export const THEMES = {
  dark: {
    colors: ['#BF5AF2', '#7D7AFF', '#0A84FF', '#30D158', '#FFD60A', '#FF9F0A', '#FF453A', '#F2F2F7'],
    text: [0, 0, 0], textAlpha: 0.84, shadow: null,
    glowTo: [255, 255, 255], glowMix: 0.35,
    outline: 'rgba(255,255,255,0.10)',
    pill: { fill: 'rgba(255,255,255,0.07)', stroke: 'rgba(255,255,255,0.14)', text: 'rgba(235,235,245,0.6)' },
    badge: { fill: 'rgba(28,28,32,0.92)', stroke: 'rgba(255,255,255,0.28)', text: 'rgba(235,235,245,0.85)' },
  },
  light: {
    colors: ['#A347D6', '#5150D9', '#0071E3', '#1E9E48', '#D99A00', '#F07800', '#E33B30', '#8E8E93'],
    text: [255, 255, 255], textAlpha: 0.97, shadow: 'rgba(0,0,0,0.28)',
    glowTo: [255, 255, 255], glowMix: 0.16,
    outline: 'rgba(0,0,0,0.16)',
    pill: { fill: 'rgba(0,0,0,0.04)', stroke: 'rgba(0,0,0,0.10)', text: 'rgba(60,60,67,0.7)' },
    badge: { fill: 'rgba(255,255,255,0.95)', stroke: 'rgba(0,0,0,0.16)', text: 'rgba(28,28,30,0.85)' },
  },
};
export const OCTAVE_COLORS = THEMES.dark.colors;

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Helvetica Neue", system-ui, sans-serif';
const RADIUS = 0.41;        // circle radius as a share of the spacing
const MAGNIFY = 0.62;       // extra size of the circle under the pointer
const SIGMA = 0.95;         // reach of the magnification, in spacings

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export class GridView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layout = null;
    this.pointer = null;          // { x, y } in CSS px, drives magnification
    this.presence = 0;            // 0…1, fades magnification in and out
    this.active = new Map();      // step -> number of sources holding it
    this.ripples = [];
    this.showNames = true;
    this.theme = THEMES.dark;
    this.isPlayable = () => true;
    this.labelOf = step => ({ name: String(step), octave: '' });
    this.keyRows = [];            // [{ step, label }]: first note of each computer-key row
    this.last = performance.now();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    requestAnimationFrame(t => this.#frame(t));
  }

  setLayout(layout) {
    this.layout = layout;
    for (const c of layout.cells) c.vs = { s: 1, glow: 0, dx: 0, dy: 0, dim: this.isPlayable(c) ? 0 : 1 };
    this.#paint();
    this.#fit();
  }

  /** 'dark' or 'light'. */
  setTheme(name) {
    this.theme = THEMES[name] || THEMES.dark;
    this.#paint();
  }

  #paint() {
    const colors = this.theme.colors;
    for (const c of this.layout?.cells || []) c.palette = rgb(colors[Math.max(0, Math.min(c.band ?? c.row, colors.length - 1))]);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const { width, height } = this.canvas.getBoundingClientRect();
    this.width = width; this.height = height; this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.#fit();
  }

  /** Space reserved by the control bar (top) and the hint (bottom), in CSS px. */
  setInsets(top, bottom) { this.insets = { top, bottom }; this.#fit(); }

  #fit() {
    if (!this.layout || !this.width) return;
    const { top = 0, bottom = 0 } = this.insets || {};
    this.layout.fit(0, top, this.width, Math.max(100, this.height - top - bottom));
  }

  noteOn(step) {
    this.active.set(step, (this.active.get(step) || 0) + 1);
    // Isomorphic layouts repeat notes: every circle with this pitch lights up.
    const t0 = performance.now();
    for (const c of this.layout?.cells || []) if (c.step === step) this.ripples.push({ c, t0 });
  }

  noteOff(step) {
    const n = (this.active.get(step) || 0) - 1;
    if (n > 0) this.active.set(step, n); else this.active.delete(step);
  }

  #frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.#update(dt);
    this.#draw(now);
    requestAnimationFrame(t => this.#frame(t));
  }

  #update(dt) {
    const L = this.layout;
    if (!L) return;
    const ease = k => 1 - Math.exp(-dt * k);
    this.presence += ((this.pointer ? 1 : 0) - this.presence) * ease(10);
    const s = L.spacing, sigma = SIGMA * s;
    const amp = (reducedMotion ? 0.25 : 1) * MAGNIFY * this.presence;
    const p = this.pointer || this.lastPointer;
    if (this.pointer) this.lastPointer = this.pointer;

    for (const c of L.cells) {
      const v = c.vs;
      let ts = 1, tdx = 0, tdy = 0;
      if (p && amp > 0.001) {
        const dx = c.x - p.x, dy = c.y - p.y;
        const d = Math.hypot(dx, dy);
        const m = Math.exp(-(d * d) / (2 * sigma * sigma));
        ts += amp * m;
        if (d > 0.001) {
          // Neighbours move out of the way, like the Apple Watch app grid.
          const push = s * 0.3 * (amp / MAGNIFY) * (d / sigma) * m;
          tdx = (dx / d) * push; tdy = (dy / d) * push;
        }
      }
      const on = this.active.has(c.step);
      if (on) ts *= 1.06;
      v.s += (ts - v.s) * ease(on ? 30 : 16);
      v.dx += (tdx - v.dx) * ease(16);
      v.dy += (tdy - v.dy) * ease(16);
      v.glow += ((on ? 1 : 0) - v.glow) * ease(on ? 40 : 6);
      v.dim += ((this.isPlayable(c) ? 0 : 1) - v.dim) * ease(9);
    }
  }

  #draw(now) {
    const { ctx, dpr, width: W, height: H } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const L = this.layout;
    if (!L) return;

    const R = L.spacing * RADIUS;
    const cells = [...L.cells].sort((a, b) => a.vs.s - b.vs.s);

    this.#drawKeyRows(R);

    for (const c of cells) {
      const v = c.vs;
      const x = c.x + v.dx, y = c.y + v.dy, r = R * v.s;
      const base = c.palette;
      const T = this.theme;
      const lit = mix(base, T.glowTo, T.glowMix * v.glow);
      const alpha = 1 - 0.9 * v.dim;

      // Glow behind active notes.
      if (v.glow > 0.02) {
        const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.4);
        g.addColorStop(0, css(base, 0.45 * v.glow));
        g.addColorStop(1, css(base, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, Math.PI * 2); ctx.fill();
      }

      // The circle: soft top-left light, slightly darker edge.
      const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      grad.addColorStop(0, css(mix(lit, [255, 255, 255], 0.22), alpha));
      grad.addColorStop(0.7, css(lit, alpha));
      grad.addColorStop(1, css(mix(lit, [0, 0, 0], 0.18), alpha));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();

      // Out-of-scale notes keep a faint outline so the grid stays readable.
      if (v.dim > 0.02) {
        ctx.globalAlpha = v.dim;
        ctx.strokeStyle = T.outline;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(x, y, r - 0.5, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (this.showNames && r > 9) this.#label(c, x, y, r, v.dim);
    }

    this.#drawKeyBadges(R);
    this.#drawRipples(now, R);
  }

  #label(c, x, y, r, dim) {
    const { ctx } = this;
    const T = this.theme;
    // One text color for every circle (black in dark mode, white in light mode), so names never flip.
    ctx.fillStyle = css(T.text, T.textAlpha * (1 - 0.75 * dim));
    const { name, octave } = this.labelOf(c.step);
    const oct = String(octave);
    let fs = Math.max(8, r * 0.52);
    let fo = fs * 0.62;
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 ${fs}px ${FONT}`;
    let wn = ctx.measureText(name).width;
    ctx.font = `500 ${fo}px ${FONT}`;
    let wo = ctx.measureText(oct).width;
    // Long microtonal names ("^^C♯4") shrink to fit; too small to read means no label (magnify to see it).
    const room = r * 1.6;
    if (wn + wo + 1 > room) {
      const k = room / (wn + wo + 1);
      fs *= k; fo *= k; wn *= k; wo *= k;
      if (fs < 7) return;
    }
    const x0 = x - (wn + wo + 1) / 2;
    const base = y + fs * 0.36;
    if (T.shadow && dim < 0.5) { ctx.shadowColor = T.shadow; ctx.shadowBlur = Math.max(1.5, fs * 0.12); ctx.shadowOffsetY = 0.5; }
    ctx.font = `600 ${fs}px ${FONT}`;
    ctx.fillText(name, x0, base);
    ctx.font = `500 ${fo}px ${FONT}`;
    ctx.globalAlpha = 0.7;
    ctx.fillText(oct, x0 + wn + 1, base + fo * 0.15);
    ctx.globalAlpha = 1;
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  }

  /** Key-row pills left of the grid, for key rows that start at the beginning of a circle row. */
  #drawKeyRows(R) {
    const { ctx } = this;
    const L = this.layout;
    for (const { step, label } of this.keyRows) {
      const first = L.cells.find(c => c.step === step);
      if (!first || L.kind !== 'octaves' || first.col !== 0) continue;
      const x = first.x - L.spacing * 0.95, y = first.y;
      const h = Math.max(14, R * 0.62), w = h * 1.25;
      const P = this.theme.pill;
      ctx.fillStyle = P.fill;
      ctx.strokeStyle = P.stroke;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h * 0.28); ctx.fill(); ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.font = `600 ${h * 0.5}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 0.5);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
  }

  /** Key rows that start mid-row (long rows, scales): a small badge on their first circle. */
  #drawKeyBadges(R) {
    const { ctx } = this;
    const L = this.layout;
    for (const { step, label } of this.keyRows) {
      const c = L.cells.find(k => k.step === step);
      if (!c || (L.kind === 'octaves' && c.col === 0)) continue;
      const r = R * c.vs.s;
      const x = c.x + c.vs.dx - r * 0.72, y = c.y + c.vs.dy - r * 0.72;
      const h = Math.max(12, R * 0.5), w = h * 1.15;
      const B = this.theme.badge;
      ctx.fillStyle = B.fill;
      ctx.strokeStyle = B.stroke;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h * 0.3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = B.text;
      ctx.font = `600 ${h * 0.55}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 0.5);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
  }

  #drawRipples(now, R) {
    const { ctx } = this;
    const life = 650;
    this.ripples = this.ripples.filter(rp => now - rp.t0 < life);
    for (const rp of this.ripples) {
      const p = (now - rp.t0) / life;
      const e = 1 - Math.pow(1 - p, 3);
      const c = rp.c;
      ctx.strokeStyle = css(this.theme === THEMES.light ? c.palette : mix(c.palette, [255, 255, 255], 0.3), 0.55 * (1 - p));
      ctx.lineWidth = 2 * (1 - p) + 0.5;
      ctx.beginPath();
      ctx.arc(c.x + c.vs.dx, c.y + c.vs.dy, R * c.vs.s * (1 + 0.9 * e), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
