// Puts the whole world together once: sky, lights, island, stations, player,
// physics props and the effects system. Returns plain references the game loop uses.
import * as THREE from 'three';
import { resetSeed } from './toolkit.js';
import { buildIsland } from './island.js';
import { buildStations } from './stations.js';
import { buildPlayer } from './player.js';
import { buildProps } from './props.js';
import { cullStationShadows } from './culling.js';
import { createPhysics } from './physics.js';
import { createEffects } from './effects.js';
import { createReveal } from './reveal.js';
import { SPAWN } from './layout.js';

export const SHADOW_HALF = 30; // the sun's shadow box is 60 x 60 m and follows the player

export function buildWorld({ lite }) {
  resetSeed(7);
  const root = new THREE.Group();
  const colliders = []; // static circles: { x, z, r }

  // The sky itself is painted by daynight.js (it changes between day and night).

  // Lights: a sky/ground fill + one sun that casts the shadows.
  // The island is too big for one sharp shadow map, so the sun (and its shadow
  // box) moves with the player; see stepCamera() in systems.js.
  root.add(new THREE.HemisphereLight('#eaf6ff', '#8fc97a', 0.75)); // soft sky/grass fill (the env map adds more)
  const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
  sun.position.set(-8, 30, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 90 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3; // soft shadow edges
  root.add(sun, sun.target);

  const island = buildIsland(root, colliders, lite);
  const stations = buildStations(root, colliders);
  const player = buildPlayer(root);
  const physics = createPhysics(colliders); // after island + stations: every solid circle is known
  const props = buildProps(root, physics);
  const fx = createEffects(root);

  // Player physics state (kept apart from the mesh so it is easy to reason about).
  // vx/vz are measured each frame (used to push props and shake trees).
  const body = { x: SPAWN.x, z: SPAWN.z, y: 0, vy: 0, vx: 0, vz: 0, ry: SPAWN.ry, target: null, walk: 0, ground: 0 };

  // Stand at the spawn point already on the title screen (stepPlayer only runs after Play).
  player.root.position.set(SPAWN.x, 0, SPAWN.z);
  player.root.rotation.y = SPAWN.ry;
  player.blob.position.set(SPAWN.x, 0.16, SPAWN.z);

  const reveal = createReveal({ root, island, stations, fx }); // last: it needs the finished world

  // Called every frame once the camera has moved.
  const world = { root, sun, colliders, island, stations, player, physics, props, fx, body, reveal, stamps: [] };
  world.lookFrom = (camera, farFrom) => {
    for (const update of world.stamps) update(camera, farFrom); // forest.js, once its models have loaded
    cullStationShadows(stations, camera);
  };
  return world;
}
