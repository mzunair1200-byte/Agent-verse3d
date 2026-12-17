"""
The four agent buildings, one .glb each:

  Planner     War Room: a stone-and-plaster tower with a balcony, a tiered purple
              roof and a flagpole (the flag itself is animated by the game)
  Researcher  Library: timber-framed hall, teal shingle roof, big arched windows,
              a hanging book sign and a weather vane
  Analyst     Lab: panelled walls, porthole windows, pipes and a vent fan, a metal
              chimney (the game puffs steam out of it and sets the roof on fire
              on errors), amber roof
  Writer      Cottage: stone walls, round-top door, shutters and flower boxes,
              wavy blue roof, crooked brick chimney

They keep the exact footprint, height and chimney spots of the game's code-built
houses, so the game's effects (flag, steam, fire, siren) still sit in the right
places. Windows use a "<Agent>_Window" material: the game makes them glow (and
the Lab's flash red on errors).
"""

import math

import avlib as L
from avlib import on

ANIMATED = False
# No baked AO: big flat walls have too few vertices to hold it (it greys the whole wall).
AO_DISTANCE = 0
EXPORTS = [(f"Building_{n}", f"buildings/{n.lower()}.glb") for n in ("Planner", "Researcher", "Analyst", "Writer")]


def materials(agent):
    c = L.AGENT_COLORS[agent]
    deep = {"Planner": "#6d3fd6", "Researcher": "#0e7490", "Analyst": "#c2410c", "Writer": "#1e40af"}[agent]
    return dict(
        roof=L.mat(f"{agent}_Roof", c, rough=0.5),
        roof2=L.mat(f"{agent}_RoofDeep", deep, rough=0.5),
        window=L.mat(f"{agent}_Window", "#fff3b0", emit=1.5),
        plaster=L.mat("AV_Plaster", "#fbf1e0", rough=0.8),
        stone=L.mat("AV_Stone", "#b7b1a8", rough=0.8),
        stone2=L.mat("AV_StoneDark", "#958e86", rough=0.8),
        wood=L.mat("AV_DarkWood", "#8a5a3b", rough=0.7),
        wood2=L.mat("AV_Wood", "#b98458", rough=0.6),
        ink=L.mat("AV_Ink", L.INK, rough=0.5),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3),
        metal=L.mat("AV_Metal", L.METAL, rough=0.3, metal=0.6),
        white=L.mat("AV_White", L.WHITE, rough=0.35),
        brick=L.mat("AV_Brick", "#c26b4a", rough=0.8),
        leaf=L.mat("AV_Leaf", "#4caf50", rough=0.7),
        red=L.mat("AV_Red", L.RED, rough=0.4),
        pink=L.mat("AV_Flower", "#f472b6", rough=0.6),
        yellow=L.mat("AV_FlowerYellow", "#fde047", rough=0.6),
        agent=L.mat(f"{agent}_Body", c, rough=0.38),
    )


# ---------------------------------------------------------------------------
# Building pieces
# ---------------------------------------------------------------------------

def arch_pts(w, h, n=10):
    """A doorway / window outline: straight sides and a round top (w wide, h tall, base at y=0)."""
    r = w / 2
    pts = [(-r, 0), (r, 0), (r, h - r)]
    pts += [(r * math.cos(math.radians(a)), h - r + r * math.sin(math.radians(a))) for a in range(int(180 / n), 180, int(180 / n))]
    return pts + [(-r, h - r)]


def arched_window(name, m, x, y, z, w=0.7, h=1.0, frame_key="wood", rz=0.0, sill=True):
    """A glowing arched window with a frame, a cross of glazing bars and a sill. Faces -Y (rotated by rz)."""
    f = L.Frame((x, y, z), (0, 0, rz))
    L.slab(f"{name}_Frame", arch_pts(w + 0.16, h + 0.1), 0.08, m[frame_key], loc=f.p(0, 0, -0.05), rot=f.r(90, 0, 0), bevel=0.02)
    L.slab(f"{name}_Glass", arch_pts(w, h), 0.06, m["window"], loc=f.p(0, -0.04, 0), rot=f.r(90, 0, 0))
    L.rbox(f"{name}_BarV", (0.05, 0.05, h - 0.05), m[frame_key], loc=f.p(0, -0.08, h / 2), rot=f.r(), r=0.01, steps=1)
    L.rbox(f"{name}_BarH", (w, 0.05, 0.05), m[frame_key], loc=f.p(0, -0.08, h * 0.45), rot=f.r(), r=0.01, steps=1)
    if sill:
        L.rbox(f"{name}_Sill", (w + 0.3, 0.18, 0.08), m["stone"], loc=f.p(0, -0.08, -0.05), rot=f.r(), r=0.02, steps=1)


