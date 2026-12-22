// The island: sea, sand, grass, the central plaza with its fountain
// (= the shared LangGraph state), stone paths, lamps, benches, a pond, a dock,
// and lots of nature (trees, palms, bushes, rocks, flowers, grass tufts).
//
// Every solid thing registers a circle in `colliders` so the player bumps into it
// (physics.js turns the same circles into solid pillars for the props).
// Trees and bushes also go into `sway`: systems.js makes them wobble when hit.
import * as THREE from 'three';
import { AGENTS } from '../data/agents.js';
import { add, addOrganic, fuse, lumpy, merge, placed, M, rnd, canvasTex, surface, FONT, INK } from './toolkit.js';
import { ISLAND, PLAZA_R, SPOTS } from './layout.js';
import { oak, pine, palm, bush, rock, stump, mushrooms, bench } from './nature.js';
import { createWater } from './water.js';

export function buildIsland(root, colliders, lite) {
  const solid = (x, z, r) => colliders.push({ x, z, r });
  const occluders = []; // tall scenery the camera may hide when it blocks the view
  const sway = []; // trees/bushes that wobble: see stepNature() in systems.js

  // --- sea, sand, grass, plaza --------------------------------------------
  // The sea is a water shader (water.js): turquoise shallows, foam on the beach.
  const water = createWater();
  root.add(water.sea);
  const ground = []; // the discs that grow during the opening (reveal.js)
  const sand = add(root, new THREE.CylinderGeometry(ISLAND.sand, ISLAND.sand + 0.6, 1.2, 96), '#f3d9a0', { y: -1.0 });
  const grass = add(root, new THREE.CylinderGeometry(ISLAND.grass, ISLAND.grass + 0.8, 1.0, 96), '#7cc95e', { y: -0.5 });
  sand.userData.radius = ISLAND.sand;
  grass.userData.radius = ISLAND.grass;
  ground.push(sand, grass);
  add(root, new THREE.CylinderGeometry(PLAZA_R, PLAZA_R, 0.12, 48), '#efe4cc', { y: 0.06 });
  add(root, new THREE.TorusGeometry(PLAZA_R, 0.12, 6, 48), '#d6c6a6', { rx: Math.PI / 2, y: 0.1 });

  // A few darker/lighter grass patches so the lawn isn't one flat colour.
  for (let i = 0; i < (lite ? 10 : 18); i++) {
    const a = rnd() * 6.28;
    const r = 8 + rnd() * 22;
    const size = 2 + rnd() * 3;
    const patch = add(root, new THREE.CircleGeometry(size, 20), rnd() < 0.5 ? '#74c257' : '#86d066', {
      x: Math.cos(a) * r, y: 0.012, z: Math.sin(a) * r, rx: -Math.PI / 2, cast: false,
    });
    patch.userData.pad = size;
  }

  const lamps = []; // lamp post positions
  // --- stepping-stone paths + lamp posts to each station ----------------
  const agents = Object.values(AGENTS);
  const stones = []; // where each stepping stone goes; drawn as one InstancedMesh below
  for (const a of agents) {
    const dist = Math.hypot(a.pos[0], a.pos[1]);
    const ang = Math.atan2(a.pos[0], a.pos[1]);
    for (let d = PLAZA_R + 0.3; d < dist - 4.6; d += 0.8) {
      const s = new THREE.Object3D();
      const wide = 0.94 + rnd() * 0.2;
      s.scale.set(wide, 1, wide);
      s.position.set(Math.sin(ang) * d + (rnd() - 0.5) * 0.5, 0.05, Math.cos(ang) * d + (rnd() - 0.5) * 0.5);
      s.rotation.y = rnd() * 3;
      s.updateMatrix();
      stones.push(s.matrix);
    }
    const px = Math.cos(ang) * 1.6;
    const pz = -Math.sin(ang) * 1.6;
    for (const d of [8.6, 13.2]) {
      for (const sgn of [1, -1]) {
        const g = new THREE.Group();
        g.position.set(Math.sin(ang) * d + px * sgn, 0, Math.cos(ang) * d + pz * sgn);
        add(g, new THREE.CylinderGeometry(0.08, 0.1, 2.4, 8), '#3f3a52', { y: 1.2 });
        add(g, new THREE.CylinderGeometry(0.16, 0.18, 0.2, 8), '#3f3a52', { y: 0.1 });
        add(g, new THREE.SphereGeometry(0.26, 12, 10), '#fff3b0', { y: 2.5, emissive: '#ffd76a' });
        lamps.push(g.position); // daynight.js puts a warm light pool under each one
        add(g, new THREE.ConeGeometry(0.34, 0.3, 6), '#3f3a52', { y: 2.78 });
        root.add(fuse(g));
        occluders.push(g);
        solid(g.position.x, g.position.z, 0.2);
      }
    }
  }

  const path = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.58, 0.63, 0.1, 9), M('#e9dcc0'), stones.length);
  stones.forEach((m, i) => path.setMatrixAt(i, m));
  path.receiveShadow = true;
  root.add(path);

  // --- fountain = shared state ------------------------------------------
  const f = new THREE.Group();
  root.add(f);
  // Hollow stone basin (a lathe: a side profile spun around), so the water sits inside it.
  const stone = M('#d9d2c3', null, true);
  stone.side = THREE.DoubleSide;
  const rim = [[1.98, 0.4], [1.98, 0.66], [2.03, 0.73], [2.32, 0.73], [2.38, 0.68], [2.5, 0.0]];
  add(f, new THREE.LatheGeometry(rim.map(([r, y]) => new THREE.Vector2(r, y)), 64), '#d9d2c3', { mat: stone });
  add(f, new THREE.CylinderGeometry(0.35, 0.5, 1.6, 16), '#d9d2c3', { y: 1.3 });
  add(f, new THREE.CylinderGeometry(1.0, 0.7, 0.25, 32), '#d9d2c3', { y: 2.1 });
  water.fountain(f); // water surface, falling curtain, rim jets, spray
  const crystal = add(f, new THREE.OctahedronGeometry(0.6), '#818cf8', {
    y: 3.2,
    mat: M('#818cf8', '#6366f1', true),
    outline: 0.07,
  });
  solid(0, 0, 2.6);

  // --- benches around the plaza, between the paths -----------------------
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.sin(a) * 7.4;
    const z = Math.cos(a) * 7.4;
    bench(root, x, z, a + Math.PI);
    const side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(0.6);
    solid(x + side.x, z + side.z, 0.45);
    solid(x - side.x, z - side.z, 0.45);
  }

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
      wood, wood, wood, wood, surface({ map: tex }), wood,
    ]);
    board.position.set(Math.sin(ang) * 0.7, y, Math.cos(ang) * 0.7);
    board.rotation.y = ang - Math.PI / 2;
    board.castShadow = true;
    sp.add(board);
  });

  // The pond's water ellipse (POND_R wide, 85% of that deep) and how deep you can wade.
  const POND_R = 2.95;
  const POND_DEPTH = 0.9; // about up to the player's waist
  let pondInfo = null;

  // --- pond with lily pads ----------------------------------------------
  {
    const [x, z] = SPOTS.pond;
    const g = new THREE.Group();
    g.userData.pad = 3.5;
    g.position.set(x, 0, z);
    root.add(g);
    // The water is a mirror (water.js): the bank, the cattails and you show up in it.
    const pond = water.pond(POND_R);
    pond.rotation.x = -Math.PI / 2;
    pond.scale.set(1, 0.85, 1); // its own y is the world's z once it lies down
    pond.position.y = 0.075; // just above the sandy bank disc
    g.add(pond);
    add(g, lumpy(3.3, { detail: 3, amt: 0.08, freq: 2, squash: [1, 0.015, 0.85] }), '#e9dcc0', { y: 0.0, cast: false });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rnd() * 0.2;
      const r = 0.25 + rnd() * 0.2;
      addOrganic(g, lumpy(r, { detail: 1, amt: 0.2, squash: [1, 0.6, 1] }), rnd() < 0.5 ? '#b8b3c2' : '#a9a6b5', {
        x: Math.cos(a) * 3.15, y: 0.05, z: Math.sin(a) * 3.15 * 0.85, hull: 0.03,
      });
    }
    for (let i = 0; i < 5; i++) {
      const a = rnd() * 6.28;
      const r = rnd() * 2;
      add(g, new THREE.CircleGeometry(0.32 + rnd() * 0.15, 14, 0.4, 5.6), '#4f9e45', {
        x: Math.cos(a) * r, y: 0.09, z: Math.sin(a) * r * 0.85, rx: -Math.PI / 2, rz: rnd() * 6, cast: false,
      });
    }
    add(g, new THREE.SphereGeometry(0.1, 8, 6), '#ff9ecb', { x: 0.6, y: 0.12, z: -0.5, cast: false }); // a lotus
    for (let i = 0; i < 6; i++) {
      // cattails on the far bank
      const cx = -2.4 + i * 0.25;
      const cz = -1.6 - (i % 2) * 0.3;
      add(g, new THREE.CylinderGeometry(0.025, 0.03, 1.3, 5), '#4f8a3d', { x: cx, y: 0.65, z: cz, rz: (rnd() - 0.5) * 0.2 });
      add(g, new THREE.CapsuleGeometry(0.06, 0.22, 3, 6), '#7a4e32', { x: cx, y: 1.2, z: cz });
    }
    // No wall any more: you can wade in. The bottom slopes down to POND_DEPTH in the middle.
    pondInfo = {
      maxDepth: POND_DEPTH,
      /** How deep the water is at a world point (0 on dry land). */
      depthAt(px, pz) {
        const r = Math.hypot((px - x) / POND_R, (pz - z) / (POND_R * 0.85)); // 1 = the water's edge
        const t = Math.min(1, Math.max(0, (1 - r) / 0.6)); // 0 at the edge ... 1 from 40% inwards
        return POND_DEPTH * t * t * (3 - 2 * t);
      },
      /** Start a ripple ring on the water at a world point. */
      ripple(px, pz, strength = 1) {
        const local = pond.worldToLocal(new THREE.Vector3(px, pond.position.y, pz));
        pond.userData.wake(local.x, local.y, strength);
      },
    };
  }

  // --- nature -----------------------------------------------------------
  const placed_ = []; // what is already standing: { x, z, r } (keeps things apart)
  const segDist = (x, z, ax, az) => {
    // distance from (x, z) to the path segment centre → (ax, az)
    const t = Math.max(0, Math.min(1, (x * ax + z * az) / (ax * ax + az * az)));
    return Math.hypot(x - ax * t, z - az * t);
  };
  const clear = (x, z, room, rMin, rMax) => {
    const r = Math.hypot(x, z);
    if (r < rMin || r > rMax) return false;
    for (const a of agents) {
      if (Math.hypot(x - a.pos[0], z - a.pos[1]) < 6.8 + room) return false; // station yard
      if (segDist(x, z, a.pos[0], a.pos[1]) < 2.2 + room) return false; // keep paths open
    }
    for (const [sx, sz, sr] of Object.values(SPOTS)) if (Math.hypot(x - sx, z - sz) < sr + room) return false;
    if (Math.hypot(x - 3.6, z - 3) < 1.5) return false; // signpost
    for (const p of placed_) if (Math.hypot(x - p.x, z - p.z) < p.r + room) return false;
    return true;
  };
  // Drop `n` things at random free spots between radius rMin and rMax.
  const scatter = (n, room, rMin, rMax, fn) => {
    let k = 0;
    let guard = 0;
    while (k < n && guard++ < n * 300) {
      const a = rnd() * 6.283;
      const r = rMin + Math.sqrt(rnd()) * (rMax - rMin); // sqrt → even spread over the area
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (clear(x, z, room, rMin, rMax)) {
        fn(x, z);
        placed_.push({ x, z, r: room });
        k += 1;
      }
    }
  };
  const plants = []; // everything forest.js will replace with a Blender plant
  const swayable = (info) => {
    const { group: g } = info;
    sway.push({
      g,
      crown: info.crown,
      x: g.position.x,
      z: g.position.z,
      r: info.kind === 'bush' ? 0.9 * g.scale.x : info.collider,
      top: info.top,
      leaf: info.leaf,
      kind: info.kind,
      yaw: g.rotation.y,
      tx: 0, tz: 0, vx: 0, vz: 0, // tilt and tilt speed
      cool: 0, // seconds until it can drop leaves again
      phase: rnd() * 6,
    });
  };
  const tree = (fn) => (x, z) => {
    const info = fn(root, x, z, 0.85 + rnd() * 0.45);
    if (info.kind === 'tree') info.group.rotation.y = info.group.rotation.y || rnd() * 6;
    plants.push(info);
    solid(x, z, info.collider);
    occluders.push(info.group);
    swayable(info);
  };

  scatter(lite ? 18 : 30, 2.4, 7.5, 30.5, tree(oak));
  scatter(lite ? 12 : 20, 2.0, 9, 31, tree(pine));
  scatter(lite ? 9 : 15, 2.2, 29.5, 32.3, tree(palm));
  scatter(lite ? 18 : 30, 1.3, 7, 31.5, (x, z) => {
    const info = bush(root, x, z, 0.8 + rnd() * 0.5);
    plants.push(info);
    swayable(info);
  });
  scatter(lite ? 14 : 24, 1.4, 7, 32, (x, z) => {
    const info = rock(root, x, z, 0.8 + rnd() * 0.6);
    plants.push(info);
    solid(x, z, info.collider);
  });
  scatter(lite ? 3 : 6, 1.4, 9, 30, (x, z) => {
    const info = stump(root, x, z);
    plants.push(info);
    solid(x, z, info.collider);
  });
  scatter(lite ? 6 : 12, 0.8, 8, 31, (x, z) => plants.push(mushrooms(root, x, z)));

  // Flowers and grass tufts: hundreds of them, so they are drawn as instances
  // (one draw call for all of them) instead of one mesh each.
  const freeGround = (x, z) => {
    const r = Math.hypot(x, z);
    if (r < PLAZA_R + 0.6 || r > ISLAND.grass - 0.6) return false;
    for (const a of agents) {
      if (Math.hypot(x - a.pos[0], z - a.pos[1]) < 5.2) return false;
      if (segDist(x, z, a.pos[0], a.pos[1]) < 0.9) return false;
    }
    const [px, pz] = SPOTS.pond;
    return Math.hypot(x - px, z - pz) > 3.5;
  };
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const instances = (geo, n, colorFn, matrixFn) => {
    const mesh = new THREE.InstancedMesh(geo, M('#ffffff', null, true), n);
    mesh.receiveShadow = true;
    let k = 0;
    let guard = 0;
    while (k < n && guard++ < n * 20) {
      const a = rnd() * 6.283;
      const r = Math.sqrt(rnd()) * ISLAND.grass;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!freeGround(x, z)) continue;
      matrixFn(dummy, x, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(k, dummy.matrix);
      mesh.setColorAt(k, col.set(colorFn(k)));
      k += 1;
    }
    mesh.count = k;
    root.add(mesh);
    return mesh;
  };
  const tuft = merge([
    placed(new THREE.ConeGeometry(0.05, 0.42, 4), { y: 0.21, rz: 0.15 }),
    placed(new THREE.ConeGeometry(0.05, 0.34, 4), { x: 0.07, y: 0.17, rz: -0.35 }),
    placed(new THREE.ConeGeometry(0.05, 0.3, 4), { x: -0.06, y: 0.15, z: 0.05, rx: 0.3, rz: 0.3 }),
  ]);
  const tufts = ['#5aae48', '#67bd52', '#4f9e42', '#73c75a'];
  instances(tuft, lite ? 260 : 600, () => tufts[(rnd() * 4) | 0], (d, x, z) => {
    d.position.set(x, 0, z);
    d.rotation.set(0, rnd() * 6, 0);
    d.scale.setScalar(0.8 + rnd() * 0.7);
  });
  // flowers: green stems + coloured heads that share the same positions
  const flowerSpots = [];
  for (let i = 0; i < (lite ? 120 : 260); i++) {
    // flowers grow in little clumps
    if (i % 5 === 0 || !flowerSpots.length) flowerSpots.push({ cx: (rnd() - 0.5) * 2 * ISLAND.grass, cz: (rnd() - 0.5) * 2 * ISLAND.grass, c: (rnd() * 5) | 0 });
  }
  const petals = ['#ff7eb6', '#ffd23f', '#ffffff', '#b28dff', '#ff8a5b'];
  const stemGeo = placed(new THREE.CylinderGeometry(0.018, 0.022, 0.32, 4), { y: 0.16 });
  const headGeo = merge([
    placed(new THREE.SphereGeometry(0.09, 8, 4), { y: 0.33, s: [1, 0.45, 1] }),
    placed(new THREE.SphereGeometry(0.04, 6, 4), { y: 0.37 }),
  ]);
  const flowerMatrices = [];
  for (const spot of flowerSpots) {
    for (let k = 0; k < 7; k++) {
      const x = spot.cx + (rnd() - 0.5) * 1.6;
      const z = spot.cz + (rnd() - 0.5) * 1.6;
      if (!freeGround(x, z)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3);
      dummy.scale.setScalar(0.8 + rnd() * 0.6);
      dummy.updateMatrix();
      flowerMatrices.push({ m: dummy.matrix.clone(), c: petals[spot.c] });
    }
  }
  const stems = new THREE.InstancedMesh(stemGeo, M('#4f9e42'), flowerMatrices.length);
  const heads = new THREE.InstancedMesh(headGeo, M('#ffffff', null, true), flowerMatrices.length);
  flowerMatrices.forEach(({ m, c }, i) => {
    stems.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
    heads.setColorAt(i, col.set(c));
  });
  root.add(stems, heads);

  // --- clouds + a little dock with a boat ---------------------------------
  const clouds = [];
  const cloudMat = M('#ffffff', null, true); // their own material: they turn grey-blue at night
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
    const r = 34 + rnd() * 30;
    const c = new THREE.Group();
    // high enough that the camera never flies through one, even zoomed all the way out
    c.position.set(Math.cos(a) * r, 30 + rnd() * 8, Math.sin(a) * r);
    c.userData.speed = 0.25 + rnd() * 0.3;
    c.scale.setScalar(1.1 + rnd() * 0.9);
    root.add(c);
    const puffs = [];
    for (let k = 0; k < 5; k++) puffs.push(placed(lumpy(0.9 + rnd() * 0.6, { detail: 2, amt: 0.1 }), { x: (k - 2) * 1.0, y: rnd() * 0.5 - Math.abs(k - 2) * 0.25, z: (rnd() - 0.5) * 0.8 }));
    add(c, merge(puffs), '#ffffff', { cast: false, mat: cloudMat });
    clouds.push(c);
  }
  const dock = new THREE.Group();
  const [dx, dz] = SPOTS.dock;
  dock.position.set(dx, 0, dz);
  dock.rotation.y = Math.atan2(dx, dz);
  root.add(dock);
  for (let i = 0; i < 9; i++) add(dock, new THREE.BoxGeometry(2.2, 0.15, 0.55), i % 2 ? '#a8754f' : '#b98458', { y: -0.05, z: i * 0.6, outline: 0.03 });
  for (const sx of [-1.05, 1.05]) for (const zz of [0.8, 3.2, 5.0]) add(dock, new THREE.CylinderGeometry(0.1, 0.1, 1.6, 6), '#7a4e32', { x: sx, y: -0.6, z: zz });
  add(dock, new THREE.BoxGeometry(1.4, 0.6, 3.0), '#e85d5d', { x: 2.2, y: -0.9, z: 4.8, outline: 0.04 });
  add(dock, new THREE.BoxGeometry(1.1, 0.12, 2.6), '#f7e7c6', { x: 2.2, y: -0.55, z: 4.8 });
  fuse(dock);

  return { crystal, props: occluders, clouds, sway, plants, ground, water, sand, pond: pondInfo, lamps, cloudMat };
}
