"""
Everything that stands in the four agents' yards, in one file: yards.glb.

  Planner     War Room: a roofed task board with pinned notes, a war table with a model of
              the island and a little pawn per agent, a barrel of rolled-up plans
  Researcher  Library: a tower of giant books, a brass telescope on a tripod, a globe,
              plus the books and the magnifier that fly while it searches the web
  Analyst     Lab: a chunky computer with a big screen, a chemistry bench, a toolbox
  Writer      Cottage: a giant pencil, an ink bottle with a quill, a letterbox, a paper pile

Parts the game moves are separate nodes (Scope, Globe, Orbit, Magnifier, Pencil, MailFlag,
Paper_0..5) and Chart_Screen only marks where the live chart goes. world/yards.js looks
them up by name. Positions below are game positions: at(x, z) = metres right of and in
front of the building's centre, seen from the plaza.
"""

import math

import avlib as L
import bpy
from avlib import on

ANIMATED = False
AO_DISTANCE = 0.45
AO_LIFT = 0.62
EXPORTS = [("Yards", "yards.glb")]


def at(x, z, turn=0.0, y=0.0, parent=None):
    """A frame at a game position (the game's z points at the plaza: Blender's -Y). turn in degrees."""
    return L.Frame((x, -z, y), (0, 0, turn), parent)


def materials():
    A = L.AGENT_COLORS
    return dict(
        planner=L.mat("Planner_Body", A["Planner"], rough=0.45), planner2=L.mat("Planner_Deep", "#6d3fd6", rough=0.5),
        teal=L.mat("Researcher_Body", A["Researcher"], rough=0.4), teal2=L.mat("Researcher_Deep", "#0e7490", rough=0.45),
        amber=L.mat("Analyst_Body", A["Analyst"], rough=0.4), amber2=L.mat("Analyst_Deep", "#c2410c", rough=0.45),
        blue=L.mat("Writer_Body", A["Writer"], rough=0.4), blue2=L.mat("Writer_Deep", "#1e40af", rough=0.45),
        wood=L.mat("Yard_Wood", "#b98458", rough=0.7), wood2=L.mat("Yard_DarkWood", "#8a5a3b", rough=0.75), wood3=L.mat("Yard_PaleWood", "#e6c79a", rough=0.7),
        cork=L.mat("Yard_Cork", "#f3e3c3", rough=0.85), paper=L.mat("AV_Paper", "#fffdf5", rough=0.75), page=L.mat("Yard_Page", "#efe3c8", rough=0.8),
        ink=L.mat("AV_Ink", L.INK, rough=0.5), dark=L.mat("Yard_Dark", L.DARK, rough=0.5), line=L.mat("Yard_Line", "#8d86a5", rough=0.7),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3), brass=L.mat("Yard_Brass", "#e0a93b", rough=0.28, metal=0.6), metal=L.mat("AV_Metal", L.METAL, rough=0.3, metal=0.6),
        white=L.mat("AV_White", L.WHITE, rough=0.4), red=L.mat("AV_Red", L.RED, rough=0.4), green=L.mat("AV_Green", "#22c55e", rough=0.45),
        pink=L.mat("Yard_Pink", "#ff7eb6", rough=0.5), yellow=L.mat("Yard_Yellow", "#fde047", rough=0.5),
        n_yellow=L.mat("Note_Yellow", "#fde68a", rough=0.8), n_blue=L.mat("Note_Blue", "#a5f3fc", rough=0.8), n_green=L.mat("Note_Green", "#bbf7d0", rough=0.8), n_pink=L.mat("Note_Pink", "#fbcfe8", rough=0.8),
        sea=L.mat("Yard_Sea", "#4cc3e8", rough=0.35), land=L.mat("Yard_Land", "#7cc95e", rough=0.7), sand=L.mat("Yard_Sand", "#f3d9a0", rough=0.8),
        stone=L.mat("AV_Stone", "#b7b1a8", rough=0.8),
        glass=L.mat("Yard_Glass", "#d8f3ff", rough=0.05, alpha=0.38), lens=L.mat("Yard_Lens", "#9be4ff", rough=0.08, emit=0.35),
        l_green=L.mat("Liquid_Green", "#22c55e", emit=0.9), l_pink=L.mat("Liquid_Pink", "#ec4899", emit=0.9), l_blue=L.mat("Liquid_Blue", "#3b82f6", emit=0.9),
        stripe=L.mat("Yard_Stripe", "#fbc02d", rough=0.5),
    )


