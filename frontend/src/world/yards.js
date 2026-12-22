// Puts the Blender yard props (yards.glb) in place of the code-made ones.
//
// Simple version: each station has a group of simple stand-ins (station.yardProps).
// When the Blender file arrives we hide that group and add the station's node instead.
// systems.js moves some props every frame through station.fx (the telescope turns, the
// pencil scribbles...), so here we point those names at the Blender parts.
import * as THREE from 'three';
import { AGENT_IDS } from '../data/agents.js';
import { YARDS_MODEL } from '../data/models.js';
import { load, dress } from './models.js';

const SCREEN = { w: 2.02, h: 1.18, turn: THREE.MathUtils.degToRad(30) }; // the Lab computer (blender/models/yards.py)

const cap = (id) => id[0].toUpperCase() + id.slice(1);
const PAPERS = [0, 1, 2, 3, 4, 5].map((i) => `Paper_${i}`);
const NEEDED = [...AGENT_IDS.map((id) => `Yard_${cap(id)}`), 'Scope', 'Globe', 'Orbit', 'Magnifier', 'Chart_Screen', 'Pencil', 'MailFlag', ...PAPERS];

export function loadYards(stations) {
  load(YARDS_MODEL, 'yard props', (gltf) => {
    dress(gltf.scene, 'building');
    // Find every part first: below they move out of the file's scene into the stations.
    const parts = {};
    gltf.scene.traverse((o) => { parts[o.name] = o; });
    const part = (name) => {
      if (!parts[name]) throw new Error(`"${name}" is missing in ${YARDS_MODEL}`);
      return parts[name];
    };
    // Check them all up front, so a wrong file leaves the stand-ins untouched.
    NEEDED.forEach(part);

    for (const id of AGENT_IDS) {
      const st = stations[id];
      st.yardProps.visible = false;
      st.group.add(part(`Yard_${cap(id)}`));
    }

    const r = stations.researcher.fx;
    r.scope = part('Scope');
    r.globe = part('Globe');
    // These two fly around the robot: keep the game's group, change what is in it.
    for (const [group, name] of [[r.orbit, 'Orbit'], [r.magnifier, 'Magnifier']]) {
      group.clear();
      group.add(part(name));
    }

    // The live chart goes on the computer's screen.
    const a = stations.analyst;
    const spot = part('Chart_Screen');
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: a.fx.chartMap }));
    screen.rotation.y = SCREEN.turn;
    spot.add(screen);

    const w = stations.writer.fx;
    w.pencil = part('Pencil');
    w.mailFlag = part('MailFlag');
    w.papers = PAPERS.map(part);
  });
}
