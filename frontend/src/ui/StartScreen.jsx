// Title screen shown over the island until you press Play.
import { useRun } from '../store/useRun.js';
import Controls from './Controls.jsx';
import { AGENTS, AGENT_IDS } from '../data/agents.js';
import { useAuth } from '../auth/useAuth.js';
import { AgentLogo, BrandMark, Wordmark } from './Logo.jsx';

export default function StartScreen() {
  const started = useRun((s) => s.started);
  const play = useRun((s) => s.play);
  const user = useAuth((s) => s.user);
  const openAuth = useAuth((s) => s.openAuth);
  if (started) return null;
  return (
    <div className="start">
      <div className="card start-card">
        <BrandMark size={96} alive className="start-mark" />
        <Wordmark />
        <p className="tagline">Walk around a tiny island and watch AI agents work together, live.</p>
        <div className="crew">
          {AGENT_IDS.map((id) => (
            <span key={id} style={{ '--c': AGENTS[id].color }}>
              <AgentLogo id={id} size={24} />
              {AGENTS[id].name}
            </span>
          ))}
        </div>
        <Controls />
        <button className="btn primary big" onClick={play}>
          Play
        </button>
        <small className="note">
          Step on the fountain to give the four agents a task.
        </small>
        <small className="note account">
          {user ? (
            <>Signed in as <b>{user.username}</b>: you can run agents and chat.</>
          ) : (
            <>
              You need an account to run agents and chat.{' '}
              <button className="link" onClick={() => openAuth('login')}>Log in</button> or{' '}
              <button className="link" onClick={() => openAuth('signup')}>sign up</button>
            </>
          )}
        </small>
      </div>
    </div>
  );
}