def label(name, text, size, material, loc, rot, depth=0.012):
    """Raised lettering (Blender's own font), centred on loc and facing the front."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y, cu.resolution_u = text, size, depth, "CENTER", "CENTER", 2
    cu.offset = size * 0.022  # a little bolder
    tmp = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return L._finish(name, bm, material, loc, rot, 1.0, smooth=False)


# ---------------------------------------------------------------------------
# Planner
# ---------------------------------------------------------------------------

def task_board(m, f):
    for sx in (-1, 1):
        L.tube(f"Post{sx}", [f.p(sx * 1.32, 0, -0.05), f.p(sx * 1.32, 0, 2.95)], 0.085, m["wood2"], seg=10)
        L.cyl(f"Foot{sx}", 0.15, 0.22, m["stone"], loc=f.p(sx * 1.32, 0, 0.09), rot=f.r(), seg=12)
    L.rbox("Frame", (2.6, 0.12, 1.72), m["wood"], loc=f.p(0, 0, 1.86), rot=f.r(), r=0.05, steps=2)
    L.rbox("Cork", (2.42, 0.06, 1.54), m["cork"], loc=f.p(0, -0.06, 1.86), rot=f.r(), r=0.02, steps=1)
    # a little tiled roof, like a village notice board
    for side in (-1, 1):
        r = L.Frame((0, side * 0.24, 2.98), (side * -34, 0, 0), f)
        L.rbox(f"Roof{side}", (3.05, 0.62, 0.07), m["planner2"], loc=r.p(), rot=r.r(), r=0.03, steps=1)
        for row in range(2):
            for k in range(8):
                L.blob(f"Tile{side}_{row}_{k}", (0.185, 0.17, 0.035), m["planner" if (k + row) % 2 else "planner2"],
                       loc=r.p(-1.33 + k * 0.38, side * (0.17 - 0.3 * row), 0.05 + 0.02 * row), rot=r.r(), e=(0.6, 0.5), seg=(10, 4))
    L.tube("Ridge", [f.p(-1.55, 0, 3.17), f.p(1.55, 0, 3.17)], 0.07, m["planner"], seg=10)
    for sx in (-1, 1):
        L.sphere(f"RidgeBall{sx}", 0.1, m["gold"], loc=f.p(sx * 1.58, 0, 3.17))
    # three columns, headings and pinned notes with a curled corner
    for k, (text, key) in enumerate((("TO DO", "planner"), ("DOING", "amber"), ("DONE", "green"))):
        x = -0.79 + k * 0.79
        L.rbox(f"Head{k}", (0.68, 0.04, 0.23), m[key], loc=f.p(x, -0.1, 2.47), rot=f.r(), r=0.05, steps=2)
        label(f"Text{k}", text, 0.15, m["paper"], f.p(x, -0.128, 2.47), f.r(90, 0, 0))
        if k:
            L.rbox(f"Divide{k}", (0.02, 0.02, 1.36), m["wood3"], loc=f.p(x - 0.395, -0.095, 1.84), rot=f.r(), r=0.0)
    notes = [(0, 0, "n_yellow", -4), (0, 1, "n_pink", 3), (1, 0, "n_blue", 5), (2, 0, "n_green", -3), (2, 1, "n_green", 4)]
    for i, (col, row, key, tilt) in enumerate(notes):
        n = L.Frame((-0.79 + col * 0.79, -0.1, 2.06 - row * 0.52), (0, tilt, 0), f)
        w = 0.24
        L.slab(f"Note{i}", [(-w, -w), (w * 0.55, -w), (w, -w * 0.55), (w, w), (-w, w)], 0.018, m[key], loc=n.p(), rot=n.r(90, 0, 0))
        L.slab(f"Curl{i}", [(0, 0), (w * 0.45, w * 0.45), (0, w * 0.45)], 0.012, m["paper"], loc=n.p(w * 0.55, -0.035, -w), rot=n.r(72, 0, 0))
        for j in range(3):
            L.rbox(f"Line{i}_{j}", (0.3 - 0.1 * (j == 2), 0.01, 0.024), m["line"], loc=n.p(-0.02 - 0.05 * (j == 2), -0.013, 0.07 - j * 0.085), rot=n.r(), r=0.0)
        L.sphere(f"Pin{i}", 0.035, m["red" if i % 2 else "blue"], loc=n.p(0, -0.035, w * 0.8), seg=(10, 6))
        if col == 2:  # a tick on finished notes
            L.tube(f"Tick{i}", [n.p(0.06, -0.022, -0.13), n.p(0.105, -0.022, -0.17), n.p(0.19, -0.022, -0.05)], 0.018, m["green"], seg=6, per=2)


def war_table(m, f):
    L.lathe("TableTop", L.fillet([(0, 0.86, 0), (0.95, 0.86, 0.03), (1.05, 0.93, 0.05), (1.05, 1.03, 0.04), (0.95, 1.03, 0.01), (0.95, 0.985, 0), (0, 0.985, 0)]), m["wood"], loc=f.p(), seg=36)
    L.lathe("TableLeg", L.fillet([(0.5, 0, 0), (0.46, 0.1, 0.05), (0.18, 0.24, 0.1), (0.14, 0.6, 0.1), (0.3, 0.88, 0)]), m["wood2"], loc=f.p(), seg=20)
    L.cyl("TableSea", 0.945, 0.03, m["sea"], loc=f.p(0, 0, 0.99), bevel=0.0, seg=36)
    L.blob("TableSand", (0.66, 0.6, 0.05), m["sand"], loc=f.p(0, 0, 1.0), seg=(26, 6))
    L.blob("TableLand", (0.57, 0.52, 0.085), m["land"], loc=f.p(0, 0, 1.01), e=(0.6, 1), seg=(26, 8))
    L.cyl("TablePlaza", 0.13, 0.02, m["cork"], loc=f.p(0, 0, 1.1), seg=16)
    L.sphere("TableFountain", 0.045, m["sea"], loc=f.p(0, 0, 1.13), seg=(12, 8))
    for k, key in enumerate(("planner", "teal", "amber", "blue")):  # one pawn per agent
        a = math.radians(45 + 90 * k)
        x, y = 0.36 * math.cos(a), 0.33 * math.sin(a)
        L.lathe(f"Pawn{k}", L.fillet([(0, 0, 0), (0.075, 0, 0.02), (0.065, 0.04, 0.02), (0.026, 0.09, 0.03), (0.032, 0.17, 0), (0, 0.17, 0)]), m[key], loc=f.p(x, y, 1.08), seg=14)
        L.sphere(f"PawnHead{k}", 0.05, m[key], loc=f.p(x, y, 1.28), seg=(14, 8))
    for k, (x, y) in enumerate(((0.12, 0.3), (-0.3, 0.05), (0.2, -0.3))):
        L.lathe(f"TinyTree{k}", L.fillet([(0.055, 0, 0), (0, 0.15, 0)]), m["green"], loc=f.p(x, y, 1.08), seg=10)
    # a rolled map and a brass compass lying on the rim
    L.tube("MapRoll", [f.p(-0.98, -0.32, 1.09), f.p(-0.42, -0.86, 1.09)], 0.06, m["page"], seg=12)
    L.torus("MapBand", 0.062, 0.014, m["red"], loc=f.p(-0.7, -0.59, 1.09), rot=f.r(90, 0, -44 + 90), seg=14, rseg=6)
    L.cyl("Compass", 0.13, 0.05, m["brass"], loc=f.p(0.78, -0.42, 1.06), seg=20)
    L.cyl("CompassFace", 0.105, 0.012, m["paper"], loc=f.p(0.78, -0.42, 1.088), seg=20, bevel=0.0)
    L.slab("Needle", [(-0.018, 0), (0, -0.085), (0.018, 0), (0, 0.085)], 0.01, m["red"], loc=f.p(0.78, -0.42, 1.1), rot=f.r(0, 0, 30))


def plan_barrel(m, f):
    L.lathe("Barrel", L.fillet([(0, 0, 0), (0.27, 0, 0.02), (0.33, 0.3, 0.3), (0.28, 0.62, 0.02), (0.24, 0.62, 0.01), (0.24, 0.5, 0), (0, 0.5, 0)]), m["wood"], loc=f.p(), seg=22)
    for z, r in ((0.12, 0.3), (0.5, 0.31)):
        L.torus(f"Hoop{z}", r, 0.024, m["metal"], loc=f.p(0, 0, z), flat=1.6, seg=24, rseg=6)
    for k, (x, y, tx, ty, h, key) in enumerate(((-0.08, 0.05, -0.22, 0.1, 1.15, "page"), (0.1, 0.04, 0.24, 0.06, 1.05, "paper"), (0.0, -0.1, 0.04, -0.2, 0.98, "n_blue"))):
        L.tube(f"Plan{k}", [f.p(x, y, 0.3), f.p(tx, ty, h)], 0.065, m[key], seg=12, caps=False)
        L.cyl(f"PlanHole{k}", 0.042, 0.02, m["line"], loc=f.p(tx, ty, h + 0.0), rot=f.r((-ty + y) * 60, (tx - x) * 60, 0), seg=10, bevel=0.0)


# ---------------------------------------------------------------------------
# Researcher
# ---------------------------------------------------------------------------

def book(name, m, f, w, d, h, cover, band="gold", marker=None):
    """A closed book lying flat, its rounded spine facing the front (-Y)."""
    t = min(0.05, h * 0.16)
    L.rbox(f"{name}_Pages", (w - 0.1, d - 0.08, h - t), m["page"], loc=f.p(0, 0.02, 0), rot=f.r(), r=0.02, steps=1)
    for sz in (-1, 1):
        L.rbox(f"{name}_Cover{sz}", (w, d, t), m[cover], loc=f.p(0, 0, sz * (h - t) / 2), rot=f.r(), r=t * 0.45, steps=2)
    # the spine: a half-round bar along the front
    L.blob(f"{name}_Spine", (w / 2, 0.075, h / 2), m[cover], loc=f.p(0, -d / 2 + 0.02, 0), rot=f.r(), e=(0.35, 0.25), seg=(20, 8))
    for sx in (-1, 1):
        L.rbox(f"{name}_Band{sx}", (0.055, 0.03, h * 0.94), m[band], loc=f.p(sx * w * 0.36, -d / 2 - 0.045, 0), rot=f.r(), r=0.012, steps=1)
    L.rbox(f"{name}_Title", (w * 0.4, 0.02, h * 0.36), m["paper"], loc=f.p(0, -d / 2 - 0.05, 0), rot=f.r(), r=0.01, steps=1)
    for k in range(3):  # page edges
        L.rbox(f"{name}_Edge{k}", (w - 0.085, d - 0.07, 0.008), m["line"], loc=f.p(0, 0.025, (k - 1) * h * 0.2), rot=f.r(), r=0.0)
    if marker:
        L.slab(f"{name}_Marker", [(-0.05, 0), (0.05, 0), (0.05, -0.34), (0, -0.27), (-0.05, -0.34)], 0.012, m[marker], loc=f.p(w * 0.12, d / 2 + 0.01, -0.02), rot=f.r(-90, 0, 0))


def book_tower(m, f):
    z = 0.0
    for k, (w, d, h, key, turn, marker) in enumerate(((1.75, 1.25, 0.46, "red", -9, None), (1.62, 1.15, 0.38, "blue", 14, "yellow"), (1.5, 1.15, 0.44, "green", -5, None),
                                                      (1.45, 1.05, 0.34, "amber", 18, "red"), (1.3, 1.0, 0.4, "planner", -12, None))):
        book(f"Book{k}", m, L.Frame((0, 0, z + h / 2), (0, 0, turn), f), w, d, h, key, marker=marker)
        z += h
    # an open book on top, with a reading lamp leaning over it
    g = L.Frame((0, 0, z), (0, 0, 8), f)
    L.rbox("OpenCover", (1.0, 0.66, 0.035), m["teal2"], loc=g.p(0, 0, 0.03), rot=g.r(), r=0.015, steps=1)
    for sx in (-1, 1):
        L.blob(f"OpenPage{sx}", (0.25, 0.3, 0.075), m["paper"], loc=g.p(sx * 0.235, 0, 0.06), rot=g.r(0, sx * 5, 0), e=(0.5, 0.25), seg=(18, 6))
        for k in range(4):
            L.rbox(f"OpenLine{sx}_{k}", (0.32, 0.018, 0.008), m["line"], loc=g.p(sx * 0.235, 0.16 - k * 0.1, 0.137), rot=g.r(0, sx * 5, 0), r=0.0)


def telescope(m, f):
    hub = 1.62
    for k in range(3):
        a = math.radians(90 + 120 * k)
        c, s = math.cos(a), math.sin(a)
        L.tube(f"TriLeg{k}", [f.p(c * 0.07, s * 0.07, hub), f.p(c * 0.36, s * 0.36, 0.72), f.p(c * 0.62, s * 0.62, 0.02)], 0.052, m["wood2"], seg=9, per=3, r_end=0.036)
        L.sphere(f"TriFoot{k}", 0.055, m["brass"], loc=f.p(c * 0.63, s * 0.63, 0.04), seg=(10, 6))
        L.tube(f"TriBrace{k}", [f.p(0, 0, 0.72), f.p(c * 0.35, s * 0.35, 0.74)], 0.02, m["brass"], seg=6, per=2)
    L.cyl("TriHub", 0.13, 0.2, m["brass"], loc=f.p(0, 0, hub + 0.02), seg=18)
    L.sphere("TriKnot", 0.06, m["brass"], loc=f.p(0, 0, 0.72), seg=(12, 8))


def scope_tube(m, f):
    """The part that turns. Its node sits on the tripod's hub; the big lens looks up and forward."""
    t = L.Frame((0, 0, 0.2), (52, 0, 0), f)  # the tube's own up axis = where it looks
    L.cyl("ScopeYoke", 0.075, 0.22, m["brass"], loc=f.p(0, 0, 0.08), seg=14)
    L.lathe("ScopeTube", L.fillet([(0, -0.95, 0), (0.095, -0.95, 0.02), (0.095, -0.55, 0.01), (0.13, -0.53, 0.02), (0.13, 0.05, 0.01), (0.175, 0.07, 0.02), (0.19, 0.95, 0.0), (0.13, 0.95, 0), (0.13, 0.88, 0), (0, 0.88, 0)]),
            m["teal"], loc=t.p(), rot=t.r(), seg=24)
    for k, (z, r) in enumerate(((-0.95, 0.1), (-0.54, 0.135), (0.06, 0.18), (0.55, 0.19), (0.95, 0.19))):
        L.torus(f"ScopeRing{k}", r, 0.03, m["brass"], loc=t.p(0, 0, z), rot=t.r(), seg=24, rseg=8)
    L.cyl("ScopeLens", 0.165, 0.03, m["lens"], loc=t.p(0, 0, 0.93), rot=t.r(), seg=22)
    L.cyl("ScopeEye", 0.07, 0.14, m["ink"], loc=t.p(0, 0, -1.02), rot=t.r(), seg=16)
    L.tube("ScopeFinder", [t.p(0, 0.22, -0.45), t.p(0, 0.22, 0.05)], 0.035, m["brass"], seg=10)
    L.cyl("ScopeKnob", 0.06, 0.08, m["brass"], loc=t.p(0.2, 0, 0), rot=t.r(0, 90, 0), seg=14)


