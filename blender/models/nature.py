"""
The island's plants and rocks, all in one file: nature.glb.

  Oak_A, Oak_B     broad trees with puffy crowns   Oak_Blossom   the same idea in pink
  Pine_A, Pine_B   firs with soft drooping skirts  Palm_A, Palm_B  leaning palms with coconuts
  Bush_A, _B, _C   plain, with berries, with flowers
  Rock_A, _B, _C   chunky rounded boulders, mossy on top
  Stump            Mushrooms_A, Mushrooms_B

Simple version: each plant is ONE mesh. All its colours are painted onto the corners
(leaves lighter where the sun hits, darker below), so the game can stamp out 30 oaks as
copies of the same mesh in a single draw call. See frontend/src/world/forest.js.

How a crown is made: a dozen balls are scattered over an egg shape, melted into one
smooth cloud (voxel remesh), then pressed with small waves so it looks like foliage.

They stand in a row here so you can see them; the game ignores where they stand.
"""

import math
import random

import avlib as L
import bpy
from avlib import on
from mathutils import Vector, noise

ANIMATED = False
AO_DISTANCE = 0.9
EXPORTS = [("Nature", "nature.glb")]

GREEN = ("#2f8a45", "#57b84f", "#a5e06a")  # shade, middle, sunlit
GREEN_WARM = ("#3b8f3a", "#74c04a", "#c3e86b")
PINK = ("#d9588f", "#f58ab4", "#ffd0e0")
FIR = ("#1d7040", "#3a9a50", "#9bdc74")
BARK = ("#5f3b28", "#8a5b3c", "#b07f56")
ROCK = ("#8b879b", "#aeaaba", "#d6d3de")
MOSS = "#7fbf55"


# ---------------------------------------------------------------------------
# Painting
# ---------------------------------------------------------------------------

def shade3(cols, t):
    """Blend shade -> middle -> sunlit for t = 0..1."""
    return L.mix(cols[0], cols[1], t * 2) if t < 0.5 else L.mix(cols[1], cols[2], t * 2 - 1)


def foliage(cols, z0, z1):
    """Leaves: darker low down and underneath, lighter up high and where they face the sky."""
    def paint(co, n):
        high = (co.z - z0) / (z1 - z0)
        speck = noise.noise(co * 3.1) * 0.12
        return shade3(cols, max(0.0, min(1.0, 0.16 + 0.42 * high + 0.34 * n.z + speck)))
    return paint


def bark(co, n):
    """Bark: soft vertical streaks."""
    a = math.atan2(co.y, co.x)
    return shade3(BARK, 0.42 + 0.3 * math.sin(a * 5 + co.z * 1.3) * 0.6 + 0.18 * noise.noise(co * 4))


# ---------------------------------------------------------------------------
# Shapes
# ---------------------------------------------------------------------------

def modify(ob, kind, **settings):
    """Add a modifier and apply it."""
    mod = ob.modifiers.new(kind, kind)
    for k, v in settings.items():
        setattr(mod, k, v)
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return ob


