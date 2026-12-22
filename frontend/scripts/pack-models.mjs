// Shrinks the Blender models before they go online:  npm run pack-models
//
// Simple version: Blender writes every corner of a model with far more digits than
// anyone can see. This rounds them to a fraction of a millimetre and compresses the
// result (meshopt). The browser unpacks it again in a few milliseconds.
//
// The game also loads unpacked files, so while you are still trying things out in
// Blender you can skip this. Run it once before you commit. Files that are already
// packed are left alone, so running it twice is safe.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, meshopt, resample, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const files = (await readdir(DIR, { recursive: true })).filter((f) => f.endsWith('.glb')).sort();
const kb = async (f) => Math.round((await stat(f)).size / 1024);
let before = 0;
let after = 0;
for (const name of files) {
  const file = path.join(DIR, name);
  const doc = await io.read(file);
  const old = await kb(file);
  const packed = doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === EXTMeshoptCompression.EXTENSION_NAME);
  if (!packed) {
    await doc.transform(
      dedup(),
      weld(), // corners that are exactly the same become one
      resample(), // animation keys that a straight line already covers are dropped
      // colours get 12 bits: with 8, dark inks turn blotchy (glTF colours are linear)
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeColor: 12 }),
    );
    await io.write(file, doc);
  }
  const now = await kb(file);
  before += old;
  after += now;
  console.log(`${name.padEnd(28)} ${packed ? `${now} KB (already packed)` : `${old} KB -> ${now} KB`}`);
}
console.log(`${'total'.padEnd(28)} ${before} KB -> ${after} KB`);