def globe_stand(m, f):
    L.lathe("GlobeBase", L.fillet([(0.3, 0, 0), (0.3, 0.07, 0.03), (0.08, 0.16, 0.06), (0.055, 0.5, 0.0)]), m["wood2"], loc=f.p(), seg=20)
    pts = []
    for k in range(13):  # the brass arm that holds it, tilted like the Earth
        a = math.radians(-90 - 23 + 15 * k)
        pts.append(f.p(0.5 * math.cos(a), 0, 0.98 + 0.5 * math.sin(a)))
    L.tube("GlobeArm", pts, 0.026, m["brass"], seg=7, per=1)


def globe_ball(m, f):
    L.sphere("GlobeSea", 0.42, m["sea"], loc=f.p(), seg=(28, 16))
    # continents: soft patches hugging the ball
    for k, (lon, lat, sx, sy) in enumerate(((10, 15, 0.2, 0.26), (55, -20, 0.13, 0.2), (120, 30, 0.27, 0.18), (175, -28, 0.14, 0.1), (230, 20, 0.17, 0.25), (275, -30, 0.12, 0.2), (320, 48, 0.15, 0.1), (0, 88, 0.17, 0.17))):
        a, b = math.radians(lon), math.radians(lat)
        d = (math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b))
        L.blob(f"Continent{k}", (sy * 0.9, sx * 0.9, 0.05), m["white" if k == 7 else "land"], loc=f.p(*(x * 0.39 for x in d)),
               rot=f.r(0, 90 - lat, lon), e=(1, 0.8), seg=(14, 6))


