// The per-frame game logic, split into small "systems" that Game.jsx calls
// in order every frame:
//   stepPlayer      input → movement, collisions, jumping, walk animation
//   stepProps       the player shoves physics props; physics steps; lost props respawn
//   stepNature      trees and bushes wobble when bumped (and drop leaves)
//   stepZones       which agent's yard are we in? (shows the talk prompt)
//   animateStations robots + station props react to each agent's status
//   stepCamera      smooth follow camera, hides trees that block the view, moves the sun
import * as THREE from 'three';
import { AGENT_IDS } from '../data/agents.js';
import { STATUS } from '../data/palette.js';
import { bus } from '../events/bus.js';
import { input, live } from '../input/input.js';
import { useRun } from '../store/useRun.js';
import { ISLAND, SPAWN, ROBOT, MAGNIFIER_Y } from './layout.js';
import { animateRobot } from './robots.js';
import { animatePlayer, bumpRobot } from './models.js';

const ISLAND_R = ISLAND.walk; // you can walk up to the beach, not into the sea
const PLAYER_R = 0.45;
const SPEED = 6.5;
const RUN_SPEED = 9.5;
const GRAVITY = 24;
const ZONE_R = 4.4; // distance from a robot that counts as "in its yard"
export const FOUNTAIN_R = 3.9;
const PLAYER_MASS = 3; // how "heavy" the player feels when pushing props (kg-ish)

const tmp = new THREE.Vector3();

// Ground-plane forward/right of the camera, so "up" on the stick is "away from me".
function cameraAxes(camera, target) {
  const fx = target.x - camera.position.x;
  const fz = target.z - camera.position.z;
  const l = Math.hypot(fx, fz) || 1;
  return { fx: fx / l, fz: fz / l, rx: -fz / l, rz: fx / l };
}

// Push a circle out of every static collider and keep it on the island.
function resolve(p, r, colliders) {
  for (const c of colliders) {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + r;
    if (d < min && d > 1e-4) {
      p.x = c.x + (dx / d) * min;
      p.z = c.z + (dz / d) * min;
    }
  }
  const d = Math.hypot(p.x, p.z);
  if (d > ISLAND_R - r) {
    p.x *= (ISLAND_R - r) / d;
    p.z *= (ISLAND_R - r) / d;
    return true; // hit the edge
  }
  return false;
}

/**
 * Cartoon touches on the whole character (Blender or code-made):
 *   squash  a spring on the height: landing pushes it down, it bounces back (a bit
 *           wider while short, so the body keeps its volume)
 *   lean    tilt into turns, like a bike: faster + sharper turn = more lean
 */
const BASE_SCALE = 1.1; // player.js scales the explorer up a little
function squashAndLean(p, b, dt, teleported) {
  const s = (p.squash ??= { x: 0, v: 0 });
  s.v += (-220 * s.x - 14 * s.v) * dt;
  s.x = THREE.MathUtils.clamp(s.x + s.v * dt, -0.3, 0.3);
  p.root.scale.set(BASE_SCALE * (1 - s.x * 0.5), BASE_SCALE * (1 + s.x), BASE_SCALE * (1 - s.x * 0.5));

  const turn = teleported ? 0 : Math.atan2(Math.sin(b.ry - (b.lastRy ?? b.ry)), Math.cos(b.ry - (b.lastRy ?? b.ry))) / dt;
  b.lastRy = b.ry;
  const speed = Math.hypot(b.vx, b.vz);
  // turning left (ry going up) leans left, which is a negative roll for a model facing +z
  const want = THREE.MathUtils.clamp(-turn * speed * 0.012, -0.28, 0.28);
  b.lean = (b.lean ?? 0) + (want - (b.lean ?? 0)) * (1 - Math.exp(-dt * 8));
  p.root.rotation.z = b.lean;
}

/** Water around the player's legs: a ripple ring on the pond and a few droplets. */
function splash(w, b, power) {
  w.island.pond.ripple(b.x, b.z, Math.min(1.5, power));
  w.fx.puff(new THREE.Vector3(b.x, 0.12, b.z), '#e3f6ff', power > 1 ? 14 : 7, 0.3 * power, 0.22);
}

