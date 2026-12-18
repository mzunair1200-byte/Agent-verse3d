// The heads-up display: everything drawn in HTML on top of the 3D canvas.
// Each piece subscribes only to the bit of the store it needs, so a change
// in one agent does not re-render the whole HUD.
import { useEffect } from 'react';
import { useChat } from '../chat/useChat.js';
import { AGENTS, AGENT_IDS, STATUS_LABEL } from '../data/agents.js';
import { describe } from '../events/schema.js';
import { input, IS_TOUCH } from '../input/input.js';
import { useRun } from '../store/useRun.js';
import Minimap from './Minimap.jsx';
import { useAuth } from '../auth/useAuth.js';
import { disconnectRun } from '../events/socket.js';
import { useSettings } from '../store/useSettings.js';
import { useHistory } from '../store/useHistory.js';

export default function Hud() {
  const started = useRun((s) => s.started);
  if (!started) return null;
  return (
    <div className="hud">
      <div className="left-col">
        <QuestCard />
        {!IS_TOUCH && <Feed />}
      </div>
      <TopRight />
      <Toast />
      <Banner />
      <TalkPrompt />
      <Hotbar />
    </div>
  );
}

// Top-left: what is happening + what you should do next.
function QuestCard() {
  const task = useRun((s) => s.task);
  const phase = useRun((s) => s.phase);
  const link = useRun((s) => s.link);
  const failed = useRun((s) => s.failed);
  const notice = useRun((s) => s.notice);
  const last = useRun((s) => s.last);
  const openTask = useRun((s) => s.openTask);
  const hasReport = useRun((s) => !!s.liveReport);
  const showReport = useRun((s) => s.showReport);

  let quest;
  if (phase === 'running') quest = last ? describe(last) : 'Starting the agents…';
  else if (notice) quest = notice;
  else if (failed) quest = 'The run stopped because of an error. Try again with a new task.';
  else if (phase === 'done') quest = 'Run complete! Read the report.';
  else if (link === 'error' || link === 'disconnected') quest = "Can't reach the backend. Is it running?";
  else quest = 'Walk to the fountain and give the agents a task';

  return (
    <div className="card quest">
      <div className="quest-top">
        <span className={`pill ${failed ? 'error' : phase}`}>{failed ? 'FAILED' : phase.toUpperCase()}</span>
      </div>
      <h1>{task || 'AgentVerse 3D'}</h1>
      <p className="quest-line">
        {quest}
      </p>
      {phase !== 'running' && (
        <div className="quest-actions">
          <button className="btn primary small" onClick={openTask}>
            {phase === 'done' ? 'New task' : 'Give a task'}
          </button>
          {phase === 'done' && hasReport && (
            <button className="btn small" onClick={() => showReport(true)}>
              Read report
            </button>
          )}
        </div>
      )}
      <AccountRow />
    </div>
  );
}

// Who is logged in. Running agents and chatting need an account.
function AccountRow() {
  const user = useAuth((s) => s.user);
  const { openAuth, logout } = useAuth.getState();
  const signOut = () => {
    disconnectRun();
    useChat.getState().reset();
    useHistory.getState().reset();
    logout();
  };
  return (
    <div className="live-row">
      {user ? (
        <span className="who">
          <b>{user.username}</b>
          <button className="link" onClick={useHistory.getState().openHistory}>
            My runs
          </button>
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
  const night = useSettings((s) => s.night);
  return (
    <div className="top-right">
      <div className="top-buttons">
        <button
          className="btn small menu-btn sky-btn"
          onClick={useSettings.getState().toggleNight}
          aria-label={night ? 'Switch to day' : 'Switch to night'}
          title={night ? 'Day (N)' : 'Night (N)'}
        >
          {night ? '☀' : '☾'}
        </button>
        <button className="btn small menu-btn" onClick={useSettings.getState().openOptions}>
          Menu
        </button>
      </div>
      <Minimap />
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
        <small>The {a.place.toLowerCase()} is on fire and the run has stopped.</small>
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

// End-of-run card: stats, read the report, new task, or close it and go back to the island.
// After closing, the quest card still has the report and "New task" buttons.
function Banner() {
  const open = useRun((s) => s.banner);
  const closeBanner = useRun((s) => s.closeBanner);
  const failed = useRun((s) => s.failed);
  const stats = useRun((s) => s.stats);
  const t = useRun((s) => s.t);
  const openTask = useRun((s) => s.openTask);
  const showReport = useRun((s) => s.showReport);
  const liveReport = useRun((s) => s.liveReport);
  const dialog = useRun((s) => s.dialog);
  if (!open || dialog) return null;
  return (
    <div className="card banner">
      <button className="btn icon close" onClick={closeBanner} aria-label="Close">
        X
      </button>
      <div className="banner-title">{failed ? 'Run stopped' : 'Run complete!'}</div>
      <div className="stats">
        <span><b>{stats.handoffs}</b> handoffs</span>
        <span><b>{stats.tools}</b> tool calls</span>
        <span><b>{stats.errors}</b> {stats.errors === 1 ? 'error' : 'errors'}</span>
        <span><b>{(stats.tokens / 1000).toFixed(1)}k</b> tokens</span>
        <span><b>{Math.round(t)}s</b></span>
      </div>
      <div className="row">
        {liveReport && (
          <button className="btn primary" onClick={() => showReport(true)}>
            Read the report
          </button>
        )}
        <button className="btn" onClick={openTask}>
          New task
        </button>
        <button className="btn" onClick={closeBanner}>
          Back to island
        </button>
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
