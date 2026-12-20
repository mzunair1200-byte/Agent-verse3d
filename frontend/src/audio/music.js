// The music: a calm, late-night "lo-fi" loop made entirely from synthesizer code (no audio files).
//
// Simple version, like a tiny band with five players:
//   pad    soft, wide chords (two slightly out-of-tune saw waves per note, through a slow filter)
//   bass   a round sine bass that follows the chord roots
//   drums  a lazy swung beat: kick, snare, hi-hat (all synthesized)
//   lead   little plucked notes (a pentatonic tune) that bounce off an echo
//   reverb everything shares one room (see engine.js)
// The chords are Am9 - Fmaj7 - Cmaj7 - G6, two bars each time round, at 88 beats per minute.
// The band reacts to the game: while the agents are working ("energy" 1) the drums get louder and the
// pad opens up; when it is quiet the beat sits back. At night the whole thing gets darker and softer.
//
// How scheduling works: JavaScript timers are sloppy, but the audio clock is exact. So instead of
// playing notes "now", schedule(until) books every note up to `until` on the audio clock, and the game
// calls it every 200 ms to keep the next half second booked.
import { envelope, noiseBurst } from './engine.js';

export const BPM = 88;
export const STEP = 60 / BPM / 4; // one 16th note, in seconds
const SWING = STEP * 0.32; // off-beat 8ths arrive a little late: that "lazy" feel

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12); // piano key number -> pitch

// Per chord: the bass note, the pad voicing, and the notes the lead may play.
const CHORDS = [
  { bass: 45, pad: [60, 64, 67, 71], lead: [69, 72, 76, 79, 83] }, // Am9
  { bass: 41, pad: [60, 64, 65, 69], lead: [65, 69, 72, 76, 77] }, // Fmaj7
  { bass: 48, pad: [64, 67, 71, 72], lead: [67, 72, 76, 79, 83] }, // Cmaj7
  { bass: 43, pad: [59, 62, 64, 67], lead: [67, 71, 74, 76, 79] }, // G6
];
// Which lead note to pluck on each of the 16 steps of a bar (-1 = rest). Two tunes, one per round.
const TUNES = [
  [0, -1, 2, -1, -1, 3, -1, 1, -1, 2, -1, -1, 4, -1, 3, -1],
  [-1, 1, -1, 3, 2, -1, -1, -1, 0, -1, -1, 2, -1, 4, -1, -1],
];
// Bass rhythm: [step, length in steps, interval above the root in semitones].
const BASS = [[0, 4.5, 0], [6, 2, 0], [10, 4, 0], [14, 1.6, 7]];

