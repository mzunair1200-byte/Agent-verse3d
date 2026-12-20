// One small card per agent: what it is doing right now.
// Simple version: it only reads the run store, which is filled by backend events.
// First click = fast travel there (same as keys 1-4). Click again while you are
// standing in that yard = open the agent's dialog. The "i" button opens the same
// dialog from anywhere, without moving.
import { AGENTS, AGENT_IDS, STATUS_LABEL } from '../data/agents.js';
import { toolName } from '../events/schema.js';
import { input } from '../input/input.js';
import { useRun } from '../store/useRun.js';
import { AgentLogo } from './Logo.jsx';
import Panel from './Panel.jsx';

export default function AgentsPanel() {
  return (
    <Panel name="agents" title="Agents" className="agents">
      {AGENT_IDS.map((id) => (
        <AgentCard key={id} id={id} />
      ))}
    </Panel>
  );
}

function AgentCard({ id }) {
  const agent = useRun((s) => s.agents[id]);
  const here = useRun((s) => s.near === id);
  const a = AGENTS[id];
  const go = () => {
    if (here) useRun.getState().openDialog();
    else input.travel = id;
  };
  return (
    <div className="agent-row">
      <button
        className={`agent-card ${agent.status} ${here ? 'here' : ''}`}
        style={{ '--c': a.color }}
        onClick={go}
        title={here ? `Talk to ${a.name}` : `Go to the ${a.place}`}
      >
        <AgentLogo id={id} size={34} className="agent-dot" />
        <b>{a.name}</b>
        <span className="agent-status">{STATUS_LABEL[agent.status]}</span>
        <span className="agent-line">
          {agent.status === 'tool' && agent.tool && <span className="tool-tag">{toolName(agent.tool.name)}</span>}
          <span>{agent.line || a.role}</span>
        </span>
      </button>
      <button
        className="agent-info"
        onClick={() => useRun.getState().inspect(id)}
        aria-label={`About ${a.name}`}
        title={`About ${a.name}`}
      >
        i
      </button>
    </div>
  );
}
