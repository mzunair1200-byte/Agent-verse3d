// Things you can push around: crates, beach balls, barrels.
// Each has a tiny physics body (position, velocity, radius, mass). systems.js
// moves them; when the player walks into one, it gets shoved and slides.
import * as THREE from 'three';
import { add, INK } from './toolkit.js';

export function buildProps(root) {
  const bodies = [];
  const make = (mesh, r, mass, kind) => {
    bodies.push({ mesh, r, mass, kind, vx: 0, vz: 0, spin: 0 });
    return mesh;
  };

  // A stack of crates near the south-east corner.
  const crate = (x, z, s = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    root.add(g);
    add(g, new THREE.BoxGeometry(0.9 * s, 0.9 * s, 0.9 * s), '#c98a4b', { y: 0.45 * s, outline: 0.04 });
    for (const y of [0.15, 0.75]) add(g, new THREE.BoxGeometry(0.94 * s, 0.1 * s, 0.94 * s), '#8a5a3b', { y: y * s, cast: false });
    add(g, new THREE.BoxGeometry(0.1 * s, 0.6 * s, 0.94 * s), '#8a5a3b', { y: 0.45 * s, rz: 0.75, cast: false });
    return make(g, 0.55 * s, 2.2, 'crate');
  };
  crate(8.2, 7.6);
  crate(9.3, 8.4, 0.8);
  crate(7.4, 8.9, 0.9);
  crate(-7.2, 7.4);
  crate(-8.1, 6.4, 0.8);

  // Beach balls: light, so they roll far.
  const ball = (x, z, c1, c2) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    root.add(g);
    const spinner = new THREE.Group();
    spinner.position.y = 0.42;
    g.add(spinner);
    for (let i = 0; i < 4; i++) {
      add(spinner, new THREE.SphereGeometry(0.42, 16, 12, (i * Math.PI) / 2, Math.PI / 2), i % 2 ? c1 : c2, { outline: 0.06 });
    }
    g.userData.spinner = spinner;
    return make(g, 0.42, 0.6, 'ball');
  };
  ball(4.2, -6.2, '#ffffff', '#ef4444');
  ball(-5.0, -4.8, '#ffffff', '#3b82f6');
  ball(-3.8, 7.8, '#fde047', '#22c55e');
  ball(6.6, 3.9, '#ffffff', '#f59e0b');

  // Barrels near the lab.
  const barrel = (x, z) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    root.add(g);
    add(g, new THREE.CylinderGeometry(0.4, 0.4, 0.95, 12), '#e85d5d', { y: 0.48, outline: 0.05 });
    for (const y of [0.18, 0.78]) add(g, new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12), INK, { y, cast: false });
    return make(g, 0.45, 1.6, 'barrel');
  };
  barrel(17.5, -4.6);
  barrel(18.2, -3.6);

  return bodies;
}
