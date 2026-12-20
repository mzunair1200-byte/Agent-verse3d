// The audio engine: the pieces every sound plays through.
//
// Simple version: sounds go into one of two volume knobs (effects, music). Both feed a
// compressor (keeps loud moments from clipping) and then the speakers. Both also send a
// little of themselves into one shared "reverb room" (a convolver playing a generated room
// impulse), which is what makes the bells and pads sound spacious instead of dry.
// This file knows nothing about the game, so it can also run on an OfflineAudioContext
// (that is how the music was checked without speakers).

/** Build the shared pieces on `ctx`. */
export function createEngine(ctx) {
  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -14;
  out.ratio.value = 4;
  out.connect(ctx.destination);

  const sfx = ctx.createGain();
  sfx.gain.value = 0.7;
  sfx.connect(out);

  const music = ctx.createGain();
  music.gain.value = 0.55;
  music.connect(out);

  // The reverb room: two seconds and a bit of decaying noise, a different one for each ear.
  const reverb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 2.4);
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
  }
  reverb.buffer = impulse;
  const reverbIn = ctx.createGain(); // everything that wants reverb plays into this
  reverbIn.connect(reverb);
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  reverb.connect(wet);
  wet.connect(out);

  // One second of white noise, reused by every hiss, hat and whoosh.
  const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  return { ctx, out, sfx, music, reverbIn, hiss };
}

/** A volume envelope: quick fade in, smooth fade out. Without it every sound would click. */
export function envelope(ctx, at, dur, vol, dest, attack = 0.015) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + Math.min(attack, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(dest);
  return g;
}

/**
 * One note: an oscillator that fades out, sliding from pitch `from` to `to` (Hz) over `glide` seconds. Returns its volume node,
 * so a caller can also route it somewhere else (e.g. into the reverb).
 */
export function voice(ctx, { type = 'sine', from, to = from, at, dur, glide = dur, vol, dest, attack = 0.015 }) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + glide);
  const env = envelope(ctx, at, dur, vol, dest, attack);
  o.connect(env);
  o.start(at);
  o.stop(at + dur + 0.02);
  return env;
}

/** A burst of filtered noise starting at `at`. */
export function noiseBurst(eng, { at, dur, vol, type = 'lowpass', from, to = from, q = 0.7, dest = eng.sfx, send = 0 }) {
  const { ctx } = eng;
  const src = ctx.createBufferSource();
  src.buffer = eng.hiss;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, at + dur);
  const env = envelope(ctx, at, dur, vol, dest);
  src.connect(filter);
  filter.connect(env);
  if (send) {
    const s = ctx.createGain();
    s.gain.value = send;
    env.connect(s);
    s.connect(eng.reverbIn);
  }
  src.start(at, Math.random() * 0.1);
  src.stop(at + dur + 0.05);
}
