// Day and night.
//
// Simple version: the world has two "moods" (DAY and NIGHT below: sky colours,
// fog, how strong and what colour the lights are). A single number, `t`, slides
// from 0 (day) to 1 (night) over a couple of seconds whenever the player flips the
// switch, and every frame we mix the two moods by `t`. Things that only exist at
// night (stars, moon, fireflies, warm light pools under the lamps) simply fade in
// with `t`, and the lamps / windows glow harder.
//
// Nothing here changes the game itself: it only repaints the same world.
import * as THREE from 'three';
import { M } from './toolkit.js';
import { addEasedStops } from './easeGradient.js';
import { useSettings } from '../store/useSettings.js';

const DAY = {
  skyTop: '#7cc4f5', skyMid: '#bfe3fb', skyLow: '#e9f6ff',
  fog: '#d9eefb',
  hemiSky: '#eaf6ff', hemiGround: '#8fc97a', hemi: 0.75,
  sun: '#fff4e0', sunI: 2.6,
  env: 0.55, exposure: 1.0,
  waterTop: '#6fb8ec', waterHorizon: '#e3f3ff', glint: '#fff4e0',
  cloud: '#ffffff',
  glow: 0.8, // lamp bulbs and windows
};
const NIGHT = {
  skyTop: '#060a24', skyMid: '#18215a', skyLow: '#3a3f7a',
  fog: '#1a2250',
  hemiSky: '#7f90e8', hemiGround: '#1c2540', hemi: 0.4,
  sun: '#a9bcff', sunI: 0.55, // the "sun" becomes moonlight: same direction, so shadows stay
  env: 0.14, exposure: 1.0,
  waterTop: '#0b1440', waterHorizon: '#2b3270', glint: '#c9d6ff',
  cloud: '#4c5688',
  glow: 3.2,
};
const FADE_SECONDS = 2.5;

// Colours are mixed in linear space (what the renderer works in), then stored.
const col = (hex) => new THREE.Color(hex);
const mix = (a, b, t, out) => out.copy(col(a)).lerp(col(b), t);

