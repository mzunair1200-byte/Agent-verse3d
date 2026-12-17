// Loads the Blender models (.glb) and puts them in place of the code-made shapes:
// the four robots, the player and the four station buildings.
//
// Simple version: the island is built straight away with the code-made shapes, so
// the game never waits. Then each Blender model downloads in the background. When
// one arrives we hide the code-made version, put the model in the same spot, and
// from then on everything that used to move the old shape moves the new one:
//   - robots play their Blender animation for the agent's status ("thinking"...)
//   - the player's arms, legs, body and head swing exactly like before
//   - the Lab's windows still turn red when the Analyst hits an error
//
// The mechanics:
//   - Materials: every Blender material becomes a "soft toy" material: glossy
//     plastic for the characters (a clear coat over the colour, like a vinyl toy),
//     satin for buildings. They pick up the sky environment map for soft light and
//     reflections. A few materials are special, found by the end of their name:
//       "..._Eyes"   robot eyes: blink, and turn red on errors
//       "..._Light"  a robot's glowing light (bulb, badge, pom-pom): pulses while working
//       "..._Window" building windows: glow (the Lab's go red on errors)
//   - Shading: Blender bakes soft "ambient occlusion" (darker creases) into each
//     model's vertex colours; it is multiplied into the colour here.
//   - Outlines (only in the old cartoon look, toolkit OUTLINES): a copy of each part,
//     pushed outwards along its normals and drawn inside-out in ink.
//   - Animations: one AnimationMixer per robot. Clip names end with the status
//     (Analyst_Thinking -> Thinking); switching status cross-fades between clips.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROBOT_MODELS, PLAYER_MODEL, BUILDING_MODELS } from '../data/models.js';
import { gradient, OUTLINE, OUTLINES, M } from './toolkit.js';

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

// Outline thickness in metres. Small parts get half, tiny ones none.
const INK_WIDTH = { robot: 0.018, player: 0.016, building: 0.03 };
const TINY = 0.03; // parts smaller than this (radius, metres) get no outline at all

const loader = new GLTFLoader();

/** Download a model; on failure just warn (the code-made version stays). */
function load(path, what, onLoad) {
  loader.load(`${import.meta.env.BASE_URL}${path}`, onLoad, undefined, (err) =>
    console.warn(`Could not load ${path}; keeping the built-in ${what}.`, err),
  );
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

// Baked ambient occlusion (blender/avlib.bake_ao) arrives as vertex colours: 0 = fully
// shaded crease, 1 = open. Lift it a bit so creases go soft-dark, not black.
const AO_LIFT = OUTLINES ? 0.35 : 0.18;
const lifted = new WeakSet();
function prepareAO(geometry) {
  const c = geometry.attributes.color;
  if (!c) return false;
  if (!lifted.has(c)) {
    for (let i = 0; i < c.count; i++) {
      const v = AO_LIFT + (1 - AO_LIFT) * c.getX(i);
      c.setXYZ(i, v, v, v);
    }
    lifted.add(c);
  }
  return true;
}

// Turn a Blender (glTF) material into the game's material. Shared per source material
// (one version with baked AO, one without). glossy = vinyl-toy clear coat (characters).
function materialFrom(src, cache, ao = false, glossy = true) {
  const key = ao ? `${src.uuid}:ao` : src.uuid;
  if (cache.has(key)) return cache.get(key);
  const lit = src.emissive && (src.emissive.r || src.emissive.g || src.emissive.b);
  const common = {
    name: src.name,
    color: src.color,
    map: src.map,
    emissive: lit ? src.emissive : new THREE.Color(0, 0, 0),
    transparent: src.transparent,
    opacity: src.opacity,
    side: src.transparent ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !src.transparent,
    vertexColors: ao,
  };
  let mat;
  if (OUTLINES) {
    mat = new THREE.MeshToonMaterial({ ...common, gradientMap: gradient, emissiveIntensity: lit ? 0.6 : 0 });
  } else {
    const metal = src.metalness ?? 0;
    const rough = Math.min(0.8, src.roughness ?? 0.5);
    mat = glossy
      ? new THREE.MeshPhysicalMaterial({
          ...common,
          emissiveIntensity: lit ? 1.3 : 0,
          roughness: rough,
          metalness: metal,
          clearcoat: metal > 0.3 || src.transparent ? 0 : 0.6, // a thin shiny layer over the colour
          clearcoatRoughness: 0.25,
        })
      : new THREE.MeshStandardMaterial({ ...common, emissiveIntensity: lit ? 1.0 : 0, roughness: Math.max(0.55, rough), metalness: metal });
  }
  cache.set(key, mat);
  return mat;
}

// Outline hull: weld the part's corners (so hard edges don't split open), work out
// smooth normals, push every corner out by `width`, draw it inside-out in ink.
function addInk(mesh, width) {
  const src = mesh.geometry;
  if (!src.boundingSphere) src.computeBoundingSphere();
  const r = src.boundingSphere.radius;
  if (r < TINY) return;
  const w = r < 0.1 ? width * 0.5 : width;
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position.clone());
  if (src.index) g.setIndex(src.index.clone());
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + n.getY(i) * w, p.getZ(i) + n.getZ(i) * w);
  }
  const hull = new THREE.Mesh(g, OUTLINE);
  hull.raycast = () => {}; // clicks go to the real part
  mesh.add(hull);
}

