# =============================================================================
# AgentVerse 3D - Analyst robot (blockout + rig + 6 status animations)
#
# HOW TO USE (in Blender 4.2 or newer):
#   1. Open the Scripting tab, click "Open" and pick this file (or paste it in).
#   2. Click "Run Script" (the play button).
#   3. You get: a low-poly Analyst robot in the "Analyst" collection, a simple
#      armature called "Analyst_Rig", and 6 actions: Analyst_Idle, _Waiting,
#      _Thinking, _Tool, _Done, _Error (one per agent status in the game).
#   4. Change anything you like (shapes, colours, keyframes), then export with
#      03_export_glb.py. Running this script again REBUILDS the robot, so only
#      run it again if you want to start over.
#
# Simple version of how it is built:
#   - Every part is a separate low-poly object (boxes with a Bevel modifier,
#     cylinders, spheres). No skin weights: each part is "bone parented", which
#     means it follows one bone rigidly, like a real robot's metal parts.
#   - The armature has 7 bones: Root, Body, Head, Arm_L, Arm_R, Beaker, Needle.
#   - Each animation is one Action that loops over 48 frames (2 seconds at 24 fps).
#
# Rules the game relies on (see blender/README.md):
#   - 1 unit = 1 metre, feet at the origin, the robot faces -Y (you see its face
#     in Front view, Numpad 1).
#   - Material names "Eyes" (turn red on error) and "Light" (the glowing bulb)
#     are found by name in the game. Keep those two names.
#   - Action names end with _Idle, _Waiting, _Thinking, _Tool, _Done, _Error.
#   - Never give a part the same name as a bone (the game finds bones by name).
#
# Run it without the Blender window (also exports the .glb):
#   blender --background --python 02_analyst_robot.py -- --export ../frontend/public/models/robots/analyst.glb
# =============================================================================
import math
import sys

import bpy  # first: when Blender runs as a Python module, this makes bmesh/mathutils importable
import bmesh
from mathutils import Matrix, Vector

ROBOT = "Analyst"
AGENT_COLOR = "#f59e0b"  # the Analyst's colour in the game (frontend/src/data/agents.js)
FPS = 24
LOOP = 48  # frames per animation loop (2 seconds)


