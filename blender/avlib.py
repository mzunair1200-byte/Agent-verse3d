"""
avlib: the AgentVerse Blender toolkit. Every model script in blender/models/ uses it.

Simple version
--------------
A model script describes a model as a list of smooth parts ("a purple egg here,
a white ring there"), says which bone each part follows, and writes one small
function per animation ("at time t the head is tilted this much"). This file does
the hard parts:

  * shapes: smooth, high-resolution meshes made straight from maths
      blob()   rounded shapes, from a perfect ball to a soft "vinyl toy" box
      lathe()  anything round you could turn on a pottery wheel (bottles, caps, domes)
      tube()   bendy pipes along a curve (arms, cables, handles, fork legs)
      torus()  rings and tyres
      slab()   flat cut-out shapes with soft edges (badges, books, feathers, signs)
      rbox()   boxes with rounded edges and crisp faces
  * materials: one flat colour each (the game turns them into its cartoon shader)
  * rig: an armature, every part is parented to one bone (rigid, no skin weights)
  * animation: one action per agent status, keyed from your pose functions,
    loop-perfect, kept safe with a fake user and an NLA track
  * finishing: flatten() paints colours and soft shadows onto the mesh and joins
    everything that can be joined, so the game draws a robot in ~8 pieces, not ~150
  * export: a .glb with exactly the settings the game expects

Conventions (the same everywhere)
---------------------------------
  * 1 unit = 1 metre. Characters stand on the ground at z = 0.
  * The model FACES -Y (Numpad 1 front view). glTF turns -Y into the game's +Z.
  * Screen-right of the model when you look at its face is +X ("_R" parts).
  * Rotations in pose functions are in degrees, around the ARMATURE's axes, at
    the bone's head:  rx > 0 tips the top forward (nod / lean forward),
                      ry > 0 rolls the top towards +X,
                      rz > 0 turns the face towards +X.
    A hanging arm swings FORWARD with rx < 0. Limbs are easier with "aim": the
    direction the bone should point, e.g. aim=(0, -1, 0) = straight forward.

Works in Blender 4.2 and newer (tested with 5.3).
"""

import math
import os
import re
from contextlib import contextmanager

import bpy  # must come before bmesh in the standalone "bpy" Python module
import bmesh
from mathutils import Euler, Matrix, Quaternion, Vector

TAU = math.tau
FPS = 24

# ---------------------------------------------------------------------------
# Colours and materials
# ---------------------------------------------------------------------------

# The island's shared palette (same values as the game's code, frontend/src/world).
INK = "#2b2440"  # outlines, rubber, dark details
DARK = "#3f3a52"  # joints, frames
METAL = "#9ca3af"
WHITE = "#f8f7f4"  # robot "skin": a warm white reads better than pure white
SCREEN = "#1d1a2e"  # face screens
GOLD = "#fbbf24"
RED = "#ef4444"
GLASS = "#bfe9ff"

AGENT_COLORS = {
    "Planner": "#8b5cf6",
    "Researcher": "#06b6d4",
    "Analyst": "#f59e0b",
    "Writer": "#3b82f6",
}


def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgba(hex_value):
    """'#8b5cf6' -> linear RGBA, which is what Blender colour sockets expect."""
    h = hex_value.lstrip("#")
    return tuple(_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def mat(name, hex_value, rough=0.45, metal=0.0, emit=0.0, alpha=1.0):
    """One flat-colour material (reused if it exists, so re-running is safe).

    Two names are special in the game: "Eyes" (blinks, turns red on errors) and
    "Light" (the glowing bulb / badge). "Window" is the glow of building windows.
    """
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True  # always on in Blender 5, needed in 4.x
    except (AttributeError, TypeError):
        pass
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None) or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    col = rgba(hex_value)

    def put(socket, value):
        if socket in bsdf.inputs:
            bsdf.inputs[socket].default_value = value

    put("Base Color", col)
    put("Roughness", rough)
    put("Metallic", metal)
    put("Emission Color", col if emit else (0, 0, 0, 1))
    put("Emission Strength", emit)
    put("Alpha", alpha)
    if alpha < 1.0:
        if hasattr(m, "surface_render_method"):
            m.surface_render_method = "BLENDED"
        else:
            m.blend_method = "BLEND"
    m.diffuse_color = col  # colour in Solid view
    m.roughness = rough
    m.metallic = metal
    return m


# ---------------------------------------------------------------------------
# Where new parts go, and which bone they follow
# ---------------------------------------------------------------------------

_STATE = {"coll": None, "bone": "Root", "count": 0}


def target(collection):
    """Send every new part into this collection."""
    _STATE["coll"] = collection


@contextmanager
def on(bone):
    """Parts made inside `with on("Head"):` follow the Head bone."""
    old = _STATE["bone"]
    _STATE["bone"] = bone
    try:
        yield
    finally:
        _STATE["bone"] = old


