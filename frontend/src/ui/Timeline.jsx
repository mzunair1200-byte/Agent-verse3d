// The workflow timeline: every step of a run, in order.
// Simple version: TimelineList draws a list of events. It is used three ways:
// a panel at the bottom left (big screens), a bottom sheet (phones) and the
// window of an old run opened from "My runs".
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { timelineRows } from '../events/schema.js';
import { useRun } from '../store/useRun.js';
import Panel from './Panel.jsx';

// Same breakpoints as the phone rules in styles.css.
const small = window.matchMedia('(max-width: 700px), (max-height: 500px)');
const watchSize = (onChange) => {
  small.addEventListener('change', onChange);
  return () => small.removeEventListener('change', onChange);
};
const useSmallScreen = () => useSyncExternalStore(watchSize, () => small.matches);

const STATE_LABEL = { running: 'running', ok: 'ok', error: 'error', stopped: 'stopped' };

export function TimelineList({ events, live = false }) {
  const rows = useMemo(() => timelineRows(events, live), [events, live]);
  const ref = useRef(null);
  // Follow the newest step while the run is going.
  useEffect(() => {
    if (live && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [rows, live]);

  return (
    <ol className="timeline" ref={ref}>
      {rows.map((r, i) => (
        <li key={i} title={r.detail}>
          <i style={{ background: r.color }} />
          <span className="tl-t">{r.t.toFixed(1)}s</span>
          <span aria-hidden="true">{r.icon}</span>
          <span className="tl-text">{r.text}</span>
          <span className={`tl-state ${r.state}`}>{STATE_LABEL[r.state]}</span>
        </li>
      ))}
    </ol>
  );
}

function LiveList() {
  const events = useRun((s) => s.timeline);
  const live = useRun((s) => s.phase === 'running');
  return <TimelineList events={events} live={live} />;
}

// Big screens: a foldable panel in the left column.
export function MissionTimeline() {
  const empty = useRun((s) => s.timeline.length === 0);
  const isSmall = useSmallScreen();
  if (empty || isSmall) return null;
  return (
    <Panel name="timeline" title="Timeline" className="timeline-panel">
      <LiveList />
    </Panel>
  );
}

// Phones: a button on the mission card opens the timeline as a bottom sheet.
export function TimelineButton() {
  const empty = useRun((s) => s.timeline.length === 0);
  const isSmall = useSmallScreen();
  const [open, setOpen] = useState(false);
  if (empty || !isSmall) return null;
  return (
    <>
      <button className="btn small tl-open" onClick={() => setOpen(true)}>
        Timeline
      </button>
      {open && createPortal(
        <div className="modal-bg sheet-bg" onClick={() => setOpen(false)}>
          <div className="card modal sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Timeline">
            <div className="modal-head">
              <b>Timeline</b>
              <button className="btn icon" onClick={() => setOpen(false)} aria-label="Close">
                X
              </button>
            </div>
            <LiveList />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
