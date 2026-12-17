// The sky environment map: what glossy surfaces reflect, and the soft "light from
// everywhere" that makes rounded shapes look smooth instead of flat.
//
// Simple version: we build a tiny invisible world (a big ball painted blue on top,
// pale at the horizon, green below, plus a bright sun) and let three.js turn it into
// a blurred lighting map. Every material then gets a little light from the sky above,
// a little green bounce from the grass below, and a soft sun highlight.
import * as THREE from 'three';

const SKY_TOP = '#6fb8ec';
const HORIZON = '#f2f8ff';
const GROUND = '#86b56a';
const SUN_DIR = new THREE.Vector3(-8, 30, 20).normalize(); // same as the sun in buildWorld.js

export function skyEnvironment(renderer) {
  const scene = new THREE.Scene();

  // Big ball with a colour per vertex: sky above, horizon in the middle, grass below.
  const geo = new THREE.SphereGeometry(50, 48, 24);
  const top = new THREE.Color(SKY_TOP);
  const mid = new THREE.Color(HORIZON);
  const low = new THREE.Color(GROUND);
  const colors = [];
  const c = new THREE.Color();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50; // -1 (straight down) .. 1 (straight up)
    if (y >= 0) c.copy(mid).lerp(top, Math.pow(y, 0.6));
    else c.copy(mid).lerp(low, Math.min(1, -y * 4));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

  // The sun: small and very bright, so glossy things get a soft highlight.
  const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4e0').multiplyScalar(12) });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8), sunMat);
  sun.position.copy(SUN_DIR).multiplyScalar(40);
  scene.add(sun);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  geo.dispose();
  return map;
}
