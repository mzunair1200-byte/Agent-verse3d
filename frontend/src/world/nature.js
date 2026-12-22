// Nature kit: trees, palms, bushes, rocks, stumps, mushrooms, benches.
//
// Simple version: each builder makes one small group at (x, 0, z) out of a few
// merged shapes (so a whole tree is only 2-3 draw calls) and returns some facts
// the island needs: how big its collider is and whether it can sway.
//
// "Realistic but cartoon": trunks taper and fork, canopies are clusters of soft
// lumpy blobs, pine tiers have uneven rims, rocks are bumpy instead of faceted.
//
// These are the stand-ins you see until nature.glb (the Blender plants) has loaded;
// forest.js then draws the Blender ones in the same places. `plant` says which.
import * as THREE from 'three';
import { add, fuse, addOrganic, lumpy, merge, placed, rnd } from './toolkit.js';

const pick = (arr) => arr[(rnd() * arr.length) | 0];
const LEAF = ['#4caf50', '#5cbf5a', '#3f9e4a', '#6fcf5f', '#58b34f'];
const PINE = ['#2f7d46', '#2a6e40', '#37894d'];
const BARK = ['#7a4e32', '#6e4630', '#86583a'];

// A tapered, slightly bent cylinder: trunks and branches.
function limb(r0, r1, h, { x = 0, y = 0, z = 0, rx = 0, rz = 0, ry = 0 } = {}) {
  const g = new THREE.CylinderGeometry(r1, r0, h, 8, 3);
  g.translate(0, h / 2, 0); // base at the origin, so rotations pivot at the base
  return placed(g, { x, y, z, rx, ry, rz });
}

// Jitter a cone's rim so pine tiers look hand-cut, not machine-made.
function raggedCone(r, h, segs, phase) {
  const g = new THREE.ConeGeometry(r, h, segs, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const k = 1 + 0.13 * Math.sin(Math.atan2(z, x) * 3 + phase) + 0.06 * Math.sin(Math.atan2(z, x) * 7 + phase * 2);
    // the lower the vertex, the more it droops and the more it is jittered
    const low = 0.5 - p.getY(i) / h; // 1 at the rim, 0 at the tip
    p.setXYZ(i, x * k, p.getY(i) - low * low * 0.18 * r, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------

/** Broad-leaf tree: forked trunk + a cluster of lumpy blobs for the crown. */
export function oak(root, x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  root.add(g);
  const lean = (rnd() - 0.5) * 0.12;
  const trunk = merge([
    limb(0.5, 0.3, 0.35), // root flare
    limb(0.32, 0.2, 2.1, { rz: lean }),
    limb(0.13, 0.06, 1.0, { y: 1.5, rz: 0.75, ry: rnd() * 6 }),
    limb(0.12, 0.05, 0.9, { y: 1.7, rz: -0.7, ry: rnd() * 6 }),
  ]);
  addOrganic(g, trunk, pick(BARK), { hull: 0.035 });

  const cy = 2.9;
  const blobs = [placed(lumpy(1.25, { detail: 3, amt: 0.12 }), {})];
  const n = 4 + ((rnd() * 2) | 0);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.6;
    const r = 0.75 + rnd() * 0.25;
    blobs.push(placed(lumpy(r, { detail: 3, amt: 0.15 }), { x: Math.cos(a) * 0.95, y: -0.25 + rnd() * 0.5, z: Math.sin(a) * 0.95 }));
  }
  blobs.push(placed(lumpy(0.85, { detail: 3, amt: 0.14 }), { x: (rnd() - 0.5) * 0.4, y: 0.85, z: (rnd() - 0.5) * 0.4 }));
  const leaf = pick(LEAF);
  const crown = addOrganic(g, merge(blobs), leaf, { y: cy, hull: 0.055 });
  crown.position.x = Math.sin(lean) * -1.5; // crown follows the lean of the trunk
  return { group: g, crown, collider: 0.34 * s, top: (cy + 1.2) * s, leaf, kind: 'tree', plant: 'oak' };
}

/** Pine / fir: thin trunk + 4 drooping, uneven tiers. */
export function pine(root, x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  root.add(g);
  addOrganic(g, merge([limb(0.34, 0.2, 0.3), limb(0.22, 0.12, 1.6)]), pick(BARK), { hull: 0.03 });
  const tiers = [];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const r = 1.35 - i * 0.26;
    const h = 1.35 - i * 0.1;
    tiers.push(placed(raggedCone(r, h, 10, rnd() * 6), { y: 1.55 + i * 0.68, ry: rnd() * 6 }));
  }
  const leaf = pick(PINE);
  const crown = addOrganic(g, merge(tiers), leaf, { hull: 0.045 });
  return { group: g, crown, collider: 0.26 * s, top: 4.4 * s, leaf, kind: 'tree', plant: 'pine' };
}

/** Palm: curved ringed trunk, drooping fronds and coconuts. Lives near the beach. */
export function palm(root, x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  g.rotation.y = Math.atan2(x, z) - Math.PI / 2; // lean out towards the sea
  root.add(g);
  const segs = [];
  let px = 0;
  let py = 0;
  const N = 8;
  const L = 0.52;
  for (let i = 0; i < N; i++) {
    const bend = (i / N) * 0.55; // curves more towards the top
    const r = 0.2 - i * 0.011;
    const c = new THREE.CylinderGeometry(r * 1.18, r, L, 9);
    c.translate(0, L / 2, 0);
    segs.push(placed(c, { x: px, y: py, rz: -bend }));
    px += Math.sin(bend) * L;
    py += Math.cos(bend) * L * 0.98;
  }
  addOrganic(g, merge(segs), '#a77b4f', { hull: 0.03 });

  const fronds = [];
  const F = 8;
  for (let i = 0; i < F; i++) {
    const f = new THREE.SphereGeometry(1, 12, 6);
    f.scale(0.8, 0.04, 0.17);
    f.translate(0.8, 0, 0);
    const p = f.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const fx = p.getX(k);
      p.setY(k, p.getY(k) + fx * 0.35 - fx * fx * 0.3); // arch up first, then droop towards the tip
    }
    f.computeVertexNormals();
    fronds.push(placed(f, { s: 1.0 + rnd() * 0.25, ry: (i / F) * Math.PI * 2 + rnd() * 0.3, rz: 0.15 - rnd() * 0.2 }));
  }
  const leaf = pick(['#4caf50', '#5bbf4f', '#43a047']);
  const crown = addOrganic(g, merge(fronds), leaf, { x: px, y: py, hull: 0.025 });
  const nuts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    nuts.push(placed(new THREE.SphereGeometry(0.16, 10, 8), { x: px + Math.cos(a) * 0.2, y: py - 0.18, z: Math.sin(a) * 0.2 }));
  }
  addOrganic(g, merge(nuts), '#6b4a2b', { hull: 0.025 });
  return { group: g, crown, collider: 0.24 * s, top: (py + 0.5) * s, leaf, kind: 'tree', plant: 'palm' };
}

