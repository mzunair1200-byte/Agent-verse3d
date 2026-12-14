// The per-frame game logic, split into small "systems" that Game.jsx calls
// in order every frame:
//   stepPlayer      input → movement, collisions, jumping, walk animation
//   stepProps       pushable crates / balls slide and bump
//   stepZones       which agent's yard are we in? (opens the dialog)
//   animateStations robots + station props react to each agent's status
//   stepCamera      smooth follow camera, hides trees that block the view
import * as THREE from 'three';
import { AGENT_IDS } from '../data/agents.js';
import { input, live } from '../input/input.js';
import { useRun } from '../store/useRun.js';

const ISLAND_R = 21.4; // you can walk up to the beach, not into the sea
const PLAYER_R = 0.45;
const SPEED = 6.5;
const RUN_SPEED = 9.5;
const GRAVITY = 24;
const ZONE_R = 4.4; // distance from a robot that counts as "in its yard"
const FOUNTAIN_R = 3.9;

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

export function stepPlayer(w, dt, camera, camTarget, time) {
  const b = w.body;
  const { fx, fz, rx, rz } = cameraAxes(camera, camTarget);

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
  if (input.travel) {
    const st = w.stations[input.travel];
    input.travel = null;
    if (st) {
      w.fx.puff(new THREE.Vector3(b.x, 0.8, b.z), '#ffffff', 10);
      b.x = st.front.x;
      b.z = st.front.z;
      b.target = null;
      b.ry = Math.atan2(st.npcPos.x - b.x, st.npcPos.z - b.z);
      w.fx.puff(new THREE.Vector3(b.x, 0.8, b.z), '#ffffff', 10);
      useRun.setState({ dismissed: null });
    }
  }

  // 3. Move: analog stick gives partial speed; Shift (or full stick) runs.
  const mag = Math.min(1, Math.hypot(mx, mz));
  const running = k.has('shift') || (input.joy.active && mag > 0.92);
  const speed = (running ? RUN_SPEED : SPEED) * mag;
  if (mag > 0.05) {
    b.x += (mx / (Math.hypot(mx, mz) || 1)) * speed * dt;
    b.z += (mz / (Math.hypot(mx, mz) || 1)) * speed * dt;
    const want = Math.atan2(mx, mz);
    let diff = want - b.ry;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // shortest way round
    b.ry += diff * Math.min(1, dt * 12);
  }
  if (resolve(b, PLAYER_R, w.colliders) && b.target) b.target = null;

  // 4. Jump.
  if (input.jump && b.y <= 0.001) b.vy = 7.5;
  input.jump = false;
  b.vy -= GRAVITY * dt;
  b.y = Math.max(0, b.y + b.vy * dt);
  if (b.y === 0) b.vy = Math.max(0, b.vy);

  // 5. Walk-cycle animation: legs and arms swing, body bobs.
  const p = w.player;
  const moving = mag > 0.05;
  b.walk += dt * (moving ? speed * 1.6 : 0);
  const swing = moving ? Math.sin(b.walk) * Math.min(0.9, 0.25 + speed * 0.07) : 0;
  p.legs[0].rotation.x += (swing - p.legs[0].rotation.x) * 0.4;
  p.legs[1].rotation.x += (-swing - p.legs[1].rotation.x) * 0.4;
  p.arms[0].rotation.x += (-swing - p.arms[0].rotation.x) * 0.4;
  p.arms[1].rotation.x += (swing - p.arms[1].rotation.x) * 0.4;
  p.body.position.y = moving ? Math.abs(Math.cos(b.walk)) * 0.12 : Math.sin(time * 2) * 0.025;
  p.body.rotation.x += ((moving ? (running ? 0.18 : 0.08) : 0) - p.body.rotation.x) * 0.2;
  if (b.y > 0) {
    // arms up in the air while jumping
    p.arms[0].rotation.x = p.arms[1].rotation.x = Math.PI * 0.85;
  }
  p.root.position.set(b.x, b.y, b.z);
  p.root.rotation.y = b.ry;
  p.blob.position.set(b.x, 0.16, b.z);
  p.blob.scale.setScalar(1 - Math.min(0.5, b.y * 0.2));

  live.player.x = b.x;
  live.player.z = b.z;
  live.player.ry = b.ry;
  return moving;
}