/** Give every part of a model its materials, shadows (and outlines in the cartoon look).
 *  kind: 'robot' | 'player' | 'building'.
 *  special(name, mesh, src) may return a material to use instead (eyes, windows...). */
function dress(model, kind, special) {
  const cache = new Map();
  const meshes = [];
  model.traverse((o) => o.isMesh && meshes.push(o));
  for (const o of meshes) {
    const src = o.material;
    const mat = special?.(src.name, o, src) ?? materialFrom(src, cache, prepareAO(o.geometry), kind !== 'building');
    o.material = mat;
    o.castShadow = !mat.transparent;
    o.receiveShadow = true;
    const glowing = /_(Eyes|Light|Window|Blush)$/.test(src.name);
    if (OUTLINES && !mat.transparent && !glowing) addInk(o, INK_WIDTH[kind]);
  }
}

const is = (name, kind) => name === kind || name.endsWith(`_${kind}`);

// ---------------------------------------------------------------------------
// Robots
// ---------------------------------------------------------------------------

/** Start downloading every robot. Calls onReady(station) after each swap. */
export function loadRobotModels(stations, onReady) {
  for (const [id, path] of Object.entries(ROBOT_MODELS)) {
    const station = stations[id];
    if (!station) continue;
    load(path, `${id} robot`, (gltf) => {
      attachRobot(station.npc, gltf);
      onReady?.(station);
    });
  }
}

function attachRobot(n, gltf) {
  const model = gltf.scene;
  const eyes = [];
  let eyeMat = null;
  let lightMat = null;
  const glow = (c, k) =>
    OUTLINES
      ? new THREE.MeshToonMaterial({ color: c, emissive: c, emissiveIntensity: k, gradientMap: gradient })
      : new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k * 1.6, roughness: 0.3 });
  dress(model, 'robot', (name, mesh, src) => {
    if (is(name, 'Eyes')) {
      eyes.push(mesh);
      return (eyeMat ??= glow(src.color, 0.9)); // one material for every eye part
    }
    if (is(name, 'Light')) return (lightMat ??= glow(src.color, 0.6));
    return null;
  });

  // Hide the code-made robot (its parts stay for anything that still points at them).
  for (const child of n.root.children) child.visible = false;
  n.root.add(model);

  // Blinking squashes the eyes along whichever of their own axes points up in the world.
  model.updateMatrixWorld(true);
  const up = new THREE.Vector3(0, 1, 0);
  for (const e of eyes) {
    const basis = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    e.matrixWorld.extractBasis(...basis);
    const lean = basis.map((v) => Math.abs(v.normalize().dot(up)));
    e.userData.blinkAxis = ['x', 'y', 'z'][lean.indexOf(Math.max(...lean))];
    e.userData.baseScale = e.scale.clone();
  }

  // From now on robots.js colours these instead of the code robot's materials,
  // keeping the colours the model was designed with (red only on errors).
  if (eyeMat) {
    n.eyeMat = eyeMat;
    n.eyeBase = eyeMat.color.clone();
  }
  if (lightMat) {
    n.ballMat = lightMat;
    n.lightBase = lightMat.color.clone();
  }
  n.eyes = eyes;

  const mixer = new THREE.AnimationMixer(model);
  const clips = {};
  for (const clip of gltf.animations) {
    const status = clip.name.split('_').pop(); // "Analyst_Thinking" -> "Thinking"
    clips[status] = mixer.clipAction(clip);
  }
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

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

/** Swap the code-made explorer for the Blender one. The Blender file has an empty
 *  for each joint, at the same spot as the code's pivot groups, so we simply move
 *  each empty's parts into the matching group: the walk cycle keeps working. */
export function loadPlayerModel(player, onReady) {
  if (!PLAYER_MODEL) return;
  load(PLAYER_MODEL, 'player', (gltf) => {
    const model = gltf.scene;
    const joints = {
      Body: player.body,
      Head: player.head,
      Arm_L: player.arms[0],
      Arm_R: player.arms[1],
      Leg_L: player.legs[0],
      Leg_R: player.legs[1],
    };
    const nodes = Object.keys(joints).map((name) => model.getObjectByName(name));
    if (nodes.some((node) => !node)) {
      console.warn('player.glb is missing a joint (Body, Head, Arm_L/R, Leg_L/R); keeping the built-in player.');
      return;
    }
    dress(model, 'player');
    Object.values(joints).forEach((group, i) => {
      // Hide the code-made parts that hang straight off this joint (not the child joints).
      for (const c of group.children) if (c.isMesh) c.visible = false;
      // Move the Blender parts over. Same pivot, so their local positions stay valid.
      for (const c of [...nodes[i].children]) if (!nodes.includes(c)) group.add(c);
    });
    onReady?.();
  });
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

let warmWindows = null; // shared glow for every window that has no special job

/** Swap each station's code-made house (station.shell) for its Blender building. */
export function loadBuildingModels(stations, onReady) {
  for (const [id, path] of Object.entries(BUILDING_MODELS)) {
    const station = stations[id];
    if (!station?.shell) continue;
    load(path, `${id} building`, (gltf) => {
      const model = gltf.scene;
      dress(model, 'building', (name) => {
        if (!is(name, 'Window')) return null;
        // The Lab's windows already have a material that turns red on errors: reuse it.
        return station.fx.windowMat ?? (warmWindows ??= M('#fff3b0', '#ffd76a'));
      });
      station.shell.visible = false;
      station.group.add(model);
      onReady?.(station);
    });
  }
}
