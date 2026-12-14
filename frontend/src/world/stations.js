// The four agent stations. Each one is a themed building + yard + a robot NPC
// (the agent itself) + some "fx" props that come alive when the agent works:
//   Planner    → war-room tower, kanban board, flag waves while planning
//   Researcher → library, giant books, telescope; books orbit during web_search
//   Analyst    → lab with chart screen and beakers; catches fire on an error
//   Writer     → cottage, giant pencil that scribbles, mailbox, paper pile
// Nothing here knows about events. systems.js reads the store and animates refs.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { AGENTS } from '../data/agents.js';
import { add, M, rnd, canvasTex, gradient, FONT, INK, toWorld } from './toolkit.js';

// A simple cottage shell reused by three stations.
function house(g, { w, d, h, roof, roofH = 2.2, chimney, windowMat }) {
  add(g, new THREE.BoxGeometry(w, h, d), '#fbf1e0', { y: h / 2, outline: 0.02 });
  add(g, new THREE.ConeGeometry(Math.max(w, d) * 0.82, roofH, 4), roof, { y: h + roofH / 2, ry: Math.PI / 4, outline: 0.02 });
  add(g, new THREE.BoxGeometry(0.95, 1.6, 0.12), '#8a5a3b', { y: 0.8, z: d / 2 + 0.04, outline: 0.04 });
  add(g, new THREE.SphereGeometry(0.06, 6, 6), '#ffd23f', { x: 0.3, y: 0.8, z: d / 2 + 0.12, cast: false });
  const wm = windowMat || M('#fff3b0', '#ffd76a');
  for (const sx of [-1, 1]) add(g, new THREE.BoxGeometry(0.75, 0.75, 0.1), '#fff3b0', { x: sx * w * 0.3, y: h * 0.62, z: d / 2 + 0.04, mat: wm, outline: 0.05 });
  if (chimney) add(g, new THREE.BoxGeometry(0.55, 1.4, 0.55), '#c26b4a', { x: w * 0.25, y: h + 1.2, z: -d * 0.15, outline: 0.04 });
}

// The agent: a small round robot. Returns the parts we animate.
function robot(g, id, x, z) {
  const a = AGENTS[id];
  const r = new THREE.Group();
  r.position.set(x, 0, z);
  g.add(r);
  add(r, new THREE.CylinderGeometry(0.3, 0.38, 0.25, 12), '#3f3a52', { y: 0.13 });
  const body = new THREE.Group(); // everything above the wheel base bobs
  r.add(body);
  add(body, new RoundedBoxGeometry(0.95, 0.85, 0.7, 4, 0.18), a.color, { y: 0.8, outline: 0.05 });
  const head = new THREE.Group();
  head.position.y = 1.62;
  body.add(head);
  add(head, new RoundedBoxGeometry(1.0, 0.72, 0.72, 4, 0.2), '#ffffff', { outline: 0.05 });
  add(head, new RoundedBoxGeometry(0.76, 0.46, 0.08, 2, 0.06), '#1d1a2e', { z: 0.34 });
  const eyeMat = M(a.color, a.color, true); // unique: turns red on error
  const eyes = [-0.17, 0.17].map((sx) => add(head, new THREE.BoxGeometry(0.11, 0.13, 0.04), a.color, { x: sx, y: 0.02, z: 0.39, mat: eyeMat, cast: false }));
  add(head, new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), '#3f3a52', { y: 0.53 });
  const ballMat = M(a.color, a.color, true);
  const ball = add(head, new THREE.SphereGeometry(0.11, 10, 8), a.color, { y: 0.76, mat: ballMat, outline: 0.1 });
  const arms = [-1, 1].map((sx) => {
    const p = new THREE.Group(); // shoulder pivot so arms can wave
    p.position.set(sx * 0.6, 1.1, 0);
    body.add(p);
    add(p, new THREE.CapsuleGeometry(0.1, 0.4, 4, 8), a.color, { y: -0.25, outline: 0.08 });
    return p;
  });
  return { root: r, body, head, eyes, eyeMat, ball, ballMat, arms, color: a.color };
}

