// The four agents, each with its own body and personality.
//
// Simple version: every agent is still "a robot with a head, eyes, two arms and a
// glowing light", so the rest of the game treats them the same way. But each one
// is built differently and moves differently for the same status:
//
//   Planner    tall commander on two legs, peaked cap, clipboard.
//              Paces while thinking, points at the kanban board while working, salutes when done.
//   Researcher hovering scholar with round glasses, a satellite dish and a book.
//              Reads, then scans the sky with its dish spinning; sinks when something breaks.
//   Analyst    chunky lab robot on tank treads, TV face, goggles, light bulb, gauge, beaker.
//              Swirls the beaker, types fast while its gauge needle jumps; needle hits red on errors.
//   Writer     small egg-shaped robot on a unicycle, beret, scarf, quill and notepad.
//              Always balancing; taps its quill on its chin, scribbles, holds the page up when done.
//
// buildRobot() makes the body; animateRobot() is called every frame by systems.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { AGENTS } from '../data/agents.js';
import { STATUS } from '../data/palette.js';
import { add, M, INK, surface } from './toolkit.js';
import { animateModel } from './models.js';

const DARK = '#3f3a52';
const SCREEN = '#1d1a2e';
const GOLD = '#fbbf24';
const SKIN = '#ffffff';

// An arm hanging from a shoulder pivot. `hand` is where held items go.
function arm(body, sx, { x, y, r = 0.09, len = 0.38, color }) {
  const pivot = new THREE.Group();
  pivot.position.set(sx * x, y, 0);
  body.add(pivot);
  add(pivot, new THREE.CapsuleGeometry(r, len, 4, 8), color, { y: -(len / 2 + r * 0.6), outline: 0.08 });
  const hand = new THREE.Group();
  hand.position.y = -(len + r * 1.6);
  pivot.add(hand);
  add(hand, new THREE.SphereGeometry(r * 1.2, 10, 8), SKIN, { outline: 0.06 });
  return { pivot, hand };
}