def melt(name, balls, material, voxel=0.11, tris=2000, waves=0.05, freq=2.6):
    """Melt overlapping balls [(x, y, z, r), ...] into one smooth, slightly leafy cloud."""
    parts = [L.sphere(f"{name}{i}", r, material, loc=(x, y, z), seg=(20, 12)) for i, (x, y, z, r) in enumerate(balls)]
    bpy.context.view_layer.update()
    for p in parts:
        p.data.transform(p.matrix_basis)
        p.matrix_basis.identity()
    ob = parts[0]
    with bpy.context.temp_override(active_object=ob, object=ob, selected_objects=parts, selected_editable_objects=parts):
        bpy.ops.object.join()
    ob.name = name
    modify(ob, "REMESH", mode="VOXEL", voxel_size=voxel, use_smooth_shade=True)
    modify(ob, "SMOOTH", factor=0.5, iterations=3)
    # Leafy bumps: round "scales" pushed out of the surface.
    me = ob.data
    normals = [n.vector.copy() for n in me.vertex_normals]
    for v, n in zip(me.vertices, normals):
        d = noise.voronoi(v.co * freq)[0][0]  # distance to the nearest random point: 0 = middle of a tuft
        v.co += n * waves * (1.0 - 2.2 * d)
    modify(ob, "SMOOTH", factor=0.4, iterations=1)
    modify(ob, "TRIANGULATE")
    now = len(me.polygons)
    if now > tris:
        modify(ob, "DECIMATE", ratio=tris / now)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def leaves(name, ob, rng, n, size, cols, z0, z1, m):
    """Real little leaves standing out of a melted cloud, so it reads as foliage, not clay.
    Each one is a pointed, slightly folded leaf (2 triangles) growing out of the surface."""
    import bmesh
    bm = bmesh.new()
    layer = bm.verts.layers.float_color.new("Tint")
    base = foliage(cols, z0, z1)
    spots = [v for v in ob.data.vertices if v.normal.z > -0.45]
    for v in rng.sample(spots, min(n, len(spots))):
        out = v.normal.copy()
        # along the surface, a bit downhill, like overlapping shingles
        side = out.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 0.05 else Vector((1, 0, 0))
        down = side.cross(out).normalized()
        if down.z > 0:
            down = -down
        turn = rng.uniform(-0.9, 0.9)
        fwd = (down * math.cos(turn) + side * math.sin(turn) + out * rng.uniform(0.45, 0.85)).normalized()
        wide = fwd.cross(out).normalized()
        k = size * rng.uniform(0.75, 1.25)
        p = v.co - out * 0.02
        c = [min(1.0, x * rng.uniform(1.0, 1.35)) for x in base(v.co, out)] + [1.0]
        stem, tip = p, p + fwd * k * 1.15 + out * k * 0.06
        left, right = p + fwd * k * 0.5 + wide * k * 0.36, p + fwd * k * 0.5 - wide * k * 0.36
        vs = [bm.verts.new(q) for q in (stem, left, tip, right)]
        for q in vs:
            q[layer] = c
        bm.faces.new((vs[0], vs[1], vs[2]))  # two halves, folded along the middle
        bm.faces.new((vs[0], vs[2], vs[3]))
    leaf = L._finish(name, bm, m["leaf"], (0, 0, 0), (0, 0, 0), 1.0)
    # light them like the crown they sit on, whichever way each leaf is folded
    from mathutils.kdtree import KDTree
    tree = KDTree(len(ob.data.vertices))
    for v in ob.data.vertices:
        tree.insert(v.co, v.index)
    tree.balance()
    near = [ob.data.vertices[tree.find(v.co)[1]].normal for v in leaf.data.vertices]
    leaf.data.normals_split_custom_set_from_vertices([(n * 0.75 + v.normal * 0.25).normalized() for n, v in zip(near, leaf.data.vertices)])
    return leaf


def crown(rng, centre, size, n, r0, r1):
    """Balls spread evenly over an egg (a spiral), a bit random, plus one big one inside."""
    cx, cy, cz = centre
    balls = [(cx, cy, cz, min(size) * 0.82)]
    for i in range(n):
        up = 1 - 1.72 * (i + 0.5) / n  # 1 = top ... -0.72: the underside stays open
        around = i * 2.39996 + rng.uniform(-0.25, 0.25)
        ring = math.sqrt(1 - up * up)
        balls.append((cx + math.cos(around) * ring * size[0], cy + math.sin(around) * ring * size[1],
                      cz + up * size[2], rng.uniform(r0, r1)))
    return balls


def trunk(name, pts, r0, r1, m, roots=5, flare=1.9, rng=None):
    """A bent trunk that widens into a few roots at the ground."""
    L.tint(L.tube(name, pts, r0, m, seg=10, per=5, r_end=r1), bark)
    for i in range(roots):
        a = L.TAU * (i + (rng.uniform(-0.2, 0.2) if rng else 0)) / roots
        c, s = math.cos(a), math.sin(a)
        L.tint(L.tube(f"{name}_Root{i}", [(c * r0 * 0.35, s * r0 * 0.35, r0 * 1.7), (c * r0 * 0.95, s * r0 * 0.95, r0 * 0.55),
                                          (c * r0 * flare, s * r0 * flare, -0.04)], r0 * 0.42, m, seg=7, per=3, r_end=r0 * 0.2), bark)


