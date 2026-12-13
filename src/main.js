// Xenom: wiring of tuning, layout, view, audio, input and the control bar.

import { createTuning, KNOWN_DIVISIONS, TUNINGS } from './core/tuning.js';
import { findScale, scaleDegrees, scalesFor } from './core/scales.js';
import { createLayout, createIsoLayout, LAYOUTS, findLayout, layoutSteps } from './core/layout.js';
import { GridView } from './ui/grid-view.js';
import { AudioEngine } from './audio/engine.js';
import { INSTRUMENT_GROUPS, findInstrument } from './audio/instruments.js';
import { attachPointer } from './input/pointer.js';
import { attachKeyboard, KEY_ROWS } from './input/keyboard.js';
import { createMidi } from './input/midi.js';

const mod = (a, n) => ((a % n) + n) % n;

// ---------- settings ----------
const STORAGE_KEY = 'xenom.settings.v1';
const DEFAULTS = {
  tuning: 12, layout: 'octaves', custom: null, sound: 'velvet-keys', scale: 'chromatic', root: 0, inKey: false,
  mode: 'press', names: true, volume: 0.8, reverb: 0.3, keyRow: 2, theme: 'auto',
};
const settings = { ...DEFAULTS, ...load() };
if (!['press', 'glide', 'harp'].includes(settings.mode)) settings.mode = 'press';
if (!KNOWN_DIVISIONS.includes(settings.tuning)) settings.tuning = 12;
if (!LAYOUTS.some(l => l.id === settings.layout)) settings.layout = 'octaves';
if (!['auto', 'light', 'dark'].includes(settings.theme)) settings.theme = 'auto';

// ?edo=31 in the address opens a tuning without changing the saved settings (handy for sharing a link).
const requested = Number(new URLSearchParams(location.search).get('edo'));
const linkTuning = KNOWN_DIVISIONS.includes(requested) ? requested : 0;
if (linkTuning && linkTuning !== settings.tuning) { settings.tuning = linkTuning; settings.root = 0; settings.scale = 'chromatic'; }

