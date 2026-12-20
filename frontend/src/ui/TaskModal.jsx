// "What should the agents work on?": the window that starts a run.
// Any task works. The four agents (Planner → Researcher → Analyst → Writer) take it from there.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useRun } from '../store/useRun.js';
import { submitTask } from '../events/socket.js';
import { playDemo } from '../events/demo.js';
import { MISSIONS, EXAMPLES } from '../data/missions.js';

export default function TaskModal() {
  const open = useRun((s) => s.taskOpen);
  const closeTask = useRun((s) => s.closeTask);
  const [text, setText] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);

  if (!open) return null;

  // A template placeholder still in the text, e.g. "[topic]". Running it like
  // that would waste a run, so the button waits until it is replaced.
  const unfilled = MISSIONS.map((m) => m.slot).find((slot) => text.includes(slot));

  // Fill the box with a template and select its placeholder, so typing replaces it.
  const pick = (mission) => {
    flushSync(() => setText(mission.prompt)); // the textarea must hold the text before we select in it
    const start = mission.prompt.indexOf(mission.slot);
    ref.current.focus();
    ref.current.setSelectionRange(start, start + mission.slot.length);
  };

  const submit = (e) => {
    e.preventDefault();
    if (unfilled) return;
    if (submitTask(text)) setText('');
  };

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && closeTask()}>
      <form className="card task-modal" onSubmit={submit} aria-label="Give the agents a task">
        <button type="button" className="btn icon close" onClick={closeTask} aria-label="Close">
          X
        </button>
        <h2>What should the agents work on?</h2>
        <p className="task-hint">Ask for anything: a plan, a comparison, an explanation or a short report.</p>
        <div className="templates">
          {MISSIONS.map((m) => (
            <button type="button" key={m.id} className="template" onClick={() => pick(m)}>
              <span className="template-icon" aria-hidden="true">{m.icon}</span>
              <b>{m.title}</b>
              <small>{m.blurb}</small>
            </button>
          ))}
        </div>
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeTask();
            else if (e.key === 'Enter' && !e.shiftKey) submit(e); // Shift+Enter = new line
          }}
          placeholder="Describe your task…"
          maxLength={500}
          rows={3}
          aria-label="Task"
        />
        <div className="chips">
          {EXAMPLES.map((ex) => (
            <button type="button" key={ex.task} className="chip" onClick={() => setText(ex.task)}>
              {ex.label}
            </button>
          ))}
        </div>
        {unfilled && <p className="task-hint">Replace {unfilled} with your own words to run.</p>}
        <button className="btn primary" disabled={!text.trim() || Boolean(unfilled)}>
          Run the agents
        </button>
        <button type="button" className="link" onClick={playDemo}>
          Play recorded run
        </button>
      </form>
    </div>
  );
}
