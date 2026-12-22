"""
Rebuild and export EVERY model in one go, from the command line (no clicking):

    blender -b -P blender/build_all.py                 # all models
    blender -b -P blender/build_all.py -- planner      # just some of them
    blender -b -P blender/build_all.py -- --save       # also save blender/blend/<model>.blend

On Windows, use the full path to blender.exe, e.g.
    "C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe" -b -P blender\\build_all.py

Each model is built in a fresh empty file, so they never mix.
"""

import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "models")]
import make_model  # noqa: E402

ALL = ["planner", "researcher", "analyst", "writer", "player", "buildings", "nature", "yards", "plaza"]

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
save = "--save" in args
chosen = [a for a in args if not a.startswith("--")] or ALL
for name in chosen:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_model.run(name, export=True, join=True)
    if save:
        os.makedirs(os.path.join(HERE, "blend"), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "blend", f"{name}.blend"))
print("[build_all] done:", ", ".join(chosen))
