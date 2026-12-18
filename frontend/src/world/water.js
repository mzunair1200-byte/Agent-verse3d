// Water: the sea, the pond (a real mirror) and the fountain (moving water).
//
// Simple version: water looks real when it does three things right:
//   1. It REFLECTS. Looking straight down you see into the water (its own colour);
//      looking across it you mostly see the sky or what stands on the bank.
//      That mix is called the Fresnel effect and every surface here uses it.
//   2. It MOVES. A few layers of soft noise slide over each other in different
//      directions and speeds; their slopes tilt the reflection, so the sky and the
//      sun sparkle break up like on real ripples.
//   3. It has DEPTH. Turquoise where it is shallow (near the beach, at the pond's
//      edge), dark blue/green where it is deep, white foam where it hits something.
//
// The mechanics: everything is a small GLSL shader (code that runs on the graphics
// card for every pixel). They share the helpers in WATER_LIB. One clock (`water.update`)
// moves them all. The pond uses three.js' Reflector: it renders the scene a second
// time, upside down, into a texture, so trees, robots and the player really show up
// in it (skipped on Low quality and whenever the pond is off-screen).
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

const SUN_DIR = new THREE.Vector3(-8, 30, 20).normalize(); // same direction as the sun in buildWorld.js
const linear = (hex) => new THREE.Color(hex); // three converts hex colours to linear light for us

// Uniforms every water shader shares (one object each, so one update moves them all).
const shared = {
  uTime: { value: 0 },
  uSunDir: { value: SUN_DIR },
  uSunColor: { value: linear('#fff4e0') },
  uSkyTop: { value: linear('#6fb8ec') },
  uSkyHorizon: { value: linear('#e3f3ff') },
};

// ---------------------------------------------------------------------------
// GLSL helpers
// ---------------------------------------------------------------------------
const WATER_LIB = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;

// Smooth random value noise.
float wHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = wHash(i), b = wHash(i + vec2(1.0, 0.0));
  float c = wHash(i + vec2(0.0, 1.0)), d = wHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Height of the ripples: 4 layers, each smaller, faster and turned a bit.
float wHeight(vec2 p, float t) {
  const mat2 TURN = mat2(0.8, -0.6, 0.6, 0.8);
  float h = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    h += a * wNoise(p + vec2(0.6, 0.35) * t * (1.0 + float(i) * 0.6));
    p = TURN * p * 2.03;
    a *= 0.5;
  }
  return h;
}

// Surface normal from the slope of the ripples. k = how choppy.
vec3 wNormal(vec2 p, float t, float k) {
  float e = 0.04;
  float h = wHeight(p, t);
  vec2 g = vec2(wHeight(p + vec2(e, 0.0), t) - h, wHeight(p + vec2(0.0, e), t) - h) / e;
  return normalize(vec3(-g.x * k, 1.0, -g.y * k));
}

// What the water reflects when there is no mirror: the sky gradient and the sun.
vec3 wSky(vec3 r) {
  float y = clamp(r.y, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyTop, pow(y, 0.55));
  float s = max(dot(r, uSunDir), 0.0);
  return sky + uSunColor * (pow(s, 700.0) * 8.0 + pow(s, 80.0) * 0.4);
}

// Fresnel: how much is reflection (1) and how much is the water's own colour (0).
float wFresnel(vec3 n, vec3 v) {
  return 0.025 + 0.975 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
}

// Caustics: the bright wobbly light lines on the bottom of shallow water.
float wCaustic(vec2 p, float t) {
  float a = wNoise(p + vec2(t * 0.5, t * 0.3));
  float b = wNoise(p * 1.3 + vec2(-t * 0.4, t * 0.6) + 3.1);
  return pow(1.0 - abs(a - b) * 2.2, 7.0);
}

