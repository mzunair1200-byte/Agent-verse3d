"""
The player: the young explorer you walk around the island with. Yellow hoodie
with drawstrings and a kangaroo pocket, an AgentVerse badge, rolled-up jeans,
red sneakers, and a big coral backpack with a sleeping mat and a water bottle.

The GAME animates the player (walking, waving, jumping), so this model has no
animations. It is split into six named pieces that match the game's own joints:
Body, Head, Arm_L, Arm_R, Leg_L, Leg_R. Each piece is modelled around its joint
(the hip, the shoulder, the neck) exactly where the game swings it from.
"""

import math

import avlib as L
from avlib import Frame, on

NAME = "Player"
EXPORTS = [(NAME, "player.glb")]
ANIMATED = False

# Joint positions, the same numbers as frontend/src/world/player.js (Blender axes).
NODES = {
    "Body": ((0, 0, 0), None),
    "Leg_L": ((-0.17, 0, 0.75), "Body"),
    "Leg_R": ((0.17, 0, 0.75), "Body"),
    "Arm_L": ((-0.44, 0, 1.42), "Body"),
    "Arm_R": ((0.44, 0, 1.42), "Body"),
    "Head": ((0, 0, 2.05), "Body"),
}


def materials():
    return dict(
        skin=L.mat("Player_Skin", "#f2c6a0", rough=0.55),
        hair=L.mat("Player_Hair", "#4a2f22", rough=0.5),
        hoodie=L.mat("Player_Hoodie", "#ffcf3f", rough=0.6),
        hoodie2=L.mat("Player_HoodieDeep", "#f4b02a", rough=0.6),
        jeans=L.mat("Player_Jeans", "#3d5a99", rough=0.6),
        jeans2=L.mat("Player_JeansLight", "#6f8fd1", rough=0.6),
        shoe=L.mat("Player_Shoe", "#ef4444", rough=0.45),
        sole=L.mat("Player_Sole", "#f8f7f4", rough=0.6),
        pack=L.mat("Player_Pack", "#ef6f5e", rough=0.55),
        pack2=L.mat("Player_PackDeep", "#c84b3e", rough=0.55),
        mat_=L.mat("Player_Mat", "#22c55e", rough=0.6),
        bottle=L.mat("Player_Bottle", "#38bdf8", rough=0.3),
        white=L.mat("AV_White", L.WHITE, rough=0.35),
        ink=L.mat("AV_Ink", L.INK, rough=0.5),
        cheek=L.mat("AV_Cheek", "#ff9a9a", rough=0.6),
        metal=L.mat("AV_Metal", L.METAL, rough=0.3, metal=0.6),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3),
        purple=L.mat("Planner_Body", L.AGENT_COLORS["Planner"], rough=0.38),
        cyan=L.mat("Researcher_Body", L.AGENT_COLORS["Researcher"], rough=0.38),
        amber=L.mat("Analyst_Body", L.AGENT_COLORS["Analyst"], rough=0.38),
        blue=L.mat("Writer_Body", L.AGENT_COLORS["Writer"], rough=0.38),
    )


