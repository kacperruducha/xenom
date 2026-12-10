# Xenom

Browser instrument: rows of colored circles, one circle per pitch, one row per octave.
Design decisions, quality bar and roadmap: `SPEC.md` (read it first).

## Conventions
- Everything in English: UI, code, comments, docs, commit messages (public GitHub repo). Talk to the user in Polish.
- Plain HTML + JS ES modules, no build step. Dependencies go into the repo (`vendor/`), never from a CDN.
- Audio starts only after a user gesture (`AudioContext.resume()`); all parameter changes use `setTargetAtTime`.
- Pitch is always a **step** in a tuning (`src/core/tuning.js`), never a MIDI number or a hard-coded 12. Keep it that way so microtonal tunings keep working.
- Commit / push only when the user asks.

## Structure
- `index.html`, `styles.css`, `src/main.js` (wiring + settings).
- `src/core/`: `tuning.js` (EDO pitch model, names, frequencies), `scales.js` (spelled-interval scales), `layout.js` (rows / honeycomb grid, hit testing).
- `src/audio/`: `engine.js` (context, master bus, reverb, limiter, voice management), `instruments.js` (sound recipes).
- `src/ui/`: `grid-view.js` (canvas drawing, magnification), `controls.js` (top bar).
- `src/input/`: `pointer.js` (mouse / touch, Press and Harp modes), `keyboard.js` (computer keyboard).

## Run
`python3 -m http.server 8003` in this folder, then http://localhost:8003/.
Testing hook: `?edo=31` switches the octave division.