function load() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}
function save() {
  if (linkTuning) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

// ---------- tuning ----------
let tuning, N;
function setTuning(divisions) {
  tuning = createTuning(divisions);
  N = tuning.divisions;
}
setTuning(settings.tuning);

// ---------- core objects ----------
const $ = id => document.getElementById(id);
const touchOnly = window.matchMedia('(hover: none)').matches;
const canvas = $('grid');
const view = new GridView(canvas);
const engine = new AudioEngine();
engine.setVolume(settings.volume);
engine.setReverb(settings.reverb);

let layout = null;
let degrees = null;   // Set of in-scale degrees relative to the root, or null for chromatic
const inScale = degree => !degrees || degrees.has(mod(degree, N));
const playable = cell => inScale(cell.degree);

view.isPlayable = playable;
view.showNames = settings.names;
view.labelOf = step => ({ name: tuning.degreeName(step), octave: tuning.writtenOctave(step) });

/** Steps right / up-right of the current isomorphic layout (custom or preset), in this tuning. */
function isoSteps() {
  if (settings.layout === 'custom') {
    settings.custom ||= layoutSteps(findLayout('wicki'), tuning);
    return settings.custom;
  }
  return layoutSteps(findLayout(settings.layout), tuning);
}

function rebuild() {
  degrees = scaleDegrees(findScale(settings.scale), tuning);
  const only = settings.inKey ? degrees : null;
  layout = settings.layout === 'octaves'
    ? createLayout(tuning, { root: settings.root, only })
    : createIsoLayout(tuning, { root: settings.root, only, ...isoSteps() });
  view.setLayout(layout);
  settings.keyRow = Math.max(0, Math.min(6, settings.keyRow));
  refreshKeys();
}

// The computer keys walk through the playable notes in pitch order: the A-row plays the first 12
// from the root of octave `keyRow + 1`, the Q-row the next 12, the digit row the 12 after that.
// In "Octave rows" with 12 notes this is one row per key row; long rows (24, 53), scales and isomorphic
// layouts just continue. Each pitch counts once, even when an isomorphic layout shows it twice.
let keySeq = [];
function refreshKeys() {
  const seen = new Set();
  keySeq = layout.cells.filter(playable).sort((a, b) => a.step - b.step)
    .filter(c => !seen.has(c.step) && seen.add(c.step));
  const start = keyStart();
  view.keyRows = start < 0 ? [] : KEY_ROWS.map((r, i) => ({ step: keySeq[start + i * 12]?.step, label: r.label }))
    .filter(k => k.step != null);
}
const keyStart = () => keySeq.findIndex(c => c.step - settings.root >= (settings.keyRow + 1) * N);
function keyCell(keyRow, col) {
  const start = keyStart();
  return start < 0 ? null : keySeq[start + keyRow * 12 + col] || null;
}

// ---------- playing notes ----------
// A "source" is one finger, mouse, key or MIDI note. Each source sounds at most one note.
const sounding = new Map(); // source -> { id, step }

function play(source, step, velocity = 0.8, { legato = false } = {}) {
  if (!inScale(step - settings.root)) { if (!legato) stop(source); return; }
  const current = sounding.get(source);
  if (current?.step === step) return;

  // Glide mode. Sustained sounds (pads, organ, flute, cello) keep one voice and slide its pitch.
  // Decaying sounds (piano, plucks, bells) would fade out on that one voice, so every circle strikes
  // a new note that slides in from the previous pitch.
  const gliding = legato && current && settings.mode === 'glide';
  if (gliding && engine.instrument.sustained && engine.glide(current.id, tuning.frequency(step))) {
    view.noteOff(current.step);
    view.noteOn(step);
    current.step = step;
    return;
  }
  const from = gliding ? engine.frequencyOf(current.id) : 0;

  stop(source, gliding ? 0.08 : 0);
  const id = `${source}:${step}`;
  const degree = mod(step - settings.root, N);
  const octave = Math.floor((step - settings.root) / N);
  const pan = (degree / Math.max(1, N - 1) - 0.5) * 0.7 + (octave - 4) * 0.02;
  engine.noteOn(id, tuning.frequency(step), { velocity, pan, from });
  view.noteOn(step);
  sounding.set(source, { id, step });
}

function stop(source, fast = 0) {
  const s = sounding.get(source);
  if (!s) return;
  engine.noteOff(s.id, fast);
  view.noteOff(s.step);
  sounding.delete(source);
}

function panic() {
  for (const source of [...sounding.keys()]) stop(source);
  sustained.clear();
  engine.allNotesOff();
}

const pointer = attachPointer(canvas, {
  layout: () => layout,
  mode: () => settings.mode,
  playable,
  play: (source, cell, velocity, legato) => play(source, cell.step, velocity, { legato }),
  stop,
  hover: p => { view.pointer = p; },
});

attachKeyboard({
  shift: d => {
    const next = Math.max(0, Math.min(6, settings.keyRow + d));
    if (next === settings.keyRow) return;
    settings.keyRow = next; refreshKeys(); save();
  },
  play: (source, keyRow, col) => {
    const cell = keyCell(keyRow, col);
    if (cell) play(source, cell.step);
  },
  stop,
  panic,
});

window.addEventListener('blur', () => { pointer.releaseAll(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) panic(); });

// ---------- MIDI ----------
// 12 per octave: MIDI note numbers map straight onto the notes (60 = C4).
// Other tunings: middle C (60) still plays C4, and every key up or down is the next playable step,
// so a normal keyboard reaches all the microtones (and, with a scale, only the scale's notes).
function midiStep(note) {
  const c4 = 4 * N;
  if (N === 12) return c4 + note - 60;
  let step = c4;
  while (!inScale(step - settings.root)) step++;   // anchor: first playable note from C4 up
  let k = note - 60;
  const dir = Math.sign(k);
  while (k !== 0) { step += dir; if (inScale(step - settings.root)) k -= dir; }
  return step;
}

let pedal = false;
const sustained = new Set(); // MIDI sources released while the pedal is down
const midiSource = (ch, note) => `midi:${ch}:${note}`;
const midiPill = $('midi'), midiText = $('midi-text');

const midi = createMidi({
  noteOn: (ch, note, velocity) => {
    const source = midiSource(ch, note);
    sustained.delete(source);
    flashMidi();
    play(source, midiStep(note), 0.15 + 0.85 * Math.pow(velocity, 0.8));
  },
  noteOff: (ch, note) => {
    const source = midiSource(ch, note);
    if (pedal) sustained.add(source); else stop(source);
  },
  sustain: down => {
    pedal = down;
    if (!down) { for (const s of sustained) stop(s); sustained.clear(); }
  },
  bend: amount => engine.setBend('midi:', amount * 200), // ±2 semitones
  allOff: () => { for (const s of [...sounding.keys()]) if (s.startsWith('midi:')) stop(s); sustained.clear(); },
  status: showMidi,
});

function showMidi({ state, names = [] }) {
  midiPill.dataset.state = state;
  const text = {
    unsupported: 'Not in this browser',
    off: 'Connect',
    denied: 'Blocked',
    none: 'No device',
    on: names.length === 1 ? names[0] : `${names.length} devices`,
  }[state];
  midiText.textContent = text;
  midiPill.title = {
    unsupported: 'Web MIDI works in Chrome, Edge, Opera and Firefox (not Safari)',
    off: 'Use a MIDI keyboard or controller',
    denied: 'MIDI access was blocked. Allow it in the site settings of your browser, then click again',
    none: 'Plug in a MIDI device; it will connect automatically',
    on: `Connected: ${names.join(', ')}`,
  }[state];
  midiPill.setAttribute('aria-label', `MIDI: ${text}`);
}

let flashTimer = 0;
function flashMidi() {
  midiPill.classList.add('flash');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => midiPill.classList.remove('flash'), 60);
}

