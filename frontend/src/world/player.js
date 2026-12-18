// The explorer you control: hoodie, backpack, big head. Legs and arms hang
// from pivot groups so systems.js can swing them while walking.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { add, INK } from './toolkit.js';

export function buildPlayer(root) {
  const p = new THREE.Group(); // moves + turns
  const body = new THREE.Group(); // bounces + leans (so turning stays clean)
  p.add(body);
  root.add(p);

  const legs = [-1, 1].map((sx) => {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.17, 0.75, 0);
    body.add(leg);
    add(leg, new THREE.CapsuleGeometry(0.13, 0.42, 4, 8), '#3d5a99', { y: -0.36, outline: 0.08 });
    add(leg, new RoundedBoxGeometry(0.26, 0.16, 0.36, 2, 0.06), INK, { y: -0.7, z: 0.06 });
    return leg;
  });
  add(body, new THREE.CapsuleGeometry(0.36, 0.45, 6, 12), '#ffcf3f', { y: 1.15, outline: 0.06 }); // hoodie
  add(body, new RoundedBoxGeometry(0.55, 0.6, 0.3, 3, 0.1), '#ef6f5e', { y: 1.2, z: -0.38, outline: 0.06 }); // backpack
  const arms = [-1, 1].map((sx) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.44, 1.42, 0);
    arm.rotation.z = sx * 0.15;
    body.add(arm);
    add(arm, new THREE.CapsuleGeometry(0.1, 0.4, 4, 8), '#ffcf3f', { y: -0.3, outline: 0.09 });
    add(arm, new THREE.SphereGeometry(0.11, 10, 8), '#f2c6a0', { y: -0.6 });
    return arm;
  });
  const head = new THREE.Group();
  head.position.y = 2.05;
  body.add(head);
  add(head, new THREE.SphereGeometry(0.46, 20, 16), '#f2c6a0', { outline: 0.05 });
  add(head, new THREE.SphereGeometry(0.48, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.45), '#4a2f22', { y: 0.04, rx: -0.25 }); // hair
  for (const sx of [-0.16, 0.16]) {
    add(head, new THREE.SphereGeometry(0.065, 10, 8), INK, { x: sx, y: 0.02, z: 0.42, cast: false }); // eyes
    add(head, new THREE.SphereGeometry(0.07, 10, 8), '#ff9a9a', { x: sx * 1.6, y: -0.12, z: 0.36, s: [1, 0.6, 0.5], cast: false }); // cheeks
  }
  add(head, new THREE.TorusGeometry(0.08, 0.025, 6, 12, Math.PI), INK, { y: -0.12, z: 0.44, rz: Math.PI, cast: false }); // smile

  // Blob shadow: cheap, always readable, even with real shadows turned down.
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 20),
    new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.16;
  root.add(blob);

  p.scale.setScalar(1.1);
  // squash: landing spring used by systems.js squashAndLean (x = how much taller/shorter, v = its speed)
  return { root: p, body, legs, arms, head, blob, squash: { x: 0, v: 0 } };
}