/** Round bush, sometimes with flowers or berries. No collider: you squeeze through it. */
export function bush(root, x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  g.rotation.y = rnd() * 6;
  root.add(g);
  const n = 2 + ((rnd() * 3) | 0);
  const blobs = [];
  const tops = [];
  for (let i = 0; i < n; i++) {
    const r = 0.45 + rnd() * 0.3;
    const bx = (rnd() - 0.5) * 0.9;
    const bz = (rnd() - 0.5) * 0.9;
    blobs.push(placed(lumpy(r, { detail: 3, amt: 0.14, squash: [1, 0.82, 1] }), { x: bx, y: r * 0.6, z: bz }));
    tops.push([bx, r * 0.6, bz, r]);
  }
  const leaf = pick(LEAF);
  const crown = addOrganic(g, merge(blobs), leaf, { hull: 0.04 });
  if (rnd() < 0.55) {
    const col = pick(['#ff7eb6', '#ffd23f', '#ffffff', '#ef4444', '#b28dff']);
    const dots = [];
    for (const [bx, by, bz, r] of tops) {
      for (let k = 0; k < 4; k++) {
        const u = rnd() * Math.PI * 2;
        const v = 0.2 + rnd() * 1.1; // upper half only
        dots.push(
          placed(new THREE.SphereGeometry(0.07, 6, 5), {
            x: bx + Math.cos(u) * Math.sin(v) * r * 0.97,
            y: by + Math.cos(v) * r * 0.8,
            z: bz + Math.sin(u) * Math.sin(v) * r * 0.97,
          }),
        );
      }
    }
    add(crown, merge(dots), col, { cast: false });
  }
  return { group: g, crown, collider: 0, top: 1.1 * s, leaf, kind: 'bush', plant: 'bush' };
}