def fresh_collection(name):
    """An empty collection called `name` (the old one and its meshes are deleted)."""
    old = bpy.data.collections.get(name)
    if old:
        for ob in list(old.all_objects):
            data = ob.data
            bpy.data.objects.remove(ob, do_unlink=True)
            if data is not None and data.users == 0:
                if isinstance(data, bpy.types.Mesh):
                    bpy.data.meshes.remove(data)
                elif isinstance(data, bpy.types.Armature):
                    bpy.data.armatures.remove(data)
        for child in list(old.children):
            bpy.data.collections.remove(child)
        bpy.data.collections.remove(old)
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    target(coll)
    return coll


def remove_actions(prefix):
    """Delete actions called '<prefix>_...' (so a rebuild does not pile up copies)."""
    for act in list(bpy.data.actions):
        if act.name.startswith(prefix + "_"):
            bpy.data.actions.remove(act)


def _rad(rot):
    return Euler(tuple(math.radians(a) for a in rot), "XYZ")


def _finish(name, bm, material, loc, rot, scale, smooth=True):
    """Turn a bmesh into an object in the target collection, tagged with its bone."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = smooth
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    (_STATE["coll"] or bpy.context.scene.collection).objects.link(ob)
    ob.location = loc
    ob.rotation_euler = _rad(rot)
    ob.scale = scale if hasattr(scale, "__len__") else (scale, scale, scale)
    ob["av_bone"] = _STATE["bone"]
    _STATE["count"] += 1
    return ob


def _sharpen(bm, faces):
    """Crisp edges around these faces (normals split there, the rest stays smooth)."""
    for f in faces:
        for e in f.edges:
            e.smooth = False


# ---------------------------------------------------------------------------
# 2D helpers: profiles and outlines with rounded corners
# ---------------------------------------------------------------------------

def _qbez(a, c, b, t):
    return (
        (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
        (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
    )


def fillet(points, closed=False, steps=4):
    """Round the corners of a polyline.

    points: [(x, y, radius), ...]. radius 0 keeps a sharp corner. Returns
    [(x, y, sharp), ...] with each rounded corner replaced by a smooth arc.
    """
    out = []
    n = len(points)
    for i, (x, y, r) in enumerate(points):
        end = not closed and (i == 0 or i == n - 1)
        if r <= 0 or end:
            out.append((x, y, True))
            continue
        ax, ay, _ = points[i - 1]
        bx, by, _ = points[(i + 1) % n]
        d1 = Vector((ax - x, ay - y))
        d2 = Vector((bx - x, by - y))
        l1, l2 = d1.length, d2.length
        if l1 < 1e-9 or l2 < 1e-9:
            out.append((x, y, True))
            continue
        d1.normalize()
        d2.normalize()
        ang = d1.angle(d2)
        t = min(r / max(math.tan(ang / 2), 1e-6), l1 * 0.5, l2 * 0.5)
        p1 = (x + d1.x * t, y + d1.y * t)
        p2 = (x + d2.x * t, y + d2.y * t)
        for k in range(steps + 1):
            px, py = _qbez(p1, (x, y), p2, k / steps)
            out.append((px, py, False))
    return out


def circle_pts(r, n=32, start=0.0):
    return [(r * math.cos(start + TAU * i / n), r * math.sin(start + TAU * i / n)) for i in range(n)]


def rrect_pts(w, h, r, steps=5):
    """Rounded rectangle outline (w x h, corner radius r), centred."""
    x, y = w / 2, h / 2
    pts = fillet([(-x, -y, r), (x, -y, r), (x, y, r), (-x, y, r)], closed=True, steps=steps)
    return [(px, py) for px, py, _ in pts]


def star_pts(n=5, r_out=1.0, r_in=0.45, round_r=0.0):
    pts = []
    for i in range(n * 2):
        a = math.pi / 2 + math.pi * i / n
        r = r_out if i % 2 == 0 else r_in
        pts.append((r * math.cos(a), r * math.sin(a), round_r))
    return [(x, y) for x, y, _ in fillet(pts, closed=True, steps=3)] if round_r else [(x, y) for x, y, _ in pts]


# ---------------------------------------------------------------------------
# Shapes
# ---------------------------------------------------------------------------

def detail(size):
    """How many segments a part needs: big parts stay smooth, tiny ones stay cheap."""
    s = max(size)
    if s >= 0.3:
        return 30, 16
    if s >= 0.15:
        return 22, 12
    if s >= 0.07:
        return 16, 8
    if s >= 0.035:
        return 12, 6
    return 8, 6


def _spow(c, e):
    return math.copysign(abs(c) ** e, c)


def blob(name, size, material, loc=(0, 0, 0), rot=(0, 0, 0), e=(1.0, 1.0), seg=None,
         taper=(0.0, 0.0), shift=(0.0, 0.0), scale=1.0):
    """A superellipsoid: the workhorse "soft toy" shape.

    size  = half-sizes (x, y, z).
    e     = roundness (vertical, horizontal): 1 = round like a ball,
            0.3 = a soft box, 0.15 = an almost hard box with rounded edges.
    taper = how much wider the top is than the middle in x and y (-0.3 = 30 % narrower).
    shift = slide the top this far in x / y (a lean, like a leaning egg).
    """
    sx, sy, sz = size
    # around: as many segments as the widest side needs; up/down: as many as the height needs
    nu, nv = seg or (detail((sx, sy))[0], detail((sz, min(sx, sy)))[1])
    bm = bmesh.new()

    def point(cv, sv):
        z = sz * sv
        k = z / sz if sz else 0.0
        fx = 1.0 + taper[0] * k
        fy = 1.0 + taper[1] * k
        return Vector((shift[0] * k, shift[1] * k, z)), fx, fy

    bottom = bm.verts.new((-shift[0], -shift[1], -sz))
    rings = []
    for j in range(1, nv):
        v = -math.pi / 2 + math.pi * j / nv
        cv, sv = _spow(math.cos(v), e[0]), _spow(math.sin(v), e[0])
        base, fx, fy = point(cv, sv)
        ring = []
        for i in range(nu):
            u = -math.pi + TAU * i / nu
            ring.append(bm.verts.new((
                base.x + sx * cv * _spow(math.cos(u), e[1]) * fx,
                base.y + sy * cv * _spow(math.sin(u), e[1]) * fy,
                base.z,
            )))
        rings.append(ring)
    top = bm.verts.new((shift[0], shift[1], sz))
    for i in range(nu):
        bm.faces.new((bottom, rings[0][(i + 1) % nu], rings[0][i]))
        bm.faces.new((top, rings[-1][i], rings[-1][(i + 1) % nu]))
    for a, b in zip(rings, rings[1:]):
        for i in range(nu):
            bm.faces.new((a[i], a[(i + 1) % nu], b[(i + 1) % nu], b[i]))
    return _finish(name, bm, material, loc, rot, scale)


def sphere(name, r, material, loc=(0, 0, 0), seg=None, scale=1.0, rot=(0, 0, 0)):
    return blob(name, (r, r, r), material, loc=loc, rot=rot, seg=seg, scale=scale)


def lathe(name, profile, material, loc=(0, 0, 0), rot=(0, 0, 0), seg=None, scale=1.0, smooth=True):
    """Spin a profile around the Z axis, like a pottery wheel.

    profile: [(radius, z) or (radius, z, sharp), ...] from bottom to top. A point
    with radius 0 closes the shape there. Feed it fillet() output for soft corners.
    """
    seg = seg or max(12, detail((max(p[0] for p in profile),) * 3)[0])
    bm = bmesh.new()
    rings = []
    for p in profile:
        r, z = p[0], p[1]
        sharp = p[2] if len(p) > 2 else False
        if r < 1e-6:
            rings.append(([bm.verts.new((0, 0, z))], sharp))
        else:
            rings.append(([bm.verts.new((r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), z))
                           for i in range(seg)], sharp))
    for (a, _), (b, _) in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        if len(a) == 1:
            for i in range(seg):
                bm.faces.new((a[0], b[(i + 1) % seg], b[i]))
        elif len(b) == 1:
            for i in range(seg):
                bm.faces.new((a[i], a[(i + 1) % seg], b[0]))
        else:
            for i in range(seg):
                bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    caps = []
    for ring, _ in (rings[0], rings[-1]):  # open ends get a flat cap
        if len(ring) > 1:
            caps.append(bm.faces.new(ring))
    bm.edges.ensure_lookup_table()
    for ring, sharp in rings:
        if sharp and len(ring) > 1:
            for i in range(seg):
                e = bm.edges.get((ring[i], ring[(i + 1) % seg]))
                if e:
                    e.smooth = False
    _sharpen(bm, caps)
    return _finish(name, bm, material, loc, rot, scale, smooth=smooth)


def cyl(name, r, h, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=None, seg=None, r_top=None, scale=1.0):
    """A cylinder (or cone frustum with r_top) with softly rounded rims, centred on loc."""
    rt = r if r_top is None else r_top
    b = min(r, rt, h / 2) * 0.3 if bevel is None else bevel
    prof = fillet([(0, -h / 2, 0), (r, -h / 2, b), (rt, h / 2, b), (0, h / 2, 0)], steps=3)
    return lathe(name, prof, material, loc=loc, rot=rot, seg=seg, scale=scale)


def torus(name, R, r, material, loc=(0, 0, 0), rot=(0, 0, 0), seg=None, rseg=None, flat=1.0, arc=None, scale=1.0):
    """A ring lying flat (around Z). flat < 1 squashes the tube's height (bands, belts).
    arc (degrees) makes an open ring, e.g. a smile or a handle."""
    seg = seg or max(12, detail((R, R, R))[0])
    rseg = rseg or max(8, detail((r * 2, r * 2, r * 2))[1])
    bm = bmesh.new()
    sweep = math.radians(arc) if arc else TAU
    closed = arc is None
    n = seg if closed else seg + 1
    rings = []
    for i in range(n):
        a = sweep * i / seg - (0 if closed else sweep / 2) - (0 if closed else math.pi / 2)
        c = Vector((math.cos(a), math.sin(a), 0))
        ring = []
        for j in range(rseg):
            b = TAU * j / rseg
            p = c * (R + r * math.cos(b)) + Vector((0, 0, r * math.sin(b) * flat))
            ring.append(bm.verts.new(p))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for j in range(rseg):
            bm.faces.new((a[j], b[j], b[(j + 1) % rseg], a[(j + 1) % rseg]))
    if not closed:  # flat end caps
        for ring in (rings[0], rings[-1]):
            bm.faces.new(ring)
    return _finish(name, bm, material, loc, rot, scale)


def _catmull(pts, per=8, closed=False):
    """Smooth curve through points (Catmull-Rom)."""
    P = [Vector(p) for p in pts]
    if closed:
        P = [P[-1]] + P + [P[0], P[1]]
    else:
        P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(P[-2])
    return out


def tube(name, pts, radius, material, seg=None, per=None, r_end=None, caps=True, closed=False, flat=1.0, loc=(0, 0, 0)):
    """A smooth pipe through the given points (arms, cables, fork legs, scarf ends).
    radius can shrink to r_end along the way. flat < 1 makes the cross-section an oval."""
    seg = seg or max(6, detail((radius * 2,) * 3)[1])
    if per is None:  # sample long or bendy paths more finely than short straight ones
        per = 2 if len(pts) == 2 else 6
    path = _catmull(pts, per=per, closed=closed)
    n = len(path)
    r1 = radius if r_end is None else r_end
    bm = bmesh.new()
    tangents = []
    for i in range(n):
        a = path[max(i - 1, 0)] if not closed else path[i - 1]
        b = path[min(i + 1, n - 1)] if not closed else path[(i + 1) % n]
        tangents.append((b - a).normalized())
    t0 = tangents[0]
    up = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    normal = t0.cross(up).normalized()
    rings = []
    for i in range(n):
        t = tangents[i]
        if i:
            normal = (normal - t * normal.dot(t)).normalized()  # parallel transport
        binormal = t.cross(normal)
        k = i / max(n - 1, 1)
        r = radius + (r1 - radius) * k
        ring = [bm.verts.new(path[i] + (normal * math.cos(TAU * j / seg) + binormal * math.sin(TAU * j / seg) * flat) * r)
                for j in range(seg)]
        rings.append(ring)
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for j in range(seg):
            bm.faces.new((a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j]))
    if caps and not closed:  # rounded tips: two shrinking rings and a point
        for ring, path_i, t, r in ((rings[0], 0, -tangents[0], radius), (rings[-1], n - 1, tangents[-1], r1)):
            prev = ring
            c = path[path_i]
            for step, (fwd, shrink) in enumerate(((0.45, 0.82), (0.8, 0.45))):
                nr = [bm.verts.new(c + t * r * fwd + (v.co - c) * shrink) for v in ring]
                for j in range(seg):
                    bm.faces.new((prev[j], prev[(j + 1) % seg], nr[(j + 1) % seg], nr[j]))
                prev = nr
            tip = bm.verts.new(c + t * r)
            for j in range(seg):
                bm.faces.new((prev[j], prev[(j + 1) % seg], tip))
    ob = _finish(name, bm, material, loc, (0, 0, 0), 1.0)
    return ob


def slab(name, outline, depth, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, steps=None, scale=1.0):
    """A flat cut-out: the 2D outline (x right, y up) extruded `depth` thick.

    With rot=(90, 0, 0) the shape stands up and faces the front (-Y), which is
    what badges, signs and book covers want. `bevel` softens the rims."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, -depth / 2)) for x, y in outline]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    top_vs = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, depth), verts=top_vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    caps = [fc for fc in bm.faces if abs(fc.normal.z) > 0.99]
    if bevel > 0:
        steps = steps or (2 if bevel < 0.012 else 3)
        rim = {e for fc in caps for e in fc.edges}
        bmesh.ops.bevel(bm, geom=list(rim), offset=min(bevel, depth * 0.49), segments=steps,
                        profile=0.5, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        caps = [fc for fc in bm.faces if abs(fc.normal.z) > 0.999 and fc.calc_area() > 1e-6 and len(fc.verts) > 4]
    else:
        for e in bm.edges:  # side walls meet the caps at a crisp edge
            e.smooth = False
    _sharpen(bm, caps)
    # side walls of sharp outlines (stars, books) keep crisp vertical corners
    bm.edges.ensure_lookup_table()
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.link_faces[0].normal.angle(e.link_faces[1].normal, 0) > math.radians(50):
            e.smooth = False
    return _finish(name, bm, material, loc, rot, scale)


def rbox(name, size, material, loc=(0, 0, 0), rot=(0, 0, 0), r=0.03, steps=3, scale=1.0):
    """A box (full sizes x, y, z) with rounded edges and crisp flat faces."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if r > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(r, min(size) * 0.49), segments=steps,
                        profile=0.5, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    faces = [f for f in bm.faces if max(abs(f.normal.x), abs(f.normal.y), abs(f.normal.z)) > 0.999 and f.calc_area() > 1e-6]
    big = sorted(faces, key=lambda f: -f.calc_area())[:6]
    _sharpen(bm, big)
    return _finish(name, bm, material, loc, rot, scale)


# ---------------------------------------------------------------------------
# Small reusable pieces
# ---------------------------------------------------------------------------

def label(name, text, size, material, loc, rot, depth=0.012, curve=2):
    """Raised lettering (Blender's own font), centred on loc and facing the front.
    depth=0 gives flat letters (far fewer triangles)."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y, cu.resolution_u = text, size, depth, "CENTER", "CENTER", curve
    cu.offset = size * 0.022  # a little bolder
    tmp = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return _finish(name, bm, material, loc, rot, 1.0, smooth=False)


class Frame:
    """A local coordinate frame, for placing parts relative to something tilted.

        f = Frame((0.4, -0.2, 0.9), (-20, 0, 25))  # where the clipboard is, and its tilt
        rbox("Paper", (0.26, 0.01, 0.32), white, loc=f.p(0, -0.02, 0), rot=f.r())
    """

    def __init__(self, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
        m = Matrix.LocRotScale(Vector(loc), _rad(rot), None)
        self.m = parent.m @ m if parent else m

    def p(self, x=0.0, y=0.0, z=0.0):
        return tuple(self.m @ Vector((x, y, z)))

    def r(self, rx=0.0, ry=0.0, rz=0.0):
        q = self.m.to_quaternion() @ _rad((rx, ry, rz)).to_quaternion()
        return tuple(math.degrees(a) for a in q.to_euler("XYZ"))


def mitten(name, material, loc, rot=(0, 0, 0), size=0.1, side=1):
    """A cartoon mitten hand hanging down: palm faces the body (side=+1 for the +X hand),
    thumb points forward."""
    s = size
    f = Frame(loc, rot)
    blob(f"{name}_Palm", (s * 0.62, s * 0.85, s), material, loc=f.p(), rot=f.r(), e=(0.85, 0.8))
    blob(f"{name}_Thumb", (s * 0.28, s * 0.3, s * 0.48), material, loc=f.p(-side * s * 0.38, -s * 0.62, s * 0.18),
         rot=f.r(-28, 0, -side * 20))


def bolt(name, material, loc, rot=(90, 0, 0), r=0.025):
    """A rounded rivet head, facing front by default."""
    return lathe(name, fillet([(0, 0, 0), (r, 0, r * 0.2), (r * 0.9, r * 0.45, r * 0.4), (0, r * 0.6, 0)], steps=3),
                 material, loc=loc, rot=rot, seg=16)


# ---------------------------------------------------------------------------
# Rig, joining and parenting
# ---------------------------------------------------------------------------

def _ensure_object_mode():
    ob = bpy.context.view_layer.objects.active
    if ob is not None and ob.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")


def make_rig(name, bones):
    """bones: {name: (head_xyz, tail_xyz, parent_name_or_None)}. Order: parents first."""
    _ensure_object_mode()
    arm = bpy.data.armatures.new(name)
    arm.display_type = "OCTAHEDRAL"
    rig = bpy.data.objects.new(name, arm)
    _STATE["coll"].objects.link(rig)
    rig.show_in_front = True
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for bname, (head, tail, parent) in bones.items():
        eb = arm.edit_bones.new(bname)
        eb.head, eb.tail, eb.roll = head, tail, 0.0
        if parent:
            eb.parent = arm.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return rig


def join_parts(parts, name):
    """Merge parts (same material) into one mesh whose origin is the centre of its bounds."""
    bm = bmesh.new()
    for ob in parts:
        me = ob.data.copy()
        me.transform(ob.matrix_basis)  # parts are not parented yet: basis == world
        bm.from_mesh(me)  # appends to what is already in the bmesh
        bpy.data.meshes.remove(me)
    lo = Vector((min(v.co.x for v in bm.verts), min(v.co.y for v in bm.verts), min(v.co.z for v in bm.verts)))
    hi = Vector((max(v.co.x for v in bm.verts), max(v.co.y for v in bm.verts), max(v.co.z for v in bm.verts)))
    centre = (lo + hi) / 2
    bmesh.ops.translate(bm, vec=-centre, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(parts[0].active_material)
    coll = parts[0].users_collection[0]
    for ob in parts:
        old = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        if old.users == 0:
            bpy.data.meshes.remove(old)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob.location = centre
    return ob


def parent_to_bone(ob, rig, bone):
    """Rigid-parent ob to a bone without moving it."""
    mw = ob.matrix_basis.copy()
    ob.parent = rig
    ob.parent_type = "BONE"
    ob.parent_bone = bone
    bpy.context.view_layer.update()
    ob.matrix_world = mw


def assemble(model, bones, join=True):
    """Make the rig, join parts per (bone, material) and parent everything.

    With join=False every part stays its own object (easier to tweak by hand,
    heavier in the game). Returns the rig."""
    coll = _STATE["coll"]
    rig = make_rig(f"{model}_Rig", bones)
    groups = {}
    for ob in list(coll.objects):
        if ob.type == "MESH":
            bone = ob.get("av_bone", "Root")
            if bone not in bones:
                raise ValueError(f"{ob.name} follows bone '{bone}', which the rig does not have")
            groups.setdefault((bone, ob.active_material.name), []).append(ob)
    for (bone, mname), parts in groups.items():
        obs = [join_parts(parts, f"{model}.{bone}.{mname}")] if join else parts
        for ob in obs:
            parent_to_bone(ob, rig, bone)
    return rig


def assemble_nodes(model, nodes, join=True):
    """Like assemble(), but for models the GAME animates (the player, buildings):
    no armature, just named empties ("nodes") the game finds by name and moves.

    nodes: {name: (location, parent_name_or_None)}. Parts made inside
    `with on("Arm_L"):` end up as children of the Arm_L empty."""
    coll = _STATE["coll"]
    empties = {}
    for name, (loc, parent) in nodes.items():
        # The game finds joints by exact name, so a part that already uses the
        # name (say a mesh called "Head") is renamed out of the way first.
        clash = bpy.data.objects.get(name)
        if clash is not None:
            clash.name = f"{name}_part"
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = "PLAIN_AXES"
        e.empty_display_size = 0.15
        coll.objects.link(e)
        if parent:  # parents are listed first, so they are already in place
            e.parent = empties[parent]
            bpy.context.view_layer.update()
        e.matrix_world = Matrix.Translation(loc)
        bpy.context.view_layer.update()
        empties[name] = e
    groups = {}
    for ob in list(coll.objects):
        if ob.type == "MESH":
            node = ob.get("av_bone", "Root")
            if node not in nodes:
                raise ValueError(f"{ob.name} belongs to node '{node}', which the model does not have")
            groups.setdefault((node, ob.active_material.name), []).append(ob)
    for (node, mname), parts in groups.items():
        for ob in ([join_parts(parts, f"{model}.{node}.{mname}")] if join else parts):
            mw = ob.matrix_basis.copy()
            ob.parent = empties[node]
            ob.matrix_parent_inverse = Matrix.Identity(4)
            ob.matrix_world = mw
    bpy.context.view_layer.update()
    return empties


# ---------------------------------------------------------------------------
# Animation
# ---------------------------------------------------------------------------

def wave(t, cycles=1.0, phase=0.0):
    """sin() that loops perfectly: t runs 0..1 over the clip, `cycles` whole waves."""
    return math.sin(TAU * (cycles * t + phase))


def pulse(t, at, width=0.08):
    """A smooth bump (0 -> 1 -> 0) centred on time `at`, wrapping around the loop."""
    d = abs(((t - at) + 0.5) % 1.0 - 0.5)
    return 0.5 + 0.5 * math.cos(math.pi * d / width) if d < width else 0.0


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def greet(t, side="R"):
    """A friendly wave with one arm, for a one-shot "Wave" clip (t 0..1).

    The arm swings up in the first 15% of the clip, waves 3 times, and comes back
    down in the last 15%. Returns only that arm, so merge it over the robot's idle
    pose: the rest of the body keeps breathing / hovering as usual."""
    sx = 1 if side == "R" else -1
    up = ease(t / 0.15) * (1 - ease((t - 0.85) / 0.15))  # 0 -> 1 -> 0
    w = math.sin(TAU * 3 * t)  # side to side
    down = (sx * 0.12, -0.05, -1.0)
    high = (sx * (0.5 + 0.2 * w), -0.35, 0.8)  # hand up beside the head, a bit forward
    aim = tuple(d + (h - d) * up for d, h in zip(down, high))
    return {f"Arm_{side}": {"aim": aim}}


def _bone_basis(rig, bone, loc, rot, scale, aim=None, roll=0.0):
    """Armature-space offset + rotation (degrees, at the bone head) -> bone-local values.
    aim: a direction (armature axes) the bone should point along, e.g. an arm pointing
    forward-up is aim=(0, -1, 1). rot is applied on top of it."""
    b = rig.data.bones[bone]
    rest = b.matrix_local.to_3x3()
    inv = rest.inverted()
    q_arm = _rad(rot).to_quaternion()
    if aim is not None:
        q_arm = q_arm @ (b.tail_local - b.head_local).normalized().rotation_difference(Vector(aim).normalized())
    q_loc = (inv @ q_arm.to_matrix() @ rest).to_quaternion()
    if roll:  # spin around the bone's own length: wheels, dials, a turning page
        q_loc = q_loc @ Quaternion((0, 1, 0), math.radians(roll))
    return inv @ Vector(loc), q_loc, scale


def bake(rig, model, clips, frames=48, step=2):
    """Key one action per clip from pose functions.

    clips: {"Idle": fn, ...}. fn(t) gets t in 0..1 (loops perfectly if your maths
    is periodic) and returns {bone: {"loc": (x, y, z), "rot": (rx, ry, rz), "aim": (x, y, z),
    "roll": degrees around the bone's own length, "s": k}}.
    Missing bones or keys rest. Each action is kept with a fake user and in its own
    muted NLA track named after it; the Idle action is left playing in the viewport.
    """
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start, scene.frame_end = 0, (max(frames.values()) if isinstance(frames, dict) else frames)
    rig.animation_data_create()
    remove_actions(model)
    made = []
    for clip, fn in clips.items():
        frames_c = frames[clip] if isinstance(frames, dict) else frames
        act = bpy.data.actions.new(f"{model}_{clip}")
        act.use_fake_user = True
        rig.animation_data.action = act
        last = {}
        for f in range(0, frames_c + 1, step):
            pose = fn(f / frames_c)
            for pb in rig.pose.bones:
                p = pose.get(pb.name, {})
                s = p.get("s", 1.0)
                loc, q, s = _bone_basis(rig, pb.name, p.get("loc", (0, 0, 0)), p.get("rot", (0, 0, 0)), s, p.get("aim"), p.get("roll", 0.0))
                if pb.name in last and last[pb.name].dot(q) < 0:
                    q.negate()  # keep the shortest way round, no flips between keys
                last[pb.name] = q
                pb.location = loc
                pb.rotation_quaternion = q
                pb.scale = s if hasattr(s, "__len__") else (s, s, s)
                for path in ("location", "rotation_quaternion", "scale"):
                    pb.keyframe_insert(path, frame=f, group=pb.name)
        made.append(act)
    for act in made:  # one muted NLA track per action: easy to find and never lost
        track = rig.animation_data.nla_tracks.new()
        track.name = act.name
        track.strips.new(act.name, 0, act)
        track.mute = True
    rig.animation_data.action = made[0]
    for pb in rig.pose.bones:
        pb.location, pb.rotation_quaternion, pb.scale = (0, 0, 0), (1, 0, 0, 0), (1, 1, 1)
    return made


# ---------------------------------------------------------------------------
# Flatten: fewer, bigger pieces (what makes the game fast)
# ---------------------------------------------------------------------------

AO_LIFT = 0.18  # baked shadows never go fully black: 0 = pitch black creases, 1 = no shading
_KEEP = re.compile(r"_(Eyes|Light|Window|Blush)$")  # the game animates these, so they stay separate


def tint(ob, fn):
    """Paint a part by hand: fn(co, normal) -> '#hex' or (r, g, b) linear, for every vertex.
    co is in the part's own space. Used for gradients: sunlit tree tops, mossy rocks."""
    me = ob.data
    attr = me.color_attributes.get("Tint") or me.color_attributes.new("Tint", "FLOAT_COLOR", "POINT")
    for v, normal in zip(me.vertices, me.vertex_normals):
        c = fn(v.co, normal.vector)
        attr.data[v.index].color = rgba(c) if isinstance(c, str) else (*c[:3], 1.0)
    return ob


def mix(a, b, t):
    """Blend two '#hex' colours (0 = a, 1 = b). Returns linear RGB, ready for tint()."""
    t = max(0.0, min(1.0, t))
    return tuple(x + (y - x) * t for x, y in zip(rgba(a)[:3], rgba(b)[:3]))


def _look(material):
    """(base colour, roughness, metallic, glows, see-through) of one of our flat materials."""
    bsdf = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    val = lambda k, d: bsdf.inputs[k].default_value if k in bsdf.inputs else d  # noqa: E731
    return tuple(val("Base Color", (1, 1, 1, 1)))[:3], val("Roughness", 0.5), val("Metallic", 0.0), val("Emission Strength", 0.0) > 0, val("Alpha", 1.0) < 1


def flatten(collection_name, characters=True, lift=AO_LIFT):
    """Join a model into as few meshes as possible, right before export.

    Simple version: the graphics card is slow at "now draw another thing" and fast at
    "draw one big thing". A robot used to be ~38 things (one per bone and colour). Here
    the colour of every part (times its baked shadow) is painted onto its corners, so
    parts of different colours can share one material and become one mesh.

      * three paints: Gloss (plastic), Matte (cloth, wood, rubber), Metal
      * eyes, lights, windows, glass and anything glowing stay separate: the game animates them
      * models with a rig: one mesh per paint for the WHOLE body. Every corner remembers
        its bone (a "skin"), so it still moves exactly like before
      * models without a rig: one mesh per paint per node (the game moves the nodes)

    lift: how light the darkest baked shadow is (0..1). Boxy props have few corners, so a
    shadow in one corner spreads over a whole side: give them a high lift.
    """
    _ensure_object_mode()
    coll = bpy.data.collections[collection_name]
    rig = next((o for o in coll.all_objects if o.type == "ARMATURE"), None)
    if rig:
        rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    groups = {}
    for ob in [o for o in coll.all_objects if o.type == "MESH"]:
        colour, rough, metal, glows, clear = _look(ob.active_material)
        if glows or clear or _KEEP.search(ob.active_material.name):
            if "Tint" in ob.data.color_attributes:
                ob.data.color_attributes.remove(ob.data.color_attributes["Tint"])
            continue
        me = ob.data
        n = len(me.vertices)
        attrs = me.color_attributes
        base = [0.0] * (n * 4)
        if "Tint" in attrs:
            attrs["Tint"].data.foreach_get("color", base)
        else:
            base = [*colour, 1.0] * n
        shade = [1.0] * (n * 4)
        if "AO" in attrs:
            attrs["AO"].data.foreach_get("color", shade)
        for i in range(0, n * 4, 4):
            k = lift + (1 - lift) * shade[i]
            base[i] *= k
            base[i + 1] *= k
            base[i + 2] *= k
            base[i + 3] = 1.0
        for a in list(attrs):
            attrs.remove(a)
        paint = attrs.new("Paint", "FLOAT_COLOR", "POINT")
        paint.data.foreach_set("color", base)
        attrs.active_color = paint

        finish = "Metal" if metal > 0.3 else "Gloss" if characters and rough < 0.5 else "Matte"
        # Bake the part's position into its corners (in its node's space, or the rig's).
        node = None if rig else ob.parent
        world = ob.matrix_world.copy()
        bone = ob.parent_bone
        ob.parent = None
        me.transform((node.matrix_world.inverted() if node else Matrix.Identity(4)) @ world)
        ob.matrix_world = Matrix.Identity(4)
        if rig:
            ob.vertex_groups.new(name=bone).add(range(n), 1.0, "REPLACE")
        me.materials.clear()
        me.materials.append(mat(f"AV_Paint{finish}", "#ffffff", rough={"Gloss": 0.36, "Matte": 0.65, "Metal": 0.3}[finish],
                                metal=0.6 if finish == "Metal" else 0.0))
        groups.setdefault((node.name if node else collection_name, finish), (node, []))[1].append(ob)

    for (owner, finish), (node, parts) in groups.items():
        first = parts[0]
        if len(parts) > 1:
            with bpy.context.temp_override(active_object=first, object=first, selected_objects=parts, selected_editable_objects=parts):
                bpy.ops.object.join()
        first.name = first.data.name = f"{owner}.{finish}"
        first.data.color_attributes.active_color = first.data.color_attributes["Paint"]
        # the exporter writes the "render" colour (the camera icon in the Color Attributes list)
        first.data.color_attributes.render_color_index = first.data.color_attributes.find("Paint")
        if rig:
            first.parent = rig
            first.modifiers.new("Skin", "ARMATURE").object = rig
        elif node:
            first.parent = node
            first.matrix_parent_inverse = Matrix.Identity(4)
            first.matrix_basis = Matrix.Identity(4)
    if rig:
        rig.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    left = sum(o.type == "MESH" for o in coll.all_objects)
    print(f"[avlib] {collection_name}: flattened to {left} meshes")


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

def repo_root():
    """The Agent-verse3d folder (this file lives in Agent-verse3d/blender/)."""
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def bake_ao(collection_name, distance=0.35, samples=48):
    """Bake ambient occlusion into a colour attribute ("AO") on every mesh of the collection.

    Simple version: AO is the soft darkening where light has a hard time getting in:
    under the cap, between the arm and the body, inside a fold. Real renders get it
    for free; a game has to be told. Cycles works it out once here (a few seconds),
    it is stored per vertex, and the game multiplies it into the colour.

    distance: how far (metres) to look for things blocking the light. Small = only
    tight creases, big = broad shadows. Works with the parts in their rest pose."""
    _ensure_object_mode()
    sc = bpy.context.scene
    meshes = [ob for ob in bpy.data.collections[collection_name].all_objects if ob.type == "MESH"]
    rigs = [ob for ob in bpy.data.collections[collection_name].all_objects if ob.type == "ARMATURE"]
    if not meshes:
        return
    old = (sc.render.engine, sc.world)
    for rig in rigs:
        rig.data.pose_position = "REST"
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.device = "CPU"
    if sc.world is None:
        sc.world = bpy.data.worlds.new("AO_World")
    sc.world.light_settings.distance = distance
    for ob in meshes:
        attrs = ob.data.color_attributes
        if "AO" in attrs:
            attrs.remove(attrs["AO"])
        attrs.active_color = attrs.new("AO", "BYTE_COLOR", "POINT")
        ob.hide_set(False)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in meshes:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    for rig in rigs:
        rig.data.pose_position = "POSE"
    sc.render.engine, sc.world = old[0], old[1] or sc.world
    print(f"[avlib] {collection_name}: baked AO on {len(meshes)} meshes")


def export_glb(collection_name, rel_path, animations=True):
    """Export one collection to frontend/public/models/<rel_path> and print a short report."""
    path = os.path.join(repo_root(), "frontend", "public", "models", *rel_path.split("/"))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    _ensure_object_mode()

    def find(layer):
        if layer.collection.name == collection_name:
            return layer
        for child in layer.children:
            hit = find(child)
            if hit:
                return hit
        return None

    bpy.context.view_layer.active_layer_collection = find(bpy.context.view_layer.layer_collection)
    wanted = dict(
        filepath=path, export_format="GLB", use_active_collection=True, use_active_collection_with_nested=True,
        use_visible=False, use_renderable=False, export_yup=True, export_apply=True,
        export_animations=animations, export_animation_mode="ACTIONS", export_anim_single_armature=False,
        export_force_sampling=True, export_frame_range=False, export_anim_slide_to_zero=True,
        export_optimize_animation_size=True, export_def_bones=False, export_skins=True, export_morph=False,
        export_cameras=False, export_lights=False, export_extras=False, export_materials="EXPORT",
        export_texcoords=False, export_normals=True, export_tangents=False, export_attributes=False,
        export_draco_mesh_compression_enable=False,
        # the baked AO colours (bake_ao); older Blender versions call this export_colors
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_colors=True,
    )
    known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in wanted.items() if k in known})
    tris = sum(len(p.vertices) - 2 for ob in bpy.data.collections[collection_name].all_objects
               if ob.type == "MESH" for p in ob.data.polygons)
    print(f"[avlib] {collection_name}: {os.path.getsize(path) / 1024:.0f} KB, ~{tris} triangles -> {path}")
    return path