export function createDayNight({ scene, world, gl }) {
  const night = { t: useSettings.getState().night ? 1 : 0 };
  let painted = -1; // the t the sky was last painted for

  // --- the sky: a small gradient canvas, repainted only while t changes ---
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;
  const paintSky = (t) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    // Eased, so there is no visible band where one colour hands over to the next.
    // getRGB gives sRGB (0..1) like the old hex strings did.
    const key = (at, a, b) => [at, mix(a, b, t, new THREE.Color()).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)];
    addEasedStops(g, [key(0, DAY.skyTop, NIGHT.skyTop), key(0.6, DAY.skyMid, NIGHT.skyMid), key(1, DAY.skyLow, NIGHT.skyLow)]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2, 256);
    skyTex.needsUpdate = true;
  };

  // --- things in the sky, kept centred on the camera so they look infinitely far ---
  const sky = new THREE.Group();
  scene.add(sky);

  // Stars: random points on the upper half of a big sphere, twinkling a little.
  const STARS = 700;
  const starPos = new Float32Array(STARS * 3);
  const starSize = new Float32Array(STARS);
  for (let i = 0; i < STARS; i++) {
    const y = 0.08 + Math.random() * 0.92; // above the horizon only
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    starPos.set([Math.cos(a) * r * 160, y * 160, Math.sin(a) * r * 160], i * 3);
    starSize[i] = 0.6 + Math.random() * Math.random() * 2.2;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('size', new THREE.BufferAttribute(starSize, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float size;
      uniform float uTime;
      uniform float uPixel;
      varying float vTwinkle;
      void main() {
        vTwinkle = 0.65 + 0.35 * sin(uTime * (1.0 + fract(position.x) * 3.0) + position.z);
        gl_PointSize = size * uPixel * 2.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * uFade * vTwinkle;
        gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), a);
      }`,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  sky.add(stars);

  // The moon: a pale disc with a soft halo, low over the sea in front of the usual
  // camera view (the shadow light stays where the sun was: nobody can tell).
  const moonDir = new THREE.Vector3(-0.3, 0.085, -0.95).normalize();
  const moonMat = new THREE.MeshBasicMaterial({ color: '#f4f1ff', transparent: true, fog: false, depthWrite: false });
  const moon = new THREE.Mesh(new THREE.CircleGeometry(6.5, 32), moonMat);
  const haloMat = new THREE.MeshBasicMaterial({
    map: radialTexture('rgba(190,205,255,0.55)', 'rgba(190,205,255,0)'),
    transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), haloMat);
  moon.position.copy(moonDir).multiplyScalar(150);
  halo.position.copy(moonDir).multiplyScalar(151);
  sky.add(halo, moon);

  // --- warm light pools on the ground under every lamp (cheap fake lights) ---
  const poolTex = radialTexture('rgba(255,196,110,0.55)', 'rgba(255,170,80,0)');
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const poolGeo = new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2);
  for (const { group } of world.island.lamps) {
    const m = new THREE.Mesh(poolGeo, poolMat);
    m.position.set(0, 0, 0.5).applyQuaternion(group.quaternion).add(group.position).setY(0.04); // below the lantern
    m.renderOrder = 1;
    world.root.add(m);
  }

  // --- fireflies: little glowing dots drifting around the island at night ---
  const FLIES = 60;
  const flyBase = [];
  const flyPos = new Float32Array(FLIES * 3);
  for (let i = 0; i < FLIES; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 6 + Math.random() * 24;
    flyBase.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.6 + Math.random() * 1.8, s: Math.random() * 10 });
  }
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  const flyMat = new THREE.PointsMaterial({
    map: radialTexture('rgba(230,255,140,1)', 'rgba(200,255,90,0)'),
    size: 0.35, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
  });
  const flies = new THREE.Points(flyGeo, flyMat);
  flies.frustumCulled = false;
  world.root.add(flies);

  // --- the materials that change with the time of day ---
  const glowMat = M('#fff3b0', '#ffd76a'); // shared by every lamp bulb and ordinary window
  const labWindows = world.stations.analyst?.fx.windowMat; // the Lab's own (it turns red on errors)
  const hemi = world.root.children.find((o) => o.isHemisphereLight);
  const water = world.island.water.shared;
  const cloudMat = world.island.cloudMat;
  const tmp = new THREE.Color();

  function apply(t) {
    if (Math.abs(t - painted) > 0.002) {
      paintSky(t);
      painted = t;
    }
    scene.fog.color.copy(mix(DAY.fog, NIGHT.fog, t, tmp));
    hemi.color.copy(mix(DAY.hemiSky, NIGHT.hemiSky, t, tmp));
    hemi.groundColor.copy(mix(DAY.hemiGround, NIGHT.hemiGround, t, tmp));
    hemi.intensity = THREE.MathUtils.lerp(DAY.hemi, NIGHT.hemi, t);
    world.sun.color.copy(mix(DAY.sun, NIGHT.sun, t, tmp));
    world.sun.intensity = THREE.MathUtils.lerp(DAY.sunI, NIGHT.sunI, t);
    scene.environmentIntensity = THREE.MathUtils.lerp(DAY.env, NIGHT.env, t);
    gl.toneMappingExposure = THREE.MathUtils.lerp(DAY.exposure, NIGHT.exposure, t);
    water.uSkyTop.value.copy(mix(DAY.waterTop, NIGHT.waterTop, t, tmp));
    water.uSkyHorizon.value.copy(mix(DAY.waterHorizon, NIGHT.waterHorizon, t, tmp));
    water.uSunColor.value.copy(mix(DAY.glint, NIGHT.glint, t, tmp)).multiplyScalar(1 - 0.5 * t);
    if (cloudMat) cloudMat.color.copy(mix(DAY.cloud, NIGHT.cloud, t, tmp));
    const glow = THREE.MathUtils.lerp(DAY.glow, NIGHT.glow, t);
    glowMat.emissiveIntensity = glow;
    if (labWindows) labWindows.emissiveIntensity = glow;
    const show = THREE.MathUtils.smoothstep(t, 0.3, 1); // night-only things wait for real dusk
    starMat.uniforms.uFade.value = show;
    moonMat.opacity = show;
    haloMat.opacity = show;
    poolMat.opacity = show * 0.7;
    flyMat.opacity = show;
    sky.visible = stars.visible = show > 0.01;
    flies.visible = show > 0.01;
  }
  apply(night.t);

  return {
    night,
    /** Every frame: slide t toward the chosen time of day, keep the sky round the camera. */
    update(dt, time, camera) {
      const want = useSettings.getState().night ? 1 : 0;
      if (night.t !== want) {
        const step = dt / FADE_SECONDS;
        night.t = want > night.t ? Math.min(want, night.t + step) : Math.max(want, night.t - step);
        apply(night.t);
      }
      if (!sky.visible) return;
      sky.position.copy(camera.position);
      moon.lookAt(camera.position);
      halo.lookAt(camera.position);
      starMat.uniforms.uTime.value = time;
      starMat.uniforms.uPixel.value = gl.getPixelRatio();
      // fireflies wander in slow loops and blink
      for (let i = 0; i < FLIES; i++) {
        const f = flyBase[i];
        const s = time * 0.35 + f.s;
        flyPos[i * 3] = f.x + Math.sin(s * 1.3) * 1.4;
        flyPos[i * 3 + 1] = f.y + Math.sin(s * 2.1) * 0.35; // bob up and down
        flyPos[i * 3 + 2] = f.z + Math.cos(s) * 1.4;
      }
      flyGeo.attributes.position.needsUpdate = true;
      flyMat.size = 0.3 + 0.08 * Math.sin(time * 3); // all pulse together: a soft blink
    },
    dispose() {
      scene.remove(sky);
      skyTex.dispose();
    },
  };
}

/** A soft round dot (bright centre, fading edge) for glows, halos and light pools. */
function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
