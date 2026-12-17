// Blender models the game uses instead of the built-in (code-made) robots.
//
// How to add one:
//   1. In Blender, export the robot to frontend/public/models/robots/<agent id>.glb
//      (blender/03_export_glb.py does it with the right settings).
//   2. Add a line here: <agent id>: 'models/robots/<agent id>.glb'
// An agent without a line here (or whose file fails to load) keeps its code-made robot.
// Rules the .glb must follow: blender/README.md
export const ROBOT_MODELS = {
  analyst: 'models/robots/analyst.glb',
};