# ---------------------------------------------------------------------------
# Trees
# ---------------------------------------------------------------------------

def oak(m, seed, cols, size=(1.35, 1.3, 1.0), n=13, lean=0.12, fruit=None):
    rng = random.Random(seed)
    trunk("Trunk", [(0, 0, -0.05), (0.02, 0, 0.7), (lean * 0.7, 0.04, 1.5), (lean * 1.6, 0, 2.5)], 0.3, 0.17, m["bark"], rng=rng)
    for i, (a, z) in enumerate(((0.6, 1.35), (2.7, 1.55), (4.6, 1.45))):  # forks that reach into the crown
        c, s = math.cos(a), math.sin(a)
        L.tint(L.tube(f"Fork{i}", [(lean * 0.6, 0, z), (c * 0.42, s * 0.42, z + 0.45), (c * 0.85, s * 0.85, z + 1.0)], 0.12, m["bark"],
                      seg=7, per=3, r_end=0.06), bark)
    z = 2.95
    ob = melt("Crown", crown(rng, (lean, 0, z), size, n, 0.6, 0.86), m["leaf"], tris=1500)
    lo, hi = z - size[2] - 0.6, z + size[2] + 0.7
    L.tint(ob, foliage(cols, lo, hi))
    leaves("Leaves", ob, rng, 380, 0.26, cols, lo, hi, m)
    if fruit:  # apples peeking out of the leaves
        spots = [v for v in ob.data.vertices if -0.35 < v.normal.z < 0.5]
        for i, v in enumerate(rng.sample(spots, 9)):
            L.sphere(f"Fruit{i}", 0.1, m[fruit], loc=v.co + v.normal * 0.03, seg=(10, 7))


def skirt(name, R, h, z, lobes, m, phase, thick=0.11, cols=FIR):
    """One soft drooping tier of a fir: a cone whose rim is scalloped and curls down."""
    import bmesh
    seg = lobes * 5
    # side profile from the tip to the rim, then back underneath: (how far out 0..1, height)
    prof = [(0.05, h), (0.3, h * 0.66), (0.58, h * 0.36), (0.82, h * 0.14), (0.96, -0.02), (1.0, -thick * 0.7),
            (0.93, -thick * 1.15), (0.6, h * 0.1 - thick), (0.15, h * 0.3)]
    bm = bmesh.new()
    rings = []
    for k, (out, y) in enumerate(prof):
        ring = []
        for i in range(seg):
            a = L.TAU * i / seg
            wave = abs(math.cos((a + phase) * lobes / 2)) ** 0.8  # 1 = middle of a lobe, 0 = the notch
            grip = out ** 2.2  # the scallops fade out towards the trunk
            r = R * out * (1 - 0.2 * grip * (1 - wave))
            sag = -0.16 * R * grip * wave + 0.05 * math.sin(a * 2 + phase * 3) * grip
            ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, y + sag)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new((a[i], b[i], b[(i + 1) % seg], a[(i + 1) % seg]))
    bm.faces.new(rings[0])
    ob = L._finish(name, bm, m["leaf"], (0, 0, z), (0, 0, 0), 1.0)

    def paint(co, n):
        out = math.hypot(co.x, co.y) / R
        # bright where the lobes catch the sun, dark in the notches and underneath
        a = math.atan2(co.y, co.x)
        lobe = abs(math.cos((a + phase) * lobes / 2))
        return shade3(cols, 0.12 + 0.5 * out * lobe * (n.z > -0.1) + 0.26 * max(0.0, n.z))
    return L.tint(ob, paint)


def pine(m, seed, tiers=5, R=1.42, top=4.7):
    rng = random.Random(seed)
    trunk("Trunk", [(0, 0, -0.05), (0, 0, 0.6), (0, 0, 1.5)], 0.23, 0.16, m["bark"], rng=rng, roots=4, flare=1.7)
    z = 1.0
    step = (top - 1.0 - 0.75) / (tiers - 1)
    for i in range(tiers):
        k = i / (tiers - 1)
        skirt(f"Skirt{i}", R * (1 - 0.7 * k), 1.25 - 0.35 * k, z + step * i, 9 - i, m, rng.uniform(0, 6))
    L.tint(L.lathe("Tip", L.fillet([(0.1, 0, 0), (0.05, 0.2, 0.05), (0, 0.26, 0)]), m["leaf"], loc=(0, 0, top - 0.02), seg=10), lambda co, n: FIR[2])


