// Loads Blender robots (.glb) and puts them in place of the code-made ones.
//
// Simple version: the island is built straight away with the code robots, so the
// game never waits. Then each Blender model downloads in the background. When one
// arrives we hide that agent's code robot, put the model in the same spot, and from
// then on the agent's status ("thinking", "error"...) plays the matching Blender
// animation instead of the code's poses.
//
// The mechanics:
//   - Materials: every Blender material becomes the same cartoon toon material the
//     rest of the world uses, plus a dark outline. Two are special, found by name:
//     "Eyes" (shares the robot's eye material, so it turns red on errors and blinks)
//     and "Light" (shares the glowing bulb material).
//   - Animations: one AnimationMixer per robot. Clip names end with the status
//     (Analyst_Thinking -> Thinking); switching status cross-fades between clips.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ROBOT_MODELS } from '../data/models.js';
import { gradient, OUTLINE } from './toolkit.js';

// Which clip each status plays. If a model has no clip for a status, the next name is tried.
const CLIPS_FOR = {
  idle: ['Idle'],
  waiting: ['Waiting', 'Idle'],
  thinking: ['Thinking', 'Idle'],
  tool: ['Tool', 'Thinking', 'Idle'],
  done: ['Done', 'Idle'],
  error: ['Error', 'Thinking', 'Idle'],
};
const FADE = 0.35; // seconds of cross-fade between two animations
const OUTLINE_WIDTH = 0.03; // metres, about the same as the code robots

/** Start downloading every listed model. Calls onReady(station) after each swap. */
export function loadRobotModels(stations, onReady) {
  const loader = new GLTFLoader();
  for (const [id, path] of Object.entries(ROBOT_MODELS)) {
    const station = stations[id];
    if (!station) continue;
    loader.load(
      `${import.meta.env.BASE_URL}${path}`,
      (gltf) => {
        attachModel(station.npc, gltf);
        onReady?.(station);
      },
      undefined,
      (err) => console.warn(`Could not load ${path}; keeping the built-in ${id} robot.`, err),
    );
  }
}

// Turn a Blender (glTF) material into the game's toon material. Shared per source material.
function toonFrom(src, cache) {
  if (cache.has(src)) return cache.get(src);
  const lit = src.emissive && (src.emissive.r || src.emissive.g || src.emissive.b);
  const mat = new THREE.MeshToonMaterial({
    name: src.name,
    color: src.color,
    map: src.map,
    gradientMap: gradient,
    emissive: lit ? src.emissive : new THREE.Color(0, 0, 0),
    emissiveIntensity: lit ? 0.6 : 0,
    transparent: src.transparent,
    opacity: src.opacity,
    side: src.transparent ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !src.transparent,
  });
  cache.set(src, mat);
  return mat;
}

function attachModel(n, gltf) {
  const model = gltf.scene;
  const cache = new Map();
  const eyes = [];
  const meshes = [];
  model.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  for (const o of meshes) {
    const src = o.material;
    if (src.name === 'Eyes') {
      o.material = n.eyeMat;
      eyes.push(o);
    } else if (src.name === 'Light') {
      n.ballMat.color.copy(src.color);
      o.material = n.ballMat;
    } else {
      o.material = toonFrom(src, cache);
    }
    o.castShadow = !o.material.transparent;
    o.receiveShadow = true;
    // Outline: a slightly bigger copy drawn inside-out in dark ink (same trick as the code robots).
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const r = o.geometry.boundingSphere.radius;
    if (!o.material.transparent && r > 0.06 && src.name !== 'Eyes') {
      const hull = new THREE.Mesh(o.geometry, OUTLINE);
      hull.scale.setScalar(1 + Math.min(0.12, OUTLINE_WIDTH / r));
      o.add(hull);
    }
  }

  // Hide the code-made robot (its parts stay for anything that still points at them).
  for (const child of n.root.children) child.visible = false;
  n.root.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const clips = {};
  for (const clip of gltf.animations) {
    const status = clip.name.split('_').pop(); // "Analyst_Thinking" -> "Thinking"
    clips[status] = mixer.clipAction(clip);
  }
  n.eyes = eyes;
  n.model = { root: model, mixer, clips, playing: null };
}

/** Called every frame for a robot with a Blender model: play the clip for `status`. */
export function animateModel(n, status, dt) {
  const m = n.model;
  const name = CLIPS_FOR[status]?.find((c) => m.clips[c]) ?? Object.keys(m.clips)[0];
  const next = name && m.clips[name];
  if (next && next !== m.playing) {
    next.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(m.playing ? FADE : 0).play();
    m.playing?.fadeOut(FADE);
    m.playing = next;
  }
  m.mixer.update(dt);
}
