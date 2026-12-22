// Draws the Blender plants and rocks (nature.glb), and the lamps and signpost (plaza.glb).
//
// Simple version: the island first grows simple code-made plants (nature.js). When the
// Blender file arrives, each plant picks a look ("Oak_B") and its code-made shape is
// hidden. Its group stays: bumping, swaying, popping up in the opening and hiding in
// front of the camera all still happen on that group. This file only copies where the
// group is to the thing that is really drawn.
//
// Why it is fast: 30 oaks are ONE draw call (an InstancedMesh: "stamp this mesh at these
// 30 places"). Every frame we only stamp the plants the camera can see, and the ones
// far away use a light version of the model ("Oak_A_Far", about a third of the triangles).
// Shadows are always drawn from the light version: nobody can tell from a shadow.
import * as THREE from 'three';
import { AGENTS } from '../data/agents.js';
import { NATURE_MODEL, PLAZA_MODEL } from '../data/models.js';
import { SPOTS } from './layout.js';
import { load, dress } from './models.js';
import { M } from './toolkit.js';

// Which looks each kind of plant can get. Listed twice = twice as likely.
const LOOKS = {
  oak: ['Oak_A', 'Oak_B', 'Oak_A', 'Oak_Blossom', 'Oak_B', 'Oak_A'],
  pine: ['Pine_A', 'Pine_B'],
  palm: ['Palm_A', 'Palm_B'],
  bush: ['Bush_A', 'Bush_C', 'Bush_B', 'Bush_A'],
  rock: ['Rock_A', 'Rock_B', 'Rock_C'],
  stump: ['Stump'],
  mushrooms: ['Mushrooms_A', 'Mushrooms_B'],
};
for (const { name } of Object.values(AGENTS)) LOOKS[`lamp_${name}`] = [`Lamp_${name}`]; // each path's lamps fly its agent's flag
const LEAF = { Oak_A: '#57b84f', Oak_B: '#8ccb4c', Oak_Blossom: '#ff9dc2', Bush_B: '#8ccb4c' }; // colour of falling leaves
const ROCK_R = 0.68; // how wide the Blender rocks are; code-made ones differ in size, so we scale to match
const FAR = 26; // metres from the camera where the light version takes over
const NEAR_POND = 15; // plants this close to the pond show up in its mirror, even behind the camera

/** Download the plants, lamps and signpost and swap them in. Each adds an update(camera) to world.stamps. */
export function loadForest(world) {
  const { root, island, stamps } = world;
  load(NATURE_MODEL, 'plants', (gltf) => {
    dress(gltf.scene, 'building'); // satin, painted by vertex colours
    stamps.push(createForest(root, island.plants, island.sway, gltf.scene));
  });
  load(PLAZA_MODEL, 'lamps and signpost', (gltf) => {
    const sign = gltf.scene.getObjectByName('Signpost');
    // The lantern glass shares the bulbs' material, so daynight.js brightens it at night.
    dress(gltf.scene, 'building', (name) => (name === 'Lamp_Window' ? M('#fff3b0', '#ffd76a') : null));
    stamps.push(createForest(root, island.lamps, [], gltf.scene));
    island.sign.clear();
    sign.position.set(0, 0, 0);
    island.sign.add(sign);
  });
}

function createForest(root, plantList, sway, model) {
  model.updateMatrixWorld(true);

  // Sort the plants by look.
  const byLook = new Map();
  const count = {};
  for (const info of plantList) {
    const looks = LOOKS[info.plant];
    const n = (count[info.plant] = (count[info.plant] ?? -1) + 1);
    const look = looks[n % looks.length];
    const g = info.group;
    for (const child of g.children) child.visible = false; // the code-made shape
    const lamp = info.plant.startsWith('lamp');
    const shade = lamp ? 1 : 0.93 + ((n * 0.618) % 1) * 0.14; // no two neighbours exactly the same green
    const plant = {
      g,
      grow: info.plant === 'rock' ? info.collider / 1.05 / ROCK_R : 1,
      tint: lamp ? new THREE.Color(1, 1, 1) : new THREE.Color(shade * (0.97 + ((n * 0.37) % 1) * 0.08), shade, shade * 0.98),
      pond: Math.hypot(g.position.x - SPOTS.pond[0], g.position.z - SPOTS.pond[1]) < NEAR_POND,
    };
    if (!byLook.has(look)) byLook.set(look, []);
    byLook.get(look).push(plant);
    const s = sway.find((x) => x.g === g);
    if (s && LEAF[look]) s.leaf = LEAF[look];
  }

  // One InstancedMesh per look and material.
  const sets = [];
  for (const [look, plants] of byLook) {
    const full = stampsOf(look, plants);
    const light = `${look}_Far`;
    if (!model.getObjectByName(light)) {
      sets.push({ plants, full, far: full, shadow: [] }); // rocks and stumps are light already
      continue;
    }
    const far = stampsOf(light, plants);
    const shadow = stampsOf(light, plants); // near plants again, but only for the sun
    for (const { mesh } of full) mesh.castShadow = false;
    for (const { mesh } of shadow) shadowOnly(mesh);
    sets.push({ plants, full, far, shadow });
  }

  function stampsOf(name, plants) {
    const stamps = [];
    const node = model.getObjectByName(name);
    const home = node.matrixWorld.clone().invert(); // where the plant stands in the Blender file does not matter
    node.traverse((o) => {
      if (!o.isMesh) return;
      const mesh = new THREE.InstancedMesh(o.geometry, o.material, plants.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, plants[0].tint); // creates the colour list
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false; // update() does it, plant by plant
      root.add(mesh);
      stamps.push({ mesh, local: home.clone().multiply(o.matrixWorld) });
    });
    return stamps;
  }

  const frustum = new THREE.Frustum();
  const m = new THREE.Matrix4();
  const base = new THREE.Matrix4();
  const size = new THREE.Vector3();
  const ball = new THREE.Sphere();

  /** Stamp every plant the camera can see. Call it after the camera has moved. */
  function update(camera, farFrom = FAR) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    ball.center.set(SPOTS.pond[0], 0, SPOTS.pond[1]);
    ball.radius = 6;
    const pondInView = frustum.intersectsSphere(ball);

    for (const { plants, full, far, shadow } of sets) {
      const all = new Set([...full, ...far, ...shadow]);
      for (const { mesh } of all) mesh.count = 0;
      for (const p of plants) {
        if (!p.g.visible || p.g.scale.y < 0.01) continue; // in front of the camera, or not popped up yet
        ball.center.copy(p.g.position).setY(2);
        ball.radius = 5.5; // the plant plus the shadow it throws into view
        if (!(p.pond && pondInView) && !frustum.intersectsSphere(ball)) continue;
        p.g.updateMatrix();
        base.copy(p.g.matrix);
        if (p.grow !== 1) base.scale(size.setScalar(p.grow));
        const isFar = camera.position.distanceToSquared(p.g.position) > farFrom * farFrom;
        for (const { mesh, local } of isFar ? far : [...full, ...shadow]) {
          mesh.setMatrixAt(mesh.count, m.multiplyMatrices(base, local));
          mesh.setColorAt(mesh.count, p.tint);
          mesh.count += 1;
        }
      }
      for (const { mesh } of all) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
  return update;
}

// A mesh that throws a shadow but is never seen itself. The sun's shadow picture is taken
// first, with all the copies; just before the mesh would be drawn for real, we say "0 copies".
function shadowOnly(mesh) {
  let count = 0;
  mesh.onBeforeRender = () => {
    count = mesh.count;
    mesh.count = 0;
  };
  mesh.onAfterRender = () => {
    mesh.count = count;
  };
}