// A ring of ripples spreading from a point: returns a push for the normal.
vec2 wRipple(vec2 p, vec2 c, float age, float speed, float strength) {
  vec2 d = p - c;
  float dist = length(d) + 1e-4;
  float front = dist - age * speed;
  float wave = sin(front * 28.0) * exp(-front * front * 30.0) * (1.0 - age);
  return d / dist * wave * strength;
}
`;

// Shared vertex shader: world position (+ local position and uv) for the fragments.
const VERTEX = /* glsl */ `
varying vec3 vWorld;
varying vec2 vLocal;
varying vec2 vUv2;
varying vec3 vNormalW;
#include <common>
#include <fog_pars_vertex>
void main() {
  vLocal = position.xy;
  vUv2 = uv;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const END = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function shaderMaterial({ uniforms = {}, fragment, fog = false, ...rest }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...(fog ? THREE.UniformsUtils.clone(THREE.UniformsLib.fog) : {}), ...uniforms },
    vertexShader: VERTEX,
    fragmentShader: fragment,
    fog,
    ...rest,
  });
}

// ---------------------------------------------------------------------------
// Sea
// ---------------------------------------------------------------------------
// Turquoise over the sand near the beach, deep blue further out, foam that
// breathes on the beach and lines of foam rolling in.
const SEA_FRAGMENT = /* glsl */ `
${WATER_LIB}
uniform float uShore;
uniform vec3 uDeep;
uniform vec3 uShallow;
varying vec3 vWorld;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 p = vWorld.xz * 0.3;
  float t = uTime * 0.55;
  float d = max(length(vWorld.xz) - uShore, 0.0); // metres from the beach
  vec3 N = wNormal(p, t, 0.5);

  float shallow = exp(-d / 6.0);
  vec3 body = mix(uDeep, uShallow, shallow);
  body += uShallow * wCaustic(vWorld.xz * 0.7, uTime) * shallow * 0.35; // sun on the sand below
  body += uShallow * clamp(wHeight(p, t) - 0.5, 0.0, 1.0) * 0.5;      // light through wave crests

  vec3 col = mix(body, wSky(reflect(-V, N)), wFresnel(N, V));

  float n = wNoise(vWorld.xz * 1.2 + uTime * 0.25);
  float band = 1.0 - smoothstep(0.35, 1.3 + 0.5 * sin(uTime * 0.9), d + (n - 0.5) * 0.8);
  float roll = smoothstep(0.8, 0.96, fract(d * 0.3 - uTime * 0.11 + n * 0.18)) * exp(-d / 5.0) * smoothstep(0.25, 0.55, n);
  col = mix(col, vec3(1.0), clamp(band * 0.95 + roll * 0.8, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
  ${END}
  #include <fog_fragment>
}
`;

function buildSea() {
  const mat = shaderMaterial({
    fragment: SEA_FRAGMENT,
    fog: true,
    uniforms: {
      uShore: { value: 37.45 },
      uDeep: { value: linear('#0f5f96') },
      uShallow: { value: linear('#3fd0d0') },
    },
  });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(260, 96), mat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -1.3;
  sea.receiveShadow = false;
  return sea;
}

// ---------------------------------------------------------------------------
// Pond (mirror)
// ---------------------------------------------------------------------------
const POND_FRAGMENT = /* glsl */ `
${WATER_LIB}
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform float uMirror;
uniform float uRadius;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec4 uWake[WAKES]; // rings the player makes: local x, local y, start time, strength
varying vec4 vUv;
varying vec3 vWorld;
varying vec2 vLocal;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 p = vWorld.xz * 1.3;
  vec3 N = wNormal(p, uTime * 0.3, 0.16);

  // little ripples, as if a fish or a bug touched the surface now and then
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float cycle = uTime * 0.22 + fi * 0.37;
    float id = floor(cycle);
    vec2 c = (vec2(wHash(vec2(id, fi)), wHash(vec2(fi, id + 7.0))) - 0.5) * uRadius * 1.3;
    N.xz += wRipple(vLocal, c, fract(cycle), 1.2, 0.35);
  }
  // rings spreading from the player's legs (wading, landing)
  float foam = 0.0;
  for (int i = 0; i < WAKES; i++) {
    float age = (uTime - uWake[i].z) / 1.8;
    if (age <= 0.0 || age >= 1.0) continue;
    N.xz += wRipple(vLocal, uWake[i].xy, age, 1.5, 0.55 * uWake[i].w);
    float front = length(vLocal - uWake[i].xy) - age * 1.5;
    foam += exp(-front * front * 90.0) * (1.0 - age) * uWake[i].w;
  }
  N = normalize(N);

  float edge = clamp(length(vLocal) / uRadius, 0.0, 1.0);
  vec3 body = mix(uDeep, uShallow, smoothstep(0.5, 1.0, edge));
  body += uShallow * wCaustic(vLocal * 2.2, uTime) * smoothstep(0.55, 1.0, edge) * 0.6;

  vec3 R = reflect(-V, N);
  vec3 refl = wSky(R);
  if (uMirror > 0.5) {
    vec4 uv = vUv;
    uv.xy += N.xz * 0.035 * uv.w; // ripples bend the reflection
    refl = texture2DProj(tDiffuse, uv).rgb;
    refl += uSunColor * pow(max(dot(R, uSunDir), 0.0), 600.0) * 6.0;
  }
  float F = mix(wFresnel(N, V), 1.0, 0.35); // a dark pond reflects a lot
  vec3 col = mix(body, refl, F);
  col = mix(col, uShallow * 1.3, smoothstep(0.93, 1.0, edge) * 0.5); // soft rim at the bank
  col += vec3(0.85, 0.95, 1.0) * min(foam, 1.0) * 0.28; // a thin bright line on each ring

  gl_FragColor = vec4(col, 1.0);
  ${END}
}
`;

