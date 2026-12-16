// The opening: you first see only the plaza, a tiny island in the sea. Press Play
// and the rest of the world grows out of it.
//
// Simple version: everything is already built, just shrunk to (almost) nothing.
// A circle grows from the fountain. The ground grows with it, and each tree, lamp or
// crate pops up when the circle reaches it. The four buildings rise last, one by one.
// It only changes how things LOOK: physics and collisions are there from the start.
import * as THREE from 'three';
import { AGENT_IDS } from '../data/agents.js';
import { bus } from '../events/bus.js';
import { useRun } from '../store/useRun.js';
import { ISLAND } from './layout.js';

const START_R = 8.2; // grass radius before Play: the plaza and its benches
const WAVE = 2.2; // seconds for the circle to reach the beach (faster than the player can run)
const POP = 0.45; // seconds for one thing to pop up
const RISE_AT = 1.5; // when the first building starts to rise
const RISE_GAP = 0.3; // seconds between buildings
const RISE = 0.6; // seconds for one building to rise
const TOTAL = RISE_AT + RISE_GAP * (AGENT_IDS.length - 1) + RISE;
const TINY = 0.0001; // not 0: a zero scale cannot be inverted

// 0 -> 1, but shoots a little past 1 and comes back: the "bounce".
const bounce = (u) => {
  const v = Math.min(1, u) - 1;
  return 1 + 2.7 * v * v * v + 1.7 * v * v;
};

export function createReveal({ root, island, stations, fx }) {
  const buildings = AGENT_IDS.map((id) => stations[id]);
  const skip = new Set([...island.ground, ...island.clouds, ...buildings.map((s) => s.group)]);

  // Sort the world: things that pop up one by one, and instanced grass/flowers.
  const items = [];
  const fields = [];
  for (const o of root.children) {
    if (skip.has(o) || o.isLight) continue;
    if (o.isInstancedMesh) {
      fields.push(sortByDistance(o));
      continue;
    }
    // `pad` = how wide it is, so it never pops up hanging over the edge of the grass.
    const hit = Math.min(Math.hypot(o.position.x, o.position.z) + (o.userData.pad ?? 0.6), ISLAND.grass);
    if (hit > START_R) items.push({ o, hit, base: o.scale.clone(), age: 0 });
  }

  const reveal = { active: true, zoom: 1, step, finish };
  let t = 0;
  let risen = 0; // how many buildings have started to rise

  // Grow the ground to radius r. The beach and foam keep their width around the grass.
  function setGround(r) {
    for (const m of island.ground) {
      const full = m.userData.radius;
      const k = (r + full - ISLAND.grass) / full;
      if (m.userData.flat) m.scale.set(k, k, 1); // a ring lying down: its own x and y are the ground
      else m.scale.set(k, 1, k);
    }
    for (const f of fields) {
      while (f.shown < f.dist.length && f.dist[f.shown] < r - 0.3) f.shown += 1;
      f.mesh.count = f.shown;
    }
  }

  function step(dt) {
    if (!reveal.active || !useRun.getState().started) return;
    if (t === 0) bus.emit('reveal');
    t += dt;

    const u = Math.min(1, t / WAVE);
    const r = THREE.MathUtils.lerp(START_R, ISLAND.grass, u * (1.3 - 0.3 * u));
    setGround(r);
    for (const it of items) {
      if (it.age >= POP || r < it.hit - 1e-6) continue;
      it.age += dt;
      it.o.scale.copy(it.base).multiplyScalar(Math.max(TINY, bounce(it.age / POP)));
    }

    buildings.forEach((st, i) => {
      const age = t - RISE_AT - i * RISE_GAP;
      if (age < 0) return;
      if (i >= risen) {
        risen = i + 1;
        fx.puff(st.center.clone().setY(0.6), '#ffffff', 14, 1.8);
        bus.emit('building_up', i);
      }
      const wide = Math.min(1, 0.5 + age / RISE);
      st.group.scale.set(wide, Math.max(TINY, bounce(age / RISE)), wide);
    });

    // The camera steps back to show the island growing, then returns.
    reveal.zoom = 1 + 0.8 * Math.sin(Math.PI * Math.min(1, t / TOTAL));
    if (t >= TOTAL) finish();
  }

  // Everything to its normal size.
  function finish() {
    setGround(ISLAND.grass);
    for (const f of fields) f.mesh.count = f.dist.length;
    for (const it of items) it.o.scale.copy(it.base);
    for (const st of buildings) st.group.scale.setScalar(1);
    reveal.zoom = 1;
    reveal.active = false;
    // The name plates may appear now. Queued, because the world is built while React renders.
    queueMicrotask(() => useRun.getState().setRevealed());
  }

  if (useRun.getState().revealed || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish(); // seen already (hot reload), or the player asked for less motion
  } else {
    setGround(START_R);
    for (const it of items) it.o.scale.setScalar(TINY);
    for (const st of buildings) st.group.scale.setScalar(TINY);
  }
  return reveal;
}

// Grass and flowers are hundreds of copies in one mesh. With the nearest copies first,
// "show everything inside the circle" is just raising mesh.count.
function sortByDistance(mesh) {
  mesh.computeBoundingSphere(); // now, with every copy: three.js keeps it and uses it for culling
  const m = mesh.instanceMatrix.array;
  const c = mesh.instanceColor?.array;
  const order = Array.from({ length: mesh.count }, (_, i) => ({ i, d: Math.hypot(m[i * 16 + 12], m[i * 16 + 14]) }));
  order.sort((a, b) => a.d - b.d);
  const oldM = m.slice();
  const oldC = c?.slice();
  order.forEach(({ i }, k) => {
    m.set(oldM.subarray(i * 16, i * 16 + 16), k * 16);
    c?.set(oldC.subarray(i * 3, i * 3 + 3), k * 3);
  });
  return { mesh, dist: order.map((o) => o.d), shown: 0 };
}