// Pushable props: the player shoves them, they slide with friction, bump each other.
export function stepProps(w, dt) {
  const b = w.body;
  for (const o of w.props) {
    const pos = o.mesh.position;
    // player push
    const dx = pos.x - b.x;
    const dz = pos.z - b.z;
    const d = Math.hypot(dx, dz);
    const min = o.r + PLAYER_R;
    if (d < min && d > 1e-4 && b.y < 0.8) {
      const push = (min - d) / dt / o.mass;
      o.vx += (dx / d) * push * 0.6;
      o.vz += (dz / d) * push * 0.6;
      pos.x = b.x + (dx / d) * min;
      pos.z = b.z + (dz / d) * min;
    }
    pos.x += o.vx * dt;
    pos.z += o.vz * dt;
    const fr = o.kind === 'ball' ? 0.985 : 0.9; // balls roll on, crates stop
    o.vx *= fr;
    o.vz *= fr;
    // bounce off colliders / island edge
    const before = { x: pos.x, z: pos.z };
    const edge = resolve(pos, o.r, w.colliders);
    if (edge || before.x !== pos.x || before.z !== pos.z) {
      const nx = pos.x - before.x;
      const nz = pos.z - before.z;
      const nl = Math.hypot(nx, nz) || 1;
      const vn = (o.vx * nx + o.vz * nz) / nl;
      if (vn < 0) {
        o.vx -= 1.7 * vn * (nx / nl);
        o.vz -= 1.7 * vn * (nz / nl);
      }
    }
    const v = Math.hypot(o.vx, o.vz);
    if (o.kind === 'ball' && o.mesh.userData.spinner) {
      const s = o.mesh.userData.spinner;
      s.rotation.x += o.vz * dt * 2.4;
      s.rotation.z -= o.vx * dt * 2.4;
    } else if (v > 0.05) {
      o.mesh.rotation.y += v * dt * 0.4;
    }
  }
  // props vs props (simple equal-share separation)
  for (let i = 0; i < w.props.length; i++) {
    for (let j = i + 1; j < w.props.length; j++) {
      const a = w.props[i];
      const c = w.props[j];
      const dx = c.mesh.position.x - a.mesh.position.x;
      const dz = c.mesh.position.z - a.mesh.position.z;
      const d = Math.hypot(dx, dz);
      const min = a.r + c.r;
      if (d < min && d > 1e-4) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const nz = dz / d;
        a.mesh.position.x -= nx * push;
        a.mesh.position.z -= nz * push;
        c.mesh.position.x += nx * push;
        c.mesh.position.z += nz * push;
        const rel = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz;
        if (rel < 0) {
          a.vx += rel * nx * 0.9;
          a.vz += rel * nz * 0.9;
          c.vx -= rel * nx * 0.9;
          c.vz -= rel * nz * 0.9;
        }
      }
    }
  }
}

// Which yard is the player in? Also: stepping onto the fountain starts a run.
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
  if (atFountain && !wasAtFountain && s.started && s.mode === 'mock' && (s.phase === 'idle' || s.phase === 'done')) {
    s.startRun();
    w.fx.puff(new THREE.Vector3(0, 3.2, 0), '#c7d2fe', 14, 1.2);
  }
  wasAtFountain = atFountain;
}

