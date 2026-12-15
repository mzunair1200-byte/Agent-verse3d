// "My runs": every task you gave the agents, newest first. Open a run to read
// its report again, or delete it.
import { useHistory } from '../store/useHistory.js';

const STATUS = { done: 'Done', error: 'Error', stopped: 'Stopped', running: 'Running' };

// "Today 14:05", "Yesterday 09:30" or "12 Dec 2026, 18:20".
function when(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}, ${time}`;
}

export default function HistoryPanel() {
  const open = useHistory((s) => s.open);
  const runs = useHistory((s) => s.runs);
  const loading = useHistory((s) => s.loading);
  const error = useHistory((s) => s.error);
  const busyId = useHistory((s) => s.busyId);
  const { closeHistory, view, remove } = useHistory.getState();
  if (!open) return null;

  return (
    <div className="modal-bg" onClick={closeHistory}>
      <div className="card modal history" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <b>My runs</b>
          <button className="btn icon" onClick={closeHistory} aria-label="Close">
            X
          </button>
        </div>
        <div className="history-body">
          {error && <p className="history-error">{error}</p>}
          {loading ? (
            <p className="history-empty">Loading…</p>
          ) : runs.length === 0 ? (
            <p className="history-empty">No runs yet. Step on the fountain to give the agents a task.</p>
          ) : (
            <ul className="runs">
              {runs.map((r) => (
                <li key={r.id} className="run-row">
                  <div className="run-info">
                    <b title={r.task}>{r.task}</b>
                    <small>
                      <span className={`pill ${r.status}`}>{STATUS[r.status] ?? r.status}</span>
                      {when(r.created_at)}
                      {r.status !== 'running' && <> · {Math.round(r.seconds)}s · {(r.tokens / 1000).toFixed(1)}k tokens</>}
                    </small>
                  </div>
                  <div className="run-actions">
                    <button className="btn small primary" disabled={busyId === r.id} onClick={() => view(r.id)}>
                      {r.has_report ? 'Open' : 'Details'}
                    </button>
                    <button
                      className="btn small danger"
                      disabled={busyId === r.id || r.status === 'running'}
                      onClick={() => remove(r.id)}
                      aria-label={`Delete run: ${r.task}`}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
