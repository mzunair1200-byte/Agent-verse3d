// The card for new players: one small step at a time (store/useGuide.js decides which).
import { useEffect } from 'react';
import { useAuth } from '../auth/useAuth.js';
import { AGENTS } from '../data/agents.js';
import { playDemo } from '../events/demo.js';
import { input, IS_TOUCH } from '../input/input.js';
import { robotToVisit, useGuide } from '../store/useGuide.js';
import { useRun } from '../store/useRun.js';

const STEPS = ['walk', 'task', 'visit'];
const GOODBYE_MS = 9000; // the last card leaves by itself

export default function Guide() {
  const step = useGuide((s) => s.step);
  const close = useGuide((s) => s.close);
  const revealed = useRun((s) => s.revealed); // wait until the island has grown
  const dialog = useRun((s) => s.dialog);
  const shown = step && revealed && !(step === 'ready' && dialog); // the goodbye waits until the dialog is closed

  useEffect(() => {
    if (step !== 'ready' || !shown) return undefined;
    const id = setTimeout(close, GOODBYE_MS);
    return () => clearTimeout(id);
  }, [step, shown, close]);

  if (!shown) return null;
  const n = STEPS.indexOf(step);
  const Step = { walk: Walk, task: Task, visit: Visit, ready: Ready }[step];
  return (
    <section className={`card guide ${step}`} aria-label="Getting started">
      <div className="guide-head">
        <span className="guide-dots" aria-hidden="true">
          {STEPS.map((s, i) => (
            <i key={s} className={n < 0 || i < n ? 'done' : i === n ? 'now' : ''} />
          ))}
        </span>
        <span>{n < 0 ? 'All done' : `Step ${n + 1} of ${STEPS.length}`}</span>
        {n >= 0 && (
          <button className="link" onClick={close}>
            Skip
          </button>
        )}
      </div>
      <div key={step} className="guide-body" role="status">
        <Step />
      </div>
    </section>
  );
}

function Walk() {
  return (
    <>
      <b>Walk to the fountain</b>
      <p>
        {IS_TOUCH ? 'Use the joystick, or tap the ground.' : (
          <>
            <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or click the ground.
          </>
        )}{' '}
        The yellow arrow shows the way.
      </p>
    </>
  );
}

function Task() {
  const user = useAuth((s) => s.user);
  const openTask = useRun((s) => s.openTask);
  return (
    <>
      <b>Give the agents a task</b>
      <p>
        {user
          ? 'Ask for anything. The four agents work on it together.'
          : 'Your own task needs an account. Or watch a sample run first, no account needed.'}
      </p>
      <div className="quest-actions">
        <button className="btn primary small" onClick={user ? openTask : playDemo}>
          {user ? 'Give a task' : 'Watch a sample run'}
        </button>
        <button className="btn small" onClick={user ? playDemo : openTask}>
          {user ? 'Watch a sample' : 'My own task'}
        </button>
      </div>
    </>
  );
}

function Visit() {
  const id = useRun((s) => robotToVisit(s.agents));
  const busy = useRun((s) => ['thinking', 'tool'].includes(s.agents[id].status));
  const near = useRun((s) => s.near);
  if (near) {
    return (
      <>
        <b>Talk to the {AGENTS[near].name}</b>
        <p>{IS_TOUCH ? 'Tap the Talk button' : <>Press <kbd>E</kbd></>} to see what it is thinking.</p>
      </>
    );
  }
  return (
    <>
      <b>Visit the {AGENTS[id].name}</b>
      <p>{busy ? 'It is working right now.' : 'It has a part in every task.'} Follow the arrow to its yard.</p>
      <div className="quest-actions">
        <button className="btn primary small" onClick={() => (input.travel = id)}>
          Take me there
        </button>
      </div>
    </>
  );
}

function Ready() {
  const close = useGuide((s) => s.close);
  return (
    <>
      <b>You know the way now</b>
      <p>
        When the agents are done, their report opens from the Mission card.{' '}
        {IS_TOUCH ? 'All controls are in Menu.' : <>Press <kbd>H</kbd> for all controls.</>}
      </p>
      <div className="quest-actions">
        <button className="btn primary small" onClick={close}>
          Got it
        </button>
      </div>
    </>
  );
}
