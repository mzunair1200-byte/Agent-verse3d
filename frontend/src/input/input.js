// Shared input state. Keyboard, touch joystick and taps all write here;
// the game loop reads it every frame. A plain object (not React state)
// because it changes 60 times a second and nothing needs to re-render.
import { useEffect } from 'react';
import { AGENT_IDS } from '../data/agents.js';
import { useRun } from '../store/useRun.js';
import { useSettings } from '../store/useSettings.js';
import { useHistory } from '../store/useHistory.js';

export const input = {
  keys: new Set(), // keys held down, lower-case
  joy: { x: 0, y: 0, active: false }, // touch joystick, -1..1 (y = forward)
  jump: false, // one-shot
  tap: null, // {x, z} ground point to walk to
  travel: null, // agent id to fast-travel to (one-shot)
  respawn: false, // "I'm stuck": go back to the plaza (one-shot)
  zoom: 1, // camera distance multiplier
  cam: { yaw: 0, pitch: 0, dragging: false }, // camera orbit added by dragging (radians); C resets
};

// Values the 3D loop publishes for the HUD (minimap) without React renders.
// camYaw: which way the camera looks from (radians, 0 = from +z), so the minimap can turn with it.
export const live = { player: { x: -3.5, z: 4.5, ry: 0.6 }, camYaw: Math.atan2(0.32, 0.72) };

// Phones and tablets: a coarse pointer, or a touch screen on a small display.
export { IS_TOUCH } from './device.js';

export function useKeyboard() {
  useEffect(() => {
    const down = (e) => {
      // Typing in a form (login, sign up): the game must not react to those keys.
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      const s = useRun.getState();
      if (!s.started) {
        if (k === 'enter' || k === ' ') s.play();
        return;
      }
      const opts = useSettings.getState();
      if (k === 'h') return opts.toggleOptions();
      if (k === 'n') return opts.toggleNight(); // day / night
      if (k === 'p') return opts.togglePresentation();
      if (k === 'c') {
        input.cam.yaw = input.cam.pitch = 0; // back to the normal camera angle
        return;
      }
      if (opts.optionsOpen) {
        if (k === 'escape') opts.closeOptions();
        return; // the game ignores keys while the options panel is open
      }
      // History panel or an old report open: Esc closes the top one, other keys do nothing.
      const hist = useHistory.getState();
      if (hist.viewing || hist.open) {
        if (k === 'escape') (hist.viewing ? hist.closeView() : hist.closeHistory());
        return;
      }
      input.keys.add(k);
      if (k === ' ') input.jump = true;
      if (k === 'e') s.openDialog();
      if (k === 'escape') (s.taskOpen ? s.closeTask() : s.report ? s.showReport(false) : s.dialog ? s.closeDialog() : s.banner ? s.closeBanner() : opts.presentation && opts.togglePresentation());
      if (k === 'r' && (s.phase === 'done' || s.phase === 'idle')) s.openTask();
      if (['1', '2', '3', '4'].includes(k)) input.travel = AGENT_IDS[Number(k) - 1];
    };
    const up = (e) => input.keys.delete(e.key.toLowerCase());
    const clear = () => input.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, []);
}