def orbit_books(m, f):
    for k, key in enumerate(("red", "blue", "green", "amber", "planner", "pink")):
        a = L.TAU * k / 6
        g = L.Frame((1.65 * math.cos(a), 1.65 * math.sin(a), 0.4 * math.sin(2 * a)), (16, 12, math.degrees(a) + 90), f)
        L.rbox(f"Fly{k}_Pages", (0.52, 0.36, 0.12), m["page"], loc=g.p(0, 0.015, 0), rot=g.r(), r=0.015, steps=1)
        for sz in (-1, 1):
            L.rbox(f"Fly{k}_Cover{sz}", (0.58, 0.42, 0.028), m[key], loc=g.p(0, 0, sz * 0.07), rot=g.r(), r=0.012, steps=1)
        L.blob(f"Fly{k}_Spine", (0.29, 0.04, 0.084), m[key], loc=g.p(0, -0.205, 0), rot=g.r(), e=(0.4, 0.25), seg=(14, 6))
        L.rbox(f"Fly{k}_Band", (0.04, 0.02, 0.155), m["gold"], loc=g.p(0.16, -0.24, 0), rot=g.r(), r=0.0)


def magnifier(m, f):
    L.torus("MagRing", 0.46, 0.075, m["brass"], loc=f.p(), rot=f.r(90, 0, 0), seg=34, rseg=10)
    L.blob("MagGlass", (0.43, 0.43, 0.06), m["glass"], loc=f.p(), rot=f.r(90, 0, 0), seg=(28, 8))
    L.cyl("MagNeck", 0.06, 0.16, m["brass"], loc=f.p(0, 0, -0.6), seg=12)
    L.lathe("MagHandle", L.fillet([(0, -1.35, 0), (0.09, -1.35, 0.05), (0.1, -1.05, 0.1), (0.07, -0.68, 0.02), (0, -0.66, 0)]), m["wood2"], loc=f.p(), seg=16)