def round_window(name, m, x, y, z, r=0.32, frame_key="wood", rz=0.0, bars=True):
    """A porthole window facing -Y (turned by rz)."""
    f = L.Frame((x, y, z), (0, 0, rz))
    L.torus(f"{name}_Frame", r, 0.07, m[frame_key], loc=f.p(0, -0.02, 0), rot=f.r(90, 0, 0))
    L.cyl(f"{name}_Glass", r, 0.06, m["window"], loc=f.p(), rot=f.r(90, 0, 0))
    if bars:
        L.rbox(f"{name}_BarV", (0.05, 0.05, 2 * r), m[frame_key], loc=f.p(0, -0.05, 0), rot=f.r(), r=0.01, steps=1)
        L.rbox(f"{name}_BarH", (2 * r, 0.05, 0.05), m[frame_key], loc=f.p(0, -0.05, 0), rot=f.r(), r=0.01, steps=1)


def door(name, m, x, y, w=1.0, h=1.75, rz=0.0, round_top=True, key="wood"):
    """A plank door in a stone surround, with a gold knob and a little window. Faces -Y."""
    f = L.Frame((x, y, 0), (0, 0, rz))
    outline = arch_pts(w, h) if round_top else [(-w / 2, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)]
    surround = arch_pts(w + 0.36, h + 0.18) if round_top else [(-w / 2 - 0.18, 0), (w / 2 + 0.18, 0), (w / 2 + 0.18, h + 0.18), (-w / 2 - 0.18, h + 0.18)]
    L.slab(f"{name}_Surround", surround, 0.12, m["stone"], loc=f.p(0, 0.0, 0), rot=f.r(90, 0, 0), bevel=0.03)
    L.slab(f"{name}_Door", outline, 0.1, m[key], loc=f.p(0, -0.06, 0), rot=f.r(90, 0, 0), bevel=0.02)
    for k in range(1, 4):  # plank grooves
        xx = -w / 2 + k * w / 4
        L.rbox(f"{name}_Plank{k}", (0.025, 0.02, h * 0.82), m["ink"], loc=f.p(xx, -0.115, h * 0.42), rot=f.r(), r=0.0)
    L.sphere(f"{name}_Knob", 0.06, m["gold"], loc=f.p(w * 0.3, -0.15, h * 0.48))
    L.cyl(f"{name}_Peek", 0.13, 0.05, m["window"], loc=f.p(0, -0.11, h * 0.72), rot=f.r(90, 0, 0))
    L.torus(f"{name}_PeekRim", 0.13, 0.03, m["gold"], loc=f.p(0, -0.13, h * 0.72), rot=f.r(90, 0, 0))
    for k, (dy, dz) in enumerate(((-0.3, 0.08), (-0.6, -0.04))):  # two front steps
        L.rbox(f"{name}_Step{k}", (w + 0.6 - k * -0.2, 0.35, 0.16), m["stone2"], loc=f.p(0, dy, 0.08 + dz), rot=f.r(), r=0.03, steps=1)


def flower_box(name, m, x, y, z, w=0.9, rz=0.0):
    f = L.Frame((x, y, z), (0, 0, rz))
    L.rbox(f"{name}_Box", (w, 0.24, 0.2), m["wood2"], loc=f.p(), rot=f.r(), r=0.03, steps=1)
    L.blob(f"{name}_Leaves", (w * 0.48, 0.13, 0.08), m["leaf"], loc=f.p(0, -0.01, 0.12), rot=f.r(), e=(0.7, 0.7))
    for k in range(5):
        key = ("pink", "yellow", "red", "pink", "yellow")[k]
        L.sphere(f"{name}_Flower{k}", 0.055, m[key], loc=f.p(-w * 0.38 + k * w * 0.19, -0.08, 0.17 + 0.02 * (k % 2)))


