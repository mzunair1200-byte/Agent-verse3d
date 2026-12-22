// Options and help panel: sound, quality, "I'm stuck" respawn, and the
// controls list. Opened with the Menu button (top right) or the H key.
import { playDemo } from '../events/demo.js';
import { input } from '../input/input.js';
import { useGuide } from '../store/useGuide.js';
import { useRun } from '../store/useRun.js';
import { useSettings } from '../store/useSettings.js';
import Controls from './Controls.jsx';

export default function OptionsPanel() {
  const open = useSettings((s) => s.optionsOpen);
  const sound = useSettings((s) => s.sound);
  const quality = useSettings((s) => s.quality);
  const autoLow = useSettings((s) => s.autoLow);
  const night = useSettings((s) => s.night);
  const setNight = useSettings((s) => s.setNight);
  const presentation = useSettings((s) => s.presentation);
  const running = useRun((s) => s.phase === 'running');
  const { setSound, setQuality, closeOptions } = useSettings.getState();
  if (!open) return null;

  const demo = () => {
    closeOptions();
    playDemo();
  };

  const guide = () => {
    closeOptions();
    useGuide.getState().restart();
  };

  const unstuck = () => {
    input.respawn = true; // the game loop moves the player back to the plaza
    closeOptions();
  };

  return (
    <div className="modal-bg" onClick={closeOptions}>
      <div className="card modal options" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <b>Options and help</b>
          <button className="btn icon" onClick={closeOptions} aria-label="Close">
            X
          </button>
        </div>
        <div className="options-body">
          <Row label="Sound" hint="Sound effects and music">
            <Toggle
              value={sound}
              options={[[true, 'On'], [false, 'Off']]}
              onChange={setSound}
            />
          </Row>
          <Row label="Quality" hint={autoLow ? 'Lowered for now: this device was running under 24 frames a second' : 'Low turns off shadows and some effects'}>
            <Toggle
              value={quality}
              options={[['high', 'High'], ['low', 'Low']]}
              onChange={setQuality}
            />
          </Row>
          <Row label="Time of day" hint="Night: stars, glowing lamps, fireflies">
            <Toggle
              value={night}
              options={[[false, 'Day'], [true, 'Night']]}
              onChange={setNight}
            />
          </Row>
          <Row label="Presentation" hint="Clean screen, camera follows the work (P)">
            <button className="btn small" onClick={useSettings.getState().togglePresentation}>
              {presentation ? 'Turn off' : 'Turn on'}
            </button>
          </Row>
          <Row label="Demo" hint="Replay a saved run, no login or backend needed">
            <button className="btn small" onClick={demo} disabled={running}>
              Play recorded run
            </button>
          </Row>
          <Row label="New here?" hint="Three small steps to get going">
            <button className="btn small" onClick={guide}>Show guide</button>
          </Row>
          <Row label="Stuck?" hint="Go back to the plaza">
            <button className="btn small" onClick={unstuck}>I'm stuck</button>
          </Row>
          <h3>Controls</h3>
          <Controls />
        </div>
      </div>
    </div>
  );
}

function Row({ label, hint, children }) {
  return (
    <div className="opt-row">
      <div>
        <b>{label}</b>
        <small>{hint}</small>
      </div>
      {children}
    </div>
  );
}

// A two-button segmented switch.
function Toggle({ value, options, onChange }) {
  return (
    <div className="seg" role="group">
      {options.map(([v, text]) => (
        <button
          key={String(v)}
          className={v === value ? 'on' : ''}
          aria-pressed={v === value}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
