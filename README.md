# Xenom

A browser instrument made of colored circles. Each circle is one pitch; each row is one octave,
painted in its own color of the rainbow. Hover to magnify; press to play, switch to Glide to slide
between notes, or to Harp to play just by moving over the circles.

Live: https://xenom-nine.vercel.app

- Pure HTML + JavaScript (ES modules), Web Audio API, no build step.
- Eight synthesized sounds and five sampled instruments (piano, cello, harp, flute, xylophone).
- ~30 scales with any root note: notes outside the scale grey out, or hide them with **In key**.
- Play with the mouse, touch, the computer keyboard or a MIDI keyboard (velocity, sustain pedal,
  pitch wheel; Chrome, Edge, Opera, Firefox).
- Built on an equal-division-of-the-octave pitch model, ready for microtonal tunings (19, 24, 31, 53 …).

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

With **In key** on, a row holds only the notes of the scale and the keys continue into the next
octave, so every key plays a note of the scale.

Sampled sounds use CC BY 3.0 recordings; see [samples/CREDITS.md](samples/CREDITS.md).

See [SPEC.md](SPEC.md) for the design decisions and the roadmap.