def frond(name, length, width, az, lift, m, rng):
    """A thick palm leaf: arches up, droops at the end, folded along the middle, toothed edges."""
    import bmesh
    bm = bmesh.new()
    n = 12
    rows = []
    c, s = math.cos(az), math.sin(az)
    for i in range(n + 1):
        t = i / n
        out = length * (t - 0.12 * t * t)
        up = length * (lift * t - (0.62 + lift * 0.55) * t * t)
        half = width * (math.sin(math.pi * min(1, 0.1 + t * 0.92)) ** 0.7) * (1.0 if i % 2 else 0.66)  # teeth
        back = -0.1 * length / n * 6 * (i % 2)  # teeth point outwards
        rows.append([Vector((out + (-back if j else 0) * 0.5, side * half, up - abs(side) * half * 0.55 + dz))
                     for j, (side, dz) in enumerate(((0, 0.035), (1, 0.0), (0, -0.03), (-1, 0.0)))])
    vs = [[bm.verts.new((v.x * c - v.y * s, v.x * s + v.y * c, v.z)) for v in row] for row in rows]
    for a, b in zip(vs, vs[1:]):
        for j in range(4):
            bm.faces.new((a[j], b[j], b[(j + 1) % 4], a[(j + 1) % 4]))
    bm.faces.new(vs[0])
    bm.faces.new(vs[-1])
    for a, b in zip(vs, vs[1:]):  # a crisp rim, so the top stays sunny and the underside dark
        for j in (1, 3):
            bm.edges.get((a[j], b[j])).smooth = False
    cols = GREEN_WARM if rng.random() < 0.5 else GREEN

    def paint(co, nrm):
        t = math.hypot(co.x, co.y) / length
        return shade3(cols, 0.42 + 0.42 * t + 0.12 * abs(nrm.z))
    return L._finish(name, bm, m["leaf"], (0, 0, 0), (0, 0, 0), 1.0), paint


def palm(m, seed, bend=1.0, top=3.9):
    rng = random.Random(seed)
    path = [(0, 0, -0.08), (0.06 * bend, 0, 0.9), (0.35 * bend, 0, 2.0), (0.8 * bend, 0, 3.0), (1.25 * bend, 0, top)]
    L.tint(L.tube("Trunk", path, 0.23, m["bark"], seg=12, per=6, r_end=0.14), lambda co, n: shade3(BARK, 0.62 + 0.25 * math.sin(co.z * 16)))
    curve = L._catmull(path, per=4)
    for i, p in enumerate(curve[1:-1]):  # rings left by old leaves
        k = i / len(curve)
        d = (curve[i + 2] - curve[i]).normalized()
        L.tint(L.torus(f"Ring{i}", 0.225 - 0.085 * k, 0.04, m["bark"], loc=p, rot=(0, math.degrees(math.atan2(d.x, d.z)), 0), seg=12, rseg=6),
               lambda co, n: BARK[2])
    tip = Vector(path[-1])
    for i in range(9):
        ob, paint = frond(f"Frond{i}", rng.uniform(1.65, 2.05), 0.33, L.TAU * i / 9 + rng.uniform(-0.15, 0.15), (0.62, 0.25, 0.95)[i % 3], m, rng)
        L.tint(ob, paint)
        ob.location = tip + Vector((0, 0, 0.05))
    for i in range(4):
        a = L.TAU * i / 4 + 0.4
        L.sphere(f"Nut{i}", 0.155, m["nut"], loc=tip + Vector((math.cos(a) * 0.2, math.sin(a) * 0.2, -0.14)), seg=(12, 8))


# ---------------------------------------------------------------------------
# Low things
# ---------------------------------------------------------------------------