// ---------------------------------------------------------------------------
// Builders. Each returns the shared parts plus its own extras in `parts`.
// ---------------------------------------------------------------------------
const BODY = {
  planner(r, c, eyeMat, ballMat) {
    const parts = {};
    // two short legs (they march when the planner paces)
    parts.legs = [-1, 1].map((sx) => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.2, 0.58, 0);
      r.add(leg);
      add(leg, new THREE.CapsuleGeometry(0.11, 0.26, 4, 8), DARK, { y: -0.24, outline: 0.08 });
      add(leg, new RoundedBoxGeometry(0.25, 0.13, 0.36, 2, 0.05), INK, { y: -0.52, z: 0.05 });
      return leg;
    });
    const body = new THREE.Group();
    r.add(body);
    add(body, new RoundedBoxGeometry(0.8, 0.95, 0.6, 4, 0.16), c, { y: 1.05, outline: 0.05 });
    add(body, new THREE.BoxGeometry(0.82, 0.1, 0.62), INK, { y: 0.7, cast: false });
    add(body, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 5), GOLD, { x: -0.2, y: 1.28, z: 0.31, rx: Math.PI / 2, emissive: '#b45309' });
    for (const y of [1.15, 0.95]) add(body, new THREE.SphereGeometry(0.035, 6, 5), GOLD, { y, z: 0.31, cast: false });

    const head = new THREE.Group();
    head.position.y = 1.86;
    body.add(head);
    add(head, new RoundedBoxGeometry(0.8, 0.6, 0.64, 4, 0.18), SKIN, { outline: 0.05 });
    add(head, new RoundedBoxGeometry(0.66, 0.22, 0.08, 2, 0.05), SCREEN, { y: 0.02, z: 0.31 });
    const eyes = [add(head, new THREE.BoxGeometry(0.48, 0.07, 0.04), c, { y: 0.02, z: 0.36, mat: eyeMat, cast: false })]; // one visor eye
    // peaked commander cap with a glowing badge
    add(head, new THREE.CylinderGeometry(0.44, 0.4, 0.24, 18), c, { y: 0.42, outline: 0.05 });
    add(head, new THREE.CylinderGeometry(0.46, 0.46, 0.06, 18), INK, { y: 0.31, cast: false });
    add(head, new THREE.BoxGeometry(0.56, 0.04, 0.24), INK, { y: 0.3, z: 0.4, rx: 0.12 });
    const ball = add(head, new THREE.SphereGeometry(0.08, 10, 8), GOLD, { y: 0.44, z: 0.42, mat: ballMat, outline: 0.1 });

    const L = arm(body, -1, { x: 0.52, y: 1.42, color: c });
    const R = arm(body, 1, { x: 0.52, y: 1.42, color: c });
    // clipboard in the left hand
    const clip = new THREE.Group();
    clip.position.set(0.05, -0.05, 0.14);
    clip.rotation.set(-0.4, 0.3, 0);
    L.hand.add(clip);
    add(clip, new THREE.BoxGeometry(0.32, 0.42, 0.03), '#b98458', { outline: 0.06 });
    add(clip, new THREE.BoxGeometry(0.27, 0.33, 0.01), '#ffffff', { y: -0.02, z: 0.02, cast: false });
    add(clip, new THREE.BoxGeometry(0.14, 0.05, 0.04), '#9ca3af', { y: 0.2, z: 0.02, cast: false });
    for (let i = 0; i < 3; i++) add(clip, new THREE.BoxGeometry(0.18, 0.02, 0.01), c, { y: 0.06 - i * 0.07, z: 0.03, cast: false });
    parts.clipboard = clip;
    return { body, head, eyes, ball, arms: [L.pivot, R.pivot], parts, height: 2.7 };
  },

  researcher(r, c, eyeMat, ballMat) {
    const parts = {};
    // hover thruster: a little cone with a glowing ring underneath
    const jetMat = M(c, c, true);
    add(r, new THREE.ConeGeometry(0.2, 0.3, 12), DARK, { y: 0.42, rx: Math.PI });
    parts.jet = add(r, new THREE.TorusGeometry(0.2, 0.045, 8, 20), c, { y: 0.24, rx: Math.PI / 2, mat: jetMat, cast: false });
    parts.jetMat = jetMat;

    const body = new THREE.Group();
    r.add(body);
    add(body, new THREE.SphereGeometry(0.48, 20, 16), c, { y: 0.85, s: [1, 0.92, 0.95], outline: 0.05 });
    add(body, new THREE.TorusGeometry(0.3, 0.06, 8, 20), SKIN, { y: 1.22, rx: Math.PI / 2 }); // collar
    add(body, new THREE.BoxGeometry(0.2, 0.26, 0.04), '#ffffff', { y: 0.85, z: 0.45, rx: -0.15, cast: false }); // book emblem
    add(body, new THREE.BoxGeometry(0.02, 0.26, 0.05), c, { y: 0.85, z: 0.46, rx: -0.15, cast: false });

    const head = new THREE.Group();
    head.position.y = 1.58;
    body.add(head);
    add(head, new THREE.SphereGeometry(0.44, 20, 16), SKIN, { outline: 0.05 });
    add(head, new RoundedBoxGeometry(0.62, 0.36, 0.1, 3, 0.08), SCREEN, { z: 0.36 });
    const eyes = [-0.14, 0.14].map((sx) =>
      add(head, new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14), c, { x: sx, z: 0.42, rx: Math.PI / 2, mat: eyeMat, cast: false }));
    // big round glasses
    for (const sx of [-0.14, 0.14]) add(head, new THREE.TorusGeometry(0.12, 0.025, 6, 20), GOLD, { x: sx, z: 0.45 });
    add(head, new THREE.BoxGeometry(0.06, 0.025, 0.02), GOLD, { z: 0.46, cast: false });
    // satellite dish on top
    const dish = new THREE.Group();
    dish.position.y = 0.42;
    head.add(dish);
    add(dish, new THREE.CylinderGeometry(0.03, 0.04, 0.18, 6), DARK, { y: 0.06 });
    const bowl = new THREE.Group();
    bowl.position.y = 0.18;
    bowl.rotation.x = 0.5;
    dish.add(bowl);
    add(bowl, new THREE.SphereGeometry(0.24, 16, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), SKIN, {
      y: 0.24, mat: surface({ color: SKIN, side: THREE.DoubleSide }), outline: 0.04,
    });
    add(bowl, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 4), DARK, { y: 0.08 });
    const ball = add(bowl, new THREE.SphereGeometry(0.05, 8, 6), c, { y: 0.17, mat: ballMat, outline: 0.15 });
    parts.dish = dish;
    parts.bowl = bowl;

    const L = arm(body, -1, { x: 0.48, y: 1.05, r: 0.07, len: 0.32, color: c });
    const R = arm(body, 1, { x: 0.48, y: 1.05, r: 0.07, len: 0.32, color: c });
    // an open book in the right hand, with one page that flips
    const book = new THREE.Group();
    book.position.set(-0.05, -0.02, 0.15);
    book.rotation.set(-0.9, -0.2, 0);
    R.hand.add(book);
    for (const s of [-1, 1]) {
      const half = new THREE.Group();
      half.rotation.y = s * 0.35;
      book.add(half);
      add(half, new THREE.BoxGeometry(0.22, 0.3, 0.025), '#dc2626', { x: s * 0.11, outline: 0.06 });
      add(half, new THREE.BoxGeometry(0.2, 0.27, 0.02), '#fff8e7', { x: s * 0.11, z: 0.02, cast: false });
    }
    const page = new THREE.Group();
    page.position.z = 0.035;
    book.add(page);
    add(page, new THREE.BoxGeometry(0.19, 0.26, 0.005), '#ffffff', { x: 0.1, cast: false });
    parts.book = book;
    parts.page = page;
    return { body, head, eyes, ball, arms: [L.pivot, R.pivot], parts, height: 2.6 };
  },

  analyst(r, c, eyeMat, ballMat) {
    const parts = {};
    // tank treads
    for (const sx of [-1, 1]) {
      add(r, new RoundedBoxGeometry(0.28, 0.32, 0.95, 3, 0.12), INK, { x: sx * 0.38, y: 0.16 });
      for (const z of [-0.3, 0, 0.3]) add(r, new THREE.CylinderGeometry(0.1, 0.1, 0.3, 10), '#9ca3af', { x: sx * 0.38, y: 0.16, z, rz: Math.PI / 2, cast: false });
    }
    add(r, new THREE.BoxGeometry(0.5, 0.2, 0.6), DARK, { y: 0.32 });

    const body = new THREE.Group();
    r.add(body);
    add(body, new RoundedBoxGeometry(1.1, 0.8, 0.75, 4, 0.16), c, { y: 0.8, outline: 0.05 });
    // chest gauge with a needle
    add(body, new THREE.CylinderGeometry(0.18, 0.18, 0.04, 20), '#ffffff', { x: 0.18, y: 0.82, z: 0.38, rx: Math.PI / 2, outline: 0.1 });
    add(body, new THREE.CylinderGeometry(0.17, 0.17, 0.045, 20, 1, false, Math.PI * 0.5, Math.PI * 0.35), '#ef4444', { x: 0.18, y: 0.82, z: 0.385, rx: Math.PI / 2, cast: false });
    const needle = new THREE.Group();
    needle.position.set(0.18, 0.82, 0.41);
    body.add(needle);
    add(needle, new THREE.BoxGeometry(0.025, 0.15, 0.02), INK, { y: 0.07, cast: false });
    parts.needle = needle;
    // pocket with pens
    add(body, new THREE.BoxGeometry(0.24, 0.2, 0.04), '#fde68a', { x: -0.26, y: 0.72, z: 0.38, cast: false });
    ['#ef4444', '#3b82f6', '#22c55e'].forEach((pc, i) =>
      add(body, new THREE.CylinderGeometry(0.02, 0.02, 0.16, 5), pc, { x: -0.33 + i * 0.07, y: 0.84, z: 0.37, cast: false }));

    const head = new THREE.Group();
    head.position.y = 1.55;
    body.add(head);
    add(head, new RoundedBoxGeometry(0.95, 0.68, 0.66, 4, 0.14), SKIN, { outline: 0.05 });
    add(head, new RoundedBoxGeometry(0.75, 0.45, 0.08, 2, 0.06), SCREEN, { y: -0.04, z: 0.32 });
    const eyes = [-0.17, 0.17].map((sx) => add(head, new THREE.BoxGeometry(0.13, 0.13, 0.04), c, { x: sx, y: -0.02, z: 0.37, mat: eyeMat, cast: false }));
    // goggles pushed up on the forehead
    add(head, new THREE.BoxGeometry(0.98, 0.08, 0.68), INK, { y: 0.24, cast: false });
    for (const sx of [-0.18, 0.18]) {
      add(head, new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16), '#7dd3fc', { x: sx, y: 0.26, z: 0.35, rx: Math.PI / 2, outline: 0.12 });
    }
    // light bulb on top (the glow light)
    add(head, new THREE.CylinderGeometry(0.07, 0.08, 0.12, 10), '#9ca3af', { y: 0.4 });
    const ball = add(head, new THREE.SphereGeometry(0.13, 12, 10), '#fff3b0', { y: 0.55, mat: ballMat, outline: 0.08 });

    const L = arm(body, -1, { x: 0.68, y: 1.0, r: 0.12, len: 0.34, color: c });
    const R = arm(body, 1, { x: 0.68, y: 1.0, r: 0.12, len: 0.34, color: c });
    // a beaker of glowing liquid in the right hand
    const beaker = new THREE.Group();
    beaker.position.set(0, -0.04, 0.16);
    R.hand.add(beaker);
    const liquidMat = M('#4ade80', '#22c55e', true);
    add(beaker, new THREE.CylinderGeometry(0.075, 0.075, 0.12, 12), '#4ade80', { y: -0.04, mat: liquidMat, cast: false });
    add(beaker, new THREE.CylinderGeometry(0.09, 0.085, 0.26, 12, 1, true), '#ffffff', {
      mat: surface({ color: '#e0f2fe', transparent: true, opacity: 0.45, side: THREE.DoubleSide }), cast: false,
    });
    add(beaker, new THREE.TorusGeometry(0.09, 0.015, 5, 14), '#e0f2fe', { y: 0.13, rx: Math.PI / 2, cast: false });
    parts.beaker = beaker;
    parts.liquidMat = liquidMat;
    return { body, head, eyes, ball, arms: [L.pivot, R.pivot], parts, height: 2.5 };
  },

  writer(r, c, eyeMat, ballMat) {
    const parts = {};
    // unicycle: one wheel + fork. The whole robot balances on it.
    const cycle = new THREE.Group();
    r.add(cycle);
    const wheel = new THREE.Group();
    wheel.position.y = 0.32;
    cycle.add(wheel);
    add(wheel, new THREE.TorusGeometry(0.25, 0.07, 8, 24), INK, { ry: Math.PI / 2 });
    add(wheel, new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), '#9ca3af', { rz: Math.PI / 2 });
    for (let i = 0; i < 4; i++) add(wheel, new THREE.BoxGeometry(0.02, 0.44, 0.02), '#9ca3af', { rx: (i * Math.PI) / 4, cast: false });
    for (const sx of [-1, 1]) add(cycle, new THREE.CylinderGeometry(0.025, 0.025, 0.42, 6), DARK, { x: sx * 0.09, y: 0.53 });
    parts.wheel = wheel;

    const body = new THREE.Group();
    r.add(body);
    add(body, new THREE.SphereGeometry(0.42, 20, 16), c, { y: 1.02, s: [1, 1.18, 0.95], outline: 0.05 });
    for (const y of [1.1, 0.92]) add(body, new THREE.SphereGeometry(0.04, 6, 5), '#ffffff', { y, z: 0.4, cast: false });
    // scarf
    add(body, new THREE.TorusGeometry(0.28, 0.08, 8, 20), '#fde047', { y: 1.42, rx: Math.PI / 2, outline: 0.06 });
    add(body, new THREE.BoxGeometry(0.14, 0.34, 0.06), '#fde047', { x: 0.16, y: 1.25, z: 0.3, rz: 0.15, outline: 0.06 });

    const head = new THREE.Group();
    head.position.y = 1.78;
    body.add(head);
    add(head, new THREE.SphereGeometry(0.4, 20, 16), SKIN, { outline: 0.05 });
    const eyes = [-0.13, 0.13].map((sx) => add(head, new THREE.SphereGeometry(0.065, 10, 8), c, { x: sx, y: 0.03, z: 0.36, s: [1, 1.25, 0.6], mat: eyeMat, cast: false }));
    for (const sx of [-0.24, 0.24]) add(head, new THREE.CircleGeometry(0.06, 12), '#fda4af', { x: sx, y: -0.08, z: 0.33 + 0.02, ry: sx * 0.9, cast: false });
    add(head, new THREE.TorusGeometry(0.06, 0.015, 5, 10, Math.PI), INK, { y: -0.1, z: 0.38, rz: Math.PI, cast: false }); // smile
    // beret with a glowing pom-pom
    add(head, new THREE.SphereGeometry(0.36, 18, 10), '#b91c1c', { x: 0.05, y: 0.3, s: [1, 0.33, 1], rz: 0.25, outline: 0.06 });
    const ball = add(head, new THREE.SphereGeometry(0.06, 8, 6), c, { x: 0.02, y: 0.44, mat: ballMat, outline: 0.12 });

    const L = arm(body, -1, { x: 0.42, y: 1.18, r: 0.08, len: 0.3, color: c });
    const R = arm(body, 1, { x: 0.42, y: 1.18, r: 0.08, len: 0.3, color: c });
    // notepad in the left hand
    const pad = new THREE.Group();
    pad.position.set(0.04, -0.02, 0.14);
    pad.rotation.set(-0.7, 0.4, 0);
    L.hand.add(pad);
    add(pad, new THREE.BoxGeometry(0.28, 0.36, 0.03), c, { outline: 0.06 });
    add(pad, new THREE.BoxGeometry(0.24, 0.31, 0.01), '#ffffff', { y: -0.01, z: 0.02, cast: false });
    for (let i = 0; i < 4; i++) add(pad, new THREE.BoxGeometry(0.17, 0.015, 0.01), '#94a3b8', { y: 0.08 - i * 0.06, z: 0.03, cast: false });
    // a quill pen in the right hand
    const quill = new THREE.Group();
    quill.position.set(0, 0.02, 0.06);
    quill.rotation.set(0.5, 0, -0.3);
    R.hand.add(quill);
    add(quill, new THREE.CylinderGeometry(0.012, 0.004, 0.18, 5), INK, { y: -0.06 });
    add(quill, new THREE.SphereGeometry(0.07, 8, 6), '#ffffff', { y: 0.2, s: [0.45, 2.6, 0.15], outline: 0.08 });
    parts.pad = pad;
    parts.quill = quill;
    return { body, head, eyes, ball, arms: [L.pivot, R.pivot], parts, height: 2.6 };
  },
};

