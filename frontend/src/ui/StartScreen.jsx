// Title screen shown over the island until you press Play.
import { useRun } from '../store/useRun.js';
import { IS_TOUCH } from '../input/input.js';
import { AGENTS, AGENT_IDS } from '../data/agents.js';

export default function StartScreen() {
  const started = useRun((s) => s.started);
  const play = useRun((s) => s.play);
  const mode = useRun((s) => s.mode);
  if (started) return null;
  return (
    <div className="start">
      <div className="card start-card">
        <div className="logo">
          Agent<span>Verse</span> <em>3D</em>
        </div>
        <p className="tagline">Walk around a tiny island and watch AI agents work together, live.</p>
        <div className="crew">
          {AGENT_IDS.map((id) => (
            <span key={id} style={{ '--c': AGENTS[id].color }}>
              <i />
              {AGENTS[id].name}
            </span>
          ))}
        </div>
        <ul className="howto">
          {IS_TOUCH ? (
            <>
              <li><b>Joystick</b> to walk, or <b>tap</b> the ground</li>
              <li>Walk into a yard to <b>talk</b> to that agent</li>
              <li>Tap an agent in the bottom bar to <b>fast travel</b></li>
              <li>Pinch to zoom</li>
            </>
          ) : (
            <>
              <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · <kbd>Shift</kbd> run · <kbd>Space</kbd> jump</li>
              <li>Walk into a yard to talk · <kbd>E</kbd> talk · <kbd>Esc</kbd> leave</li>
              <li><kbd>1</kbd>–<kbd>4</kbd> fast travel · <kbd>P</kbd> pause · click ground to walk</li>
            </>
          )}
        </ul>
        <button className="btn primary big" onClick={play}>
          ▶ Play
        </button>
        <small className="note">
          {mode === 'live' ? 'Live mode: events come from your backend.' : 'Demo mode: plays a recorded run (mock events).'}
        </small>
      </div>
    </div>
  );
}
