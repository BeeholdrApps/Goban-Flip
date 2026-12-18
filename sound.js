// Sound effects, made with the browser's own audio. There are no sound files, so the game runs
// offline from index.html.
//
// A stone on a goban is not a note. Measured from a recording of real stones being placed, it is a
// burst of noise spread over roughly 300 Hz to 4 kHz (strongest between 800 and 2000 Hz) with almost
// nothing above that, which loses about 15 dB in the first 20 ms and then trails off softly over a
// quarter of a second. Playing a few pure tones instead sounds like ceramic, so this is noise run
// through a few filters, each of which fades away at its own speed.
const Sound = (() => {
  let ac, noise;
  // How loud: 0 is off, 1 is full. Set from the settings. `hushed` is for the title screen's
  // demo: it has sound too, but only once the browser has let sound start (after a first click or
  // key press), so nothing is saved up to burst out all at once
  let level = 1, hushed = false;
  const audible = () => level > 0 && (!hushed || (!!ac && ac.state === 'running'));

  // Each band of the noise: its pitch in Hz, how narrow it is, how strong, and how much faster
  // than the basic fade it dies away (1 is the same). Fitted to the recording
  const BANDS = [
    [140, 1.0, 0.16, 0.41],
    [420, 1.0, 0.09, 1.27],
    [850, 1.26, 0.51, 0.95],
    [1780, 1.02, 0.79, 1.44],
    [2700, 1.38, 0.50, 1.38],
  ];
  // The basic fade: at this many seconds the sound is this many dB down
  const FADE = [[0.02, -14], [0.10, -27.7], [0.25, -44.8]];
  const FEEL = { volume: 0.8, brightness: 2540 }; // brightness: the highest sound let through, in Hz

  function context() {
    try {
      ac ||= new AudioContext();
      if (ac.state === 'suspended') ac.resume();
      return ac;
    } catch { return null; }
  }

  const rand = (a, b) => a + Math.random() * (b - a);

  // One stone meeting the board. `size` is 1 for a stone set down, less for one landing after a
  // flip. `pitch` shifts the whole sound, and each stone is a little different from the last
  function clack(size = 1, pitch = 1, at = 0) {
    const c = context(); if (!c) return;
    if (!noise) {
      noise = c.createBuffer(1, Math.floor(c.sampleRate * 1), c.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime + at, p = pitch * rand(0.95, 1.05);
    const end = FADE[FADE.length - 1][0];
    // Two filters in a row cut off what's above, so it isn't hissy
    const cut1 = c.createBiquadFilter(), cut2 = c.createBiquadFilter();
    cut1.type = cut2.type = 'lowpass';
    cut1.frequency.value = cut2.frequency.value = FEEL.brightness * p;
    cut1.connect(cut2).connect(c.destination);
    const start = rand(0, 0.4); // a different part of the noise each time
    for (const [f, q, band, quicker] of BANDS) {
      const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
      source.buffer = noise;
      filter.type = 'bandpass'; filter.frequency.value = f * p * rand(0.97, 1.03); filter.Q.value = q;
      const loud = band * size * FEEL.volume * level;
      gain.gain.setValueAtTime(loud, t);
      for (const [time, db] of FADE) gain.gain.exponentialRampToValueAtTime(loud * Math.pow(10, db * quicker / 20), t + time);
      source.connect(filter).connect(gain).connect(cut1);
      source.start(t, start); source.stop(t + end);
    }
  }

  // ---- Music ----
  // Slow and quiet, in the spirit of a koto: plucked notes of the five-note "yo" scale (D E G A B)
  // wander up and down, now and then two together, with long rests, over a soft held fifth that
  // changes every four bars. Now and then a shakuhachi-like flute holds a note, and a far-off temple bell rings now and then. It's made as it goes, so it never loops the same way twice, and it
  // sits under the stones: the whole thing sits well below their loudness
  let musicLevel = 0, mix = null, timer = 0, nextBeat = 0, beat = 0, spot = 6;
  const BEAT = 0.46;                         // seconds, an eighth-note: about 130 to the minute
  const YO = [0, 2, 3, 7, 8];                // hirajoshi, the koto's scale: D E F A B-flat
  const pitch = degree => 146.83 * Math.pow(2, (YO[((degree % 5) + 5) % 5] + 12 * Math.floor(degree / 5)) / 12);
  const DRONES = [[0, 3], [0, 3], [4, 2], [0, 3]]; // two scale degrees, in turn: D and A, then B-flat and F
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function musicGraph(c) {
    if (mix) return mix;
    const master = c.createGain(); master.gain.value = 0;
    const dry = c.createGain(), wet = c.createGain(), room = c.createConvolver();
    dry.gain.value = 0.8; wet.gain.value = 0.5;
    // A room made of fading noise, for the notes to ring in
    const length = Math.floor(c.sampleRate * 3.2), ir = c.createBuffer(2, length, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.6);
    }
    room.buffer = ir;
    dry.connect(master); wet.connect(room).connect(master); master.connect(c.destination);
    return (mix = { master, dry, wet });
  }

  // One shamisen note. The pick (bachi) strikes string and skin together: a dull thump from the
  // skin, a hard click, then a bright, slightly buzzing string (sawari) that dies away quickly.
  // `bend` slides up into the note from a little below, as a player slides a finger on the neck
  function pluck(c, freq, t, vel, bend = false) {
    const out = c.createGain(), pan = c.createStereoPanner(), tone = c.createBiquadFilter();
    pan.pan.value = rand(-0.25, 0.25);
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(5200, t); tone.frequency.exponentialRampToValueAtTime(1100, t + 0.5);
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(vel * 0.26, t + 0.003);
    out.gain.exponentialRampToValueAtTime(vel * 0.06, t + 0.22);
    out.gain.exponentialRampToValueAtTime(0.0006, t + 1.5);
    out.connect(tone).connect(pan);
    pan.connect(mix.dry); pan.connect(mix.wet);
    // Two slightly different saw waves: the string, and the buzz of it against the bridge
    [[1, 1, 0], [1, 0.55, 9], [2, 0.18, 0]].forEach(([mult, amount, cents]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = freq * mult; o.detune.value = cents; g.gain.value = amount;
      if (bend) { o.detune.setValueAtTime(cents - 100, t); o.detune.linearRampToValueAtTime(cents, t + 0.09); }
      o.connect(g).connect(out); o.start(t); o.stop(t + 1.6);
    });
    // The skin: a short low thump
    const skin = c.createOscillator(), skinGain = c.createGain();
    skin.type = 'sine'; skin.frequency.setValueAtTime(190, t); skin.frequency.exponentialRampToValueAtTime(95, t + 0.08);
    skinGain.gain.setValueAtTime(vel * 0.22, t); skinGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.11);
    skin.connect(skinGain).connect(pan); skin.start(t); skin.stop(t + 0.12);
    if (!noise) {
      noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    // The click of the pick
    const tick = c.createBufferSource(), tickFilter = c.createBiquadFilter(), tickGain = c.createGain();
    tick.buffer = noise; tickFilter.type = 'bandpass'; tickFilter.frequency.value = 2800; tickFilter.Q.value = 0.9;
    tickGain.gain.setValueAtTime(vel * 0.3, t); tickGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
    tick.connect(tickFilter).connect(tickGain).connect(pan);
    tick.start(t, rand(0, 0.5)); tick.stop(t + 0.05);
  }
  // A held fifth that swells in slowly and fades into the next
  function drone(c, degrees, t, length) {
    for (const degree of degrees) {
      const g = c.createGain(), tone = c.createBiquadFilter();
      tone.type = 'lowpass'; tone.frequency.value = 520;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 3);
      g.gain.setValueAtTime(0.05, t + length - 3.5);
      g.gain.linearRampToValueAtTime(0, t + length + 1.5);
      g.connect(tone); tone.connect(mix.dry); tone.connect(mix.wet);
      for (const cents of [-4, 4]) {
        const o = c.createOscillator();
        o.type = 'sine'; o.frequency.value = pitch(degree); o.detune.value = cents;
        o.connect(g); o.start(t); o.stop(t + length + 1.6);
      }
    }
  }

  // A bamboo flute, like the shakuhachi: a long soft note that scoops up into its pitch, with a
  // slow vibrato that comes in late, and a breath of air in it
  function flute(c, freq, t, length) {
    const env = c.createGain(), pan = c.createStereoPanner();
    pan.pan.value = rand(-0.2, 0.2);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.085, t + 0.35);
    env.gain.setValueAtTime(0.085, t + length - 0.8);
    env.gain.linearRampToValueAtTime(0, t + length + 0.5);
    env.connect(pan); pan.connect(mix.dry); pan.connect(mix.wet);
    const vibrato = c.createOscillator(), depth = c.createGain();
    vibrato.frequency.value = 4.8;
    depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(14, t + length * 0.7); // in cents
    vibrato.connect(depth);
    [['sine', 1, 1], ['triangle', 2, 0.12]].forEach(([type, mult, amount]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.value = freq * mult; g.gain.value = amount;
      o.detune.setValueAtTime(-60, t); o.detune.linearRampToValueAtTime(0, t + 0.3); // the scoop up
      depth.connect(o.detune);
      o.connect(g).connect(env); o.start(t); o.stop(t + length + 0.6);
    });
    vibrato.start(t); vibrato.stop(t + length + 0.6);
    if (!noise) {
      noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const air = c.createBufferSource(), band = c.createBiquadFilter(), airGain = c.createGain();
    air.buffer = noise; air.loop = true; band.type = 'bandpass'; band.frequency.value = freq * 2.2; band.Q.value = 2.5;
    airGain.gain.value = 0.7;
    air.connect(band).connect(airGain).connect(env);
    air.start(t); air.stop(t + length + 0.6);
  }

  // A far-off temple bell: tones that aren't whole multiples of each other, ringing for a long time
  function bell(c, freq, t) {
    const out = c.createGain();
    out.gain.value = 0.05;
    out.connect(mix.dry); out.connect(mix.wet);
    [[1, 1, 7], [2.76, 0.45, 5], [5.4, 0.2, 3.2], [8.93, 0.1, 2]].forEach(([mult, amount, ring]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = freq * mult;
      g.gain.setValueAtTime(amount, t); g.gain.exponentialRampToValueAtTime(0.0005, t + ring);
      o.connect(g).connect(out); o.start(t); o.stop(t + ring + 0.1);
    });
  }

  // Eight eighth-notes to a bar, with the strong and weak places of the tsugaru style: how likely a
  // note is on each
  const GROOVE = [0.95, 0.3, 0.6, 0.85, 0.9, 0.3, 0.7, 0.45];
  function playBeat(c, t) {
    const place = beat % 8, bar = Math.floor(beat / 8);
    if (beat % 32 === 0) drone(c, DRONES[(beat / 32) % DRONES.length], t, BEAT * 32);
    // The flute enters every other four bars, on a note held for a few seconds
    if (beat % 64 === 36) flute(c, pitch(pick([5, 7, 8, 10])), t, BEAT * pick([8, 10, 12]));
    // A bell, now and then
    if (beat % 96 === 80) bell(c, pitch(5), t);
    // Every fourth bar the second half goes quiet, and the next begins again
    const resting = bar % 4 === 3 && place > 3;
    if (!resting && Math.random() < GROOVE[place]) {
      spot = Math.max(1, Math.min(11, spot + pick([-3, -2, -1, -1, 0, 1, 1, 2, 3])));
      pluck(c, pitch(spot), t + rand(0, 0.012), (place === 0 ? 0.95 : rand(0.5, 0.85)), Math.random() < 0.12);
      if (Math.random() < 0.3) { // a quick second note, as when the left hand hammers on
        spot = Math.max(1, Math.min(11, spot + pick([-1, 1, 1, 2])));
        pluck(c, pitch(spot), t + BEAT / 2, rand(0.35, 0.6));
      }
    }
    beat++;
  }
  function tickMusic() {
    if (!ac || document.hidden) return;
    while (nextBeat < ac.currentTime + 1.4) { playBeat(ac, nextBeat); nextBeat += BEAT; }
  }
  function setMusic() {
    const c = musicLevel > 0 ? context() : ac;
    if (!c) return;
    const m = musicGraph(c);
    m.master.gain.setTargetAtTime(0.26 * musicLevel, c.currentTime, 0.4);
    if (musicLevel > 0 && !timer) { nextBeat = c.currentTime + 0.4; timer = setInterval(tickMusic, 250); }
    if (musicLevel === 0 && timer) { clearInterval(timer); timer = 0; }
  }

  return {
    // How loud the music is, 0 (off) to 1. It starts at the first click or key press
    get debug() { return { ac, mix, playing: !!timer }; },
    set music(value) { musicLevel = value; if (ac || value === 0) setMusic(); },
    set volume(value) { level = value; },
    set hushed(value) { hushed = value; },
    // Call from a click or key press, so the browser lets the sound play
    unlock() { if (level > 0 || musicLevel > 0) context(); if (musicLevel > 0) setMusic(); },
    // A short sound to hear the new volume by
    sample() { if (audible()) clack(1, 1); },

    // A new stone is set down
    place() { if (audible()) clack(1, 1); },
    // A stone lands after turning over: lighter, and each ring of a ripple is a touch higher
    flip(n = 1) { if (audible()) clack(0.55, Math.pow(2, Math.min(n - 1, 12) / 40)); },
    // A stone is picked up again: a soft, lower tap
    undo() { if (audible()) clack(0.35, 0.8); },
    // The board is one color: three stones settle one after another
    win() { if (audible()) [0, 0.13, 0.28].forEach((at, i) => clack(0.6, 1 + i * 0.04, at)); },
    // The stones ran out with two colors left: one dull, low stone
    lose() { if (audible()) clack(0.8, 0.6); },
  };
})();