/** Build the agent robot for `id` inside station group `g` at local (x, z). */
export function buildRobot(g, id, x, z) {
  const a = AGENTS[id];
  const r = new THREE.Group();
  r.position.set(x, 0, z);
  g.add(r);
  const eyeMat = M(a.color, a.color, true); // unique: turns red on error
  const ballMat = M(a.color, a.color, true);
  const built = BODY[id](r, a.color, eyeMat, ballMat);
  return { id, root: r, eyeMat, ballMat, color: a.color, pose: {}, ...built };
}

// ---------------------------------------------------------------------------
// Personalities. Each returns a target pose for this frame; animateRobot()
// eases the robot towards it, so switching status never snaps.
//   bob/shake: body up / sideways      sway/lean/turn: body roll / pitch / yaw
//   hTilt/hNod/hTurn: head roll / pitch (+ = look down) / yaw
//   lf/lo, rf/ro: left/right arm forward and outward (radians)
// ---------------------------------------------------------------------------
const wave = (t, f, a = 1, p = 0) => Math.sin(t * f + p) * a;

const PERSONA = {
  planner(st, t, n, dt) {
    const P = { bob: wave(t, 2, 0.015), lf: 0.7, lo: 0.1, rf: 0.1, ro: 0.12 };
    let march = 0;
    if (st === 'waiting') {
      Object.assign(P, { lf: 1.2, hNod: 0.25 });
      n.parts.legs[1].rotation.x = -Math.max(0, wave(t, 6)) * 0.3; // impatient foot tap
    } else if (st === 'thinking') {
      // pacing in place, hand on chin, turning side to side
      march = 6;
      Object.assign(P, { turn: wave(t, 0.9, 0.6), rf: 2.0, ro: -0.35, hTilt: wave(t, 1.3, 0.1), bob: Math.abs(wave(t, 6, 0.04)) });
    } else if (st === 'tool') {
      // pointing at the kanban board and moving cards
      march = 9;
      Object.assign(P, { turn: 0.55, hTurn: 0.45, rf: 1.3 + wave(t, 4, 0.35), ro: 1.1, lf: 1.0, bob: Math.abs(wave(t, 9, 0.03)) });
    } else if (st === 'done') {
      Object.assign(P, { rf: 2.5, ro: 1.0, lean: -0.08, hNod: -0.1 }); // salute
    } else if (st === 'error') {
      Object.assign(P, { hTurn: wave(t, 18, 0.4), lf: 0.4, lo: 1.2, rf: 0.4, ro: 1.2, shake: wave(t, 40, 0.03) });
    }
    n.parts.legs.forEach((leg, i) => {
      if (st === 'waiting' && i === 1) return;
      const want = march ? wave(t, march, 0.35, i * Math.PI) : 0;
      leg.rotation.x += (want - leg.rotation.x) * 0.3;
    });
    return P;
  },

  researcher(st, t, n, dt) {
    // always hovering; the dish slowly scans
    const P = { bob: 0.25 + wave(t, 2, 0.07), rf: 0.4, ro: 0.15, lf: 0.2, lo: 0.15, hTurn: wave(t, 0.5, 0.4) };
    let dishSpeed = 0.4;
    let jet = 0.6 + wave(t, 12, 0.2);
    if (st === 'waiting') {
      Object.assign(P, { rf: 1.1, ro: -0.25, lf: 1.0, lo: -0.15, hNod: 0.3, hTurn: 0 }); // reading
    } else if (st === 'thinking') {
      Object.assign(P, { lf: 2.1, lo: -0.3, rf: 0.5, hTilt: wave(t, 1.5, 0.2), lean: 0.05 });
      dishSpeed = 1.2;
    } else if (st === 'tool') {
      // scanning: rises higher, dish spins fast, head swivels
      Object.assign(P, { bob: 0.45 + wave(t, 6, 0.05), hTurn: wave(t, 3, 0.7), lo: 0.5, ro: 0.5, lf: 0.3, rf: 0.9, lean: 0.1 });
      dishSpeed = 8;
      jet = 1.2 + wave(t, 20, 0.3);
    } else if (st === 'done') {
      Object.assign(P, { bob: 0.35 + Math.abs(wave(t, 4, 0.12)), rf: 2.6, ro: 0.3, lf: 2.4, lo: 0.5, hNod: -0.15, hTurn: 0 });
    } else if (st === 'error') {
      // the thruster sputters and it sinks
      Object.assign(P, { bob: 0.06, shake: wave(t, 35, 0.03), lf: 0.3, lo: 1.4, rf: 0.3, ro: 1.4, hTurn: 0 });
      dishSpeed = 0;
      jet = Math.random() < 0.5 ? 0.1 : 1.0;
    }
    n.parts.dish.rotation.y += dt * dishSpeed;
    n.parts.bowl.rotation.x += ((st === 'error' ? 1.2 : 0.5) - n.parts.bowl.rotation.x) * 0.1;
    n.parts.jetMat.emissiveIntensity = jet;
    // flip a page every so often while reading
    const flipping = st === 'waiting' || st === 'thinking';
    n.parts.page.rotation.y = flipping ? -Math.max(0, wave(t, 1.2)) * 2.6 : 0;
    return P;
  },

  analyst(st, t, n, dt) {
    const P = { bob: wave(t, 1.6, 0.01), rf: 0.6, ro: 0.15, lf: 0.15, lo: 0.15 };
    let needle = 1.1; // + = left (low), - = right (high / red zone)
    let liquid = 0.3;
    n.parts.beaker.visible = true;
    if (st === 'waiting') {
      Object.assign(P, { rf: 0.9 + wave(t, 5, 0.1), ro: 0.2 + wave(t, 5, 0.1, Math.PI / 2), hTurn: 0.3, hNod: 0.2 }); // swirling
      needle = 0.6;
    } else if (st === 'thinking') {
      // holds the beaker up to its eye and scratches its head
      Object.assign(P, { rf: 1.9, ro: -0.35, lf: 2.6, lo: 0.6 + wave(t, 8, 0.1), hTilt: wave(t, 1.2, 0.15) });
      needle = wave(t, 2, 0.25);
      liquid = 0.8;
    } else if (st === 'tool') {
      // typing furiously, gauge needle jumping
      n.parts.beaker.visible = false;
      Object.assign(P, { lf: 1.3 + wave(t, 16, 0.25), lo: -0.1, rf: 1.3 + wave(t, 16, 0.25, Math.PI), ro: -0.1, hNod: 0.25, shake: wave(t, 30, 0.01) });
      needle = -0.5 + wave(t, 9, 0.3);
      liquid = 1.2;
    } else if (st === 'done') {
      Object.assign(P, { rf: 2.7, ro: 0.3, lf: 0.5, lo: 0.9, bob: Math.abs(wave(t, 4, 0.05)) }); // cheers!
      needle = -1.0;
      liquid = 1.0;
    } else if (st === 'error') {
      Object.assign(P, { lf: 2.6 + wave(t, 14, 0.4), lo: 0.6, rf: 2.6 + wave(t, 14, 0.4, 1), ro: 0.6, shake: wave(t, 40, 0.05) });
      needle = -1.25 + wave(t, 30, 0.15);
    }
    n.parts.needle.rotation.z += (needle - n.parts.needle.rotation.z) * 0.2;
    n.parts.liquidMat.emissiveIntensity = liquid;
    return P;
  },

  writer(st, t, n, dt) {
    // always balancing on its unicycle
    let wob = 1;
    const P = { rf: 0.4, ro: 0.1, lf: 0.5, lo: -0.05 };
    if (st === 'waiting') {
      Object.assign(P, { rf: 2.1, ro: -0.3 + wave(t, 7, 0.08), hTilt: 0.15, lf: 0.3 }); // tapping quill on chin
    } else if (st === 'thinking') {
      Object.assign(P, { hNod: -0.25, hTurn: wave(t, 0.6, 0.3), rf: 1.6, ro: 0.2 }); // looking up, dreaming
      n.parts.quill.rotation.y += dt * 4;
    } else if (st === 'tool') {
      // scribbling on the notepad
      Object.assign(P, { lf: 1.1, lo: -0.2, rf: 1.1 + wave(t, 18, 0.12), ro: -0.15 + wave(t, 18, 0.08, Math.PI / 2), hNod: 0.35 });
      wob = 0.5;
    } else if (st === 'done') {
      Object.assign(P, { lf: 2.7, lo: 0.3, rf: 2.3, ro: 0.5 + wave(t, 8, 0.3), bob: Math.abs(wave(t, 5, 0.06)) }); // page held up
    } else if (st === 'error') {
      Object.assign(P, { lf: 0.4, lo: 1.3, rf: 0.4, ro: 1.3 });
      wob = 4;
    }
    const lean = (wave(t, 1.7, 0.06) + wave(t, 3.1, 0.02)) * wob;
    P.sway = lean;
    n.root.rotation.z = lean * 0.6; // the wheel leans too
    n.parts.wheel.rotation.x = wave(t, 1.7, 0.5 * wob);
    return P;
  },
};