/** Swing the code-made player's legs and arms (used until a rigged player.glb loads). */
function stepCodePlayer(p, b, moving, speed, running, airborne, time, dt) {
  const stepsBefore = Math.floor(b.walk / Math.PI + 0.5); // a foot lands at every full leg swing
  b.walk += dt * (moving ? speed * 1.6 : 0);
  if (Math.floor(b.walk / Math.PI + 0.5) !== stepsBefore && !airborne) bus.emit('step', { running });
  const swing = moving ? Math.sin(b.walk) * Math.min(0.9, 0.25 + speed * 0.07) : 0;
  p.legs[0].rotation.x += (swing - p.legs[0].rotation.x) * 0.4;
  p.legs[1].rotation.x += (-swing - p.legs[1].rotation.x) * 0.4;
  p.arms[0].rotation.x += (-swing - p.arms[0].rotation.x) * 0.4;
  p.arms[1].rotation.x += (swing - p.arms[1].rotation.x) * 0.4;
  p.body.position.y = moving ? Math.abs(Math.cos(b.walk)) * 0.12 : Math.sin(time * 2) * 0.025;
  p.body.rotation.x += ((moving ? (running ? 0.18 : 0.08) : 0) - p.body.rotation.x) * 0.2;
  if (airborne) {
    // arms up in the air while jumping
    p.arms[0].rotation.x = p.arms[1].rotation.x = Math.PI * 0.85;
  }
}

