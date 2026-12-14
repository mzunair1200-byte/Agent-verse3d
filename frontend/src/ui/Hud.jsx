// The heads-up display: everything drawn in HTML on top of the 3D canvas.
// Each piece subscribes only to the bit of the store it needs, so a change
// in one agent does not re-render the whole HUD.
import { useEffect } from 'react';
import { AGENTS, AGENT_IDS, STATUS_LABEL } from '../data/agents.js';
import { describe } from '../events/schema.js';
import { input, IS_TOUCH } from '../input/input.js';
import { useRun } from '../store/useRun.js';
import Minimap from './Minimap.jsx';
import { useAuth } from '../auth/useAuth.js';
import { goLive, leaveLive } from '../events/socket.js';

export default function Hud() {
  const started = useRun((s) => s.started);
  if (!started) return null;
  return (
    <div className="hud">
      <QuestCard />
      <TopRight />
      {!IS_TOUCH && <Feed />}
      <Toast />
      <Banner />
      <TalkPrompt />
      <Hotbar />
    </div>
  );
}

// Top-left: what is happening + what you should do next.
function QuestCard() {
  const run = useRun((s) => s.run);
  const phase = useRun((s) => s.phase);
  const mode = useRun((s) => s.mode);
  const link = useRun((s) => s.link);
  const last = useRun((s) => s.last);
  const t = useRun((s) => s.t);
  const startRun = useRun((s) => s.startRun);
  const total = run.events[run.events.length - 1].t;
  const pct = phase === 'done' ? 100 : Math.min(100, (t / total) * 100);

  let quest;
  if (mode === 'live') quest = link === 'connected' ? 'Live: watching the backend' : `Backend ${link ?? 'connecting…'}`;
  else if (phase === 'idle') quest = 'Walk to the fountain to start the run';
  else if (phase === 'done') quest = 'Run complete! Read the report.';
  else if (phase === 'paused') quest = 'Paused';
  else quest = last ? describe(last) : 'Starting…';

  return (
    <div className="card quest">
      <div className="quest-top">
        <span className={`pill ${phase}`}>{mode === 'live' ? 'LIVE' : phase === 'running' ? 'RUNNING' : phase.toUpperCase()}</span>
        <span className="run-id">Run #{run.id}</span>
      </div>
      <h1>{run.title}</h1>
      <p className="quest-line">
        <span className="star">★</span> {quest}
      </p>
      {mode === 'mock' && phase !== 'idle' && (
        <div className="bar">
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
      {mode === 'mock' && phase === 'idle' && (
        <button className="btn primary small" onClick={startRun}>
          ▶ Start now
        </button>
      )}
      <LiveRow />
    </div>
  );
}

// Live mode switch + who is logged in. Live mode needs an account; the demo doesn't.
function LiveRow() {
  const mode = useRun((s) => s.mode);
  const user = useAuth((s) => s.user);
  const { openAuth, logout } = useAuth.getState();
  const signOut = () => {
    if (useRun.getState().mode === 'live') leaveLive();
    logout();
  };
  return (
    <div className="live-row">
      {mode === 'live' ? (
        <button className="btn small" onClick={leaveLive}>
          ⏹ Back to demo
        </button>
      ) : (
        <button className="btn small live" onClick={() => goLive()} title={user ? 'Watch your real backend run' : 'Log in to use live mode'}>
          {user ? '● Go live' : '🔒 Go live'}
        </button>
      )}
      {user ? (
        <span className="who">
          <b>{user.username}</b>
          <button className="link" onClick={signOut}>
            Log out
          </button>
        </span>
      ) : (
        <button className="link" onClick={() => openAuth('login')}>
          Log in
        </button>
      )}
    </div>
  );
}

function TopRight() {
  const phase = useRun((s) => s.phase);
  const togglePause = useRun((s) => s.togglePause);
  const mode = useRun((s) => s.mode);
  return (
    <div className="top-right">
      <Minimap />
      {mode === 'mock' && (phase === 'running' || phase === 'paused') && (
        <button className="btn icon" onClick={togglePause} aria-label={phase === 'paused' ? 'Resume' : 'Pause'}>
          {phase === 'paused' ? '▶' : '❚❚'}
        </button>
      )}
    </div>
  );
}

// Left column on desktop: the latest events, newest at the bottom.
function Feed() {
  const feed = useRun((s) => s.feed);
  if (!feed.length) return null;
  return (
    <div className="card feed">
      <h3>Event feed</h3>
      {feed.map((f) => (
        <div key={f.id} className="feed-row">
          <i style={{ background: f.color }} />
          <span className="feed-t">{f.t.toFixed(1)}s</span>
          <span>{f.text}</span>
        </div>
      ))}
    </div>
  );
}

// Error pop-up with a "go there" shortcut. Disappears after a few seconds.
function Toast() {
  const toast = useRun((s) => s.toast);
  const clearToast = useRun((s) => s.clearToast);
  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(clearToast, 7000);
    return () => clearTimeout(id);
  }, [toast, clearToast]);
  if (!toast) return null;
  const a = AGENTS[toast.agent];
  return (
    <div className="card toast">
      <div className="toast-icon">!</div>
      <div className="toast-body">
        <b>
          {a.name} hit an error{toast.tool ? ` in ${toast.tool}` : ''}
        </b>
        <code>{toast.text}</code>
        <small>The {a.place.toLowerCase()} is on fire. It will retry automatically.</small>
      </div>
      <button
        className="btn danger small"
        onClick={() => {
          input.travel = toast.agent;
          clearToast();
        }}
      >
        Go there
      </button>
    </div>
  );
}