/** Bumpy rock (sometimes a little cluster of them). */
export function rock(root, x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rnd() * 6;
  root.add(g);
  const cols = ['#a9a6b5', '#9c98a8', '#b8b3c2'];
  const r = (0.45 + rnd() * 0.35) * s;
  const parts = [placed(lumpy(r, { detail: 1, amt: 0.2, freq: 3.2, squash: [1, 0.62, 1.1] }), { y: r * 0.25 })];
  if (rnd() < 0.5) {
    const r2 = r * (0.4 + rnd() * 0.25);
    parts.push(placed(lumpy(r2, { detail: 1, amt: 0.22, freq: 3.5, squash: [1, 0.7, 1] }), { x: r * 1.05, y: r2 * 0.2, z: r * 0.3 }));
  }
  addOrganic(g, merge(parts), pick(cols), { hull: 0.045 });
  // a cap of moss on bigger rocks
  if (r > 0.6) addOrganic(g, lumpy(r * 0.55, { detail: 1, amt: 0.2, squash: [1.2, 0.35, 1.1] }), '#6fae55', { y: r * 0.62, hull: 0.03 });
  return { group: g, collider: r * 1.05, kind: 'rock', plant: 'rock' };
}

/** Tree stump with growth rings on top. */
export function stump(root, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  root.add(g);
  addOrganic(g, merge([limb(0.55, 0.42, 0.2), limb(0.44, 0.4, 0.55)]), '#7a4e32', { hull: 0.035 });
  add(g, new THREE.CylinderGeometry(0.37, 0.37, 0.04, 16), '#e0bb8a', { y: 0.56, cast: false });
  add(g, new THREE.TorusGeometry(0.22, 0.02, 4, 18), '#b98458', { y: 0.585, rx: Math.PI / 2, cast: false });
  add(g, new THREE.TorusGeometry(0.11, 0.02, 4, 14), '#b98458', { y: 0.585, rx: Math.PI / 2, cast: false });
  return { group: g, collider: 0.5, kind: 'stump', plant: 'stump' };
}

/** A few red-and-white mushrooms. Pure decoration. */
export function mushrooms(root, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  root.add(g);
  const stems = [];
  const caps = [];
  const dots = [];
  const n = 2 + ((rnd() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const mx = (rnd() - 0.5) * 0.7;
    const mz = (rnd() - 0.5) * 0.7;
    const h = 0.18 + rnd() * 0.2;
    const r = 0.12 + rnd() * 0.1;
    stems.push(placed(new THREE.CylinderGeometry(r * 0.45, r * 0.55, h, 8), { x: mx, y: h / 2, z: mz }));
    caps.push(placed(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), { x: mx, y: h, z: mz, s: [1, 0.75, 1] }));
    for (let k = 0; k < 3; k++) {
      const u = rnd() * 6.28;
      dots.push(placed(new THREE.SphereGeometry(r * 0.17, 5, 4), { x: mx + Math.cos(u) * r * 0.55, y: h + r * 0.58, z: mz + Math.sin(u) * r * 0.55 }));
    }
  }
  addOrganic(g, merge(stems), '#f5eedc', { hull: 0.02 });
  addOrganic(g, merge(caps), '#e2463f', { hull: 0.025 });
  add(g, merge(dots), '#ffffff', { cast: false });
  return { group: g, collider: 0, kind: 'deco', plant: 'mushrooms' };
}

/** Park bench facing `face` (a yaw angle). */
export function bench(root, x, z, face) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = face;
  root.add(g);
  const wood = '#b98458';
  for (let i = 0; i < 3; i++) add(g, new THREE.BoxGeometry(1.9, 0.07, 0.16), wood, { y: 0.5, z: -0.2 + i * 0.19, outline: 0.03 });
  for (let i = 0; i < 2; i++) add(g, new THREE.BoxGeometry(1.9, 0.14, 0.06), wood, { y: 0.8 + i * 0.2, z: -0.32, rx: -0.15, outline: 0.03 });
  for (const sx of [-0.8, 0.8]) {
    add(g, new THREE.BoxGeometry(0.08, 0.5, 0.5), '#3f3a52', { x: sx, y: 0.25, outline: 0.04 });
    add(g, new THREE.BoxGeometry(0.08, 0.55, 0.06), '#3f3a52', { x: sx, y: 0.75, z: -0.3, rx: -0.15 });
  }
  fuse(g);
  return { group: g, kind: 'bench' };
}

