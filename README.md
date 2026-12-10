# Xenom

A browser instrument made of colored circles. Each circle is one pitch; each row is one octave,
painted in its own color of the rainbow. Hover to magnify, press (or switch to Harp mode and just
glide) to play.

Live: https://xenom-nine.vercel.app

- Pure HTML + JavaScript (ES modules), Web Audio API, no build step.
- Seven synthesized sounds, ~30 scales with any root note, notes outside the scale grey out.
- Play with the mouse, touch, or the computer keyboard.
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

See [SPEC.md](SPEC.md) for the design decisions and the roadmap.
