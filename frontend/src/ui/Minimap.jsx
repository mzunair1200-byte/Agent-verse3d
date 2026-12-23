// A round minimap drawn on a <canvas>. It redraws itself with
// requestAnimationFrame straight from `live` and the store, so React never
// re-renders it 60 times a second.
import { useEffect, useRef } from 'react';
import { AGENTS, AGENT_IDS } from '../data/agents.js';
import { STATUS } from '../data/palette.js';
import { live, IS_TOUCH } from '../input/input.js';
import { useRun } from '../store/useRun.js';

import { ISLAND, SPOTS } from '../world/layout.js';

const R = ISLAND.grass; // island radius in world units

export default function Minimap() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv.getContext('2d');
    const px = IS_TOUCH ? 84 : 112;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = px * dpr;
    cv.style.width = cv.style.height = `${px}px`;
    ctx.scale(dpr, dpr);
    // World → pixels. The island (radius R) plus a 2-unit margin fits in half the canvas.
    // A world point (x, z) is drawn at pixel (c + x*s, c + z*s); the fountain (0, 0) is the centre c.
    const s = px / 2 / (R + 2);
    const c = px / 2;
    let raf;
    const draw = () => {
      const { agents } = useRun.getState();
      ctx.clearRect(0, 0, px, px);
      ctx.save();
      // Turn the map so "up" matches the direction the camera looks (it follows camera drags).
      ctx.translate(c, c);
      ctx.rotate(live.camYaw);
      ctx.translate(-c, -c);
      ctx.fillStyle = '#6ec3e6';
      ctx.beginPath();
      ctx.arc(c, c, c - 1, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#7cc95e';
      ctx.beginPath();
      ctx.arc(c, c, R * s, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#efe4cc';
      ctx.beginPath();
      ctx.arc(c, c, 5.4 * s, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#4fb3dc'; // the pond
      ctx.beginPath();
      ctx.arc(c + SPOTS.pond[0] * s, c + SPOTS.pond[1] * s, 3 * s, 0, 7);
      ctx.fill();
      for (const id of AGENT_IDS) {
        const [x, z] = AGENTS[id].pos;
        const st = agents[id].status;
        const busy = st === 'thinking' || st === 'tool' || st === 'error';
        const pulse = busy ? 1 + Math.sin(performance.now() / 180) * 0.25 : 1;
        ctx.fillStyle = st === 'error' ? STATUS.bad : AGENTS[id].color;
        ctx.strokeStyle = '#2b2440';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c + x * s, c + z * s, 4.5 * pulse, 0, 7);
        ctx.fill();
        ctx.stroke();
        if (st === 'error') {
          // trouble is marked with a shape as well as a colour
          ctx.save();
          ctx.translate(c + x * s, c + z * s);
          ctx.rotate(-live.camYaw); // keep the mark upright while the map turns
          ctx.fillStyle = '#fff';
          ctx.font = '700 9px Nunito, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', 0, 0.5);
          ctx.restore();
        }
      }
      // Player arrow. Position and heading come from `live.player`, which stepPlayer()
      // (world/systems.js) rewrites every frame. It is a plain object, not React state,
      // so reading it here costs nothing. The rotation sign/offset converts the world
      // heading into canvas rotation (the triangle's tip is drawn pointing up).
      const { x, z, ry } = live.player;
      ctx.save();
      ctx.translate(c + x * s, c + z * s);
      ctx.rotate(-ry + Math.PI);
      ctx.fillStyle = '#ffcf3f';
      ctx.strokeStyle = '#2b2440';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 4.5);
      ctx.lineTo(-4.5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="minimap" aria-label="Minimap" />;
}
