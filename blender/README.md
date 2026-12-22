# Blender → AgentVerse 3D

Almost every 3D model in the game comes from here (benches, crates, balls and grass are still made in code):

| Model | Script | Exported to (`frontend/public/models/`) | In the game |
|---|---|---|---|
| Planner robot | `models/planner.py` | `robots/planner.glb` | 8 bones, 7 animations (6 statuses + a one-shot Wave) |
| Researcher robot | `models/researcher.py` | `robots/researcher.glb` | 10 bones (hover jet, dish, page flip), 7 animations (6 statuses + a one-shot Wave) |
| Analyst robot | `models/analyst.py` | `robots/analyst.glb` | tank treads, chest gauge needle, 7 animations (6 statuses + a one-shot Wave) |
| Writer robot | `models/writer.py` | `robots/writer.glb` | unicycle wheel, scarf, quill, 7 animations (6 statuses + a one-shot Wave) |
| Player (explorer kid) | `models/player.py` | `player.glb` | Rigged, 5 animations: Idle, Walk, Run, Jump (the game blends them from your speed) and Stretch (now and then while standing still) |
| 4 station buildings | `models/buildings.py` | `buildings/<agent>.glb` | tower, library, lab, cottage |
| Trees, bushes, rocks, stump, mushrooms | `models/nature.py` | `nature.glb` | 16 plants, one node each. Trees and bushes also have a light `<name>_Far` twin for far away and for shadows |
| Lamps and signpost | `models/plaza.py` | `plaza.glb` | A lamp per agent (its flag shows whose path you are on) and the signpost by the fountain |
| The four yards | `models/yards.py` | `yards.glb` | task board, war table, books, telescope, globe, computer, lab bench, pencil, ink bottle, letterbox... Moving parts are their own nodes |