# ---------------------------------------------------------------------------
# Analyst
# ---------------------------------------------------------------------------

def computer(m, f):
    """A chunky retro computer. The game draws the live chart on Chart_Screen (2.02 x 1.18 m)."""
    L.rbox("Desk", (2.5, 0.95, 0.12), m["wood"], loc=f.p(0, -0.12, 0.82), rot=f.r(), r=0.04, steps=2)
    for sx in (-1, 1):
        L.rbox(f"DeskSide{sx}", (0.14, 0.8, 0.78), m["wood2"], loc=f.p(sx * 1.08, -0.1, 0.39), rot=f.r(), r=0.03, steps=1)
    L.rbox("Case", (2.42, 0.5, 1.56), m["white"], loc=f.p(0, 0.12, 1.86), rot=f.r(), r=0.14, steps=4)
    L.rbox("CaseBack", (1.8, 0.4, 1.15), m["white"], loc=f.p(0, 0.45, 1.86), rot=f.r(), r=0.14, steps=3)
    L.rbox("Bezel", (2.2, 0.1, 1.34), m["dark"], loc=f.p(0, -0.12, 1.88), rot=f.r(), r=0.05, steps=2)
    L.rbox("Neck", (0.8, 0.4, 0.22), m["amber2"], loc=f.p(0, 0.12, 1.0), rot=f.r(), r=0.05, steps=2)
    L.rbox("Stripe", (2.44, 0.42, 0.09), m["amber"], loc=f.p(0, 0.13, 1.15), rot=f.r(), r=0.03, steps=1)
    for sx, key in ((-1, "amber"), (1, "teal")):  # rabbit-ear antennas
        L.tube(f"Ear{sx}", [f.p(sx * 0.2, 0.15, 2.62), f.p(sx * 0.62, 0.2, 3.22)], 0.025, m["metal"], seg=7, per=2)
        L.sphere(f"EarTip{sx}", 0.075, m[key], loc=f.p(sx * 0.64, 0.2, 3.25), seg=(12, 8))
    # keyboard, a knob and a mug
    k0 = L.Frame((-0.18, -0.42, 0.91), (10, 0, 0), f)
    L.rbox("Keyboard", (1.35, 0.4, 0.07), m["dark"], loc=k0.p(), rot=k0.r(), r=0.03, steps=2)
    for row in range(3):
        for c in range(9):
            key = "amber" if (row, c) in ((0, 8), (2, 0)) else "teal" if (row, c) == (1, 4) else "white"
            L.rbox(f"Key{row}_{c}", (0.115, 0.095, 0.05), m[key], loc=k0.p(-0.56 + c * 0.14, 0.12 - row * 0.12, 0.05), rot=k0.r(), r=0.015, steps=1)
    L.lathe("Mug", L.fillet([(0, 0, 0), (0.095, 0, 0.02), (0.1, 0.22, 0.01), (0.08, 0.22, 0), (0.08, 0.17, 0), (0, 0.17, 0)]), m["red"], loc=f.p(0.95, -0.4, 0.88), seg=18)
    L.torus("MugHandle", 0.065, 0.02, m["red"], loc=f.p(1.06, -0.4, 0.99), rot=f.r(90, 0, 0), seg=14, rseg=6)