// Moves the player one frame. Simple version: ask "where does the player want to go?"
// (keys, joystick or a tapped point), take a small step that way, push the player out of
// anything solid, then apply jump/gravity and play the right animation.
//   w         the world object from buildWorld()
//   dt        seconds since the last frame (so speed is the same at any frame rate)
//   camera    used to turn "W = forward" into a world direction (see cameraAxes)
//   camTarget the point the camera looks at (also used by cameraAxes)
// `b` (w.body) is the player's DATA: x/z position, y height, vy fall speed, ry heading.
// The visible character only follows it. At the end b is copied into `live.player`
// for the minimap, and stepCamera() reads the same `b` to follow the player.
export function stepPlayer(w, dt, camera, camTarget, time) {
  const b = w.body;
  const { fx, fz, rx, rz } = cameraAxes(camera, camTarget);
  const ox = b.x; // where we started this frame (to measure speed)
  const oz = b.z;
  let teleported = false;

  // 1. Read input: keys, then joystick, then tap-to-walk target.
  let mx = 0;
  let mz = 0;
  const k = input.keys;
  const fwd = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
  const side = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
  if (fwd || side) {
    mx = fx * fwd + rx * side;
    mz = fz * fwd + rz * side;
  } else if (input.joy.active) {
    mx = fx * input.joy.y + rx * input.joy.x;
    mz = fz * input.joy.y + rz * input.joy.x;
  }
  if (mx || mz || input.joy.active) b.target = null; // manual control cancels tap-walk
  if (input.tap) {
    b.target = input.tap;
    input.tap = null;
  }
  if (b.target) {
    const dx = b.target.x - b.x;
    const dz = b.target.z - b.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.35) b.target = null;
    else {
      mx = dx / d;
      mz = dz / d;
    }
  }

  // 2. Fast travel (keys 1-4 or hotbar tap): hop to the front of that station.
  //    During the opening it waits until the buildings are there.
  if (input.travel && !w.reveal.active) {
    const st = w.stations[input.travel];
    input.travel = null;
    if (st) {
      w.fx.puff(new THREE.Vector3(b.x, 0.8, b.z), '#ffffff', 10);
      b.x = st.front.x;
      b.z = st.front.z;
      b.target = null;
      b.ry = Math.atan2(st.npcPos.x - b.x, st.npcPos.z - b.z);
      w.fx.puff(new THREE.Vector3(b.x, 0.8, b.z), '#ffffff', 10);
      teleported = true;
      bus.emit('travel');
    }
  }

  // 2b. "I'm stuck" (Options panel): back to the spawn point on the plaza.
  if (input.respawn) {
    input.respawn = false;
    w.fx.puff(new THREE.Vector3(b.x, 0.8, b.z), '#ffffff', 10);
    Object.assign(b, { x: SPAWN.x, z: SPAWN.z, y: 0, vy: 0, ry: SPAWN.ry, target: null });
    w.fx.puff(new THREE.Vector3(b.x, 0.8, b.z), '#ffffff', 10);
    teleported = true;
  }

  // 3. Move: analog stick gives partial speed; Shift (or full stick) runs.
  const mag = Math.min(1, Math.hypot(mx, mz));
  const running = k.has('shift') || (input.joy.active && mag > 0.92);
  // Wading slows you down: at the deepest point to a bit over half speed.
  const wade = w.island.pond.depthAt(b.x, b.z) / w.island.pond.maxDepth;
  const speed = (running ? RUN_SPEED : SPEED) * mag * (1 - 0.45 * wade);
  if (mag > 0.05) {
    b.x += (mx / (Math.hypot(mx, mz) || 1)) * speed * dt;
    b.z += (mz / (Math.hypot(mx, mz) || 1)) * speed * dt;
    const want = Math.atan2(mx, mz);
    let diff = want - b.ry;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // shortest way round
    b.ry += diff * Math.min(1, dt * 12);
  }
  if (resolve(b, PLAYER_R, w.colliders) && b.target) b.target = null;

  // Measured speed (not the wanted speed): used to push props and shake trees.
  b.vx = teleported ? 0 : (b.x - ox) / dt;
  b.vz = teleported ? 0 : (b.z - oz) / dt;

  // 4. Jump and fall. The "ground" is 0, the pond's sloping bottom, or the top of a
  //    crate/barrel/log you stand on.
  const ground = groundUnder(w, b);
  b.ground = ground;
  const depth = w.island.pond.depthAt(b.x, b.z);
  // Walking down the pond's slope: stay on the bottom instead of "falling" every frame.
  if (b.grounded && b.vy <= 0 && b.y > ground && b.y - ground < 0.4) b.y = ground;
  if (input.jump && b.y <= ground + 0.001) {
    b.vy = 7.5;
    bus.emit('jump');
  }
  input.jump = false;
  b.vy -= GRAVITY * dt;
  b.y += b.vy * dt;
  if (b.y <= ground) {
    if (b.vy < -4) {
      // a real fall, not just standing (gravity pulls a little every frame)
      bus.emit('land', { water: depth > 0.05 });
      w.player.squash.v -= Math.min(4, -b.vy * 0.35); // the harder the landing, the bigger the squash
      if (depth > 0.05) splash(w, b, 1.6);
    }
    b.y = ground;
    b.vy = Math.max(0, b.vy);
  }
  b.grounded = b.y <= ground + 0.001;

  // 5. Walk-cycle animation.
  const p = w.player;
  const moving = mag > 0.05;
  const airborne = b.y > ground + 0.02;
  if (p.anim) {
    // Blender player: blend its Idle / Walk / Run / Jump clips from the real speed.
    const real = teleported ? 0 : Math.hypot(b.vx, b.vz);
    if (animatePlayer(p, real, SPEED, RUN_SPEED, airborne, dt)) {
      bus.emit('step', { running: real > SPEED * 1.1, water: depth > 0.05 });
      if (depth > 0.05) splash(w, b, 0.6 + 0.5 * running);
    }
  } else {
    stepCodePlayer(p, b, moving, speed, running, airborne, time, dt);
  }
  squashAndLean(p, b, dt, teleported);
  // Standing still in the water: a slow ring now and then, as if you were shifting your feet.
  b.calm = depth > 0.05 && !moving && !airborne ? (b.calm || 0) + dt : 0;
  if (b.calm > 1.6) {
    b.calm = 0;
    w.island.pond.ripple(b.x, b.z, 0.5);
  }
  p.root.position.set(b.x, b.y, b.z);
  p.root.rotation.y = b.ry;
  p.blob.visible = depth < 0.05; // under water the pond hides it anyway; at the edge it would float
  p.blob.position.set(b.x, ground + 0.16, b.z);
  p.blob.scale.setScalar(1 - Math.min(0.5, (b.y - ground) * 0.2));

  live.player.x = b.x;
  live.player.z = b.z;
  live.player.ry = b.ry;
  return moving;
}

// ---------------------------------------------------------------------------
// Props (physics). Simple version: each prop is a Rapier body. We work out
// where each one is (its centre, how high its top is, which way a barrel or log
// points), and if the player overlaps it we give it a shove. Then the physics
// engine moves everything, and props that fell in the sea come back home.
// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion();
const _ax = new THREE.Vector3();
const _ay = new THREE.Vector3();
const _az = new THREE.Vector3();

