// ---------------------------------------------------------------------------
// The event format: the contract between the FastAPI backend and this frontend.
//
// The 3D world never talks to LangGraph directly. The backend turns every
// agent step into one small JSON event and streams it over a WebSocket.
// The frontend only reacts to these events, so any new workflow works
// without touching the 3D code. Full description: docs/EVENTS.md
//
//   { "t": 11.0, "type": "tool_call", "agent": "researcher",
//     "tool": { "name": "web_search", "args": "q=\"EV sales\"" },
//     "text": "Searching the web…", "tokens": 120 }
// ---------------------------------------------------------------------------
import { AGENTS } from '../data/agents.js';
import { STATUS } from '../data/palette.js';

export const EVENT_TYPES = [
  'run_start',   // a new run begins
  'agent_start', // agent wakes up            needs: agent, text
  'thinking',    // agent reasons             needs: agent, text
  'tool_call',   // agent calls a tool        needs: agent, tool {name, args}
  'tool_result', // tool returned             needs: agent, text
  'error',       // something failed          needs: agent, text
  'agent_done',  // agent finished its part   needs: agent
  'handoff',     // work passed on            needs: from, to, payload {file}
  'review',      // Planner judged the draft  needs: agent, verdict ('approve'|'revise'), round, text
  'run_done',    // whole run finished
];

const name = (id) => AGENTS[id]?.name ?? id;
// "groq.chat" is how the backend labels a plain model call: say it in everyday words.
export const toolName = (tool) => (tool === 'groq.chat' ? 'the language model' : tool ?? 'a tool');

// A run that ends without a report did not succeed (the backend's run history uses the same rule).
// (A saved run drops the report text and keeps `ok` instead.)
export const runFailed = (ev) => ev.type === 'run_done' && !ev.report && !ev.ok;

// One short human sentence per event, used by the timeline and the quest card.
export function describe(ev) {
  switch (ev.type) {
    case 'run_start': return 'Run started';
    case 'agent_start': return `${name(ev.agent)} started working`;
    case 'thinking': return `${name(ev.agent)} is thinking`;
    case 'tool_call': return `${name(ev.agent)} is using ${toolName(ev.tool?.name)}`;
    case 'tool_result': return `${name(ev.agent)} got a result`;
    case 'error': return `${name(ev.agent)} hit an error${ev.text ? `: ${ev.text}` : ''}`;
    case 'agent_done': return `${name(ev.agent)} finished`;
    case 'handoff': return `${name(ev.from)} sent ${ev.payload?.file ?? 'work'} to ${name(ev.to)}`;
    case 'review':
      return ev.verdict === 'approve'
        ? `${name(ev.agent)} approved the report`
        : `${name(ev.agent)} sent the draft back (round ${ev.round})`;
    case 'run_done': return runFailed(ev) ? 'Run stopped' : 'Run complete!';
    default: return ev.type;
  }
}

// Colour for the timeline dot: the agent's colour, red for errors.
export function eventColor(ev) {
  if (ev.type === 'error') return STATUS.bad;
  if (ev.type === 'run_done') return runFailed(ev) ? STATUS.bad : STATUS.ok;
  if (ev.type === 'review') return ev.verdict === 'approve' ? STATUS.ok : STATUS.warn;
  return AGENTS[ev.agent ?? ev.from]?.color ?? '#2b2440';
}

const ICONS = {
  run_start: '▶️', agent_start: '⚡', thinking: '💭', tool_call: '🔧', tool_result: '📥',
  error: '⚠️', agent_done: '✅', handoff: '✈️', review: '🔍', run_done: '🏁',
};

// Turns a run's events into timeline rows. A step that starts something (a run, an
// agent, a tool) is "running" until the event that ends it arrives. In a run that
// is over (`live` false), whatever never ended shows as "stopped".
export function timelineRows(events, live) {
  const open = new Map(); // key ("run", "agent:x", "tool:x") -> the row still running
  const close = (key, state) => {
    const row = open.get(key);
    if (row) row.state = state;
    open.delete(key);
  };
  const rows = events.map((ev) => {
    const row = {
      icon: ICONS[ev.type] ?? '•',
      text: ev.type === 'handoff' ? `${name(ev.from)} → ${name(ev.to)} (${ev.payload?.file ?? 'work'})` : describe(ev),
      detail: ev.text ?? '',
      color: eventColor(ev),
      t: ev.t ?? 0,
      state: ev.type === 'error' || runFailed(ev) ? 'error' : 'ok',
    };
    const start = (key) => {
      row.state = 'running';
      open.set(key, row);
    };
    if (ev.type === 'run_start') start('run');
    else if (ev.type === 'agent_start') start(`agent:${ev.agent}`);
    else if (ev.type === 'tool_call') start(`tool:${ev.agent}`);
    else if (ev.type === 'tool_result') close(`tool:${ev.agent}`, 'ok');
    else if (ev.type === 'agent_done') close(`agent:${ev.agent}`, 'ok');
    else if (ev.type === 'error') {
      close(`tool:${ev.agent}`, 'error');
      close(`agent:${ev.agent}`, 'error');
    } else if (ev.type === 'run_done') close('run', 'ok'); // a failure is shown on this row, not on "Run started"
    return row;
  });
  if (!live) for (const row of open.values()) row.state = 'stopped';
  return rows;
}
