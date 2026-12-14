// Touch controls for phones: a virtual joystick (bottom-left) and a jump
// button (bottom-right). They write into the shared `input` object, exactly
// like the keyboard does, so the game loop does not care which one you use.
import { useRef, useState } from 'react';
import { input } from '../input/input.js';
import { useRun } from '../store/useRun.js';

const RADIUS = 46; // how far the knob can travel, in px

export default function Joystick() {
  const dialog = useRun((s) => s.dialog);
  const started = useRun((s) => s.started);
  const base = useRef(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef(null); // pointerId currently driving the stick

  const update = (e) => {
    const r = base.current.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      dx = (dx / d) * RADIUS;
      dy = (dy / d) * RADIUS;
    }
    setKnob({ x: dx, y: dy });
    input.joy.x = dx / RADIUS;
    input.joy.y = -dy / RADIUS; // screen up = walk forward
    input.joy.active = d > 6;
  };
  const end = () => {
    active.current = null;
    setKnob({ x: 0, y: 0 });
    Object.assign(input.joy, { x: 0, y: 0, active: false });
  };

  if (!started || dialog) return null;
  return (
    <>
      <div
        ref={base}
        className="joy"
        onPointerDown={(e) => {
          active.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e);
        }}
        onPointerMove={(e) => active.current === e.pointerId && update(e)}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <div className="joy-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>
      <button
        className="jump-btn"
        onPointerDown={(e) => {
          e.preventDefault();
          input.jump = true;
        }}
        aria-label="Jump"
      >
        ⤒
      </button>
    </>
  );
}
