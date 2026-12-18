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

// A run that ends without a report did not succeed (the backend's run history uses the same rule).
export const runFailed = (ev) => ev.type === 'run_done' && !ev.report;

// One short human sentence per event, used by the feed and the quest card.
export function describe(ev) {
  switch (ev.type) {
    case 'run_start': return 'Run started';
    case 'agent_start': return `${name(ev.agent)} started working`;
    case 'thinking': return `${name(ev.agent)} is thinking`;
    case 'tool_call': return `${name(ev.agent)} is using ${ev.tool?.name ?? 'a tool'}`;
    case 'tool_result': return `${name(ev.agent)} got a result`;
    case 'error': return `${name(ev.agent)} hit an error`;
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

// Colour for the feed dot: the agent's colour, red for errors.
export function eventColor(ev) {
  if (ev.type === 'error') return '#ef4444';
  if (ev.type === 'run_done') return runFailed(ev) ? '#ef4444' : '#22c55e';
  if (ev.type === 'review') return ev.verdict === 'approve' ? '#22c55e' : '#f59e0b';
  return AGENTS[ev.agent ?? ev.from]?.color ?? '#2b2440';
}