def lab_bench(m, f):
    L.rbox("Top", (2.0, 0.95, 0.12), m["white"], loc=f.p(0, 0, 0.95), rot=f.r(), r=0.05, steps=2)
    L.rbox("TopEdge", (2.04, 0.99, 0.05), m["amber"], loc=f.p(0, 0, 0.9), rot=f.r(), r=0.02, steps=1)
    for sx in (-1, 1):
        L.rbox(f"Cabinet{sx}", (0.62, 0.8, 0.86), m["wood"], loc=f.p(sx * 0.62, 0, 0.45), rot=f.r(), r=0.04, steps=1)
        for k in range(2):
            L.rbox(f"Drawer{sx}_{k}", (0.5, 0.05, 0.33), m["wood3"], loc=f.p(sx * 0.62, -0.4, 0.26 + k * 0.38), rot=f.r(), r=0.03, steps=1)
            L.sphere(f"Pull{sx}_{k}", 0.04, m["brass"], loc=f.p(sx * 0.62, -0.45, 0.26 + k * 0.38), seg=(10, 6))
    # three glasses under the game's bubbles (x = -0.5, 0, 0.5)
    b = 1.01
    L.lathe("FlaskA", L.fillet([(0, 0, 0), (0.24, 0, 0.05), (0.08, 0.36, 0.06), (0.08, 0.52, 0.01), (0.105, 0.55, 0.01), (0, 0.55, 0)]), m["glass"], loc=f.p(-0.5, 0, b), seg=20)
    L.lathe("LiquidA", L.fillet([(0, 0.02, 0), (0.215, 0.02, 0.04), (0.145, 0.2, 0.01), (0, 0.2, 0)]), m["l_green"], loc=f.p(-0.5, 0, b), seg=18)
    L.torus("RingStand", 0.12, 0.022, m["metal"], loc=f.p(0, 0, b + 0.1), seg=20, rseg=6)
    for k in range(3):
        a = math.radians(90 + 120 * k)
        L.tube(f"StandLeg{k}", [f.p(0.12 * math.cos(a), 0.12 * math.sin(a), b + 0.1), f.p(0.17 * math.cos(a), 0.17 * math.sin(a), b)], 0.016, m["metal"], seg=6, per=2)
    L.lathe("FlaskB", L.fillet([(0, 0.06, 0), (0.12, 0.09, 0.06), (0.2, 0.24, 0.12), (0.07, 0.4, 0.06), (0.07, 0.58, 0.01), (0.095, 0.61, 0.01), (0, 0.61, 0)]), m["glass"], loc=f.p(0, 0, b), seg=20)
    L.lathe("LiquidB", L.fillet([(0, 0.08, 0), (0.1, 0.1, 0.05), (0.165, 0.23, 0.02), (0, 0.23, 0)]), m["l_pink"], loc=f.p(0, 0, b), seg=18)
    L.rbox("Rack", (0.5, 0.18, 0.05), m["wood2"], loc=f.p(0.5, 0, b + 0.28), rot=f.r(), r=0.015, steps=1)
    L.rbox("RackBase", (0.5, 0.2, 0.05), m["wood2"], loc=f.p(0.5, 0, b + 0.02), rot=f.r(), r=0.015, steps=1)
    for sx in (-1, 1):
        L.rbox(f"RackSide{sx}", (0.04, 0.16, 0.3), m["wood2"], loc=f.p(0.5 + sx * 0.23, 0, b + 0.15), rot=f.r(), r=0.01, steps=1)
    for k, key in enumerate(("l_blue", "l_green", "l_pink")):
        x = 0.36 + k * 0.14
        L.tube(f"Vial{k}", [f.p(x, 0, b + 0.08), f.p(x, 0, b + 0.46)], 0.048, m["glass"], seg=10, per=2)
        L.tube(f"VialLiquid{k}", [f.p(x, 0, b + 0.08), f.p(x, 0, b + 0.22 + 0.05 * k)], 0.036, m[key], seg=8, per=2)


def toolbox(m, f):
    L.rbox("ToolBody", (0.72, 0.36, 0.3), m["red"], loc=f.p(0, 0, 0.17), rot=f.r(), r=0.04, steps=2)
    L.rbox("ToolLid", (0.74, 0.38, 0.09), m["amber2"], loc=f.p(0, 0, 0.36), rot=f.r(), r=0.035, steps=2)
    L.tube("ToolGrip", [f.p(-0.2, 0, 0.4), f.p(-0.18, 0, 0.54), f.p(0.18, 0, 0.54), f.p(0.2, 0, 0.4)], 0.03, m["dark"], seg=8, per=4)
    for sx in (-1, 1):
        L.rbox(f"ToolLatch{sx}", (0.08, 0.04, 0.12), m["metal"], loc=f.p(sx * 0.22, -0.19, 0.32), rot=f.r(), r=0.01, steps=1)
    # a wrench leaning on it
    w = L.Frame((0.46, -0.1, 0.36), (0, 18, 0), f)
    L.rbox("Wrench", (0.07, 0.04, 0.55), m["metal"], loc=w.p(), rot=w.r(), r=0.015, steps=1)
    L.torus("WrenchHead", 0.075, 0.032, m["metal"], loc=w.p(0, 0, 0.33), rot=w.r(90, 0, 180), arc=250, seg=14, rseg=6)


# ---------------------------------------------------------------------------
# Writer
# ---------------------------------------------------------------------------

