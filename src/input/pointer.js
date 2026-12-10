// Mouse, pen and touch.
// Press mode: hold the button (or finger) to play; dragging plays every circle crossed (glissando).
// Harp mode: a mouse playing just by moving over circles; touch always behaves like Press.

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} h
 * @param {() => object} h.layout             current layout (has hit(x, y) and spacing)
 * @param {() => "press"|"glide"|"harp"} h.mode
 * @param {(cell) => boolean} h.playable
 * @param {(source, cell, velocity, legato) => void} h.play   legato: moved onto it while holding
 * @param {(source) => void} h.stop
 * @param {(point|null) => void} h.hover      position for magnification
 */
export function attachPointer(canvas, h) {
  const state = new Map(); // pointerId -> { pressed, cell, x, y }

  const pos = e => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const source = id => `ptr${id}`;
  const velocityOf = e => (e.pointerType === 'pen' && e.pressure > 0 ? 0.3 + 0.7 * e.pressure : 0.8);

  function wantsSound(s, e) {
    return s.pressed || (h.mode() === 'harp' && e.pointerType === 'mouse');
  }

  function target(x, y) {
    const c = h.layout()?.hit(x, y);
    return c && h.playable(c) ? c : null;
  }

  /** Walk from the previous point to the new one so fast sweeps don't skip circles. */
  function moveTo(id, s, p, e) {
    if (!wantsSound(s, e)) {
      if (s.cell) { h.stop(source(id)); s.cell = null; }
      s.x = p.x; s.y = p.y;
      return;
    }
    const L = h.layout();
    const dist = s.x == null ? 0 : Math.hypot(p.x - s.x, p.y - s.y);
    const steps = Math.max(1, Math.ceil(dist / Math.max(4, L.spacing * 0.25)));
    for (let i = 1; i <= steps; i++) {
      const x = s.x == null ? p.x : s.x + ((p.x - s.x) * i) / steps;
      const y = s.y == null ? p.y : s.y + ((p.y - s.y) * i) / steps;
      const c = target(x, y);
      if (c === s.cell) continue;
      // Between circles: keep the last note ringing in Press mode (smooth glissando), stop it in Harp mode.
      if (!c) { if (h.mode() === 'harp' && !s.pressed) { h.stop(source(id)); s.cell = null; } continue; }
      const legato = s.pressed && s.cell != null;
      s.cell = c;
      h.play(source(id), c, velocityOf(e), legato);
    }
    s.x = p.x; s.y = p.y;
  }

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const p = pos(e);
    const s = { pressed: true, cell: null, x: null, y: null };
    state.set(e.pointerId, s);
    h.hover(p);
    moveTo(e.pointerId, s, p, e);
  });

  canvas.addEventListener('pointermove', e => {
    const p = pos(e);
    if (e.pointerType !== 'touch' || state.get(e.pointerId)?.pressed) h.hover(p);
    let s = state.get(e.pointerId);
    if (!s) { s = { pressed: false, cell: null, x: null, y: null }; state.set(e.pointerId, s); }
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events.length ? events : [e]) moveTo(e.pointerId, s, pos(ev), e);
  });

  const end = e => {
    const s = state.get(e.pointerId);
    if (!s) return;
    s.pressed = false;
    if (s.cell && !(h.mode() === 'harp' && e.pointerType === 'mouse' && e.type === 'pointerup')) {
      h.stop(source(e.pointerId)); s.cell = null;
    }
    if (e.pointerType === 'touch' || e.type === 'pointercancel') { state.delete(e.pointerId); h.hover(null); }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  canvas.addEventListener('pointerleave', e => {
    const s = state.get(e.pointerId);
    if (s?.pressed) return;          // captured drag continues outside
    if (s?.cell) h.stop(source(e.pointerId));
    state.delete(e.pointerId);
    h.hover(null);
  });

  canvas.addEventListener('contextmenu', e => e.preventDefault());

  return {
    /** Stop everything, e.g. when the mode changes or the window loses focus. */
    releaseAll() {
      for (const [id, s] of state) if (s.cell) { h.stop(source(id)); s.cell = null; }
    },
  };
}