// Robots and their stations react to each agent's status.
const RED = new THREE.Color('#ef4444');
export function animateStations(w, time, dt) {
  const { agents } = useRun.getState();
  for (const id of AGENT_IDS) {
    const st = w.stations[id];
    const status = agents[id].status;
    const changed = status !== st.status;
    st.status = status;
    const n = st.npc;
    const fx = st.fx;
    const ph = time * 2 + id.length; // different phase per robot

    // --- robot body language ---
    let bob = Math.sin(ph) * 0.04;
    let tilt = 0;
    let armL = 0.25;
    let armR = -0.25;
    let shake = 0;
    if (status === 'thinking') {
      tilt = Math.sin(time * 1.5) * 0.22;
      armR = -1.9 + Math.sin(time * 3) * 0.1; // hand on chin
    } else if (status === 'tool') {
      bob = Math.abs(Math.sin(time * 8)) * 0.12;
      armL = 0.6 + Math.sin(time * 12) * 0.6;
      armR = -0.6 - Math.sin(time * 12 + 1) * 0.6;
    } else if (status === 'done') {
      bob = Math.abs(Math.sin(time * 3)) * 0.06;
      armL = 2.4;
      armR = -2.4;
    } else if (status === 'error') {
      shake = Math.sin(time * 40) * 0.05;
      armL = 2.8 + Math.sin(time * 14) * 0.3;
      armR = -2.8 - Math.sin(time * 14) * 0.3;
    } else if (status === 'waiting') {
      tilt = Math.sin(time * 0.8) * 0.08;
    }
    n.body.position.y = bob;
    n.body.position.x = shake;
    n.head.rotation.z += (tilt - n.head.rotation.z) * 0.15;
    n.arms[0].rotation.z += (-armL - n.arms[0].rotation.z) * 0.2;
    n.arms[1].rotation.z += (-armR - n.arms[1].rotation.z) * 0.2;
    if (changed) {
      const col = status === 'error' ? RED : new THREE.Color(n.color);
      n.eyeMat.color.copy(col);
      n.eyeMat.emissive.copy(col);
      n.ballMat.color.copy(col);
      n.ballMat.emissive.copy(col);
      n.eyes.forEach((e) => (e.scale.y = status === 'done' ? 0.35 : 1));
    }
    const blink = Math.sin(time * 0.9 + id.length) > 0.985 ? 0.1 : status === 'done' ? 0.35 : 1;
    n.eyes.forEach((e) => (e.scale.y = blink));
    n.ballMat.emissiveIntensity = status === 'idle' || status === 'waiting' ? 0.1 : 0.6 + Math.sin(time * (status === 'error' ? 14 : 5)) * 0.4;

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
        fx.magnifier.position.y = 3.9 + Math.sin(time * 3) * 0.25;
        fx.magnifier.rotation.set(0.3, time * 1.5, 0.5);
      }
      fx.scope.rotation.y = status === 'thinking' || using ? Math.sin(time * 0.7) * 0.8 : fx.scope.rotation.y;
    }
    if (id === 'analyst') {
      const err = status === 'error';
      if (changed) {
        fx.fire.visible = err;
        fx.drawChart(err);
        fx.windowMat.emissive.set(err ? '#ef4444' : '#ffd76a');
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
          s.position.set(1.15 + Math.sin(k * 9) * (0.3 + k * 1.2), 4.6 + k * 5, -0.55 + Math.cos(k * 7) * (0.3 + k * 0.8));
          s.scale.setScalar(0.7 + k * 1.6);
        });
      }
      const steaming = status === 'tool' || status === 'thinking';
      fx.steam.forEach((s) => {
        s.visible = steaming;
        if (!steaming) return;
        const k = (s.userData.k + time * 0.35) % 1;
        s.position.set(1.15 + Math.sin(k * 6) * 0.3, 4.4 + k * 2.5, -0.55);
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
  // shared-state crystal spins on the fountain
  const c = w.island.crystal;
  c.rotation.y += dt * 0.8;
  c.position.y = 3.2 + Math.sin(time * 1.6) * 0.15;
  if (c.userData.pulse > 0) {
    c.userData.pulse -= dt;
    c.scale.setScalar(1 + Math.max(0, c.userData.pulse) * 0.8);
  }
  w.island.clouds.forEach((cl, i) => {
    cl.position.x += dt * (0.25 + i * 0.05);
    if (cl.position.x > 40) cl.position.x = -40;
  });
}

// Follow camera. Normal: fixed angle behind-right of the player.
// In an agent's yard: swings round to look at the robot from the plaza side,
// so the building is behind the robot instead of between you and it.
const OFF = new THREE.Vector3(0.32, 0.62, 0.72).normalize();
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camInit = false;

export function stepCamera(w, camera, dt, portrait) {
  const s = useRun.getState();
  const b = w.body;
  const target = tmp.set(b.x, 1.2 + b.y * 0.4, b.z);
  let off = OFF;
  let dist = (portrait ? 26 : 20) * input.zoom;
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
    look.y = s.dialog ? (portrait ? -1.4 : -0.6) : 1.0;
    dist = (s.dialog ? (portrait ? 19 : 14) : portrait ? 21 : 16) * Math.min(1.25, input.zoom);
    occludeTo = st.npcPos;
  }

  const wantPos = look.clone().addScaledVector(off, dist);
  if (!camInit) {
    camPos.copy(wantPos);
    camLook.copy(look);
    camInit = true;
  }
  const k = 1 - Math.exp(-dt * 4); // frame-rate independent smoothing
  camPos.lerp(wantPos, k);
  camLook.lerp(look, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // Hide trees / lamps standing between the camera and the player (or the robot).
  const segs = [new THREE.Line3(camPos, target.clone())];
  if (occludeTo) segs.push(new THREE.Line3(camPos, occludeTo.clone().setY(1.6)));
  const pt = new THREE.Vector3();
  for (const o of w.island.props) {
    o.visible = segs.every((seg) => {
      seg.closestPointToPoint(o.position, true, pt);
      const blocks = Math.hypot(pt.x - o.position.x, pt.z - o.position.z) < 2.4 && pt.y < 4.5 && pt.distanceTo(seg.end) > 1.2;
      return !blocks;
    });
  }
  return camLook;
}