const POND_VERTEX = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUv;
varying vec3 vWorld;
varying vec2 vLocal;
void main() {
  vUv = textureMatrix * vec4(position, 1.0);
  vLocal = position.xy;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WAKES = 8; // how many player rings can be on the pond at once

function buildPond(radius, state) {
  const pond = new Reflector(new THREE.CircleGeometry(radius, 64), {
    textureWidth: 512,
    textureHeight: 512,
    clipBias: 0.003,
    multisample: 0,
    shader: {
      name: 'PondWater',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        uMirror: { value: 1 },
        uRadius: { value: radius },
        uDeep: { value: linear('#123f3c') },
        uShallow: { value: linear('#3f9c86') },
      },
      vertexShader: POND_VERTEX,
      fragmentShader: POND_FRAGMENT.replace(/WAKES/g, String(WAKES)),
    },
  });
  Object.assign(pond.material.uniforms, shared); // share the clock instead of the cloned copies
  // (set after construction: Reflector copies the uniforms it is given)
  const wakes = Array.from({ length: WAKES }, () => new THREE.Vector4(0, 0, -100, 0));
  pond.material.uniforms.uWake = { value: wakes };
  let next = 0;
  /** Start a ring at a point in the pond's own (geometry) coordinates. */
  pond.userData.wake = (x, y, strength = 1) => {
    wakes[next].set(x, y, shared.uTime.value, strength);
    next = (next + 1) % WAKES; // the oldest ring makes room
  };
  // The mirror costs a second render of the scene: skip it on Low quality, and
  // only redraw it every other frame (nobody can tell, it halves the cost).
  const render = pond.onBeforeRender;
  let frame = 0;
  pond.onBeforeRender = function (...args) {
    pond.material.uniforms.uMirror.value = state.low ? 0 : 1;
    if (state.low || frame++ % 2) return;
    render.apply(this, args);
  };
  return pond;
}