def lantern(name, m, x, y, z, rz=0.0):
    f = L.Frame((x, y, z), (0, 0, rz))
    L.rbox(f"{name}_Arm", (0.05, 0.3, 0.05), m["ink"], loc=f.p(0, -0.15, 0.2), rot=f.r(), r=0.01, steps=1)
    L.rbox(f"{name}_Cap", (0.2, 0.2, 0.06), m["ink"], loc=f.p(0, -0.3, 0.14), rot=f.r(), r=0.02, steps=1)
    L.rbox(f"{name}_Glow", (0.15, 0.15, 0.2), m["window"], loc=f.p(0, -0.3, 0.0), rot=f.r(), r=0.02, steps=1)
    L.rbox(f"{name}_Base", (0.18, 0.18, 0.04), m["ink"], loc=f.p(0, -0.3, -0.11), rot=f.r(), r=0.01, steps=1)


def gable_roof(prefix, m, w, d, wall_top, ridge, over=0.35, rows=6, wavy=False):
    """A two-sided roof. The ridge runs front-to-back (Y), so the pointed gables face
    the front and the back. The roof meets the side walls at `wall_top` and sticks
    out `over` metres past every wall. Rows of shingles in two shades sit on top."""
    run = w / 2  # wall to ridge, horizontally
    rise = ridge - wall_top
    ang = math.degrees(math.atan2(rise, run))
    reach = run + over  # ridge to the eave edge, horizontally
    slope = math.hypot(reach, rise * reach / run)
    length = d + 2 * over
    eave = wall_top - rise * over / run
    for side in (-1, 1):  # -1 = the -X slope, +1 = the +X slope
        f = L.Frame((side * reach / 2, 0, (eave + ridge) / 2), (0, side * ang, 0))
        L.rbox(f"{prefix}_Deck_{side}", (slope, length, 0.16), m["roof2"], loc=f.p(), rot=f.r(), r=0.04, steps=1)
        for k in range(rows):
            along = side * (slope / 2 - (k + 0.55) * slope / rows)  # from the eave (k = 0) up to the ridge
            key = "roof" if k % 2 == 0 else "roof2"
            if wavy:  # rounded tiles, staggered row by row
                n = int(length / 0.42)
                for j in range(n):
                    yy = -length / 2 + (j + 0.5) * length / n + (0.1 if k % 2 else 0)
                    if abs(yy) > length / 2 - 0.12:
                        continue
                    L.blob(f"{prefix}_Tile_{side}_{k}_{j}", (slope / rows * 0.62, length / n * 0.55, 0.05), m[key],
                           loc=f.p(along, yy, 0.12), rot=f.r(), e=(0.6, 0.6), seg=(8, 4))
            else:
                L.rbox(f"{prefix}_Shingles_{side}_{k}", (slope / rows * 1.12, length - 0.05, 0.07), m[key],
                       loc=f.p(along, 0, 0.11 + 0.012 * (k % 2)), rot=f.r(), r=0.03, steps=1)
    L.cyl(f"{prefix}_Ridge", 0.13, length + 0.05, m["roof2"], loc=(0, 0, ridge + 0.1), rot=(90, 0, 0))
    for side in (-1, 1):  # the gable triangles, front and back, with a timber trim
        L.slab(f"{prefix}_Gable_{side}", [(-w / 2, 0), (w / 2, 0), (0, rise)], 0.2, m["plaster"],
               loc=(0, side * (d / 2 - 0.1), wall_top), rot=(90, 0, 0))


