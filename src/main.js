// Xenom: wiring of tuning, layout, view, audio, input and the control bar.

import { createTuning, KNOWN_DIVISIONS } from './core/tuning.js';
import { findScale, scaleDegrees, scalesFor } from './core/scales.js';
import { createLayout } from './core/layout.js';
import { GridView } from './ui/grid-view.js';
import { AudioEngine } from './audio/engine.js';
import { INSTRUMENTS } from './audio/instruments.js';
import { attachPointer } from './input/pointer.js';
import { attachKeyboard, KEY_ROWS } from './input/keyboard.js';

// ---------- tuning (12 by default; ?edo=31 etc. for testing, see SPEC.md) ----------
const requested = Number(new URLSearchParams(location.search).get('edo'));
const tuning = createTuning(KNOWN_DIVISIONS.includes(requested) ? requested : 12);
const N = tuning.divisions;

// ---------- settings ----------
const STORAGE_KEY = 'xenom.settings.v1';
const DEFAULTS = { sound: 'velvet-keys', scale: 'chromatic', root: 0, mode: 'press', names: true, volume: 0.8, reverb: 0.3, keyRow: 2 };
const settings = { ...DEFAULTS, ...load() };
if (N !== 12) { settings.root = 0; settings.scale = 'chromatic'; }

function load() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}
function save() {
  if (N !== 12) return; // test tunings don't overwrite the user's settings
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

// ---------- core objects ----------
const $ = id => document.getElementById(id);
const touchOnly = window.matchMedia('(hover: none)').matches;
const canvas = $('grid');
const view = new GridView(canvas);
const engine = new AudioEngine();
engine.setInstrument(settings.sound);
engine.setVolume(settings.volume);
engine.setReverb(settings.reverb);

let layout = null;
let degrees = null;
const playable = cell => !degrees || degrees.has(((cell.col % N) + N) % N);

view.isPlayable = playable;
view.showNames = settings.names;
view.labelOf = step => ({ name: tuning.degreeName(step), octave: tuning.octave(step) });

function rebuild() {
  layout = createLayout(tuning, { root: settings.root });
  degrees = scaleDegrees(findScale(settings.scale), tuning);
  view.setLayout(layout);
  settings.keyRow = Math.max(0, Math.min(layout.rows - 3, settings.keyRow));
  updateKeyRows();
}

function updateKeyRows() {
  view.keyRows = KEY_ROWS.map((r, i) => ({ row: settings.keyRow + i, label: r.label }));
}

// ---------- playing notes ----------
const sounding = new Map(); // source -> { id, step }

function play(source, cell, velocity = 0.8) {
  stop(source);
  if (!cell || !playable(cell)) return;
  const id = `${source}:${cell.step}`;
  const pan = (cell.col / Math.max(1, N - 1) - 0.5) * 0.7 + (cell.row - 3.5) * 0.02;
  engine.noteOn(id, tuning.frequency(cell.step), { velocity, pan });
  view.noteOn(cell.step);
  sounding.set(source, { id, step: cell.step });
}

function stop(source) {
  const s = sounding.get(source);
  if (!s) return;
  engine.noteOff(s.id);
  view.noteOff(s.step);
  sounding.delete(source);
}

function panic() {
  for (const source of [...sounding.keys()]) stop(source);
  engine.allNotesOff();
}

const pointer = attachPointer(canvas, {
  layout: () => layout,
  mode: () => settings.mode,
  playable,
  play,
  stop,
  hover: p => { view.pointer = p; },
});

attachKeyboard({
  baseRow: () => settings.keyRow,
  shift: d => {
    const next = Math.max(0, Math.min(layout.rows - 3, settings.keyRow + d));
    if (next === settings.keyRow) return;
    settings.keyRow = next; updateKeyRows(); save();
  },
  play: (source, row, col) => play(source, layout.cells.find(c => c.row === row && c.col === col)),
  stop,
  panic,
});

window.addEventListener('blur', () => { pointer.releaseAll(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) panic(); });

// ---------- control bar ----------
const soundSel = $('sound'), scaleSel = $('scale'), rootSel = $('root');

for (const ins of INSTRUMENTS) soundSel.add(new Option(ins.name, ins.id));
soundSel.value = settings.sound;
soundSel.addEventListener('change', () => {
  settings.sound = soundSel.value; engine.setInstrument(settings.sound); save(); soundSel.blur();
});

for (const g of scalesFor(tuning)) {
  const og = document.createElement('optgroup');
  og.label = g.group;
  for (const s of g.scales) og.append(new Option(s.name, s.id));
  scaleSel.append(og);
}
scaleSel.value = findScale(settings.scale).id;
scaleSel.addEventListener('change', () => {
  settings.scale = scaleSel.value;
  degrees = scaleDegrees(findScale(settings.scale), tuning);
  save(); scaleSel.blur();
});

for (let d = 0; d < N; d++) rootSel.add(new Option(tuning.degreeName(d), String(d)));
rootSel.value = String(settings.root);
rootSel.addEventListener('change', () => {
  panic();
  settings.root = Number(rootSel.value);
  rebuild(); save(); rootSel.blur();
});

const modeButtons = [...document.querySelectorAll('#mode button')];
function showMode() {
  for (const b of modeButtons) {
    const on = b.dataset.mode === settings.mode;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  renderHint();
}
for (const b of modeButtons) {
  b.addEventListener('click', () => { pointer.releaseAll(); settings.mode = b.dataset.mode; showMode(); save(); });
}
$('mode').addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault(); e.stopPropagation();
  const i = modeButtons.findIndex(b => b.dataset.mode === settings.mode);
  const next = modeButtons[(i + (e.key === 'ArrowRight' ? 1 : modeButtons.length - 1)) % modeButtons.length];
  next.click(); next.focus();
});
showMode();

const namesBtn = $('names');
function showNames() { namesBtn.setAttribute('aria-checked', String(settings.names)); view.showNames = settings.names; }
namesBtn.addEventListener('click', () => { settings.names = !settings.names; showNames(); save(); });
showNames();

function bindRange(id, key, apply) {
  const el = $(id);
  const paint = () => el.style.setProperty('--val', `${el.value * 100}%`);
  el.value = settings[key];
  paint();
  el.addEventListener('input', () => { settings[key] = Number(el.value); apply(settings[key]); paint(); });
  el.addEventListener('change', save);
}
bindRange('volume', 'volume', v => engine.setVolume(v));
bindRange('reverb', 'reverb', v => engine.setReverb(v));

// ---------- hint ----------
function renderHint() {
  const playHow = touchOnly ? 'Touch and slide to play'
    : settings.mode === 'harp' ? 'Glide over the circles to play' : 'Hold and drag to play';
  $('hint').innerHTML = `<span>${playHow}</span>`
    + `<span class="keys">Keys <kbd>A</kbd>–<kbd>'</kbd> <kbd>Q</kbd>–<kbd>]</kbd> <kbd>1</kbd>–<kbd>=</kbd>`
    + ` · <kbd>↑</kbd><kbd>↓</kbd> octave · <kbd>esc</kbd> silence</span>`;
}

// ---------- layout around the bar and hint ----------
function updateInsets() {
  const bar = $('bar').getBoundingClientRect();
  const hint = $('hint').getBoundingClientRect();
  view.setInsets(bar.bottom + 4, window.innerHeight - hint.top + 4);
}
new ResizeObserver(updateInsets).observe($('bar'));
window.addEventListener('resize', updateInsets);

rebuild();
updateInsets();