The models are **written as Python** (Blender's `bpy`), not clicked together. That means:
- they can be rebuilt any time, exactly the same, in a few seconds;
- a change ("make the Planner's cap taller") is a one-line edit and a re-run;
- the `.glb` files in the repo always match the scripts.

You can still sculpt and tweak by hand in Blender afterwards (see "Hand edits" below).

Needs **Blender 4.2 or newer** (tested with 5.3).

## Files

| File | What it does |
|---|---|
| `avlib.py` | The shared toolkit: smooth shape makers (`blob`, `lathe`, `tube`, `torus`, `slab`, `rbox`), the colour palette, rigging, animation baking and the `.glb` export with the game's settings. Read its top comment first |
| `make_model.py` | Build **one** model inside the Blender window (and export it) |
| `build_all.py` | Build and export **every** model from the command line, no clicking |
| `models/*.py` | One script per model: its parts, bones and one pose function per animation |

## Build a model in the Blender window

1. `git pull` in `E:\web semester project\Agent-verse3d`.
2. Open Blender → **File → New → General**. Delete the default cube, camera and light (A, then X) if you like; the script ignores them.
3. **Scripting** tab → **Text → Open** → pick `blender\make_model.py`.
4. At the top, set `MODEL = "planner"` (or `researcher`, `analyst`, `writer`, `player`, `buildings`, `nature`, `yards`, `plaza`).
5. Press **▶ Run Script** (Alt+P). The model appears in its own collection and its `.glb` is written into the game.
6. Back in **Layout**: **Numpad 1** = front view (its face), **Space** = play.
   To see the other animations: select the rig → **Dope Sheet → Action Editor** → pick `Planner_Thinking`, `Planner_Error`...
7. Shrink the file: `cd frontend`, then `npm run pack-models` (about a third of the size, looks the same). The game also runs without this step.
8. Run the game (`cd frontend`, `npm run dev`) and walk to the station.

Running the script again rebuilds the model **from scratch** (the collection is wiped first).

## Build everything at once (command line)

```bat
"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" -b -P blender\build_all.py
"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" -b -P blender\build_all.py -- planner writer
"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" -b -P blender\build_all.py -- --save
```
`--save` also writes `blender/blend/<model>.blend` so you can open each model as a normal Blender file.
That folder is not committed (the scripts are the source of truth).

## Changing a model

**Best way: edit its script.** Each part is one line, for example in `models/planner.py`:
```python
L.blob("CapCrown", (0.36, 0.33, 0.085), m["body"], loc=(0, 0.02, 2.34), rot=(-7, 0, 0), e=(0.5, 0.75))
```
`size` is the full width/depth/height in metres, `loc` is where its centre goes, `e` how boxy or round it is. Change, re-run, done.

**Animations** are small functions. `t` runs from 0 to 1 over the loop and the function returns how each bone is posed:
```python
def thinking(t):
    step = wave(t, 4)                                        # 4 steps per loop
    return {
        "Root": {"rot": (0, 0, 22 * wave(t, 1))},            # turn side to side, once per loop
        "Leg_L": {"rot": (-22 * step, 0, 0)},                # legs swing against each other
        "Leg_R": {"rot": (22 * step, 0, 0)},
        "Head": {"rot": (12, 10, -6)},                       # head down, tilted: pondering
    }
```
- `loc` metres, `rot` degrees (around the armature's axes at the bone's start), `s` scale.
- `aim` = the direction the bone should point (easier than angles for arms). `roll` turns it around itself.
- `L.wave(t, cycles)` is a smooth back-and-forth that loops perfectly; `L.pulse(t, at)` is a quick bump.

**Hand edits in Blender** work too (sculpting, moving parts, re-timing keys). Two rules: don't re-run the script
afterwards (it rebuilds from scratch), and export with `L.export_glb(...)` or the glTF exporter using the
settings in `avlib.export_glb` (glTF Binary, +Y up, animation mode "Actions").

## The rules the game relies on

| Rule | Why |
|---|---|
| 1 unit = 1 metre, standing on z = 0 | Right size, feet on the ground |
| Faces **-Y** (you see the face in Front view, Numpad 1) | It faces the player and the plaza |
| Robots: one action per status, named `<Model>_<Status>`: `Idle`, `Waiting`, `Thinking`, `Tool`, `Done`, `Error` | The game plays the one matching the agent's status (missing ones fall back to Thinking/Idle) |
| Materials ending in **`_Eyes`** | Blink and turn red on errors |
| Materials ending in **`_Light`** | Glow and pulse while the agent works |
| Materials ending in **`_Window`** (buildings) | Glow warm; the Lab's turn red on errors |
| Player: actions named `Player_Idle`, `Player_Walk`, `Player_Run`, `Player_Jump`. Walk and Run are one full cycle (two steps) that loops cleanly and starts with the left foot planted | The game plays Walk/Run at the speed you move and blends between them, so both must start on the same foot |
| Flat colours, no image textures. Set roughness/metalness in `L.mat` | The game turns characters' materials into glossy clear-coated plastic and buildings' into satin, keeping your colour, roughness and metalness |
| Soft shading is baked: `avlib.bake_ao` (Cycles, a few seconds) stores ambient occlusion in a colour attribute `AO` before export. A model script can set `AO_DISTANCE` (metres, `0` = off; buildings use 0) | The game multiplies it in, so creases and contact spots get soft shadows |
| Before export, `avlib.flatten` paints each part's colour onto its corners and glues the parts together (materials `AV_PaintGloss`, `AV_PaintMatte`, `AV_PaintMetal`). In the Blender window you therefore see few meshes; the script still has every part | A robot is 6-9 draws instead of ~37, which is what phones care about |
| Different colours inside one part: `L.tint(ob, fn)`, where `fn(position, normal)` returns a colour | Used for leaves, bark and moss |
| Keep a robot under ~25k triangles and ~600 KB | Phones load the whole island |

## Adding a new model

1. Copy the closest script in `models/` (e.g. `writer.py`) to `models/<name>.py`; rename the parts, keep `NAME`, `EXPORTS` and `build(join)`.
2. Build it with `MODEL = "<name>"` in `make_model.py`, and add it to the `ALL` list in `build_all.py`.
3. Point the game at the `.glb` in `frontend/src/data/models.js`.