# -----------------------------------------------------------------------------
# Colours and materials
# -----------------------------------------------------------------------------
def srgb_to_linear(c):
    """Blender colour fields are 'linear'. Hex colours from the web are sRGB, so convert."""
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_color(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def material(name, hex_value, emission=0.0, alpha=1.0):
    """One flat-colour material. The game turns every material into its cartoon (toon) shader."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    col = hex_color(hex_value)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = 0.6
    if emission:
        bsdf.inputs["Emission Color"].default_value = col
        bsdf.inputs["Emission Strength"].default_value = emission
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):  # Blender 4.2+
            mat.surface_render_method = "BLENDED"
    mat.diffuse_color = col  # colour in Solid view
    return mat


MATS = {}


def make_materials():
    MATS.update(
        body=material(f"{ROBOT}_Body", AGENT_COLOR),
        ink=material("AV_Ink", "#2b2440"),
        dark=material("AV_Dark", "#3f3a52"),
        metal=material("AV_Metal", "#9ca3af"),
        white=material("AV_White", "#ffffff"),
        screen=material("Screen", "#1d1a2e"),
        eyes=material("Eyes", AGENT_COLOR, emission=1.0),
        light=material("Light", "#fff3b0", emission=1.0),
        red=material("AV_Red", "#ef4444"),
        glass=material("AV_Glass", "#7dd3fc"),
        pocket=material("AV_Pocket", "#fde68a"),
        blue=material("AV_Blue", "#3b82f6"),
        green=material("AV_Green", "#22c55e"),
        liquid=material("AV_Liquid", "#4ade80", emission=0.6),
        beaker=material("AV_BeakerGlass", "#e0f2fe", alpha=0.45),
    )


# -----------------------------------------------------------------------------
# Building blocks. P() lets us write positions the way the game code does:
# P(x, up, front) -> Blender (x, -front, up), because Blender is Z-up and the
# robot faces -Y here.
# -----------------------------------------------------------------------------
def P(x, up, front=0.0):
    return Vector((x, -front, up))


COLLECTION = None


def _object(name, bm, mat, loc, smooth=False):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    COLLECTION.objects.link(obj)
    return obj


def rbox(name, size, loc, mat, bevel=0.12, segments=3):
    """A rounded box: a cube with a Bevel modifier (edit the modifier to make it rounder)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size  # (width, height, depth) like the game code
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    obj = _object(name, bm, mat, loc, smooth=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = min(bevel, min(size) * 0.49)
        mod.segments = segments
        mod.limit_method = "NONE"
        mod.harden_normals = True  # flat faces stay flat, only the edges are rounded
    return obj


def cylinder(name, radius, depth, loc, mat, axis="UP", verts=12, radius2=None):
    """A cylinder (or a cone if radius2 is different). axis: UP, FRONT or SIDE."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=radius, radius2=radius if radius2 is None else radius2, depth=depth)
    rot = {"UP": Matrix.Identity(3), "FRONT": Matrix.Rotation(math.pi / 2, 3, "X"),
           "SIDE": Matrix.Rotation(math.pi / 2, 3, "Y")}[axis]
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot)
    return _object(name, bm, mat, loc, smooth=verts > 8)


def sphere(name, radius, loc, mat, segs=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=max(6, segs * 2 // 3), radius=radius)
    return _object(name, bm, mat, loc, smooth=True)


# -----------------------------------------------------------------------------
# The robot's parts (numbers match frontend/src/world/robots.js, analyst)
# -----------------------------------------------------------------------------
def build_parts():
    m = MATS
    parts = {"Root": [], "Body": [], "Head": [], "Arm_L": [], "Arm_R": [], "Beaker": [], "Needle": []}

    # --- tank treads + base (follow Root) ---
    for side, sx in (("L", 1), ("R", -1)):
        parts["Root"].append(rbox(f"Tread_{side}", (0.28, 0.32, 0.95), P(sx * 0.38, 0.16), m["ink"], bevel=0.12))
        for i, z in enumerate((-0.3, 0.0, 0.3)):
            parts["Root"].append(cylinder(f"Wheel_{side}{i}", 0.1, 0.3, P(sx * 0.38, 0.16, z), m["metal"], axis="SIDE", verts=10))
    parts["Root"].append(rbox("Base", (0.5, 0.2, 0.6), P(0, 0.32), m["dark"], bevel=0.04))

    # --- body: chest box, gauge, pocket with pens ---
    B = parts["Body"]
    B.append(rbox("Chest", (1.1, 0.8, 0.75), P(0, 0.8), m["body"], bevel=0.16))
    B.append(cylinder("Gauge", 0.18, 0.04, P(0.18, 0.82, 0.38), m["white"], axis="FRONT", verts=20))
    B.append(rbox("GaugeRedZone", (0.12, 0.05, 0.02), P(0.25, 0.93, 0.405), m["red"], bevel=0))
    B.append(rbox("Pocket", (0.24, 0.2, 0.04), P(-0.26, 0.72, 0.38), m["pocket"], bevel=0))
    for i, mat in enumerate((m["red"], m["blue"], m["green"])):
        B.append(cylinder(f"Pen{i}", 0.02, 0.16, P(-0.33 + i * 0.07, 0.84, 0.37), mat, verts=5))
    parts["Needle"].append(rbox("NeedleHand", (0.025, 0.15, 0.02), P(0.18, 0.89, 0.41), m["ink"], bevel=0))

    # --- head: TV face, eyes, goggles, light bulb ---
    H = parts["Head"]
    H.append(rbox("HeadBox", (0.95, 0.68, 0.66), P(0, 1.55), m["white"], bevel=0.14))
    H.append(rbox("Screen", (0.75, 0.45, 0.08), P(0, 1.51, 0.32), m["screen"], bevel=0.06, segments=2))
    for side, sx in (("L", 0.17), ("R", -0.17)):
        H.append(rbox(f"Eye_{side}", (0.13, 0.13, 0.04), P(sx, 1.53, 0.37), m["eyes"], bevel=0))
        H.append(cylinder(f"Goggle_{side}", 0.12, 0.08, P(sx * 1.06, 1.81, 0.35), m["glass"], axis="FRONT", verts=16))
    H.append(rbox("GoggleStrap", (0.98, 0.08, 0.68), P(0, 1.79), m["ink"], bevel=0))
    H.append(cylinder("BulbBase", 0.07, 0.12, P(0, 1.95), m["metal"], verts=10, radius2=0.08))
    H.append(sphere("Bulb", 0.13, P(0, 2.10), m["light"]))

    # --- arms (pivot at the shoulder) with round hands ---
    for side, sx in (("L", 1), ("R", -1)):
        A = parts[f"Arm_{side}"]
        A.append(rbox(f"ArmMesh_{side}", (0.24, 0.58, 0.24), P(sx * 0.68, 0.73), m["body"], bevel=0.11, segments=4))
        A.append(sphere(f"Hand_{side}", 0.144, P(sx * 0.68, 0.45), m["white"]))

    # --- beaker in the right hand (its own bone, so the Tool animation can hide it) ---
    K = parts["Beaker"]
    K.append(cylinder("BeakerLiquid", 0.075, 0.12, P(-0.68, 0.37, 0.16), m["liquid"], verts=12))
    K.append(cylinder("BeakerGlass", 0.09, 0.26, P(-0.68, 0.45, 0.16), m["beaker"], verts=12, radius2=0.085))
    return parts


# -----------------------------------------------------------------------------
# Armature: 7 bones. Body, Head and the arms are what the animations move.
# -----------------------------------------------------------------------------
BONES = {
    # name: (head, tail, parent)
    "Root": (P(0, 0), P(0, 0.3), None),
    "Body": (P(0, 0.4), P(0, 1.2), "Root"),
    "Head": (P(0, 1.22), P(0, 1.9), "Body"),
    "Arm_L": (P(0.68, 1.0), P(0.68, 0.47), "Body"),
    "Arm_R": (P(-0.68, 1.0), P(-0.68, 0.47), "Body"),
    "Beaker": (P(-0.68, 0.45, 0.16), P(-0.68, 0.62, 0.16), "Arm_R"),
    "Needle": (P(0.18, 0.82, 0.41), P(0.18, 0.82, 0.55), "Body"),  # points forward: spin = Y rotation
}


def build_rig():
    arm_data = bpy.data.armatures.new(f"{ROBOT}_Rig")
    rig = bpy.data.objects.new(f"{ROBOT}_Rig", arm_data)
    COLLECTION.objects.link(rig)
    rig.show_in_front = True
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (head, tail, parent) in BONES.items():
        b = arm_data.edit_bones.new(name)
        b.head, b.tail = head, tail
        b.roll = 0.0
        if parent:
            b.parent = arm_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in rig.pose.bones:
        pb.rotation_mode = "XYZ"  # easier to read in the Graph Editor than quaternions
    return rig


def parent_to_bones(rig, parts):
    """Bone parenting: each part follows its bone rigidly and keeps its place."""
    bpy.context.view_layer.update()
    for bone, objs in parts.items():
        for obj in objs:
            world = obj.matrix_world.copy()
            obj.parent = rig
            obj.parent_type = "BONE"
            obj.parent_bone = bone
            bpy.context.view_layer.update()
            obj.matrix_world = world


# -----------------------------------------------------------------------------
# Animations. Each status is a little pose recipe (same ideas as the game's
# robots.js), sampled into keyframes. Angles are in radians.
#   arm(fwd, out): fwd = swing forward/up, out = swing away from the body
# -----------------------------------------------------------------------------
def wave(f, cycles, amp=1.0, phase=0.0):
    """A sine wave that repeats exactly `cycles` times per loop, so the loop is seamless."""
    return math.sin(2 * math.pi * cycles * f / LOOP + phase) * amp


def pose_idle(f):
    return dict(bob=wave(f, 1, 0.012), rf=0.6, ro=0.15, lf=0.15, lo=0.15, tilt=wave(f, 1, 0.03), needle=1.1)


def pose_waiting(f):
    return dict(bob=wave(f, 1, 0.01), rf=0.9 + wave(f, 4, 0.1), ro=0.2 + wave(f, 4, 0.1, math.pi / 2),
                lf=0.15, lo=0.15, turn=0.3, nod=0.2, needle=0.6)


def pose_thinking(f):
    return dict(rf=1.9, ro=-0.35, lf=2.6, lo=0.6 + wave(f, 6, 0.1), tilt=wave(f, 1, 0.15), needle=wave(f, 1, 0.25))


def pose_tool(f):
    return dict(lf=1.3 + wave(f, 5, 0.25), lo=-0.1, rf=1.3 + wave(f, 5, 0.25, math.pi), ro=-0.1, nod=0.25,
                shake=wave(f, 8, 0.01), needle=-0.5 + wave(f, 4, 0.3), beaker=0.0)


def pose_done(f):
    return dict(rf=2.7, ro=0.3, lf=0.5, lo=0.9, bob=abs(wave(f, 2, 0.05)), needle=-1.0)


def pose_error(f):
    return dict(lf=2.6 + wave(f, 6, 0.4), lo=0.6, rf=2.6 + wave(f, 6, 0.4, 1.0), ro=0.6,
                shake=wave(f, 12, 0.05), needle=-1.25 + wave(f, 12, 0.15))


POSES = {"Idle": pose_idle, "Waiting": pose_waiting, "Thinking": pose_thinking,
         "Tool": pose_tool, "Done": pose_done, "Error": pose_error}


def find_signs(rig):
    """Bones can point up or down, so 'forward' is + or - depending on the bone.
    Instead of guessing, rotate each arm a little and see which way its tip moves."""
    signs = {}
    for name, outward in (("Arm_L", 1), ("Arm_R", -1)):
        pb = rig.pose.bones[name]
        rest = (rig.matrix_world @ pb.tail).copy()
        pb.rotation_euler = (0.3, 0, 0)
        bpy.context.view_layer.update()
        fwd = -1 if (rig.matrix_world @ pb.tail).y < rest.y else 1  # front is -Y
        signs[name + "_fwd"] = 1 if fwd == -1 else -1
        pb.rotation_euler = (0, 0, 0.3)
        bpy.context.view_layer.update()
        moved_out = ((rig.matrix_world @ pb.tail).x - rest.x) * outward > 0
        signs[name + "_out"] = 1 if moved_out else -1
        pb.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    return signs


def apply_pose(rig, p, signs):
    pb = rig.pose.bones
    pb["Body"].location = (p.get("shake", 0.0), 0.0, 0.0)  # bone space: Y runs up the bone
    pb["Body"].location.y = p.get("bob", 0.0)
    pb["Body"].rotation_euler = (0.0, p.get("turn", 0.0) * 0.4, 0.0)
    pb["Head"].rotation_euler = (p.get("nod", 0.0), p.get("turn", 0.0), -p.get("tilt", 0.0))
    for name, fwd, out in (("Arm_L", "lf", "lo"), ("Arm_R", "rf", "ro")):
        pb[name].rotation_euler = (p.get(fwd, 0.0) * signs[name + "_fwd"], 0.0, p.get(out, 0.0) * signs[name + "_out"])
    s = p.get("beaker", 1.0)
    pb["Beaker"].scale = (s, s, s)
    pb["Needle"].rotation_euler = (0.0, p.get("needle", 0.0), 0.0)


def make_actions(rig):
    signs = find_signs(rig)
    rig.animation_data_create()
    track_owner = rig.animation_data
    made = []
    for status, recipe in POSES.items():
        name = f"{ROBOT}_{status}"
        old = bpy.data.actions.get(name)
        if old:
            bpy.data.actions.remove(old)
        action = bpy.data.actions.new(name)
        action.use_fake_user = True  # keep it even when not assigned (needed for export)
        track_owner.action = action
        step = 2 if status in ("Tool", "Error") else 4  # fast moves need more keys
        for f in list(range(0, LOOP, step)) + [LOOP]:
            apply_pose(rig, recipe(f % LOOP), signs)
            for pb in rig.pose.bones:
                pb.keyframe_insert("location", frame=f + 1)
                pb.keyframe_insert("rotation_euler", frame=f + 1)
                pb.keyframe_insert("scale", frame=f + 1)
        if hasattr(action, "frame_range"):
            action.use_frame_range = True
            action.frame_start, action.frame_end = 1, LOOP + 1
        made.append(action)
    # Leave Idle assigned so you see it when you press Play.
    track_owner.action = made[0]
    # Each action also gets its own (muted) NLA track: the glTF exporter then
    # exports every action as a separate animation clip.
    for t in list(track_owner.nla_tracks):
        track_owner.nla_tracks.remove(t)
    for action in made:
        track = track_owner.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, 1, action)
        track.mute = True
    return made


# -----------------------------------------------------------------------------
# Scene + export
# -----------------------------------------------------------------------------
def fresh_collection():
    global COLLECTION
    old = bpy.data.collections.get(ROBOT)
    if old:
        for obj in list(old.all_objects):
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if data is not None and data.users == 0:
                (bpy.data.meshes if isinstance(data, bpy.types.Mesh) else bpy.data.armatures).remove(data)
        bpy.data.collections.remove(old)
    COLLECTION = bpy.data.collections.new(ROBOT)
    bpy.context.scene.collection.children.link(COLLECTION)


def export_glb(path):
    """Export only this robot's collection as .glb with the settings the game expects."""
    layer = bpy.context.view_layer.layer_collection.children[ROBOT]
    bpy.context.view_layer.active_layer_collection = layer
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
    print(f"Exported {path}")


def main():
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.fps = FPS
    scene.frame_start, scene.frame_end = 1, LOOP + 1
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    fresh_collection()
    make_materials()
    parts = build_parts()
    rig = build_rig()
    parent_to_bones(rig, parts)
    actions = make_actions(rig)
    print(f"{ROBOT}: {sum(len(v) for v in parts.values())} parts, {len(rig.pose.bones)} bones, "
          f"actions: {', '.join(a.name for a in actions)}")

    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if "--export" in argv:
        export_glb(bpy.path.abspath(argv[argv.index("--export") + 1]))


main()
