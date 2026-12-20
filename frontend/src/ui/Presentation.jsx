// Presentation mode (key P): while it is on, the camera goes to whoever starts
// working and the report opens by itself. What is hidden on screen is all CSS
// (".app.presentation" in styles.css). Draws nothing.
import { useEffect } from 'react';
import { bus } from '../events/bus.js';
import { input } from '../input/input.js';
import { useRun } from '../store/useRun.js';
import { useSettings } from '../store/useSettings.js';

const REPORT_DELAY = 2000; // let the confetti be seen first

export default function Presentation() {
  const on = useSettings((s) => s.presentation);
  useEffect(() => {
    if (!on) return undefined;
    let timer;
    const offStart = bus.on('agent_start', (ev) => {
      input.travel = ev.agent; // the same hop as keys 1-4
    });
    const offDone = bus.on('run_done', () => {
      timer = setTimeout(() => {
        const s = useRun.getState();
        if (s.phase === 'done' && s.liveReport) s.showReport(true);
      }, REPORT_DELAY);
    });
    return () => {
      offStart();
      offDone();
      clearTimeout(timer);
    };
  }, [on]);
  return null;
}
