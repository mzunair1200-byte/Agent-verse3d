// Small helpers every world builder uses: materials, meshes, a seeded random
// (so the island looks the same every visit), canvas textures.
//
// The look is "soft toy": smooth light, slightly glossy surfaces, soft shadows,
// no ink outlines. Light comes from the sun, a sky/ground fill and a small sky
// environment map (Game.jsx), which is what gives the soft, rounded shading.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const INK = '#2b2440'; // outline / UI ink colour

// Ink outlines (the old cartoon look). Off in the soft-toy look; the code that
// draws them stays, so the old look is one switch away.
export const OUTLINES = false;

/** The standard surface: a soft, slightly satin material. Pass any three.js material options. */
export function surface(o = {}) {
  return new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, ...o });
}

// 3-step light ramp for MeshToonMaterial (only used if the cartoon look comes back).
export const gradient = (() => {
  const t = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

const cache = new Map();
// Shared material per colour (pass `unique` when you will animate it).
export function M(color, emissive, unique = false) {
  const make = () =>
    surface({
      color,
      emissive: emissive || '#000000',
      emissiveIntensity: emissive ? 0.8 : 0,
    });
  if (unique) return make();
  const key = color + (emissive || '');
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

export const OUTLINE = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/**
 * add(): make a mesh, place it, give it shadows and an optional cartoon outline
 * (outlines only draw when OUTLINES is on).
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
  if (o.outline && OUTLINES) {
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

// ---------------------------------------------------------------------------
// Organic shapes. Plain spheres/icosahedrons look like toys; these helpers make
// soft, slightly uneven blobs (tree canopies, bushes, rocks) that still read as
// cartoon because the toon material bands the light into 3 steps.
// ---------------------------------------------------------------------------

/**
 * lumpy(): a sphere pushed in and out by smooth waves, like a cloud or a bush.
 *   r       base radius
 *   amt     how lumpy (0 = perfect sphere, 0.3 = very bumpy)
 *   freq    how many bumps around it (higher = smaller bumps)
 *   squash  [sx, sy, sz] stretch after the bumps
 */
export function lumpy(r, { detail = 2, amt = 0.16, freq = 2.4, squash = null } = {}) {
  let g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g); // weld the seams so the bumps don't tear the surface
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const a = rnd() * 6.28;
  const b = rnd() * 6.28;
  const c = rnd() * 6.28;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).divideScalar(r); // unit direction
    const n =
      Math.sin(v.x * freq + a) * 0.5 +
      Math.sin(v.y * freq * 1.3 + b) * 0.35 +
      Math.sin(v.z * freq * 0.9 + c) * 0.5 +
      Math.sin((v.x + v.z) * freq * 2.1 + a + b) * 0.2; // a few small bumps on top
    v.multiplyScalar(r * (1 + amt * n));
    if (squash) v.set(v.x * squash[0], v.y * squash[1], v.z * squash[2]);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Merge several geometries (each already moved into place) into one mesh-ready geometry. */
export function merge(geos) {
  const clean = geos.map((g) => {
    let q = g.index ? g : mergeVertices(g);
    if (q.attributes.uv) q.deleteAttribute('uv');
    if (!q.attributes.normal) q.computeVertexNormals();
    return q;
  });
  return mergeGeometries(clean);
}

/**
 * fuse(): glue a group's own meshes together, one mesh per material. A bench made of 9
 * boxes then costs 2 draw calls instead of 9. Only for things whose parts never move
 * on their own.
 */
export function fuse(group) {
  const byMat = new Map();
  for (const m of group.children) {
    if (!m.isMesh || Array.isArray(m.material) || m.children.length || m.material.map) continue;
    if (!byMat.has(m.material)) byMat.set(m.material, []);
    byMat.get(m.material).push(m);
  }
  for (const [mat, meshes] of byMat) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      m.updateMatrix();
      return m.geometry.clone().applyMatrix4(m.matrix);
    });
    const one = new THREE.Mesh(merge(geos), mat);
    one.castShadow = meshes.some((m) => m.castShadow);
    one.receiveShadow = true;
    group.remove(...meshes);
    for (const m of meshes) m.geometry.dispose();
    group.add(one);
  }
  return group;
}

/** Place a geometry: translate / rotate / scale it in its own space (chainable helper). */
export function placed(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s),
  );
  return geo.applyMatrix4(m);
}

/**
 * hull(): an outline that hugs the shape. Instead of scaling the whole mesh
 * (which pushes far-away parts too far), every vertex moves out along its
 * normal by `t` metres. Looks much better on lumpy or merged shapes.
 */
export function addHull(mesh, t = 0.05) {
  if (!OUTLINES) return null;
  const g = mesh.geometry.clone();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) + n.getX(i) * t, p.getY(i) + n.getY(i) * t, p.getZ(i) + n.getZ(i) * t);
  }
  const h = new THREE.Mesh(g, OUTLINE);
  mesh.add(h);
  return h;
}

/** A mesh from a ready geometry with a hugging outline (the usual way to add nature). */
export function addOrganic(parent, geo, color, o = {}) {
  const m = add(parent, geo, color, { ...o, outline: 0 });
  if (o.hull !== 0) addHull(m, o.hull ?? 0.05);
  return m;
}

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