// Station factories. Each returns { npc, fx } and pushes colliders.
const BUILD = {
  planner(g, fx) {
    add(g, new THREE.CylinderGeometry(1.9, 2.2, 4.4, 10), '#fbf1e0', { y: 2.2, outline: 0.02 });
    add(g, new THREE.ConeGeometry(2.6, 2.4, 10), '#8b5cf6', { y: 5.6, outline: 0.02 });
    add(g, new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), '#3f3a52', { y: 7.4 });
    fx.flag = add(g, new THREE.BoxGeometry(0.9, 0.55, 0.04), '#fde047', { x: 0.47, y: 7.85, outline: 0.06 });
    add(g, new THREE.BoxGeometry(0.95, 1.7, 0.12), '#8a5a3b', { y: 0.85, z: 2.08, outline: 0.04 });
    for (const a of [-0.6, 0.6]) add(g, new THREE.BoxGeometry(0.5, 0.7, 0.1), '#fff3b0', { x: Math.sin(a) * 2.0, y: 3.0, z: Math.cos(a) * 2.0, ry: a, emissive: '#ffd76a', outline: 0.05 });
    const kan = canvasTex(512, 320, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 512, 320);
      c.fillStyle = INK;
      c.font = `900 26px ${FONT}`;
      ['TO DO', 'DOING', 'DONE'].forEach((t, i) => c.fillText(t, 22 + i * 170, 40));
      const notes = [[0, '#fde68a', 2], [1, '#a5f3fc', 1], [2, '#bbf7d0', 1]];
      notes.forEach(([col, color, n]) => {
        for (let k = 0; k < n; k++) {
          c.fillStyle = color;
          c.fillRect(20 + col * 170, 62 + k * 120, 140, 100);
          c.fillStyle = INK;
          c.font = `800 18px ${FONT}`;
          c.fillText(['Write report', 'Analyse data', 'Market size', 'Plan steps'][col === 0 ? k : col + 1], 32 + col * 170, 100 + k * 120);
        }
      });
    });
    const board = new THREE.Group();
    board.position.set(3.4, 0, 1.6);
    board.rotation.y = -0.5;
    g.add(board);
    for (const sx of [-1.1, 1.1]) add(board, new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6), '#8a5a3b', { x: sx, y: 1.3, outline: 0.06 });
    const wood = M('#e8d3ab');
    const bm = add(board, new THREE.BoxGeometry(2.4, 1.5, 0.08), '#ffffff', { y: 1.9, outline: 0.03 });
    bm.material = [wood, wood, wood, wood, new THREE.MeshToonMaterial({ map: kan, gradientMap: gradient }), wood];
    const tbl = new THREE.Group();
    tbl.position.set(-3.3, 0, 1.4);
    g.add(tbl);
    add(tbl, new THREE.CylinderGeometry(0.9, 0.9, 0.12, 12), '#b98458', { y: 0.95, outline: 0.04 });
    add(tbl, new THREE.CylinderGeometry(0.15, 0.25, 0.9, 6), '#8a5a3b', { y: 0.45 });
    add(tbl, new THREE.CylinderGeometry(0.12, 0.12, 1.1, 8), '#f7e7c6', { y: 1.12, rz: Math.PI / 2, ry: 0.4, outline: 0.08 });
    add(tbl, new THREE.BoxGeometry(0.7, 0.02, 0.5), '#f7e7c6', { x: 0.2, y: 1.03, z: 0.3, ry: 0.3 });
    return {
      npc: robot(g, 'planner', 1.6, 3.3),
      solids: [[0, 0, 2.3], [3.4, 1.6, 1.0], [-3.3, 1.4, 1.0]],
      labelY: 9.0,
    };
  },

  researcher(g, fx) {
    house(g, { w: 4.4, d: 3.6, h: 3.0, roof: '#14b8c4' });
    const cols = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6'];
    for (let i = 0; i < 5; i++) add(g, new THREE.BoxGeometry(1.6 - i * 0.08, 0.42, 1.15), cols[i], { x: -3.3, y: 0.21 + i * 0.43, z: 1.0, ry: i % 2 ? 0.25 : -0.15, outline: 0.04 });
    const tel = new THREE.Group();
    tel.position.set(3.2, 0, 0.6);
    g.add(tel);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      add(tel, new THREE.CylinderGeometry(0.04, 0.04, 1.6, 5), '#3f3a52', { x: Math.sin(a) * 0.35, y: 0.75, z: Math.cos(a) * 0.35, rx: Math.cos(a) * 0.25, rz: -Math.sin(a) * 0.25 });
    }
    fx.scope = new THREE.Group();
    fx.scope.position.y = 1.8;
    tel.add(fx.scope);
    add(fx.scope, new THREE.CylinderGeometry(0.16, 0.24, 1.6, 10), '#14b8c4', { rx: -0.9, outline: 0.07 });

    const npc = robot(g, 'researcher', 1.6, 3.2);
    // Tool fx: books that orbit the robot and a magnifying glass above it.
    fx.orbit = new THREE.Group();
    fx.orbit.position.set(1.6, 2.3, 3.2);
    fx.orbit.visible = false;
    g.add(fx.orbit);
    ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899'].forEach((c, i, arr) => {
      const a = (i / arr.length) * Math.PI * 2;
      add(fx.orbit, new THREE.BoxGeometry(0.5, 0.14, 0.38), c, { x: Math.cos(a) * 1.3, y: Math.sin(a * 2) * 0.35, z: Math.sin(a) * 1.3, ry: -a, rz: 0.3, outline: 0.08 });
    });
    fx.magnifier = new THREE.Group();
    fx.magnifier.position.set(2.6, 3.9, 3.0);
    fx.magnifier.visible = false;
    g.add(fx.magnifier);
    add(fx.magnifier, new THREE.TorusGeometry(0.42, 0.08, 8, 24), '#f59e0b', { outline: 0.1 });
    add(fx.magnifier, new THREE.CircleGeometry(0.4, 24), '#bfeaff', { cast: false });
    add(fx.magnifier, new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8), '#8a5a3b', { y: -0.7, outline: 0.1 });
    return { npc, solids: [[0, 0, 2.5], [-3.3, 1.0, 0.9], [3.2, 0.6, 0.5]], labelY: 6.4 };
  },

  analyst(g, fx) {
    fx.windowMat = M('#fff3b0', '#ffd76a', true);
    house(g, { w: 4.6, d: 3.6, h: 3.0, roof: '#f59e0b', chimney: true, windowMat: fx.windowMat });
    // Chart screen: redrawn when an error happens (KeyError!) and when fixed.
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 300;
    const chart = new THREE.CanvasTexture(canvas);
    chart.colorSpace = THREE.SRGBColorSpace;
    fx.drawChart = (err) => {
      const c = canvas.getContext('2d');
      c.fillStyle = '#1d1a2e';
      c.fillRect(0, 0, 512, 300);
      c.fillStyle = err ? '#ef4444' : '#fbbf24';
      c.font = `900 30px ${FONT}`;
      c.fillText(err ? 'KeyError!' : 'EV SALES', 24, 48);
      [70, 120, 95, 170, 210].forEach((v, i) => {
        c.fillStyle = err && i > 2 ? '#ef4444' : ['#fbbf24', '#fb923c', '#f59e0b', '#fde047', '#22c55e'][i];
        c.fillRect(40 + i * 90, 270 - v, 60, v);
      });
      chart.needsUpdate = true;
    };
    fx.drawChart(false);
    const scr = new THREE.Group();
    scr.position.set(-3.4, 0, 1.4);
    scr.rotation.y = 0.5;
    g.add(scr);
    for (const sx of [-1.0, 1.0]) add(scr, new THREE.CylinderGeometry(0.07, 0.07, 2.4, 6), '#3f3a52', { x: sx, y: 1.2 });
    const dark = M('#3f3a52');
    const sm = add(scr, new THREE.BoxGeometry(2.3, 1.4, 0.12), '#1d1a2e', { y: 1.9, outline: 0.03 });
    sm.material = [dark, dark, dark, dark, new THREE.MeshBasicMaterial({ map: chart }), dark];
    const tb = new THREE.Group();
    tb.position.set(3.3, 0, 1.3);
    tb.rotation.y = -0.4;
    g.add(tb);
    add(tb, new THREE.BoxGeometry(1.8, 0.12, 0.9), '#b98458', { y: 0.95, outline: 0.04 });
    for (const sx of [-0.75, 0.75]) add(tb, new THREE.BoxGeometry(0.1, 0.9, 0.7), '#8a5a3b', { x: sx, y: 0.45 });
    fx.bubbles = [];
    [['#22c55e', -0.5], ['#ec4899', 0], ['#3b82f6', 0.5]].forEach(([c, x]) => {
      add(tb, new THREE.CylinderGeometry(0.14, 0.2, 0.5, 10), '#e0f7ff', { x, y: 1.26, outline: 0.1 });
      add(tb, new THREE.CylinderGeometry(0.17, 0.19, 0.25, 10), c, { x, y: 1.15, emissive: c, cast: false });
      const b = add(tb, new THREE.SphereGeometry(0.07, 8, 6), c, { x, y: 1.6, emissive: c, cast: false });
      b.userData.base = { x, phase: rnd() * 6 };
      fx.bubbles.push(b);
    });
    // Error fx (hidden until an error): smoke column, roof fire, siren light.
    fx.fire = new THREE.Group();
    fx.fire.visible = false;
    g.add(fx.fire);
    fx.smoke = [];
    for (let i = 0; i < 12; i++) {
      const s = add(fx.fire, new THREE.IcosahedronGeometry(0.5, 1), i < 4 ? '#6b6585' : '#d6d3e0', { cast: false, outline: 0.04 });
      s.userData.k = i / 12;
      fx.smoke.push(s);
    }
    fx.flames = [];
    for (let i = 0; i < 5; i++) {
      const f = add(fx.fire, new THREE.ConeGeometry(0.28 + (i % 2) * 0.12, 0.9 + (i % 3) * 0.3, 6), i % 2 ? '#fb923c' : '#fde047', {
        x: -0.9 + i * 0.45, y: 4.7 + (i % 2) * 0.35, z: 0.5 - (i % 3) * 0.4, emissive: i % 2 ? '#f97316' : '#facc15', outline: 0.05,
      });
      f.userData.y = f.position.y;
      fx.flames.push(f);
    }
    fx.sirenBulb = add(fx.fire, new THREE.CylinderGeometry(0.3, 0.3, 0.45, 12), '#ef4444', { y: 5.55, emissive: '#ef4444', outline: 0.08 });
    fx.siren = new THREE.PointLight('#ff3b3b', 0, 14, 1.6);
    fx.siren.position.set(0, 5.8, 0.8);
    g.add(fx.siren);
    // Steam puffs from the chimney while running code.
    fx.steam = [];
    for (let i = 0; i < 4; i++) {
      const s = add(g, new THREE.IcosahedronGeometry(0.3, 1), '#ffffff', { x: 1.15, y: 4.4, z: -0.55, cast: false });
      s.userData.k = i / 4;
      s.visible = false;
      fx.steam.push(s);
    }
    return { npc: robot(g, 'analyst', 1.6, 3.2), solids: [[0, 0, 2.6], [-3.4, 1.4, 0.9], [3.3, 1.3, 1.0]], labelY: 6.4 };
  },

  writer(g, fx) {
    house(g, { w: 4.0, d: 3.4, h: 2.8, roof: '#3b82f6', chimney: true });
    fx.pencil = new THREE.Group();
    fx.pencil.position.set(-3.0, 0, 0.6);
    fx.pencil.rotation.z = 0.35;
    g.add(fx.pencil);
    add(fx.pencil, new THREE.CylinderGeometry(0.3, 0.3, 3.4, 6), '#fde047', { y: 1.9, outline: 0.06 });
    add(fx.pencil, new THREE.ConeGeometry(0.3, 0.6, 6), '#f3d9a0', { rx: Math.PI, outline: 0.06 });
    add(fx.pencil, new THREE.CylinderGeometry(0.31, 0.31, 0.4, 6), '#ff7eb6', { y: 3.8, outline: 0.06 });
    const mb = new THREE.Group();
    mb.position.set(2.8, 0, 2.6);
    mb.rotation.y = -0.3;
    g.add(mb);
    add(mb, new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), '#8a5a3b', { y: 0.55 });
    add(mb, new RoundedBoxGeometry(0.5, 0.45, 0.8, 3, 0.18), '#3b82f6', { y: 1.3, outline: 0.07 });
    fx.mailFlag = add(mb, new THREE.BoxGeometry(0.04, 0.35, 0.18), '#ef4444', { x: 0.27, y: 1.5, z: -0.15, outline: 0.1 });
    fx.papers = [];
    for (let i = 0; i < 6; i++) {
      const p = add(g, new THREE.BoxGeometry(0.9, 0.06, 1.2), '#ffffff', { x: 3.1, y: 0.05 + i * 0.07, z: 0.2, ry: (rnd() - 0.5) * 0.4, outline: 0.03 });
      p.visible = i < 2; // the pile grows while the report is written
      fx.papers.push(p);
    }
    return { npc: robot(g, 'writer', 1.6, 3.1), solids: [[0, 0, 2.4], [-3.0, 0.6, 0.5], [2.8, 2.6, 0.4], [3.1, 0.2, 0.7]], labelY: 6.4 };
  },
};

