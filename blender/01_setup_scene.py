# =============================================================================
# AgentVerse 3D - scene setup (run once in a new .blend file)
#
# HOW TO USE (Blender 4.2 or newer):
#   1. File > New > General, then save it inside this blender/ folder,
#      e.g. blender/analyst.blend (the export script finds the game from there).
#   2. Scripting tab > Open this file > Run Script.
#
# What it does:
#   - Metric units (1 unit = 1 metre), 24 fps.
#   - Removes the default cube, camera and light (the game has its own).
#   - Creates the project colour palette as ready materials (AV_* and one per agent),
#     so every model uses exactly the game's colours.
#   - Adds an "AV_Reference" collection (never exported) with:
#       * a 2.2 m tall see-through figure: how tall robots and the player should be
#       * an arrow on the floor pointing to -Y: the way every model must FACE
#         (you see the model's face in Front view, Numpad 1)
#       * a 4.6 m circle: the size of an agent's yard in the game
# Running it again is safe: it only adds what is missing.
# =============================================================================
import bpy  # first: when Blender runs as a Python module, this makes bmesh/mathutils importable
import bmesh
from mathutils import Vector

PALETTE = {
    # shared colours (same hex values as the game code)
    "AV_Ink": "#2b2440",       # outlines, treads, dark details
    "AV_Dark": "#3f3a52",      # metal parts, bases
    "AV_Metal": "#9ca3af",     # wheels, light bulb base
    "AV_White": "#ffffff",     # heads, hands
    "AV_Red": "#ef4444",       # errors, alarm details
    "AV_Glass": "#7dd3fc",     # goggles, lenses
    "AV_Pocket": "#fde68a",    # paper, notes
    "AV_Gold": "#fbbf24",      # badges, buttons
    "Screen": "#1d1a2e",       # TV faces / visors
    # one per agent (frontend/src/data/agents.js)
    "Planner_Body": "#8b5cf6",
    "Researcher_Body": "#06b6d4",
    "Analyst_Body": "#f59e0b",
    "Writer_Body": "#3b82f6",
}
GLOWING = {
    # special names the game looks for: keep them exactly like this
    "Eyes": "#f59e0b",   # turns red on errors, blinks (set it to the agent's colour)
    "Light": "#fff3b0",  # the light/bulb that glows while the agent works
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_color(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def material(name, hex_value, emission=0.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat  # keep your own changes
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    col = hex_color(hex_value)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = 0.6
    if emission:
        bsdf.inputs["Emission Color"].default_value = col
        bsdf.inputs["Emission Strength"].default_value = emission
    mat.diffuse_color = col
    mat.use_fake_user = True  # stays in the file even while unused
    return mat


def mesh_object(name, bm, collection):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def reference_collection():
    col = bpy.data.collections.get("AV_Reference")
    if col is None:
        col = bpy.data.collections.new("AV_Reference")
        bpy.context.scene.collection.children.link(col)
    col.hide_render = True
    if "HeightRef_2.2m" not in col.objects:
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.4, radius2=0.4, depth=2.2)
        bmesh.ops.translate(bm, vec=Vector((0, 0, 1.1)), verts=bm.verts)
        ref = mesh_object("HeightRef_2.2m", bm, col)
        ref.display_type = "WIRE"
        ref.location.x = -1.5
        ref.hide_select = True
    if "FacesThisWay_-Y" not in col.objects:
        bm = bmesh.new()
        pts = [(-0.12, 0), (0.12, 0), (0.12, -0.6), (0.3, -0.6), (0, -1.0), (-0.3, -0.6), (-0.12, -0.6)]
        verts = [bm.verts.new((x, y, 0.005)) for x, y in pts]
        bm.faces.new(verts)
        arrow = mesh_object("FacesThisWay_-Y", bm, col)
        arrow.hide_select = True
    if "Yard_4.6m" not in col.objects:
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=False, segments=48, radius=4.6)
        yard = mesh_object("Yard_4.6m", bm, col)
        yard.hide_select = True
    return col


def main():
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.fps = 24
    for name in ("Cube", "Camera", "Light"):
        obj = bpy.data.objects.get(name)
        if obj is not None and obj.type in {"MESH", "CAMERA", "LIGHT"} and obj.users_collection:
            bpy.data.objects.remove(obj, do_unlink=True)
    for name, hex_value in PALETTE.items():
        material(name, hex_value)
    for name, hex_value in GLOWING.items():
        material(name, hex_value, emission=1.0)
    reference_collection()
    print(f"AgentVerse scene ready: {len(PALETTE) + len(GLOWING)} palette materials, AV_Reference collection.")


main()