midiPill.addEventListener('click', () => { if (midi.supported) midi.connect(); });
midi.restore();

// ---------- control bar ----------
const soundSel = $('sound'), scaleSel = $('scale'), rootSel = $('root'), soundLabel = $('sound-label');

for (const g of INSTRUMENT_GROUPS) {
  const og = document.createElement('optgroup');
  og.label = g.group;
  for (const ins of g.items) og.append(new Option(ins.name, ins.id));
  soundSel.append(og);
}
soundSel.value = findInstrument(settings.sound).id;

engine.onLoad = (ins, { progress, error }) => {
  if (error) { soundLabel.textContent = 'Sound · unavailable'; soundLabel.dataset.busy = ''; return; }
  if (progress < 1) { soundLabel.textContent = `Sound · loading ${Math.round(progress * 100)}%`; soundLabel.dataset.busy = ''; }
  else { soundLabel.textContent = 'Sound'; delete soundLabel.dataset.busy; }
};
function selectSound(id) {
  soundLabel.textContent = 'Sound'; delete soundLabel.dataset.busy;
  engine.setInstrument(id);
}
selectSound(settings.sound);
soundSel.addEventListener('change', () => {
  settings.sound = soundSel.value; selectSound(settings.sound); save(); soundSel.blur();
});

function fillScales() {
  scaleSel.replaceChildren();
  const groups = scalesFor(tuning);
  for (const g of groups) {
    const og = document.createElement('optgroup');
    og.label = g.group;
    for (const s of g.scales) og.append(new Option(s.name, s.id));
    scaleSel.append(og);
  }
  if (!groups.some(g => g.scales.some(s => s.id === settings.scale))) settings.scale = 'chromatic';
  scaleSel.value = settings.scale;
}
scaleSel.addEventListener('change', () => {
  settings.scale = scaleSel.value;
  if (settings.inKey) { panic(); rebuild(); }
  else { degrees = scaleDegrees(findScale(settings.scale), tuning); refreshKeys(); }
  showInKey(); save(); scaleSel.blur();
});

