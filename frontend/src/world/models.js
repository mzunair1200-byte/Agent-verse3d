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
//   - Fewer pieces: Blender (avlib.flatten) paints every part's colour and its soft baked
//     shadow onto the mesh, so a whole robot is about 6 meshes instead of 38. Those
//     painted materials are called "AV_Paint...". Parts that still have their own
//     material (glass, eyes) carry only the baked shadow in their vertex colours.
//   - Outlines (only in the old cartoon look, toolkit OUTLINES): a copy of each part,
//     pushed outwards along its normals and drawn inside-out in ink.
//   - Animations: one AnimationMixer per robot. Clip names end with the status
//     (Analyst_Thinking -> Thinking); switching status cross-fades between clips.
import * as THREE from 'three';
import { trackAsset } from '../store/useLoad.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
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

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); // unpacks `npm run pack-models` files

/** Download a model; on failure just warn (the code-made version stays). */
export function load(path, what, onLoad) {
  const finished = trackAsset(what); // the loading screen counts these
  loader.load(
    `${import.meta.env.BASE_URL}${path}`,
    (gltf) => {
      try {
        onLoad(gltf);
      } finally {
        finished();
      }
    },
    undefined,
    (err) => {
      console.warn(`Could not load ${path}; keeping the built-in ${what}.`, err);
      finished();
    },
  );
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

// Unpainted parts: baked ambient occlusion (blender/avlib.bake_ao) arrives as vertex colours,
// 0 = fully shaded crease, 1 = open. Lift it a bit so creases go soft-dark, not black.
// Painted parts (avlib.flatten) are ready: the lift is already in their colours.
const AO_LIFT = OUTLINES ? 0.35 : 0.18;
const lifted = new WeakSet();
const PAINTED = /^AV_Paint/;
function prepareAO(geometry, material) {
  const c = geometry.attributes.color;
  if (!c) return false;
  if (PAINTED.test(material.name)) return true;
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
export function dress(model, kind, special) {
  const cache = new Map();
  const meshes = [];
  model.traverse((o) => o.isMesh && meshes.push(o));
  for (const o of meshes) {
    const src = o.material;
    const mat = special?.(src.name, o, src) ?? materialFrom(src, cache, prepareAO(o.geometry, src), kind !== 'building');
    o.material = mat;
    o.castShadow = !mat.transparent;
    o.receiveShadow = true;
    if (o.isSkinnedMesh) {
      // three.js skips things outside the view using this sphere. Measured once in the rest
      // pose, so make it roomy enough for raised arms and jumps.
      o.computeBoundingSphere();
      o.boundingSphere.radius *= 1.6;
    }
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
  // Which way the face points, in the head's own axes (measured once, in the rest pose):
  // lookAround() needs it to turn the head toward the player whatever the bone's axes are.
  const head = model.getObjectByName('Head');
  let headFwd = null;
  if (head) {
    model.updateMatrixWorld(true);
    const bodyFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(n.root.getWorldQuaternion(new THREE.Quaternion()));
    headFwd = bodyFwd.applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).invert());
  }
  n.model = {
    root: model, mixer, clips, playing: null,
    head, headFwd, lookW: 0, lookPoint: new THREE.Vector3(),
    wob: { x: 0, z: 0, vx: 0, vz: 0 }, // bump wobble (a spring)
  };
}

/**
 * Called every frame for a robot with a Blender model: play the clip for `status`.
 * On top of that (set by systems.js animateStations):
 *   n.greetT  seconds left of a one-shot "Wave" (the player just walked into the yard)
 *   n.lookAt  a world point to turn the head toward (the player's head), or null
 */
export function animateModel(n, status, dt) {
  const m = n.model;
  const greeting = n.greetT > 0 && m.clips.Wave;
  if (n.greetT > 0) n.greetT -= dt;
  const name = greeting ? 'Wave' : CLIPS_FOR[status]?.find((c) => m.clips[c]) ?? Object.keys(m.clips)[0];
  const next = name && m.clips[name];
  if (next && next !== m.playing) {
    next.reset().setLoop(greeting ? THREE.LoopOnce : THREE.LoopRepeat, Infinity).fadeIn(m.playing ? FADE : 0).play();
    next.clampWhenFinished = greeting;
    m.playing?.fadeOut(FADE);
    m.playing = next;
  }
  m.mixer.update(dt);
  lookAround(n, dt);
  wobble(m, dt);
}

// Scratch objects (no garbage every frame).
const _v = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
const _q = [0, 1, 2, 3].map(() => new THREE.Quaternion());
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // angle into -PI..PI
const yawOf = (v) => Math.atan2(v.x, v.z);
const pitchOf = (v) => Math.atan2(v.y, Math.hypot(v.x, v.z));
const LOOK_YAW = 1.2; // the head turns at most ~70 deg away from where the body faces
const LOOK_PITCH = 0.45; // and tilts at most ~25 deg up or down

/** Turn the head toward n.lookAt, on top of whatever the animation is doing.
 *  Simple version: measure where the face points now, work out the turn that would
 *  aim it at the player, and apply part of that turn (lookW fades it in and out). */
function lookAround(n, dt) {
  const m = n.model;
  if (!m.head) return;
  m.lookW += ((n.lookAt ? 1 : 0) - m.lookW) * (1 - Math.exp(-dt * 4));
  if (n.lookAt) m.lookPoint.copy(n.lookAt); // keep the last point while fading out
  if (m.lookW < 0.01) return;

  const head = m.head;
  head.updateWorldMatrix(true, false);
  const pos = head.getWorldPosition(_v[0]);
  const headQ = head.getWorldQuaternion(_q[0]);
  const face = _v[1].copy(m.headFwd).applyQuaternion(headQ); // where the face points after the animation
  const to = _v[2].copy(m.lookPoint).sub(pos);
  const body = _v[3].set(0, 0, 1).applyQuaternion(n.root.getWorldQuaternion(_q[1]));

  // Yaw: aim at the player, but never further round than LOOK_YAW from the body.
  const rel = THREE.MathUtils.clamp(wrap(yawOf(to) - yawOf(body)), -LOOK_YAW, LOOK_YAW);
  const dYaw = wrap(yawOf(body) + rel - yawOf(face)) * m.lookW;
  // Pitch: tilt toward the player's height, within LOOK_PITCH.
  const dPitch = (THREE.MathUtils.clamp(pitchOf(to), -LOOK_PITCH, LOOK_PITCH) - pitchOf(face)) * m.lookW;

  // One world-space turn: yaw around "up", then pitch around the axis beside the face.
  const qYaw = _q[2].setFromAxisAngle(UP, dYaw);
  const turned = face.applyQuaternion(qYaw);
  const side = _v[4].set(turned.z, 0, -turned.x).normalize();
  const turn = _q[3].setFromAxisAngle(side, -dPitch).multiply(qYaw);
  // new local rotation = parent⁻¹ · turn · (current world rotation)
  const parentQ = head.parent.getWorldQuaternion(_q[1]);
  head.quaternion.copy(parentQ.invert().multiply(turn).multiply(headQ));
}

/** A bumped robot rocks away from you and springs back upright. */
function wobble(m, dt) {
  const w = m.wob;
  for (const [x, v] of [['x', 'vx'], ['z', 'vz']]) {
    w[v] += (-70 * w[x] - 7 * w[v]) * dt; // spring + damping
    w[x] += w[v] * dt;
  }
  m.root.rotation.x = w.x;
  m.root.rotation.z = w.z;
}

/** Give robot n a shove from the world point (fromX, fromZ). strength 0..1. */
export function bumpRobot(n, fromX, fromZ, strength) {
  if (!n.model) return;
  const local = n.root.worldToLocal(_v[0].set(fromX, 0, fromZ)).setY(0).normalize();
  // tip the top away from the player
  n.model.wob.vx -= local.z * 2.4 * strength;
  n.model.wob.vz += local.x * 2.4 * strength;
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

/** Swap the code-made explorer for the Blender one.
 *
 *  Two kinds of player.glb work:
 *   - Rigged (has animations Idle / Walk / Run / Jump): the model replaces the code
 *     player completely and animatePlayer() below blends its clips every frame.
 *   - Old static file (an empty per joint: Body, Head, Arm_L/R, Leg_L/R): each empty's
 *     parts move into the code's pivot groups, so the code walk cycle swings them. */
export function loadPlayerModel(player, onReady) {
  if (!PLAYER_MODEL) return;
  load(PLAYER_MODEL, 'player', (gltf) => {
    if (gltf.animations.length) attachAnimatedPlayer(player, gltf);
    else if (!attachJointPlayer(player, gltf)) return;
    onReady?.();
  });
}

const PLAYER_CLIPS = ['Idle', 'Walk', 'Run', 'Jump', 'Stretch'];

function attachAnimatedPlayer(player, gltf) {
  const model = gltf.scene;
  dress(model, 'player');
  player.body.visible = false; // the code-made explorer (its groups stay, nothing breaks)
  player.root.add(model); // root already moves, turns and is scaled 1.1

  // Every clip plays all the time; animatePlayer() only changes how much each one counts.
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations) {
    const name = clip.name.split('_').pop(); // "Player_Walk" -> "Walk"
    if (!PLAYER_CLIPS.includes(name)) continue;
    const a = mixer.clipAction(clip);
    a.setEffectiveWeight(name === 'Idle' ? 1 : 0).play();
    actions[name] = a;
  }
  if (actions.Stretch) {
    actions.Stretch.setLoop(THREE.LoopOnce, 1);
    actions.Stretch.clampWhenFinished = true;
  }
  if (!actions.Idle) console.warn('player.glb has no "Idle" clip; the player may stand in a T-pose.');
  player.anim = { mixer, actions, phase: 0, speed: 0, move: 0, run: 0, air: 0, still: 0, nextFidget: 7, fidget: 0 };
}

function attachJointPlayer(player, gltf) {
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
    console.warn('player.glb has no animations and is missing a joint (Body, Head, Arm_L/R, Leg_L/R); keeping the built-in player.');
    return false;
  }
  dress(model, 'player');
  Object.values(joints).forEach((group, i) => {
    // Hide the code-made parts that hang straight off this joint (not the child joints).
    for (const c of group.children) if (c.isMesh) c.visible = false;
    // Move the Blender parts over. Same pivot, so their local positions stay valid.
    for (const c of [...nodes[i].children]) if (!nodes.includes(c)) group.add(c);
  });
  return true;
}