def pencil(m, f):
    """Stands on its tip in the ground; the node (its tip) is what the game wiggles."""
    hexa = [(0.3 * math.cos(math.radians(60 * k)), 0.3 * math.sin(math.radians(60 * k))) for k in range(6)]
    L.slab("PencilBody", hexa, 3.05, m["yellow"], loc=f.p(0, 0, 0.62 + 1.525), rot=f.r(), bevel=0.0)
    for k in range(3):  # darker faces, like real painted pencils
        a = math.radians(30 + 120 * k)
        L.rbox(f"PencilStripe{k}", (0.02, 0.27, 2.98), m["stripe"], loc=f.p(0.262 * math.cos(a), 0.262 * math.sin(a), 2.15), rot=f.r(0, 0, math.degrees(a)), r=0.0)
    L.lathe("PencilWood", [(0.075, 0.04), (0.29, 0.66), (0.24, 0.72), (0, 0.72)], m["wood3"], loc=f.p(), rot=f.r(), seg=24)
    for k in range(6):  # the wavy edge where the paint was sharpened away
        a = math.radians(60 * k + 30)
        L.blob(f"PencilWave{k}", (0.03, 0.115, 0.13), m["yellow"], loc=f.p(0.245 * math.cos(a), 0.245 * math.sin(a), 0.66), rot=f.r(0, 14, math.degrees(a)), seg=(10, 6))
    L.lathe("PencilLead", L.fillet([(0, -0.2, 0), (0.085, 0.07, 0.0), (0, 0.07, 0)]), m["ink"], loc=f.p(), rot=f.r(), seg=16)
    L.cyl("PencilFerrule", 0.305, 0.4, m["metal"], loc=f.p(0, 0, 3.84), seg=26, bevel=0.02)
    for z in (3.72, 3.84, 3.96):
        L.torus(f"PencilBand{z}", 0.305, 0.022, m["metal"], loc=f.p(0, 0, z), seg=26, rseg=6)
    L.cyl("PencilEraser", 0.29, 0.44, m["pink"], loc=f.p(0, 0, 4.22), seg=26, bevel=0.13)


def ink_bottle(m, f):
    L.lathe("Bottle", L.fillet([(0, 0, 0), (0.44, 0, 0.08), (0.44, 0.44, 0.16), (0.2, 0.6, 0.06), (0.2, 0.74, 0.0), (0, 0.74, 0)]), m["blue2"], loc=f.p(), seg=26)
    L.cyl("BottleCollar", 0.24, 0.09, m["gold"], loc=f.p(0, 0, 0.75), seg=24)
    L.cyl("BottleInk", 0.18, 0.02, m["ink"], loc=f.p(0, 0, 0.79), seg=20, bevel=0.0)
    L.slab("BottleLabel", L.rrect_pts(0.46, 0.26, 0.05), 0.03, m["paper"], loc=f.p(0, -0.435, 0.27), rot=f.r(90, 0, 0), bevel=0.01)
    label("BottleText", "INK", 0.17, m["ink"], f.p(0, -0.456, 0.265), f.r(90, 0, 0))
    # the quill: a curved shaft and a soft feather with a few notches
    shaft = [f.p(0.0, 0, 0.66), f.p(0.12, 0.05, 1.15), f.p(0.34, 0.1, 1.72), f.p(0.68, 0.14, 2.2)]
    L.tube("QuillShaft", shaft, 0.024, m["wood3"], seg=7, per=5, r_end=0.01)
    q = L.Frame((0.36, 0.1, 1.66), (0, 33, 8), f)
    up = [(0.02, -0.55), (0.12, -0.38), (0.17, -0.14), (0.12, -0.1), (0.2, 0.08), (0.19, 0.32), (0.13, 0.35), (0.17, 0.52), (0.09, 0.74), (0.0, 0.86)]
    down = [(-0.06, 0.7), (-0.13, 0.48), (-0.09, 0.42), (-0.17, 0.28), (-0.18, 0.0), (-0.12, -0.05), (-0.15, -0.22), (-0.08, -0.45)]
    L.slab("Feather", up + down, 0.035, m["white"], loc=q.p(), rot=q.r(90, 0, 0), bevel=0.012)
    L.slab("FeatherTip", [(0.17, 0.5), (0.09, 0.74), (0.0, 0.87), (-0.06, 0.71), (-0.12, 0.5)], 0.045, m["blue"], loc=q.p(), rot=q.r(90, 0, 0), bevel=0.01)


def letterbox(m, f):
    L.rbox("MailPost", (0.16, 0.16, 1.15), m["wood2"], loc=f.p(0, 0.05, 0.55), rot=f.r(), r=0.03, steps=1)
    L.rbox("MailShelf", (0.62, 0.95, 0.07), m["wood"], loc=f.p(0, 0, 1.13), rot=f.r(), r=0.025, steps=1)
    arch = [(-0.27, 0), (0.27, 0), (0.27, 0.26)] + [(0.27 * math.cos(math.radians(a)), 0.26 + 0.27 * math.sin(math.radians(a))) for a in range(15, 180, 15)] + [(-0.27, 0.26)]
    L.slab("MailBody", arch, 0.86, m["blue"], loc=f.p(0, 0, 1.16), rot=f.r(90, 0, 0), bevel=0.02)
    big = [(x * 1.06, y * 1.04) for x, y in arch]
    for sy in (-1, 1):
        L.slab(f"MailRim{sy}", big, 0.06, m["blue2"], loc=f.p(0, sy * 0.4, 1.155), rot=f.r(90, 0, 0), bevel=0.015)
    # the open door with a letter sticking out
    L.rbox("MailSlot", (0.36, 0.02, 0.07), m["ink"], loc=f.p(0, -0.44, 1.5), rot=f.r(), r=0.005, steps=1)
    L.rbox("MailLetter", (0.3, 0.26, 0.03), m["paper"], loc=f.p(0, -0.5, 1.5), rot=f.r(-12, 0, 4), r=0.005, steps=1)
    L.cyl("MailSeal", 0.035, 0.012, m["red"], loc=f.p(0, -0.56, 1.53), rot=f.r(-12, 0, 0), seg=12)
    L.sphere("MailKnob", 0.035, m["gold"], loc=f.p(0, -0.45, 1.34), seg=(10, 6))
    for k, (x, y, key) in enumerate(((-0.28, -0.1, "pink"), (0.24, -0.22, "yellow"), (0.3, 0.18, "white"), (-0.2, 0.28, "red"))):  # flowers at its foot
        L.tube(f"MailStem{k}", [f.p(x, y, 0), f.p(x * 1.08, y * 1.08, 0.24 + 0.05 * (k % 2))], 0.014, m["green"], seg=5, per=2)
        g = L.Frame((x * 1.08, y * 1.08, 0.27 + 0.05 * (k % 2)), (22, 0, 0), f)
        for j in range(5):
            a = L.TAU * j / 5
            L.blob(f"MailPetal{k}_{j}", (0.05, 0.035, 0.016), m[key], loc=g.p(0.06 * math.cos(a), 0.06 * math.sin(a), 0), rot=g.r(0, 0, math.degrees(a)), seg=(8, 4))
        L.sphere(f"MailHeart{k}", 0.033, m["gold"], loc=g.p(0, 0, 0.014), seg=(8, 5))


