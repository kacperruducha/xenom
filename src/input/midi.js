// MIDI keyboards and controllers (Web MIDI: Chrome, Edge, Opera, Firefox; not Safari).
// Access is asked for only after the user clicks "Connect", or automatically when it was granted before.

/**
 * @param {object} h
 * @param {(channel, note, velocity) => void} h.noteOn      velocity 0–1
 * @param {(channel, note) => void} h.noteOff
 * @param {(down: boolean) => void} h.sustain                pedal, CC 64
 * @param {(amount: number) => void} h.bend                  pitch wheel, −1 … 1
 * @param {() => void} h.allOff                              CC 120 / 123
 * @param {(state) => void} h.status                         { state: 'unsupported'|'off'|'denied'|'none'|'on', names }
 */
export function createMidi(h) {
  const supported = typeof navigator.requestMIDIAccess === 'function';
  let access = null;

  function onMessage(e) {
    const [st, d1 = 0, d2 = 0] = e.data;
    const type = st & 0xf0, ch = st & 0x0f;
    if (type === 0x90 && d2 > 0) h.noteOn(ch, d1, d2 / 127);
    else if (type === 0x80 || type === 0x90) h.noteOff(ch, d1);
    else if (type === 0xb0) {
      if (d1 === 64) h.sustain(d2 >= 64);
      else if (d1 === 120 || d1 === 123) h.allOff();
    } else if (type === 0xe0) h.bend((((d2 << 7) | d1) - 8192) / 8192);
  }

  function bind() {
    const inputs = [...access.inputs.values()];
    for (const input of inputs) input.onmidimessage = onMessage;
    h.status({ state: inputs.length ? 'on' : 'none', names: inputs.map(i => i.name) });
  }

  async function connect() {
    if (!supported) { h.status({ state: 'unsupported' }); return false; }
    if (access) { bind(); return true; }
    try {
      access = await navigator.requestMIDIAccess({ sysex: false });
    } catch {
      h.status({ state: 'denied' });
      return false;
    }
    access.onstatechange = () => { h.allOff(); bind(); };
    bind();
    return true;
  }

  /** Connect without a prompt if the browser already remembers the permission. */
  async function restore() {
    if (!supported) { h.status({ state: 'unsupported' }); return; }
    try {
      const p = await navigator.permissions?.query({ name: 'midi' });
      if (p?.state === 'granted') { await connect(); return; }
    } catch { /* permissions API without "midi": fall through */ }
    h.status({ state: 'off' });
  }

  return { supported, connect, restore };
}
