// The controls list. Shown on the start screen and in the Options panel,
// so it lives in one place.
import { IS_TOUCH } from '../input/input.js';

export default function Controls() {
  return (
    <ul className="howto">
      {IS_TOUCH ? (
        <>
          <li><b>Joystick</b> to walk, or <b>tap</b> the ground</li>
          <li>Tap the <b>jump</b> button to jump</li>
          <li>Walk up to an agent, then tap <b>Talk</b></li>
          <li>Tap an agent in the bottom bar to <b>fast travel</b></li>
          <li><b>Drag</b> to turn the camera · pinch to zoom · <b>☾</b> for night · <b>Menu</b> for options</li>
        </>
      ) : (
        <>
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · <kbd>Shift</kbd> run · <kbd>Space</kbd> jump</li>
          <li>Walk up to an agent · <kbd>E</kbd> talk · <kbd>Esc</kbd> leave</li>
          <li><b>Drag</b> to turn the camera · wheel to zoom · <kbd>C</kbd> reset view</li>
          <li><kbd>1</kbd>–<kbd>4</kbd> fast travel · click ground to walk</li>
          <li><kbd>R</kbd> new task (when idle) · <kbd>N</kbd> day / night · <kbd>H</kbd> options · <kbd>P</kbd> present</li>
        </>
      )}
    </ul>
  );
}