def head(m):
    with on("Head"):
        z = 2.05
        L.blob("Head", (0.46, 0.43, 0.43), m["skin"], loc=(0, 0, z), e=(0.95, 0.95))
        for sx in (-1, 1):
            L.blob(f"Ear_{sx}", (0.05, 0.07, 0.09), m["skin"], loc=(sx * 0.45, 0.03, z - 0.03))
            # eyes: glossy dark ovals with a white shine
            L.blob(f"Eye_{sx}", (0.058, 0.03, 0.082), m["ink"], loc=(sx * 0.155, -0.395, z - 0.01), rot=(-8, 0, sx * -18))
            L.sphere(f"Shine_{sx}", 0.02, m["white"], loc=(sx * 0.155 - 0.018, -0.425, z + 0.025))
            L.tube(f"Brow_{sx}", [(sx * 0.1, -0.41, z + 0.12), (sx * 0.16, -0.415, z + 0.14), (sx * 0.22, -0.395, z + 0.12)],
                   0.016, m["hair"])
            L.blob(f"Cheek_{sx}", (0.075, 0.02, 0.045), m["cheek"], loc=(sx * 0.26, -0.35, z - 0.12), rot=(-10, 0, sx * -32))
        L.blob("Nose", (0.04, 0.03, 0.032), m["skin"], loc=(0, -0.435, z - 0.06))
        # a happy open mouth: a "D" turned on its side, with a tongue
        mouth = [(0.055 * math.cos(math.radians(a)), 0.045 * math.sin(math.radians(a))) for a in range(180, 361, 15)]
        L.slab("Mouth", mouth, 0.02, m["ink"], loc=(0, -0.412, z - 0.1), rot=(104, 0, 0), bevel=0.006)
        L.blob("Tongue", (0.028, 0.01, 0.016), m["cheek"], loc=(0, -0.428, z - 0.135), rot=(14, 0, 0))
        # hair: a soft cap, a swoopy fringe, sideburns and a cowlick
        L.blob("HairCap", (0.49, 0.46, 0.32), m["hair"], loc=(0, 0.05, z + 0.16), rot=(-12, 0, 0), e=(0.85, 0.9))
        L.blob("HairBack", (0.44, 0.3, 0.3), m["hair"], loc=(0, 0.2, z - 0.02), e=(0.9, 0.9))
        for k, (x, rz, s) in enumerate(((-0.25, -14, 0.9), (-0.06, -6, 1.1), (0.15, 10, 1.0), (0.31, 24, 0.75))):
            L.blob(f"Fringe{k}", (0.13 * s, 0.09, 0.07 * s), m["hair"], loc=(x, -0.33, z + 0.26 - 0.02 * abs(x) * 3),
                   rot=(-35, rz * 0.4, rz), e=(0.8, 0.8))
        for sx in (-1, 1):
            L.blob(f"Sideburn_{sx}", (0.05, 0.08, 0.1), m["hair"], loc=(sx * 0.42, -0.06, z + 0.08), e=(0.8, 0.8))
        L.tube("Cowlick", [(0.02, 0.02, z + 0.46), (0.06, -0.02, z + 0.56), (0.0, -0.06, z + 0.6)], 0.035, m["hair"], r_end=0.012)


def body(m):
    with on("Body"):
        L.cyl("Neck", 0.12, 0.2, m["skin"], loc=(0, 0, 1.68))
        L.blob("Hoodie", (0.38, 0.32, 0.42), m["hoodie"], loc=(0, 0, 1.17), e=(0.75, 0.8), taper=(0.05, 0.0))
        L.torus("Hem", 0.31, 0.06, m["hoodie2"], loc=(0, 0, 0.8), scale=(1, 0.85, 1))
        # the hood lying behind the neck, with its opening
        L.blob("Hood", (0.3, 0.17, 0.15), m["hoodie"], loc=(0, 0.2, 1.6), rot=(18, 0, 0), e=(0.8, 0.8))
        L.blob("HoodInside", (0.2, 0.06, 0.08), m["hoodie2"], loc=(0, 0.14, 1.66), rot=(30, 0, 0))
        L.torus("Collar", 0.15, 0.04, m["hoodie2"], loc=(0, -0.02, 1.6), rot=(-12, 0, 0))
        for sx in (-1, 1):  # drawstrings
            L.tube(f"String_{sx}", [(sx * 0.07, -0.18, 1.58), (sx * 0.08, -0.3, 1.45), (sx * 0.075, -0.31, 1.32)], 0.012, m["white"])
            L.cyl(f"Aglet_{sx}", 0.016, 0.05, m["ink"], loc=(sx * 0.075, -0.31, 1.29))
        # kangaroo pocket and the AgentVerse badge (four agent colours)
        L.slab("Pocket", [(x, y) for x, y, _ in L.fillet([(-0.22, -0.1, 0.05), (0.22, -0.1, 0.05), (0.16, 0.12, 0.04), (-0.16, 0.12, 0.04)], closed=True)],
               0.03, m["hoodie2"], loc=(0, -0.32, 0.98), rot=(84, 0, 0), bevel=0.01)
        badge = Frame((-0.19, -0.335, 1.4), (82, 0, 18))
        L.cyl("Badge", 0.06, 0.018, m["white"], loc=badge.p(), rot=badge.r())
        for k, key in enumerate(("purple", "cyan", "amber", "blue")):
            a = math.radians(45 + 90 * k)
            L.sphere(f"BadgeDot{k}", 0.017, m[key], loc=badge.p(0.027 * math.cos(a), 0.027 * math.sin(a), 0.012))
        L.blob("Hips", (0.31, 0.25, 0.14), m["jeans"], loc=(0, 0, 0.8), e=(0.7, 0.8))
        L.rbox("BeltLoop", (0.04, 0.02, 0.06), m["jeans2"], loc=(0.12, -0.24, 0.84), r=0.008)