// ---------------------------------------------------------------------------
// Fountain
// ---------------------------------------------------------------------------
// A shallow basin you can see the bottom of (caustics), ripples where the water
// lands, a curtain of water falling from the upper bowl, six jets arcing in from
// the rim, and spray.
const BASIN_FRAGMENT = /* glsl */ `
${WATER_LIB}
uniform float uRadius;
uniform float uCurtain; // radius where the falling curtain lands (0 = none)
uniform float uJets;    // radius where the jets land (0 = none)
uniform vec3 uDeep;
uniform vec3 uShallow;
varying vec3 vWorld;
varying vec2 vLocal;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 p = vLocal;
  float r = length(p);
  vec3 N = wNormal(p * 2.5, uTime * 0.8, 0.12);

  // rings spreading out from where the curtain lands
  if (uCurtain > 0.0) {
    float d = r - uCurtain;
    float wave = sin(d * 30.0 - uTime * 9.0) * exp(-abs(d) * 2.2) * 0.12;
    N.xz += p / max(r, 1e-3) * wave;
  }
  // and from each jet's landing point
  float jetFoam = 0.0;
  if (uJets > 0.0) {
    for (int i = 0; i < 6; i++) {
      float a = float(i) / 6.0 * 6.2832;
      vec2 c = vec2(cos(a), sin(a)) * uJets;
      float dist = length(p - c);
      N.xz += (p - c) / max(dist, 1e-3) * sin(dist * 40.0 - uTime * 12.0) * exp(-dist * 4.0) * 0.15;
      jetFoam += smoothstep(0.22, 0.0, dist + (wNoise(p * 9.0 + uTime * 3.0) - 0.5) * 0.12);
    }
  }
  N = normalize(N);

  vec3 body = mix(uDeep, uShallow, 0.55 + 0.45 * smoothstep(0.0, uRadius, r));
  body += vec3(1.0) * wCaustic(p * 3.0, uTime * 1.3) * 0.35;
  vec3 col = mix(body, wSky(reflect(-V, N)), wFresnel(N, V));

  // white water: churned up where the curtain lands, and at the jets
  float foam = 0.0;
  if (uCurtain > 0.0) {
    float d = abs(r - uCurtain - 0.06);
    foam = smoothstep(0.22, 0.0, d + (wNoise(p * 7.0 + uTime * 2.0) - 0.5) * 0.18);
  }
  foam = clamp(foam + jetFoam, 0.0, 1.0);
  col = mix(col, vec3(1.0), foam * 0.85);

  gl_FragColor = vec4(col, 1.0);
  ${END}
}
`;

// Falling water (curtain and jets): streaks that race along the stream.
// uv.y runs along the stream for the curtain (top = 1), uv.x for the jets.
const STREAM_FRAGMENT = /* glsl */ `
${WATER_LIB}
uniform float uAlong;   // 0 = streaks follow uv.y (curtain), 1 = uv.x (jets)
uniform float uSpeed;
uniform float uStreaks;
varying vec3 vWorld;
varying vec2 vUv2;
varying vec3 vNormalW;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float along = mix(vUv2.y, 1.0 - vUv2.x, uAlong);
  float across = mix(vUv2.x, vUv2.y, uAlong);
  float s = wNoise(vec2(across * uStreaks, along * 5.0 + uTime * uSpeed));
  s = smoothstep(0.3, 0.95, s);
  vec3 N = normalize(vNormalW);
  float rim = 1.0 - abs(dot(N, V));
  vec3 col = mix(vec3(0.62, 0.86, 0.95), vec3(1.0), s * 0.75 + rim * 0.25);
  col += uSunColor * pow(max(dot(reflect(-V, N), uSunDir), 0.0), 60.0) * 0.6;
  float alpha = clamp(0.22 + s * 0.6 + rim * 0.35, 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
  ${END}
}
`;

