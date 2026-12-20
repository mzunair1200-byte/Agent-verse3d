// The recorded demo: replays a saved real run through the normal ingest(), with
// the original timing. No login, no backend, no Groq: it works when they don't.
// Simple version: one timer per event. Anything that ends the demo (Stop, a new
// real run, log out) clears `demo` in the store, and that cancels the timers.
import { useRun } from '../store/useRun.js';
import recording from '../data/demoRun.json';

let timers = [];

export function playDemo() {
  const s = useRun.getState();
  if (s.phase === 'running') return; // never talk over a run in progress
  s.beginTask(recording.task);
  useRun.setState({ demo: true, link: null, report: false, dialog: null, startedAt: Date.parse(recording.recordedAt) });
  timers = recording.events.map((ev) => setTimeout(() => useRun.getState().ingest(ev), ev.t * 1000));
}

export const stopDemo = () => useRun.getState().clearRun();

useRun.subscribe((s, before) => {
  if (before.demo && !s.demo) {
    timers.forEach(clearTimeout);
    timers = [];
  }
});
