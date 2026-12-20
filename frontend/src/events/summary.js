// The numbers for one run, worked out from its events. One pure function, so a
// live run and a saved run from "My runs" are counted exactly the same way.
import { AGENT_IDS } from '../data/agents.js';

export function summarize(events) {
  const out = { seconds: 0, handoffs: 0, tools: 0, reviews: 0, errors: 0, tokens: 0 };
  const perAgent = Object.fromEntries(AGENT_IDS.map((id) => [id, 0]));
  for (const ev of events) {
    out.seconds = Math.max(out.seconds, ev.t ?? 0);
    out.tokens += ev.tokens ?? 0;
    if (ev.type === 'handoff') out.handoffs += 1;
    else if (ev.type === 'tool_call') out.tools += 1;
    else if (ev.type === 'review') out.reviews += 1;
    else if (ev.type === 'error') out.errors += 1;
    // A handoff counts for the agent who sent it.
    const id = ev.agent ?? ev.from;
    if (id in perAgent) perAgent[id] += 1;
  }
  const total = Object.values(perAgent).reduce((a, b) => a + b, 0);
  // share = this agent's part of all agent events, 0..1
  out.agents = AGENT_IDS.map((id) => ({ id, events: perAgent[id], share: total ? perAgent[id] / total : 0 }));
  return out;
}