def mail_flag(m, f):
    L.cyl("FlagPivot", 0.05, 0.05, m["gold"], loc=f.p(0.015, 0, 0), rot=f.r(0, 90, 0), seg=12)
    L.rbox("FlagArm", (0.035, 0.06, 0.4), m["red"], loc=f.p(0.03, 0, 0.18), rot=f.r(), r=0.01, steps=1)
    L.rbox("FlagSquare", (0.035, 0.24, 0.17), m["red"], loc=f.p(0.03, 0.1, 0.34), rot=f.r(), r=0.015, steps=1)


def sheet(m, f, k):
    L.rbox(f"Sheet{k}", (0.9, 1.2, 0.05), m["paper"], loc=f.p(), rot=f.r(), r=0.018, steps=1)
    L.rbox(f"SheetTitle{k}", (0.5, 0.07, 0.01), m["blue"], loc=f.p(-0.1, 0.44, 0.026), rot=f.r(), r=0.0)
    for j in range(6):
        w = (0.7, 0.66, 0.7, 0.42, 0.7, 0.6)[j]
        L.rbox(f"SheetLine{k}_{j}", (w, 0.035, 0.008), m["line"], loc=f.p(-0.36 + w / 2, 0.28 - j * 0.13, 0.026), rot=f.r(), r=0.0)


# ---------------------------------------------------------------------------

# Where each moving node stands: (x, y up, z) in the game's yard, or in its parent.
MOVING = {
    "Scope": (3.2, 1.72, 0.6), "Globe": (-2.35, 0.98, 2.95), "Orbit": (0, 0, 0), "Magnifier": (0, 0, 0),
    "Chart_Screen": None, "Pencil": (-3.0, 0, 0.6), "MailFlag": None, **{f"Paper_{k}": (3.1, 0.05 + k * 0.07, 0.0) for k in range(6)},
}


def build(join=True):
    L.fresh_collection("Yards")
    m = materials()
    nodes = {f"Yard_{n}": ((0, 0, 0), None) for n in ("Planner", "Researcher", "Analyst", "Writer")}

    with on("Yard_Planner"):
        task_board(m, at(3.45, 1.5, -28))
        war_table(m, at(-3.3, 1.5, 12))
        plan_barrel(m, at(-2.35, 2.75))

    with on("Yard_Researcher"):
        book_tower(m, at(-3.35, 0.9, 22))
        telescope(m, at(3.2, 0.6))
        globe_stand(m, at(-2.35, 2.95))

    screen = at(-3.75, 1.75, 30)
    with on("Yard_Analyst"):
        computer(m, screen)
        lab_bench(m, at(3.35, 1.25, -23))
        toolbox(m, at(-1.75, 2.75, 14))

    box = at(3.65, 2.1, -20)
    with on("Yard_Writer"):
        ink_bottle(m, at(-2.75, 2.35, 12))
        letterbox(m, box)

    MOVING["Chart_Screen"] = screen.p(0, -0.175, 1.88)
    MOVING["MailFlag"] = box.p(0.285, 0.1, 1.36)
    made = {"Scope": scope_tube, "Globe": globe_ball, "Orbit": orbit_books, "Magnifier": magnifier, "Pencil": pencil, "MailFlag": mail_flag,
            **{f"Paper_{k}": (lambda m, f, k=k: sheet(m, f, k)) for k in range(6)}}
    owner = {"Scope": "Researcher", "Globe": "Researcher", "Orbit": "Researcher", "Magnifier": "Researcher", "Chart_Screen": "Analyst"}
    turns = {"MailFlag": -20, **{f"Paper_{k}": (9, -7, 4, -12, 8, -3)[k] for k in range(6)}}
    for name, p in MOVING.items():
        where = p if name in ("Chart_Screen", "MailFlag") else (p[0], -p[2], p[1])
        nodes[name] = (where, f"Yard_{owner.get(name, 'Writer')}")
        if name in made:
            with on(name):
                made[name](m, L.Frame(where, (0, 0, turns.get(name, 0))))
    L.assemble_nodes("Yards", nodes, join=join)
