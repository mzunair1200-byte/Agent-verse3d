// The heads-up display: everything drawn in HTML on top of the 3D canvas.
// Each piece subscribes only to the bit of the store it needs, so a change
// in one agent does not re-render the whole HUD.
import { AgentLogo } from './Logo.jsx';
import { useEffect } from 'react';
import { AGENTS, AGENT_IDS, STATUS_LABEL } from '../data/agents.js';
import { describe, toolName } from '../events/schema.js';
import { input, IS_TOUCH } from '../input/input.js';
import { submitTask } from '../events/socket.js';
import { playDemo } from '../events/demo.js';
import { useRun } from '../store/useRun.js';
import Minimap from './Minimap.jsx';
import TopBar from './TopBar.jsx';
import AgentsPanel from './AgentsPanel.jsx';
import Panel from './Panel.jsx';
import Analytics from './Analytics.jsx';
import { MissionTimeline, TimelineButton } from './Timeline.jsx';
import Guide from './Guide.jsx';
import { useGuide } from '../store/useGuide.js';

export default function Hud() {
  const started = useRun((s) => s.started);
  if (!started) return null;
  return (
    <div className="hud">
      <TopBar />
      <div className="left-col">
        <Guide />
        <MissionCard />
        <AgentsPanel />
        <MissionTimeline />
      </div>
      <TopRight />
      <Toast />
      <Banner />
      <TalkPrompt />
      <Hotbar />
    </div>
  );
}

// What is happening, what you should do next, and the numbers for this run.
function MissionCard() {
  const task = useRun((s) => s.task);
  const phase = useRun((s) => s.phase);
  const link = useRun((s) => s.link);
  const failed = useRun((s) => s.failed);
  const notice = useRun((s) => s.notice);
  const last = useRun((s) => s.last);
  const openTask = useRun((s) => s.openTask);
  const hasReport = useRun((s) => !!s.liveReport);
  const showReport = useRun((s) => s.showReport);
  const guided = useGuide((s) => !!s.step);
  // The connection dropped or never opened: offer a way on.
  const lost = phase !== 'running' && (link === 'error' || link === 'disconnected') && !!task && phase !== 'done';

  let quest;
  if (phase === 'running') quest = last ? describe(last) : 'Starting the agents…';
  else if (notice) quest = notice;
  else if (failed) quest = 'The run stopped because of an error. Try again with a new task.';
  else if (phase === 'done') quest = 'Run complete! Read the report.';
  else if (lost) quest = "Connection lost. Is the backend running?";
  else if (link === 'error' || link === 'disconnected') quest = "Can't reach the backend. Is it running?";
  else if (guided) return null; // the guide's card says what to do
  else quest = 'Walk to the fountain and give the agents a task';

  return (
    <Panel name="mission" title="Mission" className={`mission ${notice || lost || failed ? 'trouble' : ''}`}>
      {/* Only shown on narrow screens, where the top bar has no room for the title. */}
      {task && <h1>{task}</h1>}
      <p className="quest-line">{quest}</p>
      {(phase !== 'idle' || last) && <Summary />}
      <TimelineButton />
      {lost && (
        <div className="quest-actions">
          <button className="btn primary small" onClick={() => submitTask(task)}>
            Retry
          </button>
          <button className="btn small" onClick={playDemo}>
            Play recorded demo
          </button>
        </div>
      )}
      {phase !== 'running' && !lost && (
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
    </Panel>
  );
}

// The mission summary strip. Every number comes from the run's events.
function Summary() {
  const stats = useRun((s) => s.stats);
  const t = useRun((s) => s.t);
  const items = [
    ['agents', AGENT_IDS.length],
    ['handoffs', stats.handoffs],
    ['tools', stats.tools],
    ['tokens', `${(stats.tokens / 1000).toFixed(1)}k`],
    ['time', `${Math.round(t)}s`],
  ];
  return (
    <dl className="summary">
      {items.map(([label, value]) => (
        <div key={label}>
          <dd>{value}</dd>
          <dt>{label}</dt>
        </div>
      ))}
    </dl>
  );
}

function TopRight() {
  return (
    <div className="top-right">
      <Minimap />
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
          {a.name} hit an error{toast.tool ? ` in ${toolName(toast.tool)}` : ''}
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
  const events = useRun((s) => s.timeline);
  const openTask = useRun((s) => s.openTask);
  const showReport = useRun((s) => s.showReport);
  const liveReport = useRun((s) => s.liveReport);
  const dialog = useRun((s) => s.dialog);
  // What went wrong, if anything: the card has to say why the run stopped.
  const problem = failed ? events.find((e) => e.type === 'error')?.text : null;
  if (!open || dialog) return null;
  return (
    <div className="card banner">
      <button className="btn icon close" onClick={closeBanner} aria-label="Close">
        X
      </button>
      <div className="banner-title">{failed ? 'Run stopped' : 'Run complete!'}</div>
      {problem && <p className="banner-why">{problem}</p>}
      <Analytics events={events} />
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
      <AgentLogo id={id} size={30} className="slot-dot" />
      <b>{a.name}</b>
      <small>{STATUS_LABEL[status]}</small>
    </button>
  );
}
