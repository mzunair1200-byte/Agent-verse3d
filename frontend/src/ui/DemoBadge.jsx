// Stays on screen for as long as a recorded run is shown, above every window,
// so nobody can mistake it for the AI working live.
import { stopDemo } from '../events/demo.js';
import { useRun } from '../store/useRun.js';

export default function DemoBadge() {
  const demo = useRun((s) => s.demo);
  if (!demo) return null;
  return (
    <div className="demo-badge" role="status">
      <span>Recorded demo, not live AI</span>
      <button className="btn small" onClick={stopDemo}>
        Stop
      </button>
    </div>
  );
}
