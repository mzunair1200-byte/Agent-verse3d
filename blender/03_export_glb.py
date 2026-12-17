# =============================================================================
# AgentVerse 3D - export a robot to the game (.glb)
#
# HOW TO USE:
#   1. Save your .blend file inside the repo's blender/ folder first.
#   2. Change ROBOT below if needed: the name of the collection that holds the
#      robot (its parts + its armature). "Analyst" for the Analyst.
#   3. Scripting tab > Open this file > Run Script.
#   4. It writes frontend/public/models/robots/<robot>.glb, checks the file and
#      prints what it found (parts, bones, animations) in the system console
#      (Window > Toggle System Console on Windows).
#   5. New robot? Add one line to frontend/src/data/models.js, e.g.
#        planner: 'models/robots/planner.glb',
#
# Same export settings by hand: File > Export > glTF 2.0, Format "glTF Binary
# (.glb)", Include > Limit to "Active Collection", Transform "+Y Up",
# Mesh "Apply Modifiers", Animation on, Mode "Actions".
# =============================================================================
import json
import os
import struct

import bpy

ROBOT = "Analyst"  # collection name; the file becomes analyst.glb
STATUSES = ["Idle", "Waiting", "Thinking", "Tool", "Done", "Error"]


def output_path():
    if not bpy.data.filepath:
        raise SystemExit("Save the .blend file inside the repo's blender/ folder first, then run this again.")
    folder = bpy.path.abspath("//../frontend/public/models/robots")
    if not os.path.isdir(os.path.dirname(os.path.dirname(folder))):
        # The .blend is not in the repo's blender/ folder: export next to it instead.
        folder = bpy.path.abspath("//")
        print("Note: could not find frontend/public next to this file; exporting next to the .blend instead.")
    os.makedirs(folder, exist_ok=True)
    return os.path.join(folder, f"{ROBOT.lower()}.glb")


def check_before_export():
    col = bpy.data.collections.get(ROBOT)
    if col is None:
        raise SystemExit(f'No collection called "{ROBOT}". Change ROBOT at the top of this script.')
    rigs = [o for o in col.all_objects if o.type == "ARMATURE"]
    names = {o.name for o in col.all_objects if o.type == "MESH"}
    bones = {b.name for r in rigs for b in r.data.bones}
    clash = names & bones
    if clash:
        raise SystemExit(f"Rename these parts, they have the same name as a bone: {', '.join(sorted(clash))}")
    mats = {s.material.name for o in col.all_objects if o.type == "MESH" for s in o.material_slots if s.material}
    for special in ("Eyes", "Light"):
        if special not in mats:
            print(f'Warning: no material named "{special}". The game uses it for the '
                  f'{"eyes (red on error, blinking)" if special == "Eyes" else "glowing light"}.')
    return col


def export(path):
    layer = bpy.context.view_layer.layer_collection
    stack = [layer]
    while stack:  # find this collection in the outliner tree (it may be nested)
        lc = stack.pop()
        if lc.collection.name == ROBOT:
            bpy.context.view_layer.active_layer_collection = lc
            break
        stack.extend(lc.children)
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    wanted = dict(
        filepath=path, export_format="GLB", use_active_collection=True, use_active_collection_with_nested=True,
        export_yup=True, export_apply=True, export_animations=True, export_animation_mode="ACTIONS",
        export_force_sampling=True, export_frame_range=False, export_anim_single_armature=True,
        export_def_bones=False, export_cameras=False, export_lights=False, export_extras=False,
        export_materials="EXPORT", export_texcoords=True, export_normals=True,
    )
    # Only pass the options this Blender version knows (they change between versions).
    known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in wanted.items() if k in known})


def report(path):
    """Read the exported file back and print what the game will get."""
    with open(path, "rb") as f:
        data = f.read()
    size = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + size])
    tris = sum(gltf["accessors"][p["indices"]]["count"] // 3 for m in gltf["meshes"] for p in m["primitives"] if "indices" in p)
    clips = [a["name"] for a in gltf.get("animations", [])]
    print(f"\nExported {path}")
    print(f"  {len(data) / 1024:.0f} KB, {tris} triangles, {len(gltf['nodes'])} nodes")
    print(f"  animations: {', '.join(clips) or 'none'}")
    missing = [s for s in STATUSES if not any(c.endswith('_' + s) for c in clips)]
    if missing:
        print(f"  missing animations (the game falls back to Idle/Thinking): {', '.join(missing)}")
    if tris > 4000:
        print("  note: over 4000 triangles; phones prefer fewer (aim for 1500-3000 per robot)")


check_before_export()
out = output_path()
export(out)
report(out)
