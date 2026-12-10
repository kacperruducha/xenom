// Computer keyboard: three physical key rows play three neighbouring rows of circles.
// Uses event.code (physical position), so it works with any keyboard language layout.

export const KEY_ROWS = [
  { label: 'A', codes: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Backslash'] },
  { label: 'Q', codes: ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'] },
  { label: '1', codes: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'] },
];

const lookup = new Map();
KEY_ROWS.forEach((r, ri) => r.codes.forEach((code, col) => lookup.set(code, { ri, col })));

/**
 * @param {object} h
 * @param {() => number} h.baseRow                    grid row played by the A-row
 * @param {(delta: number) => void} h.shift            move the key rows up / down
 * @param {(source, rowIndex, col) => void} h.play     rowIndex is the grid row
 * @param {(source) => void} h.stop
 * @param {() => void} h.panic                          stop every note
 */
export function attachKeyboard(h) {
  const down = new Set();
  const typing = el => el && (el.tagName === 'INPUT' && el.type !== 'range' || el.tagName === 'TEXTAREA' || el.isContentEditable);

  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    if (e.code === 'Escape') { h.panic(); return; }
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      if (e.target?.tagName === 'SELECT' || e.target?.type === 'range') return;
      e.preventDefault();
      if (!e.repeat) h.shift(e.code === 'ArrowUp' ? 1 : -1);
      return;
    }
    const k = lookup.get(e.code);
    if (!k) return;
    e.preventDefault();
    if (e.repeat || down.has(e.code)) return;
    down.add(e.code);
    h.play(`key:${e.code}`, h.baseRow() + k.ri, k.col);
  });

  window.addEventListener('keyup', e => {
    if (!down.has(e.code)) return;
    down.delete(e.code);
    h.stop(`key:${e.code}`);
  });

  window.addEventListener('blur', () => {
    for (const code of down) h.stop(`key:${code}`);
    down.clear();
  });
}