def bush(m, seed, balls, cols=GREEN, extra=None):
    rng = random.Random(seed)
    ob = melt("Body", balls, m["leaf"], voxel=0.075, tris=700, waves=0.045, freq=3.6)
    for v in ob.data.vertices:  # sit flat on the ground
        v.co.z = max(v.co.z, -0.03)
    top = max(v.co.z for v in ob.data.vertices)
    L.tint(ob, foliage(cols, -0.25, top))
    leaves("Sprigs", ob, rng, 170, 0.18, cols, -0.25, top, m)
    if not extra:
        return
    taken = []
    for v in rng.sample(list(ob.data.vertices), len(ob.data.vertices)):
        if len(taken) >= extra[1] or v.normal.z < 0.1 or any((v.co - t).length < 0.24 for t in taken):
            continue
        taken.append(v.co.copy())
        k = len(taken)
        if extra[0] == "berry":
            L.sphere(f"Berry{k}", 0.055, m["red"], loc=v.co + v.normal * 0.02, seg=(8, 6))
        else:  # a five-petal flower lying on the leaves
            rot = v.normal.to_track_quat("Z", "Y").to_euler()
            f = L.Frame(v.co + v.normal * 0.03, [math.degrees(a) for a in rot])
            key = ("white", "yellow", "lilac")[k % 3]
            for j in range(5):
                a = L.TAU * j / 5
                L.blob(f"Petal{k}_{j}", (0.045, 0.032, 0.014), m[key], loc=f.p(math.cos(a) * 0.055, math.sin(a) * 0.055, 0), rot=f.r(0, 0, math.degrees(a)), seg=(8, 4))
            L.sphere(f"Heart{k}", 0.03, m["orange" if key == "yellow" else "yellow"], loc=f.p(0, 0, 0.012), seg=(8, 4))


def boulder(name, m, rng, loc, size, moss=0.0):
    """A chunky stone: the hull of a few random points, with wide soft edges."""
    import bmesh
    bm = bmesh.new()
    n = 16
    for i in range(n):  # spread evenly over a ball (a spiral), then nudged
        up = 1 - 2 * (i + 0.5) / n
        a = i * 2.39996 + rng.uniform(-0.3, 0.3)
        ring = math.sqrt(1 - up * up)
        k = rng.uniform(0.9, 1.1)
        bm.verts.new((math.cos(a) * ring * k * size[0], math.sin(a) * ring * k * size[1], up * k * size[2]))
    hull = bmesh.ops.convex_hull(bm, input=bm.verts)
    junk = {g for k in ("geom_interior", "geom_unused") for g in hull[k] if isinstance(g, bmesh.types.BMVert)}
    bmesh.ops.delete(bm, geom=list(junk), context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(16), verts=bm.verts, edges=bm.edges)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(size) * 0.2, segments=3, profile=0.55, affect="EDGES", clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    ob = L._finish(name, bm, m["rock"], loc, (0, 0, rng.uniform(0, 360)), 1.0)
    modify(ob, "WEIGHTED_NORMAL", weight=80)

    def paint(co, n):
        base = shade3(ROCK, 0.4 + 0.38 * n.z + 0.16 * noise.noise(co * 2.2))
        high = co.z / size[2]
        if moss and n.z > 0.45 and high > 0.45 - moss + 0.35 * noise.noise(co * 3.5):
            return L.mix(MOSS, "#a9d96a", 0.5 + noise.noise(co * 5))
        return base
    return L.tint(ob, paint)


def rocks(m, seed, stones):
    rng = random.Random(seed)
    for i, (x, y, z, sx, sy, sz, moss) in enumerate(stones):
        boulder(f"Stone{i}", m, rng, (x, y, z), (sx, sy, sz), moss)


