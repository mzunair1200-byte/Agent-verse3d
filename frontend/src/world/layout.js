// One place for the island's size, so the world, physics, minimap and
// tap-to-walk all agree. Agent building positions live in data/agents.js.
export const ISLAND = {
  grass: 34, // radius of the grass top (y = 0)
  sand: 37, // radius of the beach ring (a little lower, y = -0.4)
  walk: 32.8, // how far the player may walk from the centre
};
export const PLAZA_R = 5.4; // the paved circle around the fountain
export const AGENT_DIST = 20; // how far each building stands from the fountain

// The robots are the stars, so they are bigger than the player.
export const ROBOT = {
  scale: 1.3, // on top of the model's own size (~2.4 m)
  r: 0.72, // how wide it is to bump into
  chat: 2.8, // how far in front of it you stand to talk
  marker: 3.95, // height of the status bubble over its head
};
export const MAGNIFIER_Y = 4.7; // the Researcher's flying magnifying glass

// Named spots that scenery must keep clear (props.js puts things here).
// [x, z, radius]
export const SPOTS = {
  cratesSE: [10.5, 10.5, 3.2],
  cratesSW: [-10.5, 11, 2.8],
  cratesNE: [11.5, -10.5, 2.6],
  barrels: [25, -6.5, 2.8],
  logs: [-25.5, -8, 3.2],
  pond: [-12.5, -12.5, 4.2],
  dock: [24.5, 24.5, 4],
  picnic: [-11.5, 22.5, 3],
};

export const SIGN = [3.6, 3.0]; // the signpost by the fountain (blender/models/plaza.py aims its arrows from here)
export const LAMP_OUT = 2.1; // metres from the middle of a path to its lamps

// Where the player starts (and where "I'm stuck" sends them): the plaza, facing the camera.
export const SPAWN = { x: -3.5, z: 4.5, ry: 0.6 };