// Shape facts for one prop right now: centre, top, bottom, and (for cylinders)
// the 2 end points of its axis on the ground plane.
function propShape(e) {
  const p = e.body.translation();
  const q = e.body.rotation();
  _q.set(q.x, q.y, q.z, q.w);
  const info = { x: p.x, y: p.y, z: p.z, top: p.y, bottom: p.y, seg: null, r: e.r, stand: 0 };
  if (e.shape.ball) {
    info.top = p.y + e.shape.ball;
    info.bottom = p.y - e.shape.ball;
  } else if (e.shape.box) {
    const [hx, hy, hz] = e.shape.box;
    _ax.set(1, 0, 0).applyQuaternion(_q);
    _ay.set(0, 1, 0).applyQuaternion(_q);
    _az.set(0, 0, 1).applyQuaternion(_q);
    const up = Math.abs(_ax.y) * hx + Math.abs(_ay.y) * hy + Math.abs(_az.y) * hz;
    info.top = p.y + up;
    info.bottom = p.y - up;
    info.stand = Math.min(hx, hz) * 1.05; // you can stand on it within this radius
  } else {
    const [hh, r] = e.shape.cyl;
    _ay.set(0, 1, 0).applyQuaternion(_q);
    const flat = Math.sqrt(Math.max(0, 1 - _ay.y * _ay.y));
    const up = Math.abs(_ay.y) * hh + flat * r;
    info.top = p.y + up;
    info.bottom = p.y - up;
    // the axis as a line on the ground (short when standing up, long when lying down)
    info.seg = [p.x - _ay.x * hh, p.z - _ay.z * hh, p.x + _ay.x * hh, p.z + _ay.z * hh];
    info.stand = r * 0.9;
  }
  return info;
}

// Closest point on the prop's footprint to (x, z), and how far away it is.
function closest(info, x, z) {
  if (!info.seg) return { cx: info.x, cz: info.z, d: Math.hypot(x - info.x, z - info.z) };
  const [ax, az, bx, bz] = info.seg;
  const dx = bx - ax;
  const dz = bz - az;
  const L = dx * dx + dz * dz;
  const t = L < 1e-6 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return { cx, cz, d: Math.hypot(x - cx, z - cz) };
}

// How high is the floor under the player? 0, or the top of a prop they are on.
function groundUnder(w, b) {
  let g = -w.island.pond.depthAt(b.x, b.z); // 0 on land, below 0 in the pond
  for (const e of w.props) {
    if (!e.shape.box && !e.shape.cyl) continue; // no standing on beach balls
    const info = propShape(e);
    if (b.y < info.top - 0.3) continue; // below the top: that's a push, not a step
    if (closest(info, b.x, b.z).d < info.stand) g = Math.max(g, info.top);
  }
  return g;
}

// How much of the shove happens above the centre (makes things tip over).
const TIP = { crate: 0.35, barrel: 0.85, log: 0.25, ball: 0 };

export function stepProps(w, dt) {
  const b = w.body;
  const speed = Math.hypot(b.vx, b.vz);
  for (const e of w.props) {
    const info = propShape(e);
    if (b.y >= info.top - 0.3) continue; // standing on it / jumping over it
    if (b.y + 1.6 < info.bottom) continue; // it's above our head
    const { cx, cz, d } = closest(info, b.x, b.z);
    const pen = info.r + PLAYER_R - d; // how deep we overlap
    if (pen <= 0 || d < 1e-4) continue;
    const nx = (cx - b.x) / d; // from the player towards the prop
    const nz = (cz - b.z) / d;
    // In the air (jumping onto it): the prop acts like a wall, so you slide up
    // its side and land on top instead of shoving it away. Balls still get kicked.
    if (b.y > b.ground + 0.05 && e.kind !== 'ball') {
      b.x -= nx * pen;
      b.z -= nz * pen;
      continue;
    }
    const v = e.body.linvel();
    const closing = b.vx * nx + b.vz * nz - (v.x * nx + v.z * nz);
    const dv = Math.min(14, Math.max(0, closing) + pen * 8); // speed change we want along n
    const J = e.mass * dv * 0.8;
    // where we hit it: around waist height, pulled towards the centre for stable things
    const hitY = THREE.MathUtils.clamp(b.y + 0.9, info.bottom + 0.05, info.top - 0.05);
    const py = info.y + (hitY - info.y) * (TIP[e.kind] ?? 0.3);
    // running into a ball kicks it up into the air
    const lift = e.kind === 'ball' && speed > 7 && closing > 3 ? e.mass * 4 : 0;
    e.body.applyImpulseAtPoint({ x: nx * J, y: lift, z: nz * J }, { x: cx - nx * info.r, y: py, z: cz - nz * info.r }, true);
    // heavy things push back: the player only gets part of the way in
    const share = e.mass / (e.mass + PLAYER_MASS);
    b.x -= nx * pen * share;
    b.z -= nz * pen * share;
  }
  resolve(b, PLAYER_R, w.colliders);

  w.physics.step(dt);

  // Props that fell in the sea (or got stuck on the beach) come back home.
  for (const e of w.props) {
    const p = e.body.translation();
    if (p.y < -0.9 && !e.splashed) {
      e.splashed = true;
      w.fx.puff(new THREE.Vector3(p.x, -1.1, p.z), '#bfeaff', 10, 0.8);
    }
    const off = Math.hypot(p.x, p.z) > ISLAND.walk + 1;
    e.lost = off ? e.lost + dt : 0;
    if (p.y < -3 || e.lost > 4) {
      w.physics.reset(e);
      e.splashed = false;
      w.fx.puff(new THREE.Vector3(e.home.p.x, e.home.p.y + 0.4, e.home.p.z), '#ffffff', 10);
    }
  }
}

