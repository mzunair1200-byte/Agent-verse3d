// The sound effects: short sounds for things that happen in the game.
//
// Simple version: every effect is built from a few ingredients:
//   bell()   a glassy "ding" (FM synthesis: one sine wobbled by another, which gives that metal ring)
//   blip()   a plain note that fades out (a pluck, a boop, a key click)
//   whoosh() filtered hiss that sweeps up or down (paper planes, fast travel, the opening)
// Each agent also has its own little jingle (its "voice") so you can hear who started work.
// Every effect takes an optional start time `t`, normally "now"; giving a time lets the sounds be
// laid out on a timeline, which is how the effects were checked without speakers.
import { envelope, noiseBurst } from './engine.js';

export function createSfx(eng) {
  const { ctx } = eng;
  const now = () => ctx.currentTime;

  // Everything an effect plays goes through here: straight to the effects fader, plus a bit into the reverb.
  const wet = ctx.createGain();
  wet.gain.value = 0.45;
  wet.connect(eng.reverbIn);

  function bell({ f, dur = 1, vol = 0.12, t = now(), ratio = 3.5, index = 2.4 }) {
    const car = ctx.createOscillator();
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.frequency.value = f * ratio;
    const depth = ctx.createGain(); // how hard the modulator wobbles the carrier: loud at first, then fading
    depth.gain.setValueAtTime(f * index, t);
    depth.gain.exponentialRampToValueAtTime(f * 0.05, t + dur * 0.5);
    mod.connect(depth);
    depth.connect(car.frequency);
    const env = envelope(ctx, t, dur, vol, eng.sfx, 0.004);
    env.connect(wet);
    car.connect(env);
    car.start(t);
    mod.start(t);
    car.stop(t + dur + 0.05);
    mod.stop(t + dur + 0.05);
  }

  function blip({ from, to = from, dur, vol, type = 'triangle', t = now(), send = false }) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const env = envelope(ctx, t, dur, vol, eng.sfx, 0.006);
    if (send) env.connect(wet);
    o.connect(env);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  const whoosh = ({ from, to, dur, vol, t = now(), q = 1.2 }) =>
    noiseBurst(eng, { at: t, dur, vol, type: 'bandpass', from, to, q, send: 0.3 });
  const thump = (t, vol = 0.3) => blip({ from: 120, to: 45, dur: 0.22, vol, type: 'sine', t });
  const notes = (list, gap, o = {}) => list.forEach((f, i) => bell({ f, t: (o.t ?? now()) + i * gap, vol: o.vol ?? 0.11, dur: o.dur ?? 1.1 }));

  // ---- player and world ----
  const fx = {
    step: ({ running, water, t = now() }) =>
      water
        ? noiseBurst(eng, { at: t, dur: 0.17, vol: running ? 0.22 : 0.15, type: 'bandpass', from: 1500 + Math.random() * 400, to: 500, send: 0.15 })
        : noiseBurst(eng, { at: t, dur: 0.07, vol: running ? 0.18 : 0.12, type: 'lowpass', from: 380 + Math.random() * 160 }),
    jump: (t = now()) => {
      blip({ from: 240, to: 620, dur: 0.17, vol: 0.14, type: 'sine', t });
      blip({ from: 480, to: 1240, dur: 0.12, vol: 0.04, type: 'sine', t });
    },
    land: ({ water, t = now() } = {}) =>
      water
        ? (noiseBurst(eng, { at: t, dur: 0.45, vol: 0.34, type: 'bandpass', from: 2200, to: 300, send: 0.25 }), blip({ from: 200, to: 70, dur: 0.25, vol: 0.2, type: 'sine', t }))
        : (noiseBurst(eng, { at: t, dur: 0.12, vol: 0.26, type: 'lowpass', from: 260 }), thump(t, 0.18)),
    greet: (t = now()) => {
      bell({ f: 784, t, vol: 0.1, dur: 0.8 });
      bell({ f: 1175, t: t + 0.09, vol: 0.09, dur: 0.9 });
    },
    bump: (t = now()) => {
      blip({ from: 320, to: 150, dur: 0.16, vol: 0.16, type: 'triangle', t });
      noiseBurst(eng, { at: t, dur: 0.05, vol: 0.12, type: 'bandpass', from: 900 });
    },
    travel: (t = now()) => {
      whoosh({ from: 400, to: 3000, dur: 0.4, vol: 0.2, t });
      bell({ f: 659, t: t + 0.05, vol: 0.08, dur: 0.7 });
      bell({ f: 988, t: t + 0.16, vol: 0.08, dur: 0.9 });
    },
    // The opening: a long riser while the island grows, then a note per building.
    reveal: (t = now()) => {
      whoosh({ from: 200, to: 2600, dur: 2.2, vol: 0.28, t, q: 0.8 });
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(70, t);
      o.frequency.exponentialRampToValueAtTime(420, t + 2.2);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(250, t);
      filt.frequency.exponentialRampToValueAtTime(2400, t + 2.2);
      o.connect(filt);
      filt.connect(envelope(ctx, t, 2.4, 0.07, eng.sfx, 1.4));
      o.start(t);
      o.stop(t + 2.45);
    },
    buildingUp: (i, t = now()) => bell({ f: [523, 659, 784, 1047][i] ?? 523, t, vol: 0.12, dur: 1.4 }),

    // ---- the agents' work ----
    runStart: (t = now()) => {
      whoosh({ from: 300, to: 2200, dur: 0.7, vol: 0.18, t });
      notes([440, 523, 659, 784], 0.07, { t: t + 0.15, vol: 0.1 });
      thump(t + 0.15, 0.22);
    },
    // Each agent's voice when it starts working.
    agentStart: (id, t = now()) => {
      if (id === 'planner') notes([523, 659, 784], 0.11, { t, vol: 0.1, dur: 0.9 }); // C-E-G: a plan clicks into place
      else if (id === 'researcher') [880, 1175, 1568].forEach((f, i) => blip({ from: f, dur: 0.1, vol: 0.09, type: 'sine', t: t + i * 0.08, send: true })); // scanning pings
      else if (id === 'analyst') [330, 330, 392, 523].forEach((f, i) => blip({ from: f, dur: 0.07, vol: 0.08, type: 'square', t: t + i * 0.07 })); // computer ticks
      else if (id === 'writer') [784, 740, 659, 587].forEach((f, i) => blip({ from: f, dur: 0.16, vol: 0.1, type: 'triangle', t: t + i * 0.09, send: true })); // a pen scribbling downhill
    },
    tool: (name, t = now()) => {
      if (name === 'calculator') [1900, 1500, 2300].forEach((f, i) => noiseBurst(eng, { at: t + i * 0.07, dur: 0.03, vol: 0.12, type: 'bandpass', from: f, q: 4 }));
      else if (name === 'web_search') {
        blip({ from: 1400, dur: 0.5, vol: 0.08, type: 'sine', t, send: true }); // a radar ping
        blip({ from: 1400, dur: 0.5, vol: 0.04, type: 'sine', t: t + 0.22, send: true });
      } else blip({ from: 900, to: 1300, dur: 0.09, vol: 0.09, type: 'square', t });
    },
    agentDone: (t = now()) => {
      bell({ f: 784, t, vol: 0.09, dur: 0.8 });
      bell({ f: 1175, t: t + 0.1, vol: 0.09, dur: 1 });
    },
    handoff: (t = now()) => {
      whoosh({ from: 600, to: 3200, dur: 0.9, vol: 0.26, t });
      bell({ f: 1568, t: t + 0.55, vol: 0.05, dur: 0.8 });
    },
    handoffLanded: (t = now()) => notes([880, 1175], 0.08, { t, vol: 0.1, dur: 0.9 }),
    review: (approve, t = now()) =>
      approve ? notes([659, 784, 988, 1319], 0.09, { t, vol: 0.1 }) : notes([494, 415], 0.16, { t, vol: 0.1, dur: 1.3 }),
    // Error: a soft but clear "bwomp bwomp bwomp".
    error: (t = now()) => {
      for (let i = 0; i < 3; i++) {
        const at = t + i * 0.3;
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(220, at);
        o.frequency.exponentialRampToValueAtTime(110, at + 0.24);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 700;
        o.connect(filt);
        filt.connect(envelope(ctx, at, 0.26, 0.17, eng.sfx, 0.01));
        o.start(at);
        o.stop(at + 0.28);
        thump(at, 0.16);
      }
    },
    runDone: (failed, t = now()) => {
      if (failed) {
        notes([392, 330, 262], 0.3, { t: t + 1, vol: 0.1, dur: 1.6 });
        return;
      }
      notes([523, 659, 784, 1047, 1319, 1568], 0.11, { t, vol: 0.11, dur: 1.5 }); // a rising celebration
      whoosh({ from: 3000, to: 9000, dur: 1.4, vol: 0.12, t: t + 0.5, q: 0.6 }); // confetti shimmer
      thump(t, 0.25);
    },
  };
  return fx;
}
