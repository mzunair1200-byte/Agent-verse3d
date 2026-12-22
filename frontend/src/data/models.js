// Blender models the game uses instead of the built-in (code-made) shapes.
// They are made by the scripts in blender/ (see blender/README.md) and exported
// into frontend/public/models/.
//
// To add or swap one: export the .glb, then point the right line here at it.
// Anything without a line here (or whose file fails to load) keeps its code-made
// version, so the game never breaks because of a missing model.

/** The four agents: rigged robots with one animation per status. */
export const ROBOT_MODELS = {
  planner: 'models/robots/planner.glb',
  researcher: 'models/robots/researcher.glb',
  analyst: 'models/robots/analyst.glb',
  writer: 'models/robots/writer.glb',
};

/** The explorer you control. Its parts hang on empties named like the code's
 *  pivot groups (Body, Head, Arm_L/R, Leg_L/R), so the walk cycle keeps working. */
export const PLAYER_MODEL = 'models/player.glb';

/** The station buildings (just the house). */
export const BUILDING_MODELS = {
  planner: 'models/buildings/planner.glb',
  researcher: 'models/buildings/researcher.glb',
  analyst: 'models/buildings/analyst.glb',
  writer: 'models/buildings/writer.glb',
};

/** Trees, bushes, rocks...: one node per plant (blender/models/nature.py). world/forest.js
 *  picks a random variant for each spot on the island. */
export const NATURE_MODEL = 'models/nature.glb';

/** Lamps and the signpost (blender/models/plaza.py), see world/forest.js. */
export const PLAZA_MODEL = 'models/plaza.glb';

/** What stands in the four yards: one node per station (blender/models/yards.py), see world/yards.js. */
export const YARDS_MODEL = 'models/yards.glb';