function fillRoots() {
  rootSel.replaceChildren();
  for (let d = 0; d < N; d++) rootSel.add(new Option(tuning.degreeName(d), String(d)));
  settings.root = mod(settings.root, N);
  rootSel.value = String(settings.root);
}

const tuningSel = $('tuning');
for (const t of TUNINGS) tuningSel.add(new Option(t.name, String(t.divisions)));
function showTuning() {
  tuningSel.value = String(N);
  tuningSel.title = TUNINGS.find(t => t.divisions === N)?.about || '';
}
tuningSel.addEventListener('change', () => {
  panic();
  const rootName = tuning.degreeName(settings.root);
  const oldN = N;
  setTuning(Number(tuningSel.value));
  settings.tuning = N;
  // A custom layout keeps its musical meaning: steps scale with the size of the octave.
  if (settings.custom) {
    settings.custom = { right: Math.round(settings.custom.right * N / oldN), upRight: Math.round(settings.custom.upRight * N / oldN) };
  }
  // Keep the root if the new tuning has a note with the same name (D stays D), otherwise C.
  const same = [...Array(N).keys()].find(d => tuning.degreeName(d) === rootName);
  settings.root = same ?? 0;
  fillRoots(); fillScales(); showTuning();
  rebuild(); showInKey(); showPanel(); save(); tuningSel.blur();
});

// ---------- appearance: Auto (follows the system), Light, Dark ----------
const systemLight = window.matchMedia('(prefers-color-scheme: light)');
const themeBtns = [...document.querySelectorAll('#theme [data-theme]')];
function applyTheme() {
  const light = settings.theme === 'light' || (settings.theme === 'auto' && systemLight.matches);
  if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]').content = light ? '#f4f4f7' : '#050507';
  view.setTheme(light ? 'light' : 'dark');
  for (const b of themeBtns) b.setAttribute('aria-checked', String(b.dataset.theme === settings.theme));
}
for (const b of themeBtns) b.addEventListener('click', () => { settings.theme = b.dataset.theme; applyTheme(); save(); });
systemLight.addEventListener('change', () => { if (settings.theme === 'auto') applyTheme(); });
applyTheme();

// ---------- layout menu and the settings panel ----------
const layoutSel = $('layout'), panel = $('panel'), moreBtn = $('more');
for (const l of LAYOUTS) layoutSel.add(new Option(l.name, l.id));
function showLayout() {
  layoutSel.value = settings.layout;
  layoutSel.title = findLayout(settings.layout).about;
}
layoutSel.addEventListener('change', () => {
  panic();
  settings.layout = layoutSel.value;
  showLayout(); rebuild(); showPanel(); save(); layoutSel.blur();
  if (settings.layout === 'custom') openPanel(true);
});

const INTERVAL_NAMES = ['unison', 'semitone', 'whole tone', 'minor third', 'major third', 'fourth', 'tritone',
  'fifth', 'minor sixth', 'major sixth', 'minor seventh', 'major seventh', 'octave'];
/** "fifth · 700¢", or "≈ fifth · 697¢" in other tunings; negative steps go down. */
function describeSteps(steps) {
  if (steps === 0) return 'same note';
  const cents = Math.abs(steps) * 1200 / N;
  const down = steps < 0 ? ' down' : '';
  const octs = Math.floor(cents / 1200 + 1e-9);
  const rest = cents - octs * 1200;
  const i = Math.round(rest / 100);
  const exact = Math.abs(rest - i * 100) < 1;
  let name = INTERVAL_NAMES[i];
  if (octs && i === 0) name = octs === 1 ? 'octave' : `${octs} octaves`;
  else if (octs) name = `octave + ${name}`;
  return `${exact ? '' : '≈ '}${name}${down} · ${Math.round(cents)}¢`;
}

