// Things you can push around: crates (in stacks you can knock over), beach balls,
// barrels and logs. Each is a real Rapier body (see physics.js), so crates
// tumble, barrels tip over and roll, balls bounce and logs roll down.
//
// Every mesh group here is built around its own centre, because physics moves
// and rotates the group around that point.
import * as THREE from 'three';
import { add, fuse, INK } from './toolkit.js';
import { SPOTS } from './layout.js';

export function buildProps(root, physics) {
  const made = [];
  const group = (x, y, z, rot) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    if (rot) g.rotation.set(...rot);
    root.add(g);
    made.push(g);
    return g;
  };

  // --- crates ------------------------------------------------------------
  const crate = (x, y, z, s = 1, ry = 0) => {
    const h = 0.45 * s;
    const g = group(x, y + h, z, [0, ry, 0]);
    add(g, new THREE.BoxGeometry(0.9 * s, 0.9 * s, 0.9 * s), '#c98a4b', { outline: 0.04 });
    for (const yy of [-0.3, 0.3]) add(g, new THREE.BoxGeometry(0.94 * s, 0.1 * s, 0.94 * s), '#8a5a3b', { y: yy * s, cast: false });
    add(g, new THREE.BoxGeometry(0.1 * s, 0.6 * s, 0.94 * s), '#8a5a3b', { rz: 0.75, cast: false });
    add(g, new THREE.BoxGeometry(0.94 * s, 0.6 * s, 0.1 * s), '#8a5a3b', { rz: -0.75, cast: false });
    physics.addBody(g, { box: [h, h, h] }, { kind: 'crate', density: 4, friction: 0.8, bounce: 0.05, r: h * 1.15 });
  };
  // A pyramid of 3 + 2 + 1 crates: walk (or run!) into it to knock it down.
  const pyramid = ([cx, cz], rows = 3, ry = 0) => {
    const step = 0.92;
    const dir = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    for (let row = 0; row < rows; row++) {
      const n = rows - row;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * step;
        crate(cx + dir.x * off, row * 0.9 + 0.005 * row, cz + dir.z * off, 1, ry);
      }
    }
  };
  pyramid(SPOTS.cratesSE, 3, 0.8);
  pyramid(SPOTS.cratesSW, 2, -0.5);
  crate(SPOTS.cratesSW[0] + 1.6, 0, SPOTS.cratesSW[1] + 0.8, 0.8, 0.4);
  {
    const [x, z] = SPOTS.cratesNE;
    crate(x, 0, z, 1.25, 0.3);
    crate(x + 1.4, 0, z + 0.5, 0.8, 1.0);
    crate(x - 0.3, 1.12, z + 0.1, 0.75, 0.9);
    crate(x + 0.6, 0, z - 1.3, 0.7, 0.2);
  }

  // --- beach balls: light and bouncy, so they fly when kicked ------------
  const ball = (x, z, c1, c2) => {
    const r = 0.42;
    const g = group(x, r, z);
    for (let i = 0; i < 6; i++) {
      add(g, new THREE.SphereGeometry(r, 18, 14, (i * Math.PI) / 3, Math.PI / 3), i % 2 ? c1 : c2);
    }
    // one outline around the whole ball (an invisible sphere that only carries the ink hull)
    add(g, new THREE.SphereGeometry(r, 18, 14), '#ffffff', { outline: 0.06, cast: false, mat: new THREE.MeshBasicMaterial({ visible: false }) });
    add(g, new THREE.SphereGeometry(0.08, 8, 6), '#ffffff', { y: r - 0.01 }); // the cap on top
    physics.addBody(g, { ball: r }, { kind: 'ball', density: 1.1, bounce: 0.72, friction: 0.6, linDamp: 0.25, angDamp: 0.3, ccd: true, r });
  };
  ball(4.6, -7.0, '#ffffff', '#ef4444');
  ball(-6.4, -5.2, '#ffffff', '#3b82f6');
  ball(-4.0, 8.4, '#fde047', '#22c55e');
  ball(7.4, 4.4, '#ffffff', '#f59e0b');
  ball(SPOTS.picnic[0], SPOTS.picnic[1], '#ffffff', '#ec4899');
  ball(SPOTS.picnic[0] + 1.6, SPOTS.picnic[1] - 1.0, '#fde047', '#8b5cf6');
  ball(-14.5, -7.5, '#ffffff', '#22c55e');

  // --- barrels: tip over when hit high, then roll ------------------------
  const barrel = (x, y, z, lying = 0) => {
    const hh = 0.48;
    const r = 0.4;
    const g = group(x, y + (lying ? r : hh), z, lying ? [0, lying, Math.PI / 2] : [0, Math.random() * 6, 0]);
    // a slightly bulging barrel: wider in the middle
    const prof = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      prof.push(new THREE.Vector2(r * (0.9 + Math.sin(t * Math.PI) * 0.1), -hh + t * hh * 2));
    }
    const body = new THREE.LatheGeometry(prof, 16);
    add(g, body, '#e85d5d', { outline: 0.05 });
    add(g, new THREE.CircleGeometry(r * 0.9, 16), '#c94a4a', { y: hh, rx: -Math.PI / 2, cast: false });
    add(g, new THREE.CircleGeometry(r * 0.9, 16), '#c94a4a', { y: -hh, rx: Math.PI / 2, cast: false });
    for (const yy of [-0.3, 0.3]) add(g, new THREE.CylinderGeometry(r * 0.99 + 0.02, r * 0.99 + 0.02, 0.07, 16), INK, { y: yy, cast: false });
    physics.addBody(g, { cyl: [hh, r] }, { kind: 'barrel', density: 5, friction: 0.6, bounce: 0.15, angDamp: 0.25, r });
  };
  {
    const [x, z] = SPOTS.barrels;
    barrel(x, 0, z);
    barrel(x + 0.9, 0, z + 0.4);
    barrel(x + 0.3, 0, z - 0.85);
    barrel(x + 0.45, 0.96, z - 0.15);
    barrel(x - 1.4, 0, z + 1.1, 0.4);
  }

  // --- logs: heavy, roll when pushed from the side ------------------------
  const log = (x, y, z, ry, len = 2.4) => {
    const r = 0.3;
    const g = group(x, y + r, z, [0, ry, Math.PI / 2]);
    add(g, new THREE.CylinderGeometry(r, r * 1.04, len, 12), '#7a4e32', { outline: 0.04 });
    for (const sy of [-1, 1]) {
      add(g, new THREE.CircleGeometry(r * 0.95, 14), '#e0bb8a', { y: (sy * len) / 2 + sy * 0.005, rx: -sy * Math.PI / 2, cast: false });
      add(g, new THREE.RingGeometry(r * 0.45, r * 0.52, 14), '#b98458', { y: (sy * len) / 2 + sy * 0.01, rx: -sy * Math.PI / 2, cast: false });
    }
    physics.addBody(g, { cyl: [len / 2, r] }, { kind: 'log', density: 6, friction: 0.8, bounce: 0.05, angDamp: 0.5, r });
  };
  {
    const [x, z] = SPOTS.logs;
    log(x, 0, z, 0.3);
    log(x + 0.25, 0, z + 0.62, 0.3);
    log(x + 0.12, 0.52, z + 0.31, 0.3, 2.2);
    log(x - 2.2, 0, z + 2.0, 1.4, 2.0);
  }

  return physics.bodies;

  made.forEach(fuse); // fewer draw calls
}
