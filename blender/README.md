# Blender → AgentVerse 3D

Models made here replace the code-made robots in the game. The pipeline is: **model + animate in Blender →
export a `.glb` → the game loads it and plays your animation for each agent status**.

The Analyst already goes through it: `02_analyst_robot.py` builds a starter Analyst (low-poly parts, a rig and
6 animations), and its export is in `frontend/public/models/robots/analyst.glb`. Use it as your template, then
make it yours.

Needs **Blender 4.2 or newer**.

## Files

| File | What it does |
|---|---|
| `01_setup_scene.py` | Run once in a new file: metric units, 24 fps, the game's colour palette as materials, and reference guides (2.2 m height, facing arrow, yard size) |
| `02_analyst_robot.py` | Builds the Analyst: 32 parts, a 7-bone rig, 6 animations. Running it again **rebuilds it from scratch**, so only rerun it to start over |
| `03_export_glb.py` | Exports a robot collection to `frontend/public/models/robots/<name>.glb` with the right settings, then checks the file |

## First time: get the Analyst into Blender (about 5 minutes)

1. Get the latest code. In `E:\web semester project\Agent-verse3d`, run `git pull`.
2. Open Blender and choose **File → New → General**. Then **File → Save As** and save it as
   `E:\web semester project\Agent-verse3d\blender\analyst.blend`.
   It must be saved in this folder, because that's how the export script finds the game.
3. Go to the **Scripting** tab (top of the window). In the text editor, click **Open**, pick `01_setup_scene.py`,
   and click **▶ Run Script**.
4. Do the same with `02_analyst_robot.py`. The Analyst appears.
5. Go back to the **Layout** tab and press **Numpad 1** (Front view). You're looking at the robot's face. Press **Space** to play the Idle animation.
6. To see the other animations:
   1. Click the armature (`Analyst_Rig`).
   2. Open the **Animation** tab.
   3. In the Dope Sheet, switch to **Action Editor**.
   4. Pick `Analyst_Thinking`, `Analyst_Error` and so on from the action list.

## Make it yours

- **Shapes:** select a part and press **Tab** to edit it.
  - Every part is a separate object, so you can delete, replace or add parts freely.
  - Boxes have a **Bevel** modifier (Modifier panel). Raise its width for rounder edges.
  - Keep each robot under about **3,000 triangles**. Turn on Overlays → Statistics to see the count.
- **New parts must follow a bone.**
  1. Select the part.
  2. Shift-select the armature.
  3. Switch to Pose Mode and click the bone (Head, Arm_L…).
  4. Press **Ctrl+P → Bone**.
  The robot is rigid like real metal, so it needs no weight painting.
- **Colours:** use the palette materials from `01_setup_scene.py`, so the robot matches the game.
- **Animations:** select the rig, pick an action in the Action Editor, go to Pose Mode, move bones, and press **I** to insert keyframes.
  - Keep frame 1 and frame 49 identical so the loop is seamless.
  - The game crossfades between animations, so poses can be different without popping.

## Export to the game

1. Save the `.blend`.
2. Open `03_export_glb.py` in the Scripting tab. Check `ROBOT = "Analyst"` at the top (the collection name).
3. Click **Run Script**. It writes `frontend/public/models/robots/analyst.glb` and prints the triangle count and animations. On Windows, open Window → Toggle System Console to see the printout.
4. Run the game: `cd frontend`, then `npm run dev`. Walk to the Lab; your robot is there.
5. Commit the `.blend` and the `.glb`, then push.

## The rules (the game relies on these)

| Rule | Why |
|---|---|
| 1 unit = 1 metre, robot about 2–2.5 m tall, **feet at the origin** | It stands on the ground at the right size |
| **Faces -Y**: you see its face in Front view (Numpad 1) | It faces the player and the plaza |
| One collection per robot (`Analyst`), holding its parts + one armature | The export takes exactly that collection |
| Material named **`Eyes`** | Turns red on errors and blinks |
| Material named **`Light`** | Glows while the agent works |
| Actions named **`<Robot>_<Status>`**: `_Idle`, `_Waiting`, `_Thinking`, `_Tool`, `_Done`, `_Error` | The game plays the one matching the agent's status. Missing ones fall back to Thinking/Idle |
| Every action has the **shield (Fake User)** on | Otherwise Blender may drop unused actions on save |
| A part never has the **same name as a bone** | The game moves bones by name; the export script checks this |
| Flat colours only (no image textures needed) | The game turns every material into its cartoon toon shader and adds the outlines itself |

## Next robots (Planner, Researcher, Writer)

1. Start a new `.blend` in this folder (e.g. `planner.blend`) and run `01_setup_scene.py`.
2. Model the robot in a collection named `Planner`, with an armature and actions `Planner_Idle`, `Planner_Thinking`
   and so on. Use the Analyst file as a reference for the setup.
   - Personalities to aim for are described at the top of `frontend/src/world/robots.js`.
3. Set `ROBOT = "Planner"` in `03_export_glb.py` and run it.
4. Add one line to `frontend/src/data/models.js`:
   ```js
   planner: 'models/robots/planner.glb',
   ```

## Without the Blender window (optional)

```bash
blender --background --python blender/02_analyst_robot.py -- --export frontend/public/models/robots/analyst.glb
```
