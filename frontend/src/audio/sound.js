// All the game's sound: effects plus a soft music loop.
//
// Simple version: there are no audio files. The browser's Web Audio API is a small
// synthesizer, so every sound is built from two ingredients:
//   tone()  a note that fades out (blips, chimes, the siren, the music)
//   noise() a burst of hiss through a filter (footsteps, the paper plane's whoosh)
// Like the 3D effects, sound only listens to the event bus; it never changes the run.
//
// Browsers stay silent until the player clicks or presses a key, so the audio
// engine (AudioContext) is created on that first gesture.
import { bus } from '../events/bus.js';
import { runFailed } from '../events/schema.js';
import { useRun } from '../store/useRun.js';
import { useSettings } from '../store/useSettings.js';

let ctx = null; // the audio engine
let sfx = null; // volume knob for effects
let music = null; // volume knob for music
let hiss = null; // one second of white noise, reused by every noise()

// Wire everything up. Called once from main.jsx.
export function initSound() {
  window.addEventListener('pointerdown', sync);
  window.addEventListener('keydown', sync);
  document.addEventListener('visibilitychange', sync); // quiet while the tab is hidden
  useSettings.subscribe(sync);

  bus.on('step', ({ running, water }) =>
    water
      ? noise({ from: 1500 + Math.random() * 400, to: 500, dur: 0.16, vol: running ? 0.24 : 0.17, type: 'bandpass' }) // splosh
      : noise({ from: 420 + Math.random() * 160, dur: 0.07, vol: running ? 0.2 : 0.13 }),
  );
  bus.on('jump', () => tone({ from: 260, to: 520, dur: 0.16, vol: 0.14 }));
  bus.on('land', ({ water } = {}) =>
    water ? noise({ from: 2200, to: 300, dur: 0.4, vol: 0.38, type: 'bandpass' }) : noise({ from: 260, dur: 0.12, vol: 0.3 }),
  );
  bus.on('greet', () => notes([784, 1047], 0.07)); // a robot says "hi!"
  bus.on('bump', () => tone({ from: 640, to: 320, dur: 0.14, vol: 0.15, type: 'sine' })); // boop
  bus.on('travel', () => noise({ from: 500, to: 2400, dur: 0.25, vol: 0.16, type: 'bandpass' }));

  // The opening: a long whoosh while the island grows, then one rising note per building.
  bus.on('reveal', () => noise({ from: 250, to: 2200, dur: 2, vol: 0.3, type: 'bandpass' }));
  bus.on('building_up', (i) => notes([[523, 587, 659, 784][i]], 0.12));

  bus.on('run_start', () => notes([523, 659, 784], 0.09));
  bus.on('handoff', () => noise({ from: 600, to: 2600, dur: 0.9, vol: 0.3, type: 'bandpass' }));
  bus.on('handoff_landed', () => notes([880, 1175], 0.08));
  bus.on('review', ({ verdict }) =>
    verdict === 'approve' ? notes([659, 784, 988], 0.08) : notes([392, 330], 0.12), // "ta-da" or "hmm"
  );
  bus.on('agent_done', () => tone({ from: 988, dur: 0.25, vol: 0.12 }));
  bus.on('error', siren);
  bus.on('run_done', (ev) => {
    if (runFailed(ev)) notes([392, 330, 262], 0.22, 1.5); // after the siren
    else notes([523, 659, 784, 1047, 784, 1047], 0.12);
  });

  setInterval(scheduleMusic, 200);
}

// Make the engine match what we want right now: running if sound is on and the tab is visible.
// Suspending freezes the engine's clock, so the music continues where it stopped.
function sync(e) {
  const on = useSettings.getState().sound && !document.hidden;
  // Clicks, key presses, and settings changes (which only happen inside a click or key press).
  const gesture = e?.type !== 'visibilitychange';
  if (!ctx) {
    if (!on || !gesture || !window.AudioContext) return;
    start();
  }
  if (on && ctx.state !== 'running') ctx.resume().catch(() => {});
  else if (!on && ctx.state === 'running') ctx.suspend().catch(() => {});
}

function start() {
  ctx = new AudioContext();
  // The compressor keeps the volume in check when many sounds overlap.
  const out = ctx.createDynamicsCompressor();
  out.connect(ctx.destination);
  sfx = ctx.createGain();
  sfx.gain.value = 0.7;
  sfx.connect(out);
  music = ctx.createGain();
  music.gain.value = 0.3;
  music.connect(out);

  hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

// While suspended the clock stands still, so sounds would pile up and all play at once later.
const ready = () => ctx?.state === 'running';

// A volume envelope: quick fade in, smooth fade out. Without it every sound would click.
function envelope(at, dur, vol, out) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(out);
  return g;
}

// One note. `from`/`to` are pitches in Hz (different values make it slide).
function tone({ from, to = from, dur, vol, type = 'triangle', at = 0, out = sfx }) {
  if (!ready()) return;
  const t = at || ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  osc.connect(envelope(t, dur, vol, out));
  osc.start(t);
  osc.stop(t + dur);
}

// Filtered hiss. Sliding the filter from low to high is what makes it "whoosh".
function noise({ from, to = from, dur, vol, type = 'lowpass' }) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = hiss;
  src.loop = true; // the hiss is 1 second long, some sounds are longer
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + dur);
  src.connect(filter);
  filter.connect(envelope(t, dur, vol, sfx));
  src.start(t, Math.random() * 0.1); // a random offset, so no two steps sound the same
  src.stop(t + dur);
}

// A little jingle: the notes one after another.
function notes(list, gap, delay = 0) {
  if (!ready()) return;
  list.forEach((f, i) => tone({ from: f, dur: gap * 2.5, vol: 0.16, at: ctx.currentTime + delay + i * gap }));
}

// Error: "nee-naw" three times.
function siren() {
  if (!ready()) return;
  for (let i = 0; i < 6; i++) {
    tone({ from: i % 2 ? 587 : 784, dur: 0.24, vol: 0.1, type: 'square', at: ctx.currentTime + i * 0.22 });
  }
}

// ---------------------------------------------------------------------------
// Music: four calm chords (C, Am, F, G), each played as 8 plucked notes over a bass note.
// JavaScript timers are not precise, so we don't play notes "now": every 200 ms we
// book the notes of the next half second on the audio clock, which is exact.
// ---------------------------------------------------------------------------
const BEAT = 0.34; // seconds per plucked note
const CHORDS = [
  { bass: 48, notes: [60, 64, 67, 72] },
  { bass: 45, notes: [57, 60, 64, 69] },
  { bass: 41, notes: [57, 60, 65, 69] },
  { bass: 43, notes: [59, 62, 67, 71] },
];
const PATTERN = [0, 2, 1, 3, 2, 1, 3, null]; // which chord note to pluck (null = rest)
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12); // piano key number -> pitch

let beat = 0;
let nextAt = 0;

function scheduleMusic() {
  if (!ready() || !useRun.getState().started) return;
  if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.1; // first note, or we fell behind
  while (nextAt < ctx.currentTime + 0.5) {
    const chord = CHORDS[Math.floor(beat / 8) % CHORDS.length];
    const i = beat % 8;
    if (i === 0) tone({ from: hz(chord.bass), dur: BEAT * 7, vol: 0.3, type: 'sine', at: nextAt, out: music });
    if (PATTERN[i] !== null) tone({ from: hz(chord.notes[PATTERN[i]]), dur: BEAT * 2.2, vol: 0.2, at: nextAt, out: music });
    nextAt += BEAT;
    beat += 1;
  }
}