// How far the player travels during one full Walk / Run cycle (two steps), in metres.
// The legs are timed from real distance, so a slow joystick push = slow steps.
// (The game moves faster than a real person, so the feet slide a little: fine for a cartoon.)
const WALK_METRES = 3.0;
const RUN_METRES = 4.0;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Blend the rigged player's clips for this frame.
 *   speed     metres per second the player really moved (after collisions)
 *   runSpeed  the speed that counts as a full run; walkSpeed where running starts
 *   airborne  true while jumping or falling
 * Returns true on the frame a foot touches the ground (for footstep sounds and dust).
 */
export function animatePlayer(player, speed, walkSpeed, runSpeed, airborne, dt) {
  const a = player.anim;
  const k = 1 - Math.exp(-dt * 10); // smoothing: about 0.1 s to settle

  // 1. Smooth the inputs so a one-frame bump against a wall doesn't twitch the legs.
  a.speed += (speed - a.speed) * k;
  a.move += (smooth(0.3, 2.0, a.speed) - a.move) * k; // 0 standing ... 1 moving
  a.run = smooth(walkSpeed * 0.9, runSpeed, a.speed); // 0 walking ... 1 running
  a.air += ((airborne ? 1 : 0) - a.air) * (1 - Math.exp(-dt * (airborne ? 18 : 12)));

  // 2. Walk and Run share one phase (0..1 = one full cycle), so their feet stay in step
  //    while they blend. Both clips start with the left foot down.
  const before = a.phase;
  const metres = WALK_METRES + (RUN_METRES - WALK_METRES) * a.run;
  if (!airborne) a.phase = (a.phase + (dt * a.speed) / metres) % 1;
  for (const name of ['Walk', 'Run']) {
    const act = a.actions[name];
    if (!act) continue;
    act.paused = true; // we set the time ourselves instead of letting it play
    act.time = a.phase * act.getClip().duration;
  }

  // 3. Standing still for a while: stretch now and then (7-12 s apart). Any move stops it.
  const stretch = a.actions.Stretch;
  const resting = a.move < 0.05 && !airborne;
  a.still = resting ? a.still + dt : 0;
  if (stretch && a.still > a.nextFidget && a.fidget <= 0) {
    stretch.reset().play();
    a.fidget = stretch.getClip().duration;
    a.still = 0;
    a.nextFidget = 7 + Math.random() * 5;
  }
  if (!resting) a.fidget = 0;
  if (a.fidget > 0) a.fidget -= dt;
  // fade in fast, fade out over the last 0.4 s (or at once when you start moving)
  const fidgetW = a.fidget > 0 ? Math.min(1, a.fidget / 0.4, (stretch.time + 0.05) / 0.3) : 0;

  // 4. Weights: standing, walking and running share the ground; Jump takes over in the air.
  const ground = 1 - a.air;
  const w = {
    Stretch: fidgetW,
    Idle: (1 - a.move) * ground * (1 - fidgetW),
    Walk: a.move * (1 - a.run) * ground,
    Run: a.move * a.run * ground,
    Jump: a.air,
  };
  if (!a.actions.Run) w.Walk += w.Run; // older file without a run: walk faster instead
  if (!a.actions.Jump) w.Idle += w.Jump;
  for (const [name, act] of Object.entries(a.actions)) act.setEffectiveWeight(w[name] ?? 0);
  a.mixer.update(dt);

  // 5. A foot lands at the start and the middle of every cycle.
  const crossed = (x) => before < x && a.phase >= x;
  const wrapped = a.phase < before;
  return !airborne && a.move > 0.5 && (wrapped || crossed(0.5));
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
