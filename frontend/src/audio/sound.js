// All the game's sound: a soft lo-fi music loop plus effects, with no audio files.
//
// Simple version: the browser's Web Audio API is a small synthesizer, and the three files next to
// this one are the instruments:
//   engine.js  the speakers' side: volume knobs, a compressor and a reverb room
//   music.js   the band (pad, bass, drums, lead) playing the loop
//   sfx.js     the effects: bells, blips, whooshes, and a little jingle for each agent
// This file only connects them to the game. Like the 3D effects, sound only LISTENS to the event
// bus (and the stores); it never changes a run.
//
// Browsers stay silent until the player clicks or presses a key, so the audio engine
// (AudioContext) is created on that first gesture.
import { bus } from '../events/bus.js';
import { runFailed } from '../events/schema.js';
import { useRun } from '../store/useRun.js';
import { useSettings } from '../store/useSettings.js';
import { createEngine } from './engine.js';
import { createMusic } from './music.js';
import { createSfx } from './sfx.js';

let ctx = null; // the audio context, once the player has clicked
let eng = null;
let music = null;
let fx = null;

// Wire everything up. Called once from main.jsx.
export function initSound() {
  window.addEventListener('pointerdown', sync);
  window.addEventListener('keydown', sync);
  document.addEventListener('visibilitychange', sync); // quiet while the tab is hidden
  useSettings.subscribe(sync);

  // Effects only play while the engine is running (not before the first click, not while muted).
  const on = (type, fn) => bus.on(type, (payload) => ready() && fn(payload));

  // player and world
  on('step', (p) => fx.step(p));
  on('jump', () => fx.jump());
  on('land', (p) => fx.land(p));
  on('greet', () => fx.greet());
  on('bump', () => fx.bump());
  on('travel', () => fx.travel());
  on('reveal', () => fx.reveal());
  on('guide_step', () => fx.handoffLanded());
  on('building_up', (i) => fx.buildingUp(i));

  // the agents at work
  on('run_start', () => fx.runStart());
  on('agent_start', (ev) => fx.agentStart(ev.agent));
  on('tool_call', (ev) => fx.tool(ev.tool?.name));
  on('agent_done', () => fx.agentDone());
  on('handoff', () => fx.handoff());
  on('handoff_landed', () => fx.handoffLanded());
  on('review', ({ verdict }) => fx.review(verdict === 'approve'));
  on('error', () => fx.error());
  on('run_done', (ev) => fx.runDone(runFailed(ev)));

  // The music follows the mood: busier while the agents work, a soft beat when it is quiet.
  let lastEnergy = -1;
  let lastNight = null;
  const mood = () => {
    if (!music) return;
    const { phase, failed } = useRun.getState();
    const energy = phase === 'running' ? 1 : failed ? 0.1 : 0.3;
    const night = useSettings.getState().night;
    if (energy !== lastEnergy) music.setEnergy(energy);
    if (night !== lastNight) music.setNight(night);
    lastEnergy = energy;
    lastNight = night;
  };
  useRun.subscribe(mood);
  useSettings.subscribe(mood);

  setInterval(scheduleMusic, 200);
}

// Make the engine match what we want right now: running if sound is on and the tab is visible.
// Suspending freezes the engine's clock, so the music continues where it stopped.
function sync(e) {
  const wanted = useSettings.getState().sound && !document.hidden;
  // Clicks, key presses, and settings changes (which only happen inside a click or key press).
  const gesture = e?.type !== 'visibilitychange';
  if (!ctx) {
    if (!wanted || !gesture || !window.AudioContext) return;
    start();
  }
  if (wanted && ctx.state !== 'running') ctx.resume().catch(() => {});
  else if (!wanted && ctx.state === 'running') ctx.suspend().catch(() => {});
}

function start() {
  ctx = new AudioContext();
  eng = createEngine(ctx);
  music = createMusic(eng);
  fx = createSfx(eng);
  // The music fades in over three seconds instead of starting at full volume.
  const level = eng.music.gain.value;
  eng.music.gain.setValueAtTime(0.0001, ctx.currentTime);
  eng.music.gain.exponentialRampToValueAtTime(level, ctx.currentTime + 3);
  music.setNight(useSettings.getState().night);
}

// While suspended the clock stands still, so sounds would pile up and all play at once later.
const ready = () => ctx?.state === 'running';

// Every 200 ms, book the music for the next half second (the game must have been started).
function scheduleMusic() {
  if (ready() && useRun.getState().started) music.schedule(ctx.currentTime + 0.5);
}
