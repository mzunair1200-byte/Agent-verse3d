"""
Build one AgentVerse model in Blender (and export it straight into the game).

How to use (Blender 4.2 or newer):
  1. Open this file in the Scripting tab (Text > Open > blender/make_model.py).
  2. Pick the model below, then press Run Script (Alt+P).
  3. The model appears in its own collection. Press Space to play its animation,
     and pick other animations in the Action Editor (Dope Sheet > Action Editor).
  4. With EXPORT = True the .glb is written into frontend/public/models/ and the
     game picks it up on the next reload (npm run dev).

Running it again rebuilds that model from scratch, so do your hand edits AFTER
your last run (or edit the model's script in blender/models/ and re-run).
"""

MODEL = "planner"  # planner | researcher | analyst | writer | player | buildings | nature | yards | plaza
EXPORT = True  # also write the .glb for the game
JOIN = True  # merge parts per bone + material (lighter in the game). False = every part stays separate.

import importlib
import os
import sys

import bpy


def _blender_dir():
    """Find the folder that holds avlib.py, however this script was started."""
    places = []
    try:
        places.append(os.path.dirname(os.path.abspath(__file__)))
    except NameError:
        pass
    space = getattr(bpy.context, "space_data", None)
    text = getattr(space, "text", None)
    if text is not None and text.filepath:
        places.append(os.path.dirname(bpy.path.abspath(text.filepath)))
    places += [os.path.dirname(bpy.path.abspath(t.filepath)) for t in bpy.data.texts if t.filepath]
    if bpy.data.filepath:
        places.append(os.path.dirname(bpy.data.filepath))
    for place in places:
        for sub in ("", "blender", os.pardir):
            d = os.path.normpath(os.path.join(place, sub))
            if os.path.isfile(os.path.join(d, "avlib.py")):
                return d
    raise RuntimeError("Can't find avlib.py: open make_model.py from the Agent-verse3d/blender folder.")


def run(model, export=True, join=True):
    here = _blender_dir()
    for path in (here, os.path.join(here, "models")):
        if path not in sys.path:
            sys.path.insert(0, path)
    import avlib

    importlib.reload(avlib)  # pick up your edits without restarting Blender
    mod = importlib.reload(importlib.import_module(model))
    mod.build(join=join)
    if export:
        for name, rel in mod.EXPORTS:
            if getattr(mod, "AO_DISTANCE", 0.35):
                avlib.bake_ao(name, distance=getattr(mod, "AO_DISTANCE", 0.35))
            if join:
                avlib.flatten(name, characters=getattr(mod, "ANIMATED", True), lift=getattr(mod, "AO_LIFT", avlib.AO_LIFT))
            avlib.export_glb(name, rel, animations=getattr(mod, "ANIMATED", True))


if __name__ == "__main__":
    run(MODEL, EXPORT, JOIN)