export function createMusic(eng) {
  const { ctx } = eng;
  // Separate faders so the game can turn the drums up and down.
  const bus = (vol, send = 0) => {
    const g = ctx.createGain();
    g.gain.value = vol;
    g.connect(eng.music);
    if (send) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(eng.reverbIn);
    }
    return g;
  };
  const padBus = bus(1, 0.6);
  const bassBus = bus(1);
  const drumBus = bus(0.35, 0.08);
  const leadBus = bus(1, 0.35);

  // The lead's echo: a dotted-eighth delay with a dark feedback loop, so each repeat is softer and duller.
  const delay = ctx.createDelay(1);
  delay.delayTime.value = STEP * 3;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.38;
  const dull = ctx.createBiquadFilter();
  dull.type = 'lowpass';
  dull.frequency.value = 2400;
  const echoOut = ctx.createGain();
  echoOut.gain.value = 0.5;
  leadBus.connect(delay);
  delay.connect(dull);
  dull.connect(feedback);
  feedback.connect(delay);
  dull.connect(echoOut);
  echoOut.connect(eng.music);
  echoOut.connect(eng.reverbIn);

  let step = 0; // 16th notes played so far
  let nextAt = 0; // audio-clock time of the next step
  let energy = 0.3;
  let night = false;

  // ---- the players ------------------------------------------------------------------
  function pad(chord, at, dur) {
    // One filter for the whole chord; it opens slowly during the bar, like a hand on a knob.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.6;
    const open = (night ? 700 : 1100) * (0.8 + energy * 0.5);
    filter.frequency.setValueAtTime(open * 0.45, at);
    filter.frequency.linearRampToValueAtTime(open, at + dur * 0.6);
    filter.frequency.linearRampToValueAtTime(open * 0.6, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(1, at + 0.5);
    env.gain.setValueAtTime(1, at + dur - 0.4);
    env.gain.linearRampToValueAtTime(0.0001, at + dur + 0.6);
    filter.connect(env);
    env.connect(padBus);
    for (const m of chord.pad) {
      for (const cents of [-9, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz(m);
        o.detune.value = cents;
        const v = ctx.createGain();
        v.gain.value = 0.026;
        o.connect(v);
        v.connect(filter);
        o.start(at);
        o.stop(at + dur + 0.7);
      }
    }
  }

  function bass(chord, at, len, add) {
    const f = hz(chord.bass + add);
    const dur = len * STEP;
    for (const [type, mul, vol] of [['sine', 1, 0.34], ['triangle', 2, 0.07]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mul;
      o.connect(envelope(ctx, at, dur, vol, bassBus, 0.02));
      o.start(at);
      o.stop(at + dur);
    }
  }

  function kick(at, vol) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(135, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.17);
    o.connect(envelope(ctx, at, 0.3, vol, drumBus, 0.004));
    o.start(at);
    o.stop(at + 0.32);
  }
  function snare(at) {
    noiseBurst(eng, { at, dur: 0.2, vol: 0.34, type: 'bandpass', from: 1900, q: 0.7, dest: drumBus, send: 0.5 });
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(200, at);
    o.frequency.exponentialRampToValueAtTime(130, at + 0.1);
    o.connect(envelope(ctx, at, 0.11, 0.2, drumBus, 0.003));
    o.start(at);
    o.stop(at + 0.12);
  }
  const hat = (at, vol, dur = 0.05) => noiseBurst(eng, { at, dur, vol, type: 'highpass', from: 6500, dest: drumBus });

  function pluck(m, at, vol) {
    for (const [type, mul, v] of [['triangle', 1, 1], ['sine', 2, 0.35]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = hz(m) * mul;
      o.connect(envelope(ctx, at, 0.5, vol * v, leadBus, 0.005));
      o.start(at);
      o.stop(at + 0.52);
    }
  }

  // ---- one 16th note --------------------------------------------------------------------
  function playStep(s, at) {
    const i = s % 16; // step inside the bar
    const bar = Math.floor(s / 16);
    const chord = CHORDS[bar % 4];
    const tune = TUNES[Math.floor(bar / 4) % 2];
    const late = i % 4 === 2 ? SWING : 0; // swing the off-beat 8ths

    if (i === 0) pad(chord, at, STEP * 16);
    for (const [st, len, add] of BASS) if (i === st) bass(chord, at + (st % 4 === 2 ? SWING : 0), len, add);

    if (i === 0 || i === 10) kick(at + late, 0.62);
    if (i === 7) kick(at, 0.28); // a soft ghost kick
    if (i === 4 || i === 12) snare(at);
    if (i % 2 === 0) hat(at + late, (i % 4 === 0 ? 0.2 : 0.14) * (night ? 0.7 : 1), i === 14 ? 0.16 : 0.05);

    if (tune[i] >= 0) pluck(chord.lead[tune[i]], at + late, night ? 0.13 : 0.17);
  }

  return {
    /** Book every note that starts before `until` (audio-clock seconds). */
    schedule(until) {
      if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.1; // first call, or we fell behind
      while (nextAt < until) {
        playStep(step, nextAt);
        nextAt += STEP;
        step += 1;
      }
    },
    /** 0 = just a soft beat, 1 = the agents are working: full drums. Eases over about a second. */
    setEnergy(e) {
      energy = e;
      drumBus.gain.setTargetAtTime(0.25 + 0.75 * e, ctx.currentTime, 0.6);
    },
    /** Night: darker pad, softer lead, quieter hats. */
    setNight(on) {
      night = on;
    },
  };
}
