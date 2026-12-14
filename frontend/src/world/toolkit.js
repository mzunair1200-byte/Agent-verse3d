// Small helpers every world builder uses: cartoon materials, outlined meshes,
// a seeded random (so the island looks the same every visit), canvas textures.
import * as THREE from 'three';

export const INK = '#2b2440'; // outline / UI ink colour

// 3-step light ramp: this is what makes MeshToonMaterial look "cel shaded".
export const gradient = (() => {
  const t = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

const cache = new Map();
// Shared cartoon material per colour (pass `unique` when you will animate it).
export function M(color, emissive, unique = false) {
  const make = () =>
    new THREE.MeshToonMaterial({
      color,
      gradientMap: gradient,
      emissive: emissive || '#000000',
      emissiveIntensity: emissive ? 0.6 : 0,
    });
  if (unique) return make();
  const key = color + (emissive || '');
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

export const OUTLINE = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/**
 * add(): make a mesh, place it, give it shadows and an optional cartoon outline.
 * The outline is the "inverted hull" trick: a slightly bigger copy that only
 * draws its back faces in dark ink, so it peeks out around the edges.
 */
export function add(parent, geo, color, o = {}) {
  const m = new THREE.Mesh(geo, o.mat || M(color, o.emissive));
  m.position.set(o.x || 0, o.y || 0, o.z || 0);
  m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  if (o.s) Array.isArray(o.s) ? m.scale.set(...o.s) : m.scale.setScalar(o.s);
  m.castShadow = o.cast !== false;
  m.receiveShadow = true;
  if (o.outline) {
    const hull = new THREE.Mesh(geo, OUTLINE);
    hull.scale.setScalar(1 + o.outline);
    m.add(hull);
  }
  parent.add(m);
  return m;
}

// Seeded random: same "random" trees and rocks on every load.
let seed = 7;
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const resetSeed = (s = 7) => (seed = s);

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const FONT = '"Nunito", "Fredoka", system-ui, sans-serif';

// Rotate a local (x, z) offset by a group's yaw and add its position → world point.
export function toWorld(group, lx, ly, lz) {
  return new THREE.Vector3(lx, ly, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y).add(group.position);
}