// ---------------------------------------------------------------------------
// Trees and bushes wobble. Simple version: each one has a "tilt" that acts like
// a spring: a bump pushes it over, the spring pulls it back, it overshoots a
// bit and settles. A gentle breeze keeps them alive when nobody touches them.
// ---------------------------------------------------------------------------
const _tilt = new THREE.Quaternion();
const _yaw = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export function stepNature(w, dt, time) {
  const b = w.body;
  const speed = Math.hypot(b.vx, b.vz);
  const fast = w.props.filter((e) => {
    const v = e.body.linvel();
    return v.x * v.x + v.z * v.z > 4; // only props moving faster than 2 m/s can shake a tree
  });
  for (const s of w.island.sway) {
    const bush = s.kind === 'bush';
    s.cool = Math.max(0, s.cool - dt);
    let hit = 0;

    // 1. The player.
    const dx = s.x - b.x;
    const dz = s.z - b.z;
    const d = Math.hypot(dx, dz) || 1e-4;
    const touching = d < s.r + PLAYER_R + (bush ? 0 : 0.12) && b.y < s.top;
    if (touching) {
      if (bush) {
        // walking through a bush bends it along your path
        s.vx += b.vx * dt * 2.2;
        s.vz += b.vz * dt * 2.2;
        hit = speed * 0.4;
      } else if (!s.touch) {
        // bumping a trunk: a single knock, harder when running
        const k = 0.05 + speed * 0.035;
        s.vx += (dx / d) * k * 3;
        s.vz += (dz / d) * k * 3;
        hit = speed;
      }
    }
    s.touch = touching;

    // 2. Flying props (a kicked ball, a rolling barrel).
    for (const e of fast) {
      const p = e.body.translation();
      const ex = s.x - p.x;
      const ez = s.z - p.z;
      const ed = Math.hypot(ex, ez) || 1e-4;
      if (ed < s.r + e.r + 0.15 && p.y < s.top) {
        const v = e.body.linvel();
        const into = (v.x * ex + v.z * ez) / ed;
        if (into > 1.5 && !s.hitBy?.has(e)) {
          const k = Math.min(0.6, into * Math.sqrt(e.mass) * 0.03);
          s.vx += (ex / ed) * k * 3;
          s.vz += (ez / ed) * k * 3;
          hit = Math.max(hit, into * 1.2);
          (s.hitBy ??= new Set()).add(e);
        }
      } else s.hitBy?.delete(e);
    }

    // 3. Leaves fall from a good knock.
    if (hit > 3 && s.cool === 0 && s.leaf) {
      if (!w.low) w.fx.leaves(new THREE.Vector3(s.x, s.top * 0.8, s.z), s.leaf, bush ? 4 : Math.min(14, 4 + hit * 1.2), bush ? 0.6 : 1.4);
      s.cool = 1.2;
    }

    // 4. Spring back (stiffer and quicker for bushes), clamp, breeze.
    const K = bush ? 80 : 42;
    const C = bush ? 9 : 3.4;
    s.vx += (-K * s.tx - C * s.vx) * dt;
    s.vz += (-K * s.tz - C * s.vz) * dt;
    s.tx += s.vx * dt;
    s.tz += s.vz * dt;
    const max = bush ? 0.45 : 0.3;
    const m = Math.hypot(s.tx, s.tz);
    if (m > max) {
      s.tx *= max / m;
      s.tz *= max / m;
    }
    const breeze = bush ? 0 : Math.sin(time * 1.1 + s.phase) * 0.012 + Math.sin(time * 2.7 + s.phase * 2) * 0.004;
    const tx = s.tx + breeze;
    const tz = s.tz + breeze * 0.5;
    const ang = Math.hypot(tx, tz);
    _yaw.setFromAxisAngle(UP, s.yaw);
    if (ang < 1e-5) s.g.quaternion.copy(_yaw);
    else {
      _axis.set(tz / ang, 0, -tx / ang); // tilt the top towards (tx, tz)
      _tilt.setFromAxisAngle(_axis, ang);
      s.g.quaternion.copy(_tilt).multiply(_yaw);
    }
  }
}

