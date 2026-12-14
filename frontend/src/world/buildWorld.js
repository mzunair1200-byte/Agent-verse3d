// Puts the whole world together once: sky, lights, island, stations, player,
// props and the effects system. Returns plain references the game loop uses.
import * as THREE from 'three';
import { canvasTex, resetSeed } from './toolkit.js';
import { buildIsland } from './island.js';
import { buildStations } from './stations.js';
import { buildPlayer } from './player.js';
import { buildProps } from './props.js';
import { createEffects } from './effects.js';

export function buildWorld({ lite }) {
  resetSeed(7);
  const root = new THREE.Group();
  const colliders = []; // static circles: { x, z, r }

  // Sky: a soft vertical gradient painted on a canvas.
  const sky = canvasTex(2, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#7cc4f5');
    g.addColorStop(0.6, '#bfe3fb');
    g.addColorStop(1, '#e9f6ff');
    c.fillStyle = g;
    c.fillRect(0, 0, 2, 256);
  });

  // Lights: a sky/ground fill + one sun that casts the shadows.
  root.add(new THREE.HemisphereLight('#ffffff', '#8fc97a', 1.3));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
  sun.position.set(-8, 30, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 80 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  root.add(sun);

  const island = buildIsland(root, colliders, lite);
  const stations = buildStations(root, colliders);
  const player = buildPlayer(root);
  const props = buildProps(root);
  const fx = createEffects(root);

  // Player physics state (kept apart from the mesh so it is easy to reason about).
  const body = { x: -3.5, z: 4.5, y: 0, vy: 0, vx: 0, vz: 0, ry: 0.6, target: null, walk: 0 }; // plaza, facing the camera

  return { root, sky, sun, colliders, island, stations, player, props, fx, body };
}