// Spray: hundreds of droplets, each flying a little arc and starting again.
// All the motion is done on the graphics card from a start point and a speed.
const SPRAY_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSize;
attribute vec3 aVel;
attribute float aPhase;
attribute float aLife;
varying float vFade;
void main() {
  float age = fract(uTime / aLife + aPhase) * aLife;
  vec3 p = position + aVel * age + vec3(0.0, -4.9 * age * age, 0.0);
  vFade = 1.0 - age / aLife;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * (0.5 + vFade * 0.5) / -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;
const SPRAY_FRAGMENT = /* glsl */ `
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  gl_FragColor = vec4(vec3(1.0), smoothstep(0.5, 0.15, d) * vFade * 0.85);
}
`;

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function buildSpray(sources) {
  const n = sources.reduce((sum, s) => sum + s.count, 0);
  const pos = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3);
  const phase = new Float32Array(n);
  const life = new Float32Array(n);
  let k = 0;
  for (const s of sources) {
    for (let i = 0; i < s.count; i++, k++) {
      const [x, y, z] = s.at(i);
      const a = Math.random() * Math.PI * 2;
      const out = rand(0.2, 1) * s.spread;
      pos.set([x, y, z], k * 3);
      vel.set([Math.cos(a) * out + (s.push?.[0] ?? 0), rand(0.6, 1) * s.up, Math.sin(a) * out + (s.push?.[2] ?? 0)], k * 3);
      phase[k] = Math.random();
      life[k] = rand(0.35, 0.6) * (s.life ?? 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  g.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uSize: { value: 55 } },
    vertexShader: SPRAY_VERTEX,
    fragmentShader: SPRAY_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}

/**
 * Water for the fountain. `f` is the fountain group; sizes match island.js:
 * basin inner radius 2.0 (water at y 0.6), upper bowl radius 1.0 (top at y 2.225).
 */
function buildFountain(f) {
  const basin = shaderMaterial({
    fragment: BASIN_FRAGMENT,
    uniforms: {
      uRadius: { value: 2.0 },
      uCurtain: { value: 1.1 },
      uJets: { value: 1.3 },
      uDeep: { value: linear('#2d9fc4') },
      uShallow: { value: linear('#8fe3ec') },
    },
  });
  const lower = new THREE.Mesh(new THREE.CircleGeometry(2.02, 64), basin);
  lower.rotation.x = -Math.PI / 2;
  lower.position.y = 0.6;
  f.add(lower);

  const bowlMat = shaderMaterial({
    fragment: BASIN_FRAGMENT,
    uniforms: {
      uRadius: { value: 0.95 },
      uCurtain: { value: 0.0 },
      uJets: { value: 0.0 },
      uDeep: { value: linear('#3aa8c9') },
      uShallow: { value: linear('#a5ecf2') },
    },
  });
  const upper = new THREE.Mesh(new THREE.CircleGeometry(0.97, 48), bowlMat);
  upper.rotation.x = -Math.PI / 2;
  upper.position.y = 2.235;
  f.add(upper);

  // The curtain: an open tube from the upper bowl's lip down into the basin,
  // flaring out a little the way water does when it spills over an edge.
  const curtainMat = shaderMaterial({
    fragment: STREAM_FRAGMENT,
    uniforms: { uAlong: { value: 0 }, uSpeed: { value: 6 }, uStreaks: { value: 70 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const curtain = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.12, 1.62, 64, 1, true), curtainMat);
  curtain.position.y = 0.6 + 1.62 / 2;
  f.add(curtain);

  // Six jets from the basin rim arcing inwards (parabolas).
  const jetMat = shaderMaterial({
    fragment: STREAM_FRAGMENT,
    uniforms: { uAlong: { value: 1 }, uSpeed: { value: 9 }, uStreaks: { value: 4 } },
    transparent: true,
    depthWrite: false,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const u = k / 16;
      const r = THREE.MathUtils.lerp(2.05, 1.3, u);
      const y = 0.75 + Math.sin(u * Math.PI) * 0.95 - u * 0.15;
      pts.push(dir.clone().multiplyScalar(r).setY(y));
    }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.04, 8), jetMat);
    f.add(tube);
  }

  // Spray: where the curtain hits the basin, where each jet lands, and a little
  // bubbling in the middle of the upper bowl.
  f.add(
    buildSpray([
      { count: 220, spread: 0.5, up: 1.1, at: () => { const a = Math.random() * 6.283; return [Math.cos(a) * 1.12, 0.62, Math.sin(a) * 1.12]; } },
      { count: 120, spread: 0.45, up: 1.3, at: (i) => { const a = ((i % 6) / 6) * 6.283; return [Math.cos(a) * 1.3, 0.62, Math.sin(a) * 1.3]; } },
      { count: 50, spread: 0.25, up: 1.0, life: 0.8, at: () => [rand(-0.1, 0.1), 2.24, rand(-0.1, 0.1)] },
    ]),
  );
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

/** Build all the water. Returns the meshes to place and update(time) for every frame. */
export function createWater() {
  const state = { low: false };
  const sea = buildSea();
  return {
    sea,
    shared, // sky / sun colours every water shader reads (daynight.js changes them)
    pond: (radius) => buildPond(radius, state),
    fountain: buildFountain,
    /** shoreRadius: where the beach meets the sea right now (it grows in the opening). */
    update(time, low, shoreRadius) {
      shared.uTime.value = time;
      state.low = low;
      if (shoreRadius !== undefined) sea.material.uniforms.uShore.value = shoreRadius;
    },
  };
}