def stump(m):
    L.tint(L.lathe("Side", L.fillet([(0.47, -0.05, 0), (0.42, 0.25, 0.1), (0.4, 0.52, 0.05), (0.36, 0.56, 0.02), (0, 0.56, 0)]), m["bark"], seg=22), bark)
    for i in range(6):
        a = L.TAU * i / 6 + 0.3
        c, s = math.cos(a), math.sin(a)
        L.tint(L.tube(f"Root{i}", [(c * 0.33, s * 0.33, 0.3), (c * 0.5, s * 0.5, 0.1), (c * 0.72, s * 0.72, -0.05)], 0.12, m["bark"], seg=7, per=3, r_end=0.05), bark)
    L.cyl("Cut", 0.35, 0.04, m["wood"], loc=(0, 0, 0.565), seg=22)
    for r in (0.28, 0.2, 0.11):
        L.torus(f"RingLine{r}", r, 0.011, m["ring"], loc=(0.01, 0, 0.587), flat=0.5, seg=20, rseg=5)
    L.blob("Shoot", (0.13, 0.06, 0.03), m["leafy"], loc=(0.42, -0.12, 0.45), rot=(0, -30, -15), seg=(10, 5))
    L.blob("Shoot2", (0.1, 0.05, 0.025), m["leafy"], loc=(0.36, -0.24, 0.5), rot=(0, -45, -50), seg=(10, 5))


def mushrooms(m, seed, spots, key="red"):
    rng = random.Random(seed)
    for i, (x, y, h, r) in enumerate(spots):
        lean = rng.uniform(-10, 10)
        f = L.Frame((x, y, 0), (lean, rng.uniform(-10, 10), 0))
        L.lathe(f"Stem{i}", L.fillet([(0, -0.03, 0), (r * 0.5, -0.03, 0.03), (r * 0.34, h * 0.6, 0.1), (r * 0.42, h, 0), (0, h, 0)]), m["cream"], loc=f.p(), rot=f.r(), seg=12)
        L.lathe(f"Cap{i}", L.fillet([(0, h - 0.01, 0), (r * 0.8, h - 0.03, 0.02), (r, h + r * 0.08, r * 0.14), (r * 0.72, h + r * 0.62, r * 0.4), (0, h + r * 0.86, 0)], steps=4),
                m[key], loc=f.p(), rot=f.r(), seg=18)
        for k in range(6):  # white spots on the dome
            a = L.TAU * k / 5 + i
            out, up = (0.0, 0.85) if k == 5 else (0.62, 0.58)
            L.blob(f"Spot{i}_{k}", (r * 0.15, r * 0.15, r * 0.07), m["white"], loc=f.p(math.cos(a) * r * out, math.sin(a) * r * out, h + r * up),
                   rot=f.r(0, 0 if k == 5 else 42, math.degrees(a)), seg=(8, 4))


def materials():
    return dict(
        leaf=L.mat("Nature_Leaf", GREEN[1], rough=0.7), leafy=L.mat("Nature_Shoot", "#7bc954", rough=0.7),
        bark=L.mat("Nature_Bark", BARK[1], rough=0.8), rock=L.mat("Nature_Rock", ROCK[1], rough=0.8),
        wood=L.mat("Nature_Cut", "#eccb98", rough=0.7), ring=L.mat("Nature_Ring", "#b98458", rough=0.7),
        nut=L.mat("Nature_Nut", "#6b4a2b", rough=0.6), red=L.mat("Nature_Red", "#e5484d", rough=0.5),
        white=L.mat("Nature_White", "#fffaf0", rough=0.6), cream=L.mat("Nature_Cream", "#f7ead0", rough=0.7),
        yellow=L.mat("Nature_Yellow", "#ffd23f", rough=0.6), lilac=L.mat("Nature_Lilac", "#c4a5ff", rough=0.6),
        orange=L.mat("Nature_Orange", "#fb923c", rough=0.6),
    )