function showPanel() {
  const custom = settings.layout === 'custom';
  $('custom-section').hidden = !custom;
  $('preset-section').hidden = custom;
  if (custom) {
    const { right, upRight } = isoSteps();
    $('right-value').value = right;
    $('upright-value').value = upRight;
    $('upleft-value').value = upRight - right;
    $('right-interval').textContent = describeSteps(right);
    $('upright-interval').textContent = describeSteps(upRight);
    $('upleft-interval').textContent = describeSteps(upRight - right);
  } else {
    const l = findLayout(settings.layout);
    $('preset-name').textContent = l.name;
    $('preset-about').textContent = l.right
      ? `${l.about}. In this tuning: right ${layoutSteps(l, tuning).right} steps, up-right ${layoutSteps(l, tuning).upRight}.`
      : l.about + '.';
  }
}

for (const b of panel.querySelectorAll('[data-step]')) {
  b.addEventListener('click', () => {
    const steps = { ...isoSteps() };
    const key = b.dataset.step;
    steps[key] = Math.max(-N, Math.min(N, steps[key] + Number(b.dataset.delta)));
    if (steps.right === 0 && steps.upRight === 0) return; // a layout needs at least one direction
    settings.custom = steps;
    panic(); rebuild(); showPanel(); save();
  });
}
$('customize').addEventListener('click', () => {
  if (settings.layout !== 'octaves') settings.custom = layoutSteps(findLayout(settings.layout), tuning);
  else settings.custom = { right: 1, upRight: Math.round(N / 2) }; // octave rows feel, as an isomorphic grid
  settings.layout = 'custom';
  panic(); showLayout(); rebuild(); showPanel(); save();
});

function placePanel() {
  const r = moreBtn.getBoundingClientRect();
  panel.style.top = `${r.bottom + 10}px`;
  panel.style.right = `${Math.max(12, window.innerWidth - r.right - 6)}px`;
}
function openPanel(open) {
  panel.hidden = !open;
  moreBtn.setAttribute('aria-expanded', String(open));
  if (open) { placePanel(); showPanel(); }
}
moreBtn.addEventListener('click', () => openPanel(panel.hidden));
document.addEventListener('pointerdown', e => {
  if (!panel.hidden && !panel.contains(e.target) && !moreBtn.contains(e.target) && e.target !== layoutSel) openPanel(false);
});
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !panel.hidden) { openPanel(false); moreBtn.focus(); e.stopImmediatePropagation(); }
}, true);
window.addEventListener('resize', () => { if (!panel.hidden) placePanel(); });
rootSel.addEventListener('change', () => {
  panic();
  settings.root = Number(rootSel.value);
  rebuild(); save(); rootSel.blur();
});

const inKeyBtn = $('inkey');
function showInKey() {
  const chromatic = !findScale(settings.scale).intervals;
  inKeyBtn.setAttribute('aria-checked', String(settings.inKey && !chromatic));
  inKeyBtn.setAttribute('aria-disabled', String(chromatic));
  inKeyBtn.title = chromatic ? 'Pick a scale first: then only its notes can be shown'
    : 'Show only the notes of the scale (bigger circles, keys follow the scale)';
}
inKeyBtn.addEventListener('click', () => {
  if (inKeyBtn.getAttribute('aria-disabled') === 'true') return;
  settings.inKey = !settings.inKey;
  panic(); rebuild(); showInKey(); save();
});
showInKey();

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
  const playHow = touchOnly ? (settings.mode === 'glide' ? 'Touch and slide: the note glides' : 'Touch and slide to play')
    : { press: 'Hold and drag to play', glide: 'Hold and drag: the note glides between circles', harp: 'Move over the circles to play' }[settings.mode];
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

fillRoots();
fillScales();
showTuning();
showLayout();
showInKey();
rebuild();
updateInsets();
