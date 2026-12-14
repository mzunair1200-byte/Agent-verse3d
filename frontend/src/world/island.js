// The island: sea, sand, grass, the central plaza with its fountain
// (= the shared LangGraph state), stone paths, lamps, trees, rocks, clouds.
// Every solid thing registers a circle in `colliders` so the player bumps into it.
import * as THREE from 'three';
import { AGENTS } from '../data/agents.js';
import { add, M, rnd, canvasTex, gradient, FONT, INK } from './toolkit.js';

export function buildIsland(root, colliders, lite) {
  const solid = (x, z, r) => colliders.push({ x, z, r });

  // --- sea, foam rings, sand, grass, plaza -------------------------------
  add(root, new THREE.CircleGeometry(160, 48), '#6ec3e6', { rx: -Math.PI / 2, y: -1.3, cast: false });
  for (const [r, o] of [[24.6, 0.9], [26.2, 0.45], [28.2, 0.2]]) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.35, 96),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: o }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.25;
    root.add(ring);
  }
  add(root, new THREE.CylinderGeometry(24, 24.6, 1.2, 64), '#f3d9a0', { y: -1.0 });
  add(root, new THREE.CylinderGeometry(22.4, 23.2, 1.0, 64), '#7cc95e', { y: -0.5 });
  add(root, new THREE.CylinderGeometry(5.4, 5.4, 0.12, 48), '#efe4cc', { y: 0.06 });
  add(root, new THREE.TorusGeometry(5.4, 0.12, 6, 48), '#d6c6a6', { rx: Math.PI / 2, y: 0.1 });

  // --- stepping-stone paths + lamp posts to each station ----------------
  const props = []; // scenery the camera may hide when it blocks the view
  for (const a of Object.values(AGENTS)) {
    const ang = Math.atan2(a.pos[0], a.pos[1]);
    for (let i = 0; i < 9; i++) {
      const d = 5.6 + i * 0.8;
      add(root, new THREE.CylinderGeometry(0.55 + rnd() * 0.15, 0.6, 0.1, 7), '#e9dcc0', {
        x: Math.sin(ang) * d + (rnd() - 0.5) * 0.5,
        y: 0.05,
        z: Math.cos(ang) * d + (rnd() - 0.5) * 0.5,
        ry: rnd() * 3,
        cast: false,
      });
    }
    const px = Math.cos(ang) * 1.6;
    const pz = -Math.sin(ang) * 1.6;
    for (const sgn of [1, -1]) {
      const g = new THREE.Group();
      g.position.set(Math.sin(ang) * 8.2 + px * sgn, 0, Math.cos(ang) * 8.2 + pz * sgn);
      add(g, new THREE.CylinderGeometry(0.08, 0.1, 2.4, 8), '#3f3a52', { y: 1.2 });
      add(g, new THREE.SphereGeometry(0.26, 12, 10), '#fff3b0', { y: 2.5, emissive: '#ffd76a' });
      add(g, new THREE.ConeGeometry(0.34, 0.3, 6), '#3f3a52', { y: 2.78 });
      root.add(g);
      props.push(g);
      solid(g.position.x, g.position.z, 0.2);
    }
  }

  // --- fountain = shared state ------------------------------------------
  const f = new THREE.Group();
  root.add(f);
  add(f, new THREE.CylinderGeometry(2.3, 2.5, 0.7, 24), '#d9d2c3', { y: 0.35, outline: 0.03 });
  add(f, new THREE.CylinderGeometry(2.0, 2.0, 0.1, 24), '#5ec2ea', { y: 0.68, cast: false });
  add(f, new THREE.CylinderGeometry(0.35, 0.5, 1.6, 10), '#d9d2c3', { y: 1.3 });
  add(f, new THREE.CylinderGeometry(1.0, 0.7, 0.25, 16), '#d9d2c3', { y: 2.1 });
  const crystal = add(f, new THREE.OctahedronGeometry(0.6), '#818cf8', {
    y: 3.2,
    mat: M('#818cf8', '#6366f1', true),
    outline: 0.07,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(f, new THREE.SphereGeometry(0.13, 8, 6), '#bfeaff', { x: Math.cos(a) * 1.2, y: 1.6 - (i % 2) * 0.3, z: Math.sin(a) * 1.2, cast: false });
  }
  solid(0, 0, 2.6);

  // --- signpost pointing at each station --------------------------------
  const sp = new THREE.Group();
  sp.position.set(3.6, 0, 3.0);
  root.add(sp);
  solid(3.6, 3.0, 0.3);
  add(sp, new THREE.CylinderGeometry(0.09, 0.11, 3.0, 8), '#8a5a3b', { y: 1.5, outline: 0.06 });
  [['researcher', 2.55], ['analyst', 2.05], ['writer', 1.55], ['planner', 3.05]].forEach(([id, y]) => {
    const a = AGENTS[id];
    const ang = Math.atan2(a.pos[0] - 3.6, a.pos[1] - 3.0);
    const tex = canvasTex(256, 64, (c) => {
      c.fillStyle = '#f7e7c6';
      c.fillRect(0, 0, 256, 64);
      c.fillStyle = a.color;
      c.fillRect(0, 0, 14, 64);
      c.fillStyle = INK;
      c.font = `900 30px ${FONT}`;
      c.fillText(a.place.toUpperCase() + '  →', 26, 43);
    });
    const wood = M('#e8d3ab');
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.38, 0.06), [
      wood, wood, wood, wood, new THREE.MeshToonMaterial({ map: tex, gradientMap: gradient }), wood,
    ]);
    board.position.set(Math.sin(ang) * 0.7, y, Math.cos(ang) * 0.7);
    board.rotation.y = ang - Math.PI / 2;
    board.castShadow = true;
    sp.add(board);
  });

  // --- nature -----------------------------------------------------------
  const clear = (x, z) => {
    const r = Math.hypot(x, z);
    if (r < 6.6 || r > 21.3) return false;
    if ((Math.abs(x) < 2.6 || Math.abs(z) < 2.6) && r < 18.5) return false; // keep paths open
    for (const a of Object.values(AGENTS)) if (Math.hypot(x - a.pos[0], z - a.pos[1]) < 6.8) return false;
    if (Math.hypot(x - 8, z - 8) < 2.5 || Math.hypot(x + 7, z - 7) < 2.5) return false; // crate corners
    return true;
  };
  const place = (n, fn) => {
    let k = 0;
    let guard = 0;
    while (k < n && guard++ < 4000) {
      const a = rnd() * 6.283;
      const r = 7 + rnd() * 15;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (clear(x, z)) {
        fn(x, z);
        k += 1;
      }
    }
  };
  const greens = ['#4caf50', '#5cbf5a', '#3f9e4a', '#6fcf5f'];
  place(lite ? 16 : 22, (x, z) => {
    const s = 0.8 + rnd() * 0.5;
    const pine = rnd() < 0.35;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    g.rotation.y = rnd() * 6;
    root.add(g);
    add(g, new THREE.CylinderGeometry(0.16, 0.24, 1.2, 6), '#8a5a3b', { y: 0.6, outline: 0.06 });
    if (pine) {
      for (let i = 0; i < 3; i++) add(g, new THREE.ConeGeometry(1.05 - i * 0.25, 1.2, 7), greens[i], { y: 1.4 + i * 0.6, outline: 0.04 });
    } else {
      add(g, new THREE.IcosahedronGeometry(1.0, 0), greens[(rnd() * 4) | 0], { y: 1.9, outline: 0.04 });
      add(g, new THREE.IcosahedronGeometry(0.6, 0), greens[(rnd() * 4) | 0], { x: 0.55, y: 2.4, z: 0.2, outline: 0.05 });
    }
    props.push(g);
    solid(x, z, 0.35 * s);
  });
  place(lite ? 12 : 18, (x, z) => {
    const r = 0.35 + rnd() * 0.4;
    props.push(add(root, new THREE.DodecahedronGeometry(r, 0), '#b9b4c4', { x, y: 0.15, z, s: [1, 0.65, 1], ry: rnd() * 3, outline: 0.06 }));
    solid(x, z, r * 0.9);
  });
  place(lite ? 16 : 26, (x, z) => {
    props.push(add(root, new THREE.IcosahedronGeometry(0.45 + rnd() * 0.25, 0), '#59b850', { x, y: 0.3, z, outline: 0.06 }));
  });
  place(lite ? 24 : 40, (x, z) => {
    const cols = ['#ff7eb6', '#ffd23f', '#ffffff', '#b28dff'];
    for (let i = 0; i < 4; i++) {
      add(root, new THREE.SphereGeometry(0.1, 6, 5), cols[(rnd() * 4) | 0], {
        x: x + (rnd() - 0.5) * 0.7, y: 0.18, z: z + (rnd() - 0.5) * 0.7, cast: false,
      });
    }
  });

  // --- clouds + a little dock -------------------------------------------
  const clouds = [];
  for (const [x, y, z, s] of [[-18, 13, -22, 1.4], [20, 15, -18, 1.1], [-26, 11, 8, 1.0], [8, 16, -30, 1.6], [28, 12, 14, 1.0]]) {
    const c = new THREE.Group();
    c.position.set(x, y, z);
    c.scale.setScalar(s);
    root.add(c);
    [[0, 0, 0, 1.4], [1.4, -0.2, 0.2, 1.0], [-1.3, -0.3, 0, 1.0], [0.5, 0.6, -0.3, 0.9]].forEach(([a, b, d, r]) =>
      add(c, new THREE.IcosahedronGeometry(r, 1), '#ffffff', { x: a, y: b, z: d, cast: false }));
    clouds.push(c);
  }
  const dock = new THREE.Group();
  dock.position.set(15.5, 0, 16.5);
  dock.rotation.y = Math.PI / 4;
  root.add(dock);
  for (let i = 0; i < 6; i++) add(dock, new THREE.BoxGeometry(2.2, 0.15, 0.55), i % 2 ? '#a8754f' : '#b98458', { y: -0.05, z: 2 + i * 0.6, outline: 0.03 });
  add(dock, new THREE.BoxGeometry(1.4, 0.6, 3.0), '#e85d5d', { x: 2.2, y: -0.9, z: 4.2, outline: 0.04 });
  add(dock, new THREE.BoxGeometry(1.1, 0.12, 2.6), '#f7e7c6', { x: 2.2, y: -0.55, z: 4.2 });

  return { crystal, props, clouds };
}