PLANTS = {
    "Oak_A": lambda m: oak(m, 3, GREEN),
    "Oak_B": lambda m: oak(m, 11, GREEN_WARM, size=(1.15, 1.2, 1.25), n=14, lean=-0.1, fruit="red"),
    "Oak_Blossom": lambda m: oak(m, 23, PINK, size=(1.4, 1.35, 0.9), n=14, lean=0.2),
    "Pine_A": lambda m: pine(m, 5),
    "Pine_B": lambda m: pine(m, 8, tiers=4, R=1.5, top=4.0),
    "Palm_A": lambda m: palm(m, 2),
    "Palm_B": lambda m: palm(m, 6, bend=0.55, top=4.3),
    "Bush_A": lambda m: bush(m, 1, [(0, 0, 0.35, 0.52), (0.5, 0.1, 0.25, 0.4), (-0.42, 0.18, 0.24, 0.38), (0.05, -0.4, 0.2, 0.36)]),
    "Bush_B": lambda m: bush(m, 2, [(0, 0, 0.42, 0.55), (0.45, -0.2, 0.22, 0.36), (-0.4, -0.15, 0.26, 0.4)], GREEN_WARM, ("berry", 16)),
    "Bush_C": lambda m: bush(m, 3, [(-0.2, 0, 0.3, 0.46), (0.35, 0.05, 0.36, 0.5), (0.0, -0.35, 0.2, 0.36), (0.75, -0.1, 0.18, 0.3)], GREEN, ("flower", 13)),
    "Rock_A": lambda m: rocks(m, 4, [(0, 0, 0.16, 0.72, 0.6, 0.5, 0.35), (0.8, -0.25, 0.08, 0.34, 0.3, 0.26, 0)]),
    "Rock_B": lambda m: rocks(m, 9, [(0, 0, 0.2, 0.62, 0.66, 0.62, 0)]),
    "Rock_C": lambda m: rocks(m, 15, [(0, 0, 0.12, 0.7, 0.55, 0.42, 0.5), (-0.62, -0.3, 0.1, 0.38, 0.36, 0.34, 0), (0.45, -0.5, 0.03, 0.22, 0.2, 0.17, 0)]),
    "Stump": stump,
    "Mushrooms_A": lambda m: mushrooms(m, 1, [(0, 0, 0.3, 0.24), (0.3, -0.12, 0.18, 0.16), (-0.22, -0.2, 0.13, 0.12)]),
    "Mushrooms_B": lambda m: mushrooms(m, 2, [(0, 0, 0.22, 0.2), (-0.28, 0.08, 0.34, 0.17), (0.2, -0.22, 0.12, 0.11), (0.24, 0.2, 0.15, 0.13)], key="orange"),
}


def far_copy(ob):
    """The same part with far fewer triangles, for plants that are a long way off: leaves
    are thinned out and grown a little, everything else is melted down to about a third."""
    import bmesh
    far = ob.copy()
    far.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(far)
    if ob.name.split(".")[1] in ("Leaves", "Sprigs"):
        bm = bmesh.new()
        bm.from_mesh(far.data)
        bm.verts.ensure_lookup_table()
        for k in range(0, len(bm.verts), 4):  # each leaf is 4 corners, the first is its stem
            stem = bm.verts[k].co.copy()
            for j in range(1, 4):
                bm.verts[k + j].co = stem + (bm.verts[k + j].co - stem) * 1.35
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.index // 4) % 3], context="VERTS")
        bm.to_mesh(far.data)
        bm.free()
    elif len(far.data.polygons) > 60:
        mod = far.modifiers.new("Melt", "DECIMATE")
        mod.ratio = 0.33
        me = bpy.data.meshes.new_from_object(far.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        far.modifiers.clear()
        far.data = me
    bpy.context.scene.collection.objects.unlink(far)
    return far


FAR = ("Oak", "Pine", "Palm", "Bush")  # these also get a light "<name>_Far" version
FAR_AWAY = 12.0  # they stand in a second row behind the first


def build(join=True):
    coll = L.fresh_collection("Nature")
    m = materials()
    nodes = {}
    x = 0.0
    for name, make in PLANTS.items():
        have = set(coll.objects)
        with on(name):
            make(m)
        x += 2.4 if "_" in name and name[:4] in ("Oak_", "Pine", "Palm") else 1.5
        for ob in set(coll.objects) - have:
            ob.location.x += x
            ob.name = f"{name}.{ob.name}"
        nodes[name] = ((x, 0, 0), None)
        if name.startswith(FAR):
            for ob in set(coll.objects) - have:
                far = far_copy(ob)
                far.name = ob.name.replace(name, f"{name}_Far", 1)
                far.location.y += FAR_AWAY
                far["av_bone"] = f"{name}_Far"
                coll.objects.link(far)
            nodes[f"{name}_Far"] = ((x, FAR_AWAY, 0), None)
        x += 2.4 if name[:4] in ("Oak_", "Pine", "Palm") else 1.0
    # join=False: parts keep their hand-painted colours until avlib.flatten() joins them
    L.assemble_nodes("Nature", nodes, join=False)
