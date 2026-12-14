// ---------------------------------------------------------------------------
// The run store (zustand): the single source of truth for the whole app.
//
// In plain words: events come in (from the mock run or the backend), and this
// store turns each one into "who is doing what right now". The 3D world and
// the HUD only READ this store; they never decide agent states themselves.
// ---------------------------------------------------------------------------
import { create } from 'zustand';
import { AGENT_IDS } from '../data/agents.js';
import { MOCK_RUN } from '../events/mockRun.js';
import { describe, eventColor } from '../events/schema.js';
import { bus } from '../events/bus.js';

const freshAgents = () =>
  Object.fromEntries(AGENT_IDS.map((id) => [id, { status: 'idle', line: '', tool: null, log: [] }]));

// Everything that resets when a run (re)starts.
const freshRun = () => ({
  phase: 'idle', // idle | running | paused | done
  t: 0, // run clock in seconds
  idx: 0, // next mock event to play
  agents: freshAgents(),
  feed: [], // latest events for the side feed
  last: null, // most recent event
  toast: null, // error pop-up
  stats: { handoffs: 0, tools: 0, errors: 0, tokens: 0 },
  version: 14, // shared-state version shown on the fountain
  keys: 7,
});

let feedId = 0;

// Apply ONE event to a draft copy of the state. Pure bookkeeping, no effects.
function applyEvent(d, ev) {
  const id = ev.agent;
  const a = id ? { ...d.agents[id], log: [...d.agents[id].log] } : null;
  const log = (text) => a.log.push({ t: ev.t ?? d.t, text });
  if (ev.tokens) d.stats.tokens += ev.tokens;

  switch (ev.type) {
    case 'run_start':
      for (const other of AGENT_IDS) d.agents[other] = { ...d.agents[other], status: 'waiting' };
      break;
    case 'agent_start':
      Object.assign(a, { status: 'thinking', line: ev.text ?? '', tool: null });
      log('Started');
      break;
    case 'thinking':
      Object.assign(a, { status: 'thinking', line: ev.text ?? '' });
      break;
    case 'tool_call':
      Object.assign(a, { status: 'tool', tool: ev.tool, line: ev.text ?? `Using ${ev.tool?.name}…` });
      log(`Called ${ev.tool?.name}`);
      d.stats.tools += 1;
      break;
    case 'tool_result':
      log(`${a.tool?.name ?? 'Tool'} returned: ${ev.text}`);
      Object.assign(a, { status: 'thinking', tool: null, line: ev.text ?? '' });
      break;
    case 'error':
      Object.assign(a, { status: 'error', tool: null, line: ev.text ?? 'Something went wrong' });
      log(`Error: ${ev.text}`);
      d.stats.errors += 1;
      d.toast = { agent: id, text: ev.text, tool: ev.tool?.name, at: Date.now() };
      break;
    case 'agent_done':
      Object.assign(a, { status: 'done', tool: null, line: ev.text ?? 'Done!' });
      log('Finished');
      break;
    case 'handoff':
      d.stats.handoffs += 1;
      break;
    case 'run_done':
      d.phase = 'done';
      break;
    default:
      break;
  }
  if (a) d.agents[id] = a;
  d.last = ev;
  d.feed = [...d.feed.slice(-5), { id: ++feedId, t: ev.t ?? d.t, text: describe(ev), color: eventColor(ev) }];
}

// Copy only what applyEvent may change, so React sees new objects.
const draftOf = (s) => ({
  agents: { ...s.agents },
  stats: { ...s.stats },
  feed: s.feed,
  last: s.last,
  toast: s.toast,
  phase: s.phase,
  t: s.t,
});

export const useRun = create((set, get) => ({
  run: MOCK_RUN,
  mode: 'mock', // mock | live
  link: null, // live-mode connection status
  started: false, // start screen dismissed
  near: null, // agent whose yard the player is standing in
  dialog: null, // agent whose dialog is open (only after the player asks to talk)
  report: false, // report modal open
  ...freshRun(),

  play: () => set({ started: true }),
  setMode: (mode) => set({ mode }),
  // Back to the demo: mock mode with a fresh, idle run (see events/socket.js leaveLive()).
  leaveLive: () => set({ ...freshRun(), mode: 'mock', link: null }),
  setLinkStatus: (link) => set({ link, phase: link === 'connected' ? 'running' : get().phase }),

  startRun: () => {
    if (get().mode === 'live') return;
    set({ ...freshRun(), phase: 'running' });
  },
  togglePause: () => {
    const { phase } = get();
    if (phase === 'running') set({ phase: 'paused' });
    else if (phase === 'paused') set({ phase: 'running' });
  },

  // Called every frame by the 3D loop: advance the clock and play due events.
  tick: (dt) => {
    const s = get();
    if (s.phase !== 'running' || s.mode === 'live') return;
    const t = s.t + dt;
    const events = s.run.events;
    let i = s.idx;
    if (i >= events.length || events[i].t > t) {
      set({ t });
      return;
    }
    const d = draftOf(s);
    const fired = [];
    while (i < events.length && events[i].t <= t) {
      applyEvent(d, events[i]);
      fired.push(events[i]);
      i += 1;
    }
    set({ ...d, t, idx: i });
    fired.forEach((ev) => bus.emit(ev.type, ev)); // effects AFTER state is updated
  },

  // Live mode: apply an event the moment the backend sends it.
  ingest: (ev) => {
    const s = get();
    const d = draftOf(s);
    if (ev.type === 'run_start') Object.assign(d, freshRun(), { agents: freshAgents(), stats: freshRun().stats });
    d.t = ev.t ?? s.t;
    if (d.phase === 'idle' || d.phase === 'done') d.phase = 'running';
    applyEvent(d, ev);
    set(d);
    bus.emit(ev.type, ev);
  },

  // Fountain version goes up each time a handoff lands (new keys in shared state).
  bumpState: () => set((s) => ({ version: s.version + 1, keys: s.keys + 1 })),

  // Proximity: walking into an agent's yard only remembers who is near, which shows
  // the "Talk to ..." prompt. The dialog opens when the player asks (E or tap).
  // Leaving the yard (or walking straight into another one) closes it.
  setNear: (id) => {
    if (id === get().near) return;
    set({ near: id, dialog: null });
  },
  openDialog: () => {
    const s = get();
    if (s.near) set({ dialog: s.near });
  },
  closeDialog: () => set({ dialog: null }),
  clearToast: () => set({ toast: null }),
  showReport: (open) => set({ report: open }),
}));