// End-of-run card: stats, replay, read the report.
function Banner() {
  const phase = useRun((s) => s.phase);
  const stats = useRun((s) => s.stats);
  const t = useRun((s) => s.t);
  const startRun = useRun((s) => s.startRun);
  const showReport = useRun((s) => s.showReport);
  const mode = useRun((s) => s.mode);
  const dialog = useRun((s) => s.dialog);
  if (phase !== 'done' || dialog) return null;
  return (
    <div className="card banner">
      <div className="banner-title">🎉 Run complete!</div>
      <div className="stats">
        <span><b>{stats.handoffs}</b> handoffs</span>
        <span><b>{stats.tools}</b> tool calls</span>
        <span><b>{stats.errors}</b> error fixed</span>
        <span><b>{(stats.tokens / 1000).toFixed(1)}k</b> tokens</span>
        <span><b>{Math.round(t)}s</b></span>
      </div>
      <div className="row">
        <button className="btn primary" onClick={() => showReport(true)}>
          📄 Read report.md
        </button>
        {mode === 'mock' && (
          <button className="btn" onClick={startRun}>
            ↻ Replay
          </button>
        )}
      </div>
    </div>
  );
}

// "Talk to ..." prompt: shown when you are in an agent's yard and the dialog is not open.
function TalkPrompt() {
  const near = useRun((s) => s.near);
  const dialog = useRun((s) => s.dialog);
  const openDialog = useRun((s) => s.openDialog);
  if (!near || dialog) return null;
  return (
    <button className="talk-prompt" onClick={openDialog}>
      {!IS_TOUCH && <kbd>E</kbd>} Talk to {AGENTS[near].name}
    </button>
  );
}

// Bottom bar: one slot per agent. Tap/click (or 1-4) = fast travel there.
function Hotbar() {
  const dialog = useRun((s) => s.dialog);
  const near = useRun((s) => s.near);
  if (dialog && IS_TOUCH) return null;
  return (
    <div className="hotbar">
      {AGENT_IDS.map((id, i) => (
        <Slot key={id} id={id} n={i + 1} here={near === id} />
      ))}
    </div>
  );
}

function Slot({ id, n, here }) {
  const status = useRun((s) => s.agents[id].status);
  const a = AGENTS[id];
  return (
    <button
      className={`slot ${status} ${here ? 'here' : ''}`}
      style={{ '--c': a.color }}
      onClick={() => (input.travel = id)}
      title={`Go to the ${a.place}`}
    >
      {!IS_TOUCH && <kbd>{n}</kbd>}
      <span className="slot-dot" />
      <b>{a.name}</b>
      <small>{STATUS_LABEL[status]}</small>
    </button>
  );
}
