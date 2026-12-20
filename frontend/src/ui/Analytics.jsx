// The run in numbers: totals, plus how much of the activity was each agent's.
import { AGENTS } from '../data/agents.js';
import { summarize } from '../events/summary.js';

export default function Analytics({ events }) {
  const s = summarize(events);
  const totals = [
    ['time', `${Math.round(s.seconds)}s`],
    ['handoffs', s.handoffs],
    ['tool calls', s.tools],
    [s.reviews === 1 ? 'review' : 'reviews', s.reviews],
    [s.errors === 1 ? 'error' : 'errors', s.errors],
    ['tokens', `${(s.tokens / 1000).toFixed(1)}k`],
  ];
  return (
    <div className="analytics">
      <div className="stats">
        {totals.map(([label, value]) => (
          <span key={label}>
            <b>{value}</b> {label}
          </span>
        ))}
      </div>
      <ul className="shares" aria-label="Share of activity per agent">
        {s.agents.map((a) => (
          <li key={a.id} style={{ '--c': AGENTS[a.id].color }}>
            <span>{AGENTS[a.id].name}</span>
            <span className="share-bar">
              <i style={{ width: `${a.share * 100}%` }} />
            </span>
            <span className="share-pct">{Math.round(a.share * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