const KEYS = ['bob', 'shake', 'sway', 'lean', 'turn', 'hTilt', 'hNod', 'hTurn', 'lf', 'lo', 'rf', 'ro'];
const RED = new THREE.Color(STATUS.bad);

/** Called every frame: personality pose + eyes, blinking and the glowing light. */
export function animateRobot(n, status, time, dt, changed) {
  if (n.model) animateModel(n, status, dt); // a Blender robot plays its own animations (models.js)
  else posePrimitive(n, status, time, dt);
  colourAndBlink(n, status, time, changed);
}

// The code-made robot: ease towards this agent's personality pose.
function posePrimitive(n, status, time, dt) {
  const want = PERSONA[n.id](status, time, n, dt);
  const k = 1 - Math.exp(-dt * 10); // smooth, frame-rate independent easing
  const p = n.pose;
  for (const key of KEYS) {
    const target = want[key] ?? 0;
    p[key] = key === 'bob' || key === 'shake' ? target : (p[key] ?? 0) + (target - (p[key] ?? 0)) * k;
  }
  n.body.position.y = p.bob;
  n.body.position.x = p.shake;
  n.body.rotation.set(p.lean, p.turn, p.sway);
  n.head.rotation.set(p.hNod, p.hTurn, p.hTilt);
  const [L, R] = n.arms;
  L.rotation.set(-p.lf, 0, -p.lo);
  R.rotation.set(-p.rf, 0, p.ro);
}