def backpack(m):
    with on("Body"):
        L.blob("Pack", (0.28, 0.16, 0.31), m["pack"], loc=(0, 0.42, 1.2), e=(0.45, 0.55))
        L.blob("PackFlap", (0.29, 0.17, 0.1), m["pack2"], loc=(0, 0.43, 1.44), rot=(-6, 0, 0), e=(0.5, 0.6))
        L.blob("PackPocket", (0.18, 0.07, 0.12), m["pack2"], loc=(0, 0.57, 1.06), e=(0.45, 0.6))
        L.rbox("PocketZip", (0.2, 0.02, 0.015), m["ink"], loc=(0, 0.635, 1.13), r=0.006)
        for sx in (-1, 1):
            L.rbox(f"Buckle_{sx}", (0.05, 0.03, 0.06), m["ink"], loc=(sx * 0.11, 0.6, 1.35), r=0.01)
            L.tube(f"FlapStrap_{sx}", [(sx * 0.11, 0.58, 1.48), (sx * 0.11, 0.61, 1.38), (sx * 0.11, 0.6, 1.33)], 0.016, m["pack2"], flat=0.4)
            # shoulder straps over the hoodie
            L.tube(f"Strap_{sx}", [(sx * 0.18, 0.3, 1.46), (sx * 0.24, 0.1, 1.6), (sx * 0.24, -0.2, 1.52), (sx * 0.22, -0.32, 1.3),
                                   (sx * 0.2, -0.26, 1.05)], 0.028, m["pack2"], flat=0.4)
        # rolled sleeping mat on top, and a water bottle in the side pocket
        L.cyl("Mat", 0.1, 0.56, m["mat_"], loc=(0, 0.42, 1.6), rot=(0, 90, 0))
        L.torus("MatSpiral", 0.075, 0.012, m["mat_"], loc=(0.285, 0.42, 1.6), rot=(0, 90, 0))
        for sx in (-1, 1):
            L.torus(f"MatStrap_{sx}", 0.105, 0.012, m["ink"], loc=(sx * 0.16, 0.42, 1.6), rot=(0, 90, 0))
        L.cyl("Bottle", 0.06, 0.24, m["bottle"], loc=(0.3, 0.42, 1.1))
        L.cyl("BottleCap", 0.04, 0.05, m["white"], loc=(0.3, 0.42, 1.245))
        L.blob("SidePocket", (0.07, 0.09, 0.07), m["pack2"], loc=(0.29, 0.42, 1.02), e=(0.6, 0.6))


def arms(m):
    for side, sx in (("L", -1), ("R", 1)):
        with on(f"Arm_{side}"):
            x = sx * 0.44
            L.sphere(f"Shoulder_{side}", 0.12, m["hoodie"], loc=(x, 0, 1.42))
            L.tube(f"Sleeve_{side}", [(x, 0, 1.42), (x + sx * 0.01, -0.01, 1.15), (x, -0.02, 0.92)], 0.1, m["hoodie"], r_end=0.09)
            L.torus(f"Cuff_{side}", 0.085, 0.035, m["hoodie2"], loc=(x, -0.02, 0.9))
            L.mitten(f"Hand_{side}", m["skin"], (x, -0.03, 0.8), size=0.1, side=-sx)


def legs(m):
    for side, sx in (("L", -1), ("R", 1)):
        with on(f"Leg_{side}"):
            x = sx * 0.17
            L.lathe(f"Jeans_{side}", L.fillet([(0, 0.2, 0), (0.12, 0.2, 0.02), (0.135, 0.72, 0.05), (0, 0.78, 0)]), m["jeans"],
                    loc=(x, 0, 0))
            L.torus(f"Rollup_{side}", 0.125, 0.04, m["jeans2"], loc=(x, 0, 0.23))
            L.cyl(f"Sock_{side}", 0.085, 0.08, m["white"], loc=(x, 0, 0.16))
            # chunky sneaker
            L.blob(f"Shoe_{side}", (0.135, 0.21, 0.085), m["shoe"], loc=(x, -0.06, 0.1), e=(0.6, 0.75), taper=(-0.1, -0.15))
            L.blob(f"Sole_{side}", (0.145, 0.225, 0.03), m["sole"], loc=(x, -0.065, 0.03), e=(0.3, 0.7))
            L.blob(f"ToeCap_{side}", (0.11, 0.08, 0.05), m["sole"], loc=(x, -0.21, 0.07), e=(0.7, 0.8))
            for k in range(3):  # laces
                L.rbox(f"Lace_{side}_{k}", (0.11, 0.02, 0.014), m["white"], loc=(x, -0.11 + k * 0.05, 0.175 - k * 0.006),
                       rot=(-25, 0, 0), r=0.005)


def build(join=True):
    L.fresh_collection(NAME)
    m = materials()
    head(m)
    body(m)
    backpack(m)
    arms(m)
    legs(m)
    return L.assemble_nodes(NAME, NODES, join=join)
