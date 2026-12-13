# Xenom

A browser instrument made of colored circles. Each circle is one pitch; each row is one octave,
painted in its own color of the rainbow. Hover to magnify; press to play, switch to Glide to slide
between notes, or to Harp to play just by moving over the circles.

Live: https://kacperruducha.github.io/xenom/

- Pure HTML + JavaScript (ES modules), Web Audio API, no build step.
- Eight synthesized sounds and five sampled instruments (piano, cello, harp, flute, xylophone).
- ~30 scales with any root note: notes outside the scale grey out, or hide them with **In key**.
- Play with the mouse, touch, the computer keyboard or a MIDI keyboard (velocity, sustain pedal,
  pitch wheel; Chrome, Edge, Opera, Firefox).
- Microtonal tunings: 12, 19, 22, 24 (quarter tones), 31 and 53 notes per octave, with readable note names
  (ups and downs) and Arabic maqam scales (Rast, Bayati, Saba, Sikah, Huzam) where neutral steps exist.
- Layouts: octave rows, or isomorphic grids where every chord keeps its shape (Wicki-Hayden, harmonic table,
  Jankó, fifths & thirds) and a **Custom** layout of your own: pick how many steps right and up-right add.
- Light and dark appearance (or follow the system).

## Run locally

```bash
python3 -m http.server 8003
```

Then open http://localhost:8003/.

## Keys

| Keys | Plays |
|---|---|
| `A S D F G H J K L ; ' \` | the lower keyboard row of circles |
| `Q W E R T Y U I O P [ ]` | the row above |
| `1 2 3 4 5 6 7 8 9 0 - =` | the row above that |
| `↑` / `↓` | move the keyboard rows up / down by an octave |
| `esc` | silence every note |

The keys walk through the playable notes in pitch order: each key row plays the next 12 notes. With 12 notes
per octave that is one circle row per key row; in bigger tunings or with a scale they continue, and a small
badge marks where each key row starts. With **In key** on, a row holds only the notes of the scale.

A MIDI keyboard plays the normal 12 notes in standard tuning. In other tunings middle C still plays C4 and
every key moves one step of the tuning, so all the microtones are reachable.

Sampled sounds use CC BY 3.0 recordings; see [samples/CREDITS.md](samples/CREDITS.md).

See [SPEC.md](SPEC.md) for the design decisions and the roadmap.
