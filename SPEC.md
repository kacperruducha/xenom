# Xenom: specification

Xenom is a browser instrument: rows of colored circles on a dark (or light) background, one circle per pitch.
This file records what was agreed with the user and the plan for later stages.

## Agreed decisions (10.12.2026)

- **Layout:** one row = one octave. Rows go from octave 1 (bottom) to octave 7 (C1 … B7 when the root is C).
  Each row starts at the selected root note. (v1 had a single white C8 on top; removed in v3 at the user's request.)
  Rows are offset by half a circle (honeycomb packing). The layout is defined by two numbers
  (step to the right, step to the row above); v4 adds isomorphic layouts (see Stages).
- **Colors:** one color per octave, rainbow from violet (octave 1) to red (octave 7).
  Note names have one fixed color: black on bright circles in dark mode, white on deeper circles in light mode
  (palettes in `THEMES`, `src/ui/grid-view.js`). Appearance: Auto (follows the system), Light, Dark, in the "…" panel.
  Logo: a single grey lowercase word, "xenom".
- **Hover magnification:** the circle under the mouse grows and its neighbours react smoothly
  (Apple Watch honeycomb style). Hit testing always uses the unmagnified grid.
- **Playing with the mouse:** default mode **Press**: hold the mouse button to play; dragging while pressed
  plays every circle you cross (glissando). Mode **Harp** (in settings): moving over a circle plays it,
  no click needed.
- **Computer keyboard:** three physical key rows play three circle rows (A-row, Q-row, digit row);
  arrow up / down shift them by an octave.
- **Scales:** a list of ~30 scales plus a root note. Default: chromatic (all notes).
  Notes outside the scale turn grey and do not play.
- **Note names:** on / off toggle.
- **Language:** everything in English (UI, code, comments, docs, commits). Conversation with the user is in Polish.
- **Hosting:** public GitHub repo, published with GitHub Pages from `main` (static site; moved from Vercel on 12.12.2026).
  No database: settings live in `localStorage`.

## Quality bar

The user's top priority: sound quality, visual design and usability at the level of an Apple product.
In practice:

- **Sound:** no clicks (every gain change is ramped), band-limited oscillators, gentle filtering of harsh
  highs, stereo width, a real convolution reverb, a limiter on the master bus, voices that release
  naturally instead of being cut. Every sound is tuned by ear across the whole range (low notes not muddy,
  high notes not piercing): loudness compensation per register.
- **Visuals:** dark, calm background; the circles are the hero. Soft glow, smooth 60 fps motion with
  easing (no jumps), crisp text on retina screens, a restrained control bar with clear typography.
- **Usability:** sound starts on `pointerdown` (no delay), every control reachable by keyboard,
  settings remembered, nothing plays by accident, the screen explains itself (short hints, no manual needed).

## Built for microtones from the start

Pitch is never stored as a MIDI number or a frequency. Every note is an integer **step** in a
**tuning** (`src/core/tuning.js`):

- A tuning is an equal division of the octave (EDO), `divisions = N` (12 = normal tuning).
- `step = octave * N + degree`, where degree 0 is C. Frequency: `440 · 2^((step − A4) / N)`.
- Note names are derived from the chain of fifths and work for any EDO:
  natural notes (C D E F G A B) sit on stacked fifths, a sharp is 7 fifths minus 4 octaves,
  and leftover steps are written with **ups and downs** (`^` one step up, `v` one step down).
  Example: in 24-EDO step 1 is `^C` (quarter-tone sharp); in 31-EDO step 3 is `D♭` and step 2 is `C♯`.
- Scales are written as spelled intervals (`1 2 ♭3 4 5 ♭6 ♭7`), not as semitone numbers,
  so the same definition maps correctly onto meantone EDOs such as 19 and 31.
- Sounds take a frequency, so any tuning plays in tune (synths directly, samples via playback rate).

Link parameter: `?edo=31` opens that tuning without changing the saved settings (good for sharing a link).

## Stages

1. **v1 (this version):** circle grid, rainbow, magnification, Press / Harp, computer keyboard,
   8 synthesized sounds, scales + root, greyed notes, names toggle, volume and reverb, saved settings.
2. **v2 (11.12.2026):**
   - MIDI input (Chrome, Edge, Opera, Firefox; Safari has no Web MIDI). Access is asked only after a click on
     "Connect" and restored silently next time. Velocity, sustain pedal (CC 64), pitch wheel (±2 semitones),
     all-notes-off. MIDI notes are spelled (C, C♯ …) and mapped onto the current tuning; notes outside the scale
     stay silent, like everywhere else.
   - **Glide** play mode: holding and dragging keeps one voice and slides its pitch to each circle crossed
     (portamento ~45 ms), skipping notes outside the scale.
     Fix (13.12.2026): only sustained sounds (`sustained: true`: pads, organ, synth, ring, flute, cello) keep one voice.
     Decaying sounds (piano, plucks, bells, harp, xylophone) faded out on that one voice, so later circles were silent;
     now each circle strikes a new note that slides in from the previous pitch.
   - **In key** switch: rows hold only the notes of the scale (bigger circles); computer keys continue into
     the next octave.
   - Sampled instruments retuned by playback rate (nearest recording per note, onset trimmed, velocity
     darkens the tone): Grand Piano, Cello, Concert Harp, Flute, Xylophone. Recordings live in `samples/`
     and load only when the sound is selected.
3. **v3 (12.12.2026):**
   - **Tuning** menu: 12 (standard), 19, 22, 24 (quarter tones), 31, 53 per octave. Changing it keeps the root
     when a note of the same name exists (D stays D) and keeps the scale when it is offered.
   - Note names use ups and downs (^ / v = one step) and avoid hard-to-read spellings (vE instead of F♭);
     a name may borrow the next octave's letter (vC5 sits just below C5). Long names shrink to fit; on very
     small circles they show when magnified.
   - All 29 spelled scales work in every tuning (via the chain of fifths). Tunings with a neutral step
     (24, 31, 53, 22) add **Maqam** scales: Rast, Bayati, Saba, Sikah, Huzam. In 53 they land on the values of
     Turkish makam theory.
   - Computer keys walk through the playable notes in pitch order (A-row = first 12 from the start of the key row,
     Q-row = next 12, digit row = next 12). A key row that starts mid-row shows a small badge on its first circle.
   - MIDI in other tunings: middle C (60) plays C4 and each key is the next playable step, so a normal keyboard
     reaches every microtone (or only the scale's notes). 12 per octave keeps the normal piano mapping.
4. **v4: layouts** (12.12.2026)
   - **Layout** menu: Octave rows (default), Wicki-Hayden, Harmonic table, Jankó, Fifths & thirds, Custom.
     Presets are written as spelled intervals (e.g. right = `2`, up-right = `5`), so they adapt to every tuning.
   - Isomorphic layouts use a fixed 16 × 11 honeycomb; the middle circle is the root in octave 4, notes outside
     octaves 1–7 are left out. Notes repeat, and every circle with the played pitch lights up.
   - **Custom**: steppers in the "…" settings panel set the steps right and up-right (up-left = the difference),
     each shown as an interval name and cents. Changing the tuning scales the custom steps with the octave size.
   - The "…" panel also holds Note names and Reverb, so the bar fits one row at 1440 px.

Background research (layouts, photos, diagrams) is on the FigJam board, page "Xenom":
https://www.figma.com/board/1j76vabXjOyXtjQvuEYDU7/Untitled?node-id=154-140
