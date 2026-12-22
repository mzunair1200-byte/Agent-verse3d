// The yellow arrow at the player's feet while the guide for new players is on.
//
// Simple version: it lies on the ground just in front of the player and always points at the
// next place to go: the fountain first, then the robot that is working. Close by, it hides.
import * as THREE from 'three';
import { robotToVisit, useGuide } from '../store/useGuide.js';
import { useRun } from '../store/useRun.js';
import { useSettings } from '../store/useSettings.js';
import { INK } from './toolkit.js';

const AWAY = 1.9; // metres from the player
const NEAR_ROBOT = 4.5; // this close you can see the robot yourself
const RIM = 3.4; // the arrow stays outside the fountain's rim, or you could not see it
const AROUND = 4.4; // walk around the fountain at this distance from its middle

/** Make the arrow. Returns update(time), called every frame; `atFountain` is the fountain's radius. */
export function createGuideArrow(world, atFountain) {
  const arrow = new THREE.Group();
  arrow.visible = false;
  world.root.add(arrow);
  arrow.add(flat(0.13, INK, 0), flat(0, '#ffcf3f', 0.02));

  return function update(time) {
    const { step, go } = useGuide.getState();
    const run = useRun.getState();
    const { x, z } = world.body;
    arrow.visible = false;
    if (!step || step === 'ready' || !run.revealed) return;
    const toFountain = step !== 'visit';
    if (step === 'walk' && Math.hypot(x, z) < atFountain) return void go('task');
    if (run.dialog || useSettings.getState().presentation) return;

    const goal = toFountain ? { x: 0, z: 0 } : world.stations[robotToVisit(run.agents)].npcPos;
    if (Math.hypot(goal.x - x, goal.z - z) < (toFountain ? atFountain : NEAR_ROBOT)) return;
    const next = toFountain ? goal : aroundFountain(x, z, goal);
    const angle = Math.atan2(next.x - x, next.z - z);
    const d = AWAY + 0.18 * Math.sin(time * 5); // a small nudge forward, again and again
    arrow.position.set(x + Math.sin(angle) * d, 0, z + Math.cos(angle) * d);
    if (arrow.position.length() < RIM) arrow.position.setLength(RIM);
    arrow.position.y = 0.2;
    arrow.rotation.y = angle;
    arrow.visible = true;
  };
}

// Is the fountain in the middle of the straight line to `goal`? Then point past its side first.
function aroundFountain(x, z, goal) {
  const dx = goal.x - x;
  const dz = goal.z - z;
  const len2 = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, -(x * dx + z * dz) / len2)); // where the line comes closest to the middle
  let px = x + dx * t;
  let pz = z + dz * t;
  const d = Math.hypot(px, pz);
  if (d > AROUND - 0.6 || t === 0) return goal; // far enough past it, or already behind us
  if (d < 0.05) [px, pz] = [-dz, dx]; // straight through the middle: either side will do
  const k = AROUND / Math.hypot(px, pz);
  return { x: px * k, z: pz * k };
}

// An arrow lying on the ground, pointing to +z. `grow` makes the bigger dark one under it (the outline).
function flat(grow, color, y) {
  const g = grow;
  const s = new THREE.Shape();
  s.moveTo(0, 0.75 + g * 1.6);
  s.lineTo(0.62 + g * 1.7, -0.05 - g);
  s.lineTo(0.24 + g, -0.05 - g);
  s.lineTo(0.24 + g, -0.6 - g);
  s.lineTo(-0.24 - g, -0.6 - g);
  s.lineTo(-0.24 - g, -0.05 - g);
  s.lineTo(-0.62 - g * 1.7, -0.05 - g);
  s.closePath();
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), mat);
  m.position.y = y;
  return m;
}
