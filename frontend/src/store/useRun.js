// ---------------------------------------------------------------------------
// The run store (zustand): the single source of truth for the whole app.
//
// In plain words: events come in (streamed live from the backend), and this
// store turns each one into "who is doing what right now". The 3D world and
// the HUD only READ this store; they never decide agent states themselves.
// ---------------------------------------------------------------------------
import { create } from 'zustand';
import { AGENT_IDS } from '../data/agents.js';
import { useAuth } from '../auth/useAuth.js';
import { runFailed } from '../events/schema.js';
import { bus } from '../events/bus.js';

const freshAgents = () =>
  Object.fromEntries(AGENT_IDS.map((id) => [id, { status: 'idle', line: '', tool: null, log: [], at: null }]));

// Everything that resets when a run (re)starts.
const freshRun = () => ({
  phase: 'idle', // idle | running | paused | done
  notice: '', // why the backend refused to start the run
  banner: false, // end-of-run card open (the player can close it and keep exploring)
  failed: false, // the run ended without a report (an agent hit an error)
  t: 0, // seconds since the run started (from the latest event)
  agents: freshAgents(),
  timeline: [], // every event of this run, in order (ui/Timeline.jsx)
  startedAt: null, // when this run began (shown on the report)
  demo: false, // the run on screen is the recorded one (events/demo.js)
  last: null, // most recent event
  toast: null, // error pop-up
  stats: { handoffs: 0, tools: 0, errors: 0, tokens: 0 },
  liveReport: '', // report text sent by the backend in live mode
  version: 14, // shared-state version shown on the fountain
  keys: 7,
});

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
    case 'review':
      Object.assign(a, { line: ev.text ?? '' });
      log(ev.verdict === 'approve' ? `Approved the report: ${ev.text}` : `Asked for changes: ${ev.text}`);
      break;
    case 'run_done':
      d.phase = 'done';
      d.failed = runFailed(ev);
      d.banner = true;
      if (ev.report) d.liveReport = ev.report;
      break;
    default:
      break;
  }
  if (a) d.agents[id] = { ...a, at: ev.t ?? d.t }; // `at`: when it last did something
  d.last = ev;
  d.timeline = [...d.timeline, { ...ev, t: ev.t ?? d.t }];
}

// Copy only what applyEvent may change, so React sees new objects.
const draftOf = (s) => ({
  agents: { ...s.agents },
  stats: { ...s.stats },
  timeline: s.timeline,
  startedAt: s.startedAt,
  last: s.last,
  toast: s.toast,
  liveReport: s.liveReport,
  phase: s.phase,
  failed: s.failed,
  t: s.t,
});

export const useRun = create((set, get) => ({
  link: null, // backend connection: null | connecting | connected | error | disconnected
  started: false, // start screen dismissed
  revealed: false, // the opening is over: the whole island is there (world/reveal.js)
  near: null, // agent whose yard the player is standing in
  dialog: null, // agent whose dialog is open (only after the player asks to talk)
  report: false, // report modal open
  task: '', // what the agents were asked to do (shown on the quest card)
  taskOpen: false, // "What should the agents work on?" window open
  ...freshRun(),

  play: () => set({ started: true }),
  setRevealed: () => set({ revealed: true }),
  setLinkStatus: (link) => set({ link }),

  // Ask for a new task. Running agents costs LLM quota, so it needs an account:
  // logged out, we show the login window first and come back here afterwards.
  openTask: () => {
    if (get().phase === 'running') return;
    if (!useAuth.getState().user) {
      useAuth.getState().openAuth('login', { reason: 'You need an account to give the agents a task.', pendingLive: true });
      return;
    }
    set({ taskOpen: true });
  },
  closeTask: () => set({ taskOpen: false }),
  // The task was sent: clear the last run and wait for the first event.
  beginTask: (task) => set({ ...freshRun(), task, phase: 'running', taskOpen: false, startedAt: Date.now() }),
  // The connection failed before the run could start (or dropped during it).
  abortRun: (link, notice = '') => set({ phase: 'idle', link, notice }),
  // Logged out: forget the run completely.
  clearRun: () => set({ ...freshRun(), task: '', link: null, taskOpen: false }),

  // Apply an event the moment the backend sends it.
  ingest: (ev) => {
    const s = get();
    const d = draftOf(s);
    if (ev.type === 'run_start') Object.assign(d, freshRun(), { agents: freshAgents(), stats: freshRun().stats, startedAt: s.startedAt ?? Date.now(), demo: s.demo });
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
  // Leaving the yard (or walking straight into another one) closes it. A dialog
  // opened from the Agents panel for some other agent stays open.
  setNear: (id) => {
    const { near, dialog } = get();
    if (id === near) return;
    set({ near: id, dialog: dialog === near ? null : dialog });
  },
  openDialog: () => {
    const s = get();
    if (s.near) set({ dialog: s.near });
  },
  // Look at any agent from the Agents panel, without walking there.
  inspect: (id) => {
    const s = get();
    if (!s.taskOpen && !s.report) set({ dialog: id });
  },
  closeBanner: () => set({ banner: false }),
  closeDialog: () => set({ dialog: null }),
  clearToast: () => set({ toast: null }),
  showReport: (open) => set({ report: open }),
}));