// Eyes turn red on errors, blink now and then; the light glows while the agent works.
function colourAndBlink(n, status, time, changed) {
  if (changed) {
    const err = status === 'error';
    const col = err ? RED : new THREE.Color(n.eyeBase ?? n.color); // Blender robots keep their own eye colour
    n.eyeMat.color.copy(col);
    n.eyeMat.emissive.copy(col);
    if (n.lightBase) {
      // Blender robot: its light keeps the colour it was modelled with, red on errors.
      n.ballMat.color.copy(err ? RED : n.lightBase);
      n.ballMat.emissive.copy(err ? RED : n.lightBase);
    } else {
      n.ballMat.emissive.copy(col);
      if (n.id !== 'analyst') n.ballMat.color.copy(col); // the analyst's bulb stays a bulb
    }
  }
  const blink = Math.sin(time * 0.9 + n.id.length) > 0.985 ? 0.1 : status === 'done' ? 0.35 : 1;
  n.eyes.forEach((e) => {
    // Blender eyes squash along whichever axis points up (models.js works it out).
    const axis = e.userData.blinkAxis;
    if (axis) e.scale[axis] = e.userData.baseScale[axis] * blink;
    else e.scale.y = blink;
  });
  n.ballMat.emissiveIntensity =
    status === 'idle' || status === 'waiting' ? 0.15 : 0.6 + Math.sin(time * (status === 'error' ? 14 : 5)) * 0.4;
}