def timber_frame(prefix, m, w, d, z0, h):
    """Dark timber corner posts and a belt beam around a box-shaped house."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            L.rbox(f"{prefix}_Post_{sx}_{sy}", (0.2, 0.2, h), m["wood"], loc=(sx * w / 2, sy * d / 2, z0 + h / 2), r=0.03, steps=1)
    for sy in (-1, 1):
        L.rbox(f"{prefix}_BeamX_{sy}", (w, 0.16, 0.16), m["wood"], loc=(0, sy * (d / 2 + 0.02), z0 + h * 0.5), r=0.03, steps=1)
        L.rbox(f"{prefix}_TopX_{sy}", (w + 0.1, 0.2, 0.18), m["wood"], loc=(0, sy * (d / 2 + 0.02), z0 + h - 0.05), r=0.03, steps=1)
    for sx in (-1, 1):
        L.rbox(f"{prefix}_BeamY_{sx}", (0.16, d, 0.16), m["wood"], loc=(sx * (w / 2 + 0.02), 0, z0 + h * 0.5), r=0.03, steps=1)
        L.rbox(f"{prefix}_TopY_{sx}", (0.2, d + 0.1, 0.18), m["wood"], loc=(sx * (w / 2 + 0.02), 0, z0 + h - 0.05), r=0.03, steps=1)
        for sy in (-1, 1):  # diagonal braces on the side walls
            L.rbox(f"{prefix}_Brace_{sx}_{sy}", (0.12, 0.12, h * 0.55), m["wood"],
                   loc=(sx * (w / 2 + 0.03), sy * d * 0.25, z0 + h * 0.25), rot=(sy * 40, 0, 0), r=0.02, steps=1)


def stone_ring(prefix, m, r, z, n, size=0.32):
    """A ring of chunky rounded stones (tower base)."""
    for k in range(n):
        a = math.tau * (k + 0.5 * (k % 2)) / n
        s = size * (0.85 + 0.3 * ((k * 37) % 7) / 7)
        L.blob(f"{prefix}_Stone{k}", (s, s * 0.7, s * 0.55), m["stone2" if k % 3 == 0 else "stone"],
               loc=(r * math.cos(a), r * math.sin(a), z), rot=(0, 0, math.degrees(a) + 90), e=(0.5, 0.6), seg=(10, 6))


# ---------------------------------------------------------------------------
# The four buildings
# ---------------------------------------------------------------------------

def planner():
    m = materials("Planner")
    with on("Planner_Building"):
        L.lathe("Plinth", L.fillet([(0, 0, 0), (2.4, 0, 0.0), (2.4, 0.3, 0.1), (2.15, 0.38, 0.04), (0, 0.38, 0)]), m["stone"], seg=40)
        stone_ring("Base", m, 2.33, 0.2, 22)
        L.lathe("Wall", L.fillet([(0, 0.3, 0), (2.12, 0.3, 0), (1.92, 4.45, 0), (0, 4.45, 0)]), m["plaster"], seg=40)
        for k, z in enumerate((1.75, 3.55)):
            r = 2.12 - (z - 0.3) / 4.15 * 0.2
            L.torus(f"Band{k}", r + 0.02, 0.07, m["wood"], loc=(0, 0, z), flat=1.3, seg=48)
        # balcony ring with railing
        L.lathe("Balcony", L.fillet([(0, 4.3, 0), (2.5, 4.3, 0.04), (2.5, 4.48, 0.04), (0, 4.48, 0)]), m["wood2"], seg=40)
        for k in range(20):
            a = math.tau * k / 20
            L.cyl(f"Post{k}", 0.045, 0.5, m["wood"], loc=(2.42 * math.cos(a), 2.42 * math.sin(a), 4.72), seg=8)
        L.torus("Rail", 2.42, 0.05, m["wood"], loc=(0, 0, 4.98), seg=56)
        # tiered purple roof, gold trim, finial and flagpole (the game adds the waving flag)
        L.lathe("Roof", L.fillet([(0, 4.95, 0), (2.25, 4.95, 0), (2.3, 5.05, 0.05), (1.7, 5.6, 0.25), (1.05, 6.3, 0.3),
                                  (0.45, 6.95, 0.2), (0.1, 7.3, 0.05), (0, 7.32, 0)], steps=5), m["roof"], seg=40)
        for k, (r, z) in enumerate(((2.17, 5.13), (1.62, 5.68), (1.05, 6.3))):
            L.torus(f"RoofTier{k}", r, 0.07, m["roof2"], loc=(0, 0, z), flat=0.7, seg=44)
        L.torus("RoofTrim", 2.27, 0.05, m["gold"], loc=(0, 0, 5.02), seg=48)
        L.sphere("Finial", 0.16, m["gold"], loc=(0, 0, 7.35))
        L.cyl("Flagpole", 0.05, 1.1, m["ink"], loc=(0, 0, 7.95), seg=10)
        L.sphere("PoleTop", 0.08, m["gold"], loc=(0, 0, 8.52))
        # front: arched door, star shield above it, lanterns, round windows all around
        door("Door", m, 0, -2.02, w=1.0, h=1.85)
        L.slab("Shield", [(x, y) for x, y, _ in L.fillet([(-0.32, 0.4, 0.05), (0.32, 0.4, 0.05), (0.32, 0.0, 0.1), (0, -0.32, 0.0), (-0.32, 0.0, 0.1)], closed=True)],
               0.06, m["agent"], loc=(0, -2.03, 2.55), rot=(94, 0, 0), bevel=0.02)
        L.slab("ShieldStar", L.star_pts(5, 0.17, 0.075, 0.01), 0.04, m["gold"], loc=(0, -2.08, 2.6), rot=(94, 0, 0), bevel=0.01)
        for sx in (-1, 1):
            lantern(f"Lantern{sx}", m, sx * 0.85, -2.03, 2.0, rz=sx * -24)
        for k, a in enumerate((-38, 38, -110, 110, 180)):
            r = 1.97
            rz = a
            x, y = r * math.sin(math.radians(a)), -r * math.cos(math.radians(a))
            round_window(f"Win{k}", m, x, y, 3.0, r=0.3, rz=rz)
        for k, a in enumerate((-70, 70, 145, -145)):
            r = 2.05
            x, y = r * math.sin(math.radians(a)), -r * math.cos(math.radians(a))
            arched_window(f"Slit{k}", m, x, y, 1.0, w=0.4, h=0.75, rz=a, sill=False)


def researcher():
    m = materials("Researcher")
    w, d, h = 4.4, 3.6, 3.0
    with on("Researcher_Building"):
        L.rbox("Foundation", (w + 0.25, d + 0.25, 0.4), m["stone"], loc=(0, 0, 0.2), r=0.06, steps=2)
        L.rbox("Walls", (w, d, h - 0.35), m["plaster"], loc=(0, 0, 0.35 + (h - 0.35) / 2), r=0.04, steps=1)
        timber_frame("Frame", m, w, d, 0.35, h - 0.35)
        gable_roof("Roof", m, w, d, h, h + 2.0, over=0.4, rows=7)
        round_window("GableWin", m, 0, -d / 2 - 0.12, h + 0.6, r=0.3)
        door("Door", m, 0, -d / 2 - 0.05, w=1.2, h=1.9)
        for sx in (-1, 1):
            arched_window(f"Win{sx}", m, sx * 1.45, -d / 2 - 0.06, 1.0, w=0.75, h=1.25)
            flower_box(f"Flowers{sx}", m, sx * 1.45, -d / 2 - 0.22, 0.88)
            arched_window(f"SideWin{sx}", m, sx * (w / 2 + 0.06), 0, 1.0, w=0.75, h=1.25, rz=sx * 90)
        # hanging book sign on a bracket
        L.rbox("SignArm", (0.06, 0.65, 0.06), m["ink"], loc=(1.0, -d / 2 - 0.32, 2.6), r=0.01, steps=1)
        L.rbox("SignBoard", (0.06, 0.55, 0.42), m["wood2"], loc=(1.0, -d / 2 - 0.42, 2.3), r=0.02, steps=1)
        for sy in (-1, 1):
            L.slab(f"SignBook{sy}", L.rrect_pts(0.18, 0.24, 0.03), 0.03, m["roof"], loc=(0.96 + 0.0, -d / 2 - 0.42 + sy * 0.1, 2.3),
                   rot=(90, 0, 90 + sy * 14), bevel=0.008)
        # weather vane on the ridge
        L.cyl("VanePole", 0.03, 0.7, m["ink"], loc=(-1.3, 0, h + 2.35), seg=8)
        L.slab("VaneArrow", [(-0.35, -0.04), (0.2, -0.04), (0.2, -0.1), (0.38, 0), (0.2, 0.1), (0.2, 0.04), (-0.35, 0.04)], 0.03,
               m["gold"], loc=(-1.3, 0, h + 2.65), rot=(90, 0, 30))


def analyst():
    m = materials("Analyst")
    w, d, h = 4.6, 3.6, 3.0
    with on("Analyst_Building"):
        L.rbox("Foundation", (w + 0.25, d + 0.25, 0.35), m["stone2"], loc=(0, 0, 0.175), r=0.05, steps=2)
        L.rbox("Walls", (w, d, h - 0.3), m["white"], loc=(0, 0, 0.3 + (h - 0.3) / 2), r=0.05, steps=1)
        for sy in (-1, 1):  # metal panel seams
            for k in range(1, 5):
                L.rbox(f"Seam_{sy}_{k}", (0.05, 0.04, h - 0.4), m["metal"], loc=(-w / 2 + k * w / 5, sy * (d / 2 + 0.01), 1.65), r=0.0)
        L.rbox("Stripe", (w + 0.04, d + 0.04, 0.22), m["agent"], loc=(0, 0, 0.55), r=0.04, steps=1)
        gable_roof("Roof", m, w, d, h, h + 2.05, over=0.35, rows=6)
        round_window("GableWin", m, 0, -d / 2 - 0.12, h + 0.6, r=0.28, frame_key="metal")
        door("Door", m, -0.6, -d / 2 - 0.05, w=1.05, h=1.9, round_top=False, key="agent")
        for k, x in enumerate((0.75, 1.65)):
            round_window(f"Port{k}", m, x, -d / 2 - 0.04, 1.75, r=0.33, frame_key="metal", bars=False)
        for sx in (-1, 1):
            round_window(f"SidePort{sx}", m, sx * (w / 2 + 0.04), 0, 1.75, r=0.33, frame_key="metal", rz=sx * 90, bars=False)
        # a glowing flask sign above the door
        L.lathe("SignFlask", L.fillet([(0, 0, 0), (0.22, 0, 0.06), (0.07, 0.3, 0.05), (0.07, 0.45, 0), (0, 0.45, 0)]),
                m["window"], loc=(-0.6, -d / 2 - 0.12, 2.12), seg=16, scale=(1, 0.35, 1))
        # pipes along the front wall, a vent fan on the side
        L.tube("Pipe", [(1.3, -d / 2 - 0.15, 0.3), (1.3, -d / 2 - 0.15, 2.25), (1.3, -d / 2 - 0.08, 2.45), (1.3, -d / 2 + 0.2, 2.5)],
               0.09, m["metal"], per=4)
        for k, z in enumerate((0.9, 1.9)):
            L.torus(f"PipeClamp{k}", 0.1, 0.03, m["ink"], loc=(1.3, -d / 2 - 0.15, z))
        L.cyl("Valve", 0.16, 0.05, m["red"], loc=(1.3, -d / 2 - 0.29, 1.3), rot=(90, 0, 0))
        L.cyl("Fan", 0.55, 0.12, m["metal"], loc=(-w / 2 - 0.06, 0.6, 1.6), rot=(0, 90, 0))
        for k in range(3):
            a = 60 * k
            L.rbox(f"FanBlade{k}", (0.06, 0.9, 0.14), m["ink"], loc=(-w / 2 - 0.13, 0.6, 1.6), rot=(a, 0, 0), r=0.02, steps=1)
        # the metal chimney stack where the game puffs steam (top at z ~4.9)
        L.lathe("Chimney", L.fillet([(0, 3.4, 0), (0.28, 3.4, 0), (0.28, 4.75, 0), (0.36, 4.8, 0.03), (0.36, 4.92, 0.03),
                                     (0.22, 4.92, 0), (0.22, 4.7, 0), (0, 4.7, 0)]), m["metal"], loc=(1.15, 0.54, 0), seg=20)
        L.torus("ChimneyBand", 0.29, 0.03, m["agent"], loc=(1.15, 0.54, 4.35), seg=20)


def writer():
    m = materials("Writer")
    w, d, h = 4.0, 3.4, 2.8
    with on("Writer_Building"):
        L.rbox("Walls", (w, d, h), m["plaster"], loc=(0, 0, h / 2), r=0.06, steps=1)
        # rounded stones around the bottom of the walls
        n = 0
        for sy in (-1, 1):
            for k in range(9):
                x = -w / 2 + 0.25 + k * (w - 0.5) / 8
                if sy < 0 and abs(x) < 0.7:
                    continue  # leave the doorway free
                L.blob(f"Stone{n}", (0.24, 0.12, 0.2), m["stone" if k % 3 else "stone2"], loc=(x, sy * (d / 2 + 0.02), 0.22 + 0.04 * (k % 2)),
                       e=(0.6, 0.6), seg=(10, 6))
                n += 1
        for sx in (-1, 1):
            for k in range(7):
                y = -d / 2 + 0.25 + k * (d - 0.5) / 6
                L.blob(f"Stone{n}", (0.12, 0.24, 0.2), m["stone" if k % 3 else "stone2"], loc=(sx * (w / 2 + 0.02), y, 0.22 + 0.04 * (k % 2)),
                       e=(0.6, 0.6), seg=(10, 6))
                n += 1
        gable_roof("Roof", m, w, d, h, h + 2.0, over=0.4, rows=6, wavy=True)
        round_window("GableWin", m, 0, -d / 2 - 0.12, h + 0.55, r=0.26)
        door("Door", m, 0, -d / 2 - 0.05, w=1.0, h=1.75, key="agent")
        for sx in (-1, 1):
            arched_window(f"Win{sx}", m, sx * 1.3, -d / 2 - 0.06, 0.95, w=0.7, h=0.95)
            for ss in (-1, 1):  # blue shutters
                L.rbox(f"Shutter_{sx}_{ss}", (0.32, 0.06, 1.0), m["agent"], loc=(sx * 1.3 + ss * 0.55, -d / 2 - 0.08, 1.42), r=0.03, steps=1)
                for kk in range(3):
                    L.rbox(f"Louvre_{sx}_{ss}_{kk}", (0.26, 0.03, 0.04), m["roof2"], loc=(sx * 1.3 + ss * 0.55, -d / 2 - 0.12, 1.15 + kk * 0.27), r=0.0)
            flower_box(f"Flowers{sx}", m, sx * 1.3, -d / 2 - 0.22, 0.84, w=0.85)
            arched_window(f"SideWin{sx}", m, sx * (w / 2 + 0.06), 0.2, 0.95, w=0.7, h=0.95, rz=sx * 90)
        lantern("Lantern", m, 0.85, -d / 2 - 0.02, 1.75)
        L.rbox("Doormat", (1.0, 0.5, 0.03), m["red"], loc=(0, -d / 2 - 0.95, 0.02), r=0.01, steps=1)
        # crooked brick chimney (top near z 4.9, like the game's)
        for k in range(6):
            z = 3.4 + k * 0.26
            L.rbox(f"Chimney{k}", (0.58 - 0.01 * k, 0.58 - 0.01 * k, 0.26), m["brick"], loc=(1.0 + 0.012 * k * k, 0.51, z),
                   rot=(0, -1.2 * k, 3 * (k % 2) - 1.5), r=0.03, steps=1)
        L.rbox("ChimneyCap", (0.7, 0.7, 0.1), m["stone2"], loc=(1.2, 0.51, 4.93), rot=(0, -6, 0), r=0.03, steps=1)


BUILDERS = {"Planner": planner, "Researcher": researcher, "Analyst": analyst, "Writer": writer}


def build(join=True):
    for agent, fn in BUILDERS.items():
        L.fresh_collection(f"Building_{agent}")
        fn()
        L.assemble_nodes(f"Building_{agent}", {f"{agent}_Building": ((0, 0, 0), None)}, join=join)
