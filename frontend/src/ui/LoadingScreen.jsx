// The loading screen, shown over the island while the Blender models download.
//
// Simple version: a sunny sky, the logo island bobbing in the middle and the four agent badges
// circling it. Each badge lights up (with a little pop) when that agent's robot has really
// arrived, and the bar shows real progress (store/useLoad.js). It stays at least ~1.8 s so it never
// just flashes, and it gives up waiting after 12 s (slow connection): the models then swap in by
// themselves, like they always did. The static splash in index.html looks the same, so the page
// goes from "splash" to "loading screen" without a visible jump.
import { useEffect, useRef, useState } from 'react';
import { AGENTS, AGENT_IDS } from '../data/agents.js';
import { useLoad } from '../store/useLoad.js';
import { AgentLogo, BrandMark, Wordmark } from './Logo.jsx';

const MIN_MS = 1800;
const MAX_MS = 12000;

const TIPS = [
  'Step on the fountain to give the four agents a task.',
  'Drag to turn the camera. Press C to put it back.',
  'Press E next to a robot to talk to it.',
  'Press N for night: stars, moon and fireflies.',
  'Keys 1-4 fly you straight to an agent.',
  'The paper planes are real handoffs between agents.',
  'Wade into the pond. It splashes!',
];

export default function LoadingScreen() {
  const total = useLoad((s) => s.total);
  const done = useLoad((s) => s.done);
  const last = useLoad((s) => s.last);
  const robots = useLoad((s) => s.robots);
  const [phase, setPhase] = useState('on'); // on -> leaving -> gone
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  const since = useRef(performance.now());
  const ready = total > 0 && done >= total;

  useEffect(() => {
    const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 2800);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const wait = ready ? Math.max(0, MIN_MS - (performance.now() - since.current)) : MAX_MS;
    const id = setTimeout(() => setPhase('leaving'), wait);
    return () => clearTimeout(id);
  }, [ready]);

  useEffect(() => {
    if (phase !== 'leaving') return undefined;
    const id = setTimeout(() => setPhase('gone'), 700);
    return () => clearTimeout(id);
  }, [phase]);

  if (phase === 'gone') return null;
  const pct = phase === 'leaving' ? 100 : total ? Math.max(8, Math.round((done / total) * 100)) : 8;
  const status = ready ? 'All set!' : last ? `Loaded the ${last}` : 'Raising the island…';

  return (
    <div className={`loading ${phase}`} role="status" aria-live="polite">
      <div className="ld-clouds" aria-hidden="true">
        <i /><i /><i />
      </div>
      <svg className="ld-plane" viewBox="0 0 64 40" aria-hidden="true">
        <path d="M2 18 L62 2 L40 38 L30 24 Z" fill="#fff" stroke="#2b2440" strokeWidth="3" strokeLinejoin="round" />
        <path d="M30 24 L62 2" fill="none" stroke="#2b2440" strokeWidth="3" strokeLinecap="round" />
      </svg>

      <div className="ld-stage">
        <div className="ld-ring" aria-hidden="true">
          {AGENT_IDS.map((id, i) => (
            <span key={id} className={`ld-orbit o${i} ${robots[id] ? 'lit' : ''}`} style={{ '--c': AGENTS[id].color }}>
              <span className="ld-badge">
                <AgentLogo id={id} size={46} />
              </span>
            </span>
          ))}
        </div>
        <BrandMark size={170} alive className="ld-mark" />
      </div>

      <Wordmark className="ld-title" />
      <div className="ld-bar" aria-label={`Loading, ${pct} percent`}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <p className="ld-status">{status}</p>
      <p className="ld-tip" key={tip}>
        <b>Tip</b> {TIPS[tip]}
      </p>
    </div>
  );
}
