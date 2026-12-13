# Xenom

Browser instrument: rows of colored circles, one circle per pitch, one row per octave.
Design decisions, quality bar and roadmap: `SPEC.md` (read it first).

## Conventions
- Everything in English: UI, code, comments, docs, commit messages (public GitHub repo). Talk to the user in Polish.
- Plain HTML + JS ES modules, no build step. Dependencies go into the repo (`vendor/`), never from a CDN.
- Audio starts only after a user gesture (`AudioContext.resume()`); all parameter changes use `setTargetAtTime`.
- Pitch is always a **step** in a tuning (`src/core/tuning.js`), never a MIDI number or a hard-coded 12. Keep it that way so microtonal tunings keep working.
- Commit / push only when the user asks. A push to `main` publishes the site (GitHub Pages, https://kacperruducha.github.io/xenom/), usually within a minute.

## Structure
- `index.html`, `styles.css`, `src/main.js` (wiring + settings).
- `src/core/`: `tuning.js` (EDO pitch model, names, frequencies), `scales.js` (spelled-interval scales), `layout.js` (octave rows and isomorphic layouts on a honeycomb, `LAYOUTS` presets, hit testing).
- `src/audio/`: `engine.js` (context, master bus, reverb, limiter, voices, per-voice pitch offset for glide and pitch bend), `instruments.js` (synth recipes + `sampled()` player).
- `src/ui/`: `grid-view.js` (canvas drawing, magnification).
- `src/input/`: `pointer.js` (mouse / touch; Press, Glide and Harp modes), `keyboard.js` (computer keyboard), `midi.js` (Web MIDI).
- `samples/<instrument>/<note>.mp3`: recordings for the sampled sounds, credits in `samples/CREDITS.md`. Notes are named like `C4`, `Ds4`, `Fs3` (s = sharp).
- Every instrument voice takes a `pitch` input (cents) and must connect it to all its detune params (helper `bend()`), otherwise glide and pitch bend won't move it.

## Run
`python3 -m http.server 8003` in this folder, then http://localhost:8003/.
Link parameter: `?edo=31` opens that tuning without saving it. Tunings offered: `TUNINGS` in `src/core/tuning.js`.