// Which yard is the player in? Also: stepping onto the fountain opens the task window.
let wasAtFountain = false;
export function stepZones(w) {
  const b = w.body;
  let near = null;
  let best = ZONE_R;
  for (const id of AGENT_IDS) {
    const st = w.stations[id];
    const d = Math.hypot(b.x - st.npcPos.x, b.z - st.npcPos.z);
    if (d < best) {
      best = d;
      near = id;
    }
  }
  const s = useRun.getState();
  if (near !== s.near) s.setNear(near);

  const atFountain = Math.hypot(b.x, b.z) < FOUNTAIN_R;
  if (atFountain && !wasAtFountain && s.started && !s.taskOpen && (s.phase === 'idle' || s.phase === 'done')) {
    s.openTask();
    w.fx.puff(new THREE.Vector3(0, 3.2, 0), '#c7d2fe', 14, 1.2);
  }
  wasAtFountain = atFountain;
}

// Robots and their stations react to each agent's status.
const LOOK_R = 9; // robots watch you within this distance
const GREET_STATUSES = ['idle', 'waiting', 'done']; // busy robots only glance at you

export function animateStations(w, time, dt) {
  const { agents, near, revealed } = useRun.getState();
  const b = w.body;
  const speed = Math.hypot(b.vx, b.vz);
  for (const id of AGENT_IDS) {
    const st = w.stations[id];
    const status = agents[id].status;
    const changed = status !== st.status;
    st.status = status;
    const n = st.npc;
    const fx = st.fx;

    // --- the robot notices you ---
    const d = Math.hypot(b.x - st.npcPos.x, b.z - st.npcPos.z);
    // watch the player's head (look a bit lower than the top of it)
    n.lookAt = revealed && d < LOOK_R ? (n.lookTarget ??= new THREE.Vector3()).set(b.x, b.y + 2.2, b.z) : null;
    // wave once when you walk into the yard
    if (near === id && st.wasNear !== id && GREET_STATUSES.includes(status)) {
      n.greetT = 2.1;
      bus.emit('greet', id);
    }
    st.wasNear = near;
    // bumping into it: it rocks and boops (at most every 0.7 s)
    if (d < ROBOT.r + PLAYER_R + 0.12 && speed > 1.2 && time - (st.bumpAt ?? -9) > 0.7) {
      st.bumpAt = time;
      bumpRobot(n, b.x, b.z, Math.min(1, speed / 6));
      bus.emit('bump', id);
    }

    // --- the robot: each agent has its own body language (robots.js) ---
    animateRobot(n, status, time, dt, changed);

    // --- station props ---
    if (id === 'planner') {
      const busy = status === 'thinking' || status === 'tool';
      fx.flag.rotation.y = Math.sin(time * (busy ? 9 : 2)) * (busy ? 0.5 : 0.15);
    }
    if (id === 'researcher') {
      const using = status === 'tool';
      fx.orbit.visible = using;
      fx.magnifier.visible = using;
      if (using) {
        fx.orbit.rotation.y += dt * 1.6;
        fx.magnifier.position.y = MAGNIFIER_Y + Math.sin(time * 3) * 0.25;
        fx.magnifier.rotation.set(0.3, time * 1.5, 0.5);
      }
      if (fx.globe) fx.globe.rotation.y += dt * (using ? 2.2 : 0.35);
      fx.scope.rotation.y = status === 'thinking' || using ? Math.sin(time * 0.7) * 0.8 : fx.scope.rotation.y;
    }
    if (id === 'analyst') {
      const err = status === 'error';
      if (changed) {
        fx.fire.visible = err;
        fx.drawChart(err);
        fx.windowMat.emissive.set(err ? STATUS.bad : '#ffd76a');
        fx.windowMat.color.set(err ? '#fca5a5' : '#fff3b0');
      }
      fx.siren.intensity = err ? 12 + Math.sin(time * 10) * 9 : 0;
      if (err) {
        fx.sirenBulb.rotation.y = time * 6;
        fx.flames.forEach((f, i) => {
          f.position.y = f.userData.y + Math.abs(Math.sin(time * 9 + i)) * 0.25;
          f.scale.y = 0.8 + Math.abs(Math.sin(time * 11 + i * 2)) * 0.5;
        });
        fx.smoke.forEach((s) => {
          const k = (s.userData.k + time * 0.18) % 1;
          s.position.set(1.15 + Math.sin(k * 9) * (0.3 + k * 1.2), 5.0 + k * 5, -0.55 + Math.cos(k * 7) * (0.3 + k * 0.8));
          s.scale.setScalar(0.7 + k * 1.6);
        });
      }
      const steaming = status === 'tool' || status === 'thinking';
      fx.steam.forEach((s) => {
        s.visible = steaming;
        if (!steaming) return;
        const k = (s.userData.k + time * 0.35) % 1;
        s.position.set(1.15 + Math.sin(k * 6) * 0.3, 5.0 + k * 2.5, -0.55);
        s.scale.setScalar(0.5 + k * 1.3);
      });
      fx.bubbles.forEach((bb) => {
        const k = (time * (steaming ? 1.2 : 0.3) + bb.userData.base.phase) % 1;
        bb.position.y = 1.5 + k * 0.7;
        bb.scale.setScalar(1 - k * 0.6);
      });
    }
    if (id === 'writer') {
      const writing = status === 'tool';
      fx.pencil.rotation.z = 0.35 + (writing ? Math.sin(time * 14) * 0.12 : 0);
      fx.pencil.position.y = writing ? Math.abs(Math.sin(time * 7)) * 0.2 : 0;
      if (writing) fx.writeT = (fx.writeT || 0) + dt;
      if (changed && status === 'waiting') fx.writeT = 0;
      const pile = status === 'done' ? 6 : 2 + Math.min(4, Math.floor((fx.writeT || 0) / 1.2));
      fx.papers.forEach((p, i) => (p.visible = i < pile));
      fx.mailFlag.rotation.x = status === 'done' ? -1.4 : 0;
    }
  }
  // water: one clock for every water shader; the sea's foam follows the beach as it grows
  w.island.water.update(time, w.low, 37.45 * w.island.sand.scale.x);

  // shared-state crystal spins on the fountain
  const c = w.island.crystal;
  c.rotation.y += dt * 0.8;
  c.position.y = 3.2 + Math.sin(time * 1.6) * 0.15;
  if (c.userData.pulse > 0) {
    c.userData.pulse -= dt;
    c.scale.setScalar(1 + Math.max(0, c.userData.pulse) * 0.8);
  }
  w.island.clouds.forEach((cl) => {
    cl.position.x += dt * cl.userData.speed;
    if (cl.position.x > 75) cl.position.x = -75;
  });
}