export function buildStations(root, colliders) {
  const stations = {};
  for (const [id, a] of Object.entries(AGENTS)) {
    const g = new THREE.Group();
    g.position.set(a.pos[0], 0, a.pos[1]);
    g.rotation.y = Math.atan2(-a.pos[0], -a.pos[1]); // front door (+z) faces the plaza
    root.add(g);
    add(g, new THREE.CylinderGeometry(4.6, 4.8, 0.14, 32), '#e6d8b8', { y: 0.07, cast: false }); // yard
    const fx = {};
    const s = BUILD[id](g, fx);
    for (const [lx, lz, r] of s.solids) {
      const p = toWorld(g, lx, 0, lz);
      colliders.push({ x: p.x, z: p.z, r });
    }
    const npcWorld = toWorld(g, s.npc.root.position.x, 0, s.npc.root.position.z);
    colliders.push({ x: npcWorld.x, z: npcWorld.z, r: 0.55 });
    // Where the player stands to chat: 2.4 m in front of the robot, toward the plaza.
    const toPlaza = new THREE.Vector3(-npcWorld.x, 0, -npcWorld.z).normalize();
    stations[id] = {
      id,
      group: g,
      fx,
      npc: s.npc,
      npcPos: npcWorld,
      front: npcWorld.clone().addScaledVector(toPlaza, 2.4),
      center: new THREE.Vector3(a.pos[0], 0, a.pos[1]),
      labelPos: [a.pos[0], s.labelY, a.pos[1]],
      markerPos: [npcWorld.x, 3.05, npcWorld.z],
      status: 'idle',
    };
  }
  return stations;
}
