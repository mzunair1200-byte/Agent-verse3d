// "What should the agents work on?": the window that starts a run.
// Any task works. The four agents (Planner → Researcher → Analyst → Writer) take it from there.
import { useEffect, useRef, useState } from 'react';
import { useRun } from '../store/useRun.js';
import { submitTask } from '../events/socket.js';

const EXAMPLES = [
  'Compare solar and wind power for a small town',
  'Plan a 3-day study schedule for my exams',
  'Explain how vaccines work to a 10-year-old',
  'Pros and cons of learning Rust vs Go',
];

export default function TaskModal() {
  const open = useRun((s) => s.taskOpen);
  const closeTask = useRun((s) => s.closeTask);
  const [text, setText] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);

  if (!open) return null;

  const submit = (e) => {
    e.preventDefault();
    if (submitTask(text)) setText('');
  };

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && closeTask()}>
      <form className="card task-modal" onSubmit={submit} aria-label="Give the agents a task">
        <button type="button" className="btn icon close" onClick={closeTask} aria-label="Close">
          ✕
        </button>
        <h2>What should the agents work on?</h2>
        <p className="task-hint">Anything you could ask a small team: a comparison, a plan, an explanation, a short report.</p>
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
            <button type="button" key={ex} className="chip" onClick={() => setText(ex)}>
              {ex}
            </button>
          ))}
        </div>
        <button className="btn primary" disabled={!text.trim()}>
          ▶ Run the agents
        </button>
      </form>
    </div>
  );
}