// Follow camera. Normal: behind-right of the player. In an agent's yard: swings round
// to look at the robot from the plaza side, so the building is behind the robot.
// On top of that the player can orbit it (drag to rotate, wheel/pinch to zoom):
// input.cam.yaw / input.cam.pitch are added to whichever base angle is in use.
//
// The camera is kept as angles + distance (not a position), and the angles are
// smoothed. That way a big turn swings round the player instead of cutting through.
const OFF = new THREE.Vector3(0.32, 0.62, 0.72).normalize();
const PITCH_MIN = 0.28; // ~16 deg above the ground: lower and buildings fill the screen
const PITCH_MAX = 1.35; // ~77 deg: almost straight down
const cam = { yaw: 0, pitch: 0, dist: 0 }; // smoothed values
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camInit = false;
let lastNear = null;

// How the camera depends on the player: `b` is the player's data (w.body), updated by
// stepPlayer() just before this runs. `target` is the player's chest (x, z from b; y a bit
// above the ground, rising slightly when jumping). `look` is the point the camera aims at
// (normally `target`); `camLook` eases toward it, and the camera sits at a distance from
// camLook set by yaw/pitch/dist. To make the camera stop following, make `look` a fixed point.
//   w         the world (we use w.body, w.stations, w.sun, w.island.props, w.reveal)
//   dt        seconds since the last frame (for frame-rate independent smoothing)
//   portrait  true on a tall phone screen: the camera pulls back further
export function stepCamera(w, camera, dt, portrait) {
  const s = useRun.getState();
  const b = w.body;
  const target = tmp.set(b.x, 1.2 + b.y * 0.4, b.z);
  let off = OFF;
  let dist = (portrait ? 26 : 20) * input.zoom * w.reveal.zoom;
  let look = target;
  let occludeTo = null; // also keep this point (the robot we talk to) visible

  if (s.near) {
    const st = w.stations[s.near];
    const toPlaza = new THREE.Vector3(-st.npcPos.x, 0, -st.npcPos.z).normalize();
    const side = new THREE.Vector3(toPlaza.z, 0, -toPlaza.x);
    // view from the plaza side and a bit to the right, so player and robot stand side by side
    off = toPlaza.multiplyScalar(0.62).add(side.multiplyScalar(0.62)).setY(0.62).normalize();
    look = st.npcPos.clone().lerp(target, 0.4);
    // aim below the robot when the dialog is open, so the robot sits above the sheet
    look.y = s.dialog ? (portrait ? -1.4 : -0.5) : 1.2;
    dist = (s.dialog ? (portrait ? 21 : 16) : portrait ? 21 : 16) * Math.min(1.25, input.zoom);
    occludeTo = st.npcPos;
  }

  // Walking into a yard re-frames the robot, so the player's own rotation starts again from 0.
  if (s.near && s.near !== lastNear) input.cam.yaw = input.cam.pitch = 0;
  lastNear = s.near;

  // Base angles of `off`, plus the player's orbit (ignored while a dialog frames the robot).
  const user = s.dialog ? { yaw: 0, pitch: 0 } : input.cam;
  const baseYaw = Math.atan2(off.x, off.z);
  const basePitch = Math.asin(off.y);
  // Keep the stored pitch inside the limits, so dragging past the end doesn't "store up" turn.
  input.cam.pitch = THREE.MathUtils.clamp(input.cam.pitch, PITCH_MIN - basePitch, PITCH_MAX - basePitch);
  const wantYaw = baseYaw + user.yaw;
  const wantPitch = THREE.MathUtils.clamp(basePitch + user.pitch, PITCH_MIN, PITCH_MAX);

  if (!camInit) {
    Object.assign(cam, { yaw: wantYaw, pitch: wantPitch, dist });
    camLook.copy(look);
    camInit = true;
  }
  // The sun (and its shadow box) follows the player, snapped to a 2 m grid
  // so the shadows don't shimmer while walking.
  const sx = Math.round(b.x / 2) * 2;
  const sz = Math.round(b.z / 2) * 2;
  w.sun.position.set(sx - 8, 30, sz + 20);
  w.sun.target.position.set(sx, 0, sz);

  const k = 1 - Math.exp(-dt * 4); // frame-rate independent smoothing
  const kTurn = input.cam.dragging ? 1 - Math.exp(-dt * 14) : k; // follow the finger closely
  const dYaw = Math.atan2(Math.sin(wantYaw - cam.yaw), Math.cos(wantYaw - cam.yaw)); // shortest way round
  cam.yaw += dYaw * kTurn;
  cam.pitch += (wantPitch - cam.pitch) * kTurn;
  cam.dist += (dist - cam.dist) * k;
  camLook.lerp(look, k);
  const cp = Math.cos(cam.pitch);
  camPos.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp).multiplyScalar(cam.dist).add(camLook);
  live.camYaw = cam.yaw;
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // Hide trees / lamps standing between the camera and the player (or the robot).
  const segs = [new THREE.Line3(camPos, target.clone())];
  if (occludeTo) segs.push(new THREE.Line3(camPos, occludeTo.clone().setY(1.6)));
  const pt = new THREE.Vector3();
  for (const o of w.island.props) {
    o.visible = segs.every((seg) => {
      seg.closestPointToPoint(o.position, true, pt);
      const { wide = 2.4, tall = 4.5 } = o.userData;
      const blocks = Math.hypot(pt.x - o.position.x, pt.z - o.position.z) < wide && pt.y < tall && pt.distanceTo(seg.end) > 1.2;
      return !blocks;
    });
  }
  return camLook;
}
