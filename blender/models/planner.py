"""
The Planner: the team's commander. Purple, stands on two legs, peaked cap with a
glowing star badge, gold epaulettes, a radio on its back and a clipboard in hand.

Personality (one animation per agent status):
  Idle      stands proud, breathes, looks around, checks the clipboard now and then
  Waiting   taps a foot, hand on hip, tilts its head
  Thinking  paces on the spot, hand on chin, turning side to side
  Tool      points at the kanban board (to its right and behind), tapping the air
  Done      salutes, chest out, a little hop
  Error     panics: arms flailing, head shaking, legs jittering
"""

import avlib as L
from avlib import Frame, on

NAME = "Planner"
EXPORTS = [(NAME, "robots/planner.glb")]

BONES = {
    "Root": ((0, 0, 0), (0, 0, 0.25), None),
    "Body": ((0, 0, 0.72), (0, 0, 1.3), "Root"),
    "Leg_L": ((-0.2, 0, 0.64), (-0.2, 0, 0.3), "Root"),
    "Leg_R": ((0.2, 0, 0.64), (0.2, 0, 0.3), "Root"),
    "Head": ((0, 0, 1.64), (0, 0, 2.0), "Body"),
    "Arm_L": ((-0.47, 0, 1.47), (-0.52, -0.06, 1.0), "Body"),
    "Arm_R": ((0.47, 0, 1.47), (0.52, -0.06, 1.0), "Body"),
    "Board": ((-0.5, -0.1, 0.92), (-0.5, -0.1, 1.1), "Arm_L"),
}

FRAMES = {"Idle": 96, "Waiting": 96, "Thinking": 96, "Tool": 48, "Done": 48, "Error": 48, "Wave": 48}


def materials():
    c = L.AGENT_COLORS[NAME]
    return dict(
        body=L.mat("Planner_Body", c, rough=0.38),
        deep=L.mat("Planner_Deep", "#6d3fd6", rough=0.4),
        slate=L.mat("Planner_Slate", "#4a4168", rough=0.5),
        white=L.mat("AV_White", L.WHITE, rough=0.35),
        ink=L.mat("AV_Ink", L.INK, rough=0.5),
        rubber=L.mat("AV_Rubber", "#5b5470", rough=0.8),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3),
        screen=L.mat("AV_Screen", L.SCREEN, rough=0.15),
        eyes=L.mat("Planner_Eyes", c, emit=3.0),
        glow=L.mat("Planner_Glow", c, emit=2.0),
        light=L.mat("Planner_Light", "#fde047", emit=2.0),
        wood=L.mat("AV_Wood", "#b98458", rough=0.6),
        paper=L.mat("AV_Paper", "#fffdf5", rough=0.7),
        metal=L.mat("AV_Metal", L.METAL, rough=0.3, metal=0.6),
        red=L.mat("AV_Red", L.RED, rough=0.4),
        blue=L.mat("AV_Blue", "#3b82f6", rough=0.4),
        green=L.mat("AV_Green", "#22c55e", rough=0.4),
    )


def legs(m):
    for side, x in (("L", -0.2), ("R", 0.2)):
        with on(f"Leg_{side}"):
            L.sphere(f"Hip_{side}", 0.11, m["ink"], loc=(x, 0, 0.63))
            # trouser leg: a softly tapered column
            L.lathe(f"Trouser_{side}", L.fillet([(0, 0.16, 0), (0.1, 0.16, 0.02), (0.115, 0.58, 0.04), (0, 0.6, 0)]),
                    m["slate"], loc=(x, 0, 0))
            L.torus(f"BootCuff_{side}", 0.105, 0.035, m["body"], loc=(x, 0, 0.2), flat=0.8)
            # a big round boot, toe pointing forward, on a rubber sole
            L.blob(f"Boot_{side}", (0.14, 0.21, 0.1), m["ink"], loc=(x, -0.05, 0.11), e=(0.55, 0.75), taper=(-0.15, -0.1))
            L.blob(f"Sole_{side}", (0.15, 0.22, 0.035), m["rubber"], loc=(x, -0.05, 0.035), e=(0.3, 0.7))
            L.blob(f"ToeCap_{side}", (0.1, 0.07, 0.06), m["deep"], loc=(x, -0.2, 0.1), e=(0.7, 0.8))


def torso(m):
    with on("Body"):
        L.blob("Hips", (0.3, 0.23, 0.13), m["slate"], loc=(0, 0, 0.74), e=(0.5, 0.7))
        L.blob("Torso", (0.4, 0.3, 0.4), m["body"], loc=(0, 0, 1.17), e=(0.5, 0.6), taper=(0.12, 0.04))
        L.torus("Belt", 0.27, 0.05, m["ink"], loc=(0, 0, 0.83), flat=0.8, scale=(1.08, 0.86, 1))
        L.rbox("Buckle", (0.15, 0.04, 0.1), m["gold"], loc=(0, -0.265, 0.83), r=0.02)
        L.rbox("BuckleHole", (0.08, 0.02, 0.04), m["ink"], loc=(0, -0.283, 0.83), r=0.012)
        # chest plate with a gold star and a row of ribbon bars
        L.blob("ChestPlate", (0.22, 0.035, 0.2), m["white"], loc=(0, -0.29, 1.24), e=(0.3, 0.3))
        L.slab("Star", L.star_pts(5, 0.085, 0.038, 0.008), 0.025, m["gold"], loc=(0, -0.33, 1.29), rot=(90, 0, 0), bevel=0.006)
        for i, key in enumerate(("red", "gold", "blue")):
            L.rbox(f"Ribbon{i}", (0.065, 0.02, 0.035), m[key], loc=(-0.075 + i * 0.075, -0.33, 1.135), r=0.008)
        for i, z in enumerate((1.0, 0.92)):
            L.bolt(f"Button{i}", m["gold"], loc=(0, -0.295 - 0.01 * i, z), r=0.024)
        # gold epaulettes with a fringe
        for sx in (-1, 1):
            L.blob(f"Epaulette_{sx}", (0.15, 0.15, 0.045), m["gold"], loc=(sx * 0.35, 0, 1.56), rot=(0, sx * 14, 0), e=(0.6, 0.9))
            for k in range(5):
                a = L.math.radians(-56 + k * 28)
                x = sx * (0.35 + 0.13 * L.math.cos(a))
                y = 0.13 * L.math.sin(a)
                L.tube(f"Fringe_{sx}_{k}", [(x, y, 1.53), (x + sx * 0.012, y, 1.47)], 0.013, m["gold"])
        L.cyl("Neck", 0.11, 0.14, m["ink"], loc=(0, 0, 1.62))
        # radio pack on the back, with a whip antenna
        L.blob("Radio", (0.14, 0.08, 0.15), m["slate"], loc=(0, 0.31, 1.22), e=(0.3, 0.4))
        L.rbox("RadioGrill", (0.16, 0.02, 0.06), m["ink"], loc=(0, 0.39, 1.15), r=0.01)
        L.cyl("RadioKnob", 0.025, 0.03, m["gold"], loc=(-0.07, 0.395, 1.29), rot=(90, 0, 0))
        L.tube("Antenna", [(0.08, 0.36, 1.33), (0.1, 0.39, 1.6), (0.13, 0.42, 1.86)], 0.012, m["ink"], r_end=0.008)
        L.sphere("AntennaTip", 0.035, m["red"], loc=(0.13, 0.42, 1.89))


def head(m):
    with on("Head"):
        L.blob("Head", (0.37, 0.3, 0.27), m["white"], loc=(0, 0, 1.95), e=(0.4, 0.5))
        L.blob("Screen", (0.29, 0.06, 0.17), m["screen"], loc=(0, -0.255, 1.93), e=(0.3, 0.35))
        L.blob("Visor", (0.2, 0.02, 0.042), m["eyes"], loc=(0, -0.318, 1.955), e=(0.9, 0.9))
        L.torus("Mouth", 0.055, 0.012, m["glow"], loc=(0, -0.317, 1.875), rot=(90, 0, 0), arc=130)
        for sx in (-1, 1):
            L.blob(f"Ear_{sx}", (0.05, 0.1, 0.12), m["deep"], loc=(sx * 0.37, 0.01, 1.94), e=(0.45, 0.5))
            for k in range(3):  # little vent slots
                L.rbox(f"EarVent_{sx}_{k}", (0.02, 0.11, 0.016), m["ink"], loc=(sx * 0.415, 0.01, 1.9 + k * 0.04), r=0.006)
        # peaked commander cap: band, crown, brim, gold cord and the glowing star badge
        L.cyl("CapBand", 0.29, 0.1, m["ink"], loc=(0, 0, 2.2), scale=(1, 0.88, 1))
        L.lathe("CapSides", L.fillet([(0, 2.24, 0), (0.29, 2.24, 0), (0.335, 2.33, 0.02), (0, 2.33, 0)]),
                m["body"], scale=(1, 0.9, 1))
        L.blob("CapCrown", (0.36, 0.33, 0.085), m["body"], loc=(0, 0.02, 2.34), rot=(-7, 0, 0), e=(0.5, 0.75))
        brim = [(0.27 * L.math.cos(a), 0.17 * L.math.sin(a)) for a in [L.math.radians(180 + 9 * i) for i in range(21)]]
        L.slab("Brim", brim, 0.024, m["ink"], loc=(0, -0.21, 2.16), rot=(14, 0, 0), bevel=0.008)
        L.tube("Cord", [(-0.25, -0.2, 2.235), (0, -0.275, 2.25), (0.25, -0.2, 2.235)], 0.012, m["gold"])
        L.slab("Badge", L.star_pts(5, 0.07, 0.033, 0.006), 0.03, m["light"], loc=(0, -0.3, 2.31), rot=(78, 0, 0), bevel=0.007)


def arms(m):
    for side, sx in (("L", -1), ("R", 1)):
        with on(f"Arm_{side}"):
            L.sphere(f"Shoulder_{side}", 0.1, m["ink"], loc=(sx * 0.47, 0, 1.47))
            L.tube(f"Arm_{side}", [(sx * 0.47, 0, 1.47), (sx * 0.53, -0.02, 1.24), (sx * 0.52, -0.06, 1.04)],
                   0.085, m["body"], r_end=0.075)
            L.torus(f"Cuff_{side}", 0.075, 0.03, m["white"], loc=(sx * 0.52, -0.065, 1.02), rot=(-8, 0, 0))
            L.mitten(f"Hand_{side}", m["white"], (sx * 0.52, -0.08, 0.92), rot=(-8, 0, 0), size=0.1, side=-sx)


def clipboard(m):
    with on("Board"):
        f = Frame((-0.43, -0.22, 0.97), (-18, 0, 28))
        L.rbox("Board", (0.3, 0.025, 0.4), m["wood"], loc=f.p(), rot=f.r(), r=0.015)
        L.rbox("Paper", (0.25, 0.01, 0.31), m["paper"], loc=f.p(0, -0.017, -0.02), rot=f.r(), r=0.004)
        L.rbox("Clip", (0.13, 0.03, 0.05), m["metal"], loc=f.p(0, -0.02, 0.18), rot=f.r(), r=0.01)
        L.torus("ClipRing", 0.025, 0.008, m["metal"], loc=f.p(0, -0.03, 0.215), rot=f.r(90, 0, 0))
        for i in range(4):
            z = 0.09 - i * 0.065
            L.rbox(f"Line{i}", (0.13, 0.006, 0.014), m["body"], loc=f.p(0.03, -0.024, z), rot=f.r(), r=0.003)
            if i < 3:  # three tasks ticked off
                L.tube(f"Tick{i}", [f.p(-0.095, -0.025, z), f.p(-0.08, -0.025, z - 0.015), f.p(-0.055, -0.025, z + 0.02)],
                       0.006, m["green"], per=3)


# ---------------------------------------------------------------------------
# Animations. t runs 0..1 over the clip; every function loops seamlessly.
# rx < 0 swings an arm forward; ry < 0 raises the right arm sideways (ry > 0 the left).
# ---------------------------------------------------------------------------
wave, pulse = L.wave, L.pulse


def breathe(t, k=1.0):
    return {"Body": {"loc": (0, 0, 0.012 * k * wave(t, 2)), "rot": (1.5 * k * wave(t, 2, 0.25), 0, 0)}}


def merge(*poses):
    out = {}
    for p in poses:
        for bone, v in p.items():
            out.setdefault(bone, {}).update(v)
    return out


def norm(v):
    n = L.math.sqrt(sum(c * c for c in v)) or 1.0
    return tuple(c / n for c in v)


def idle(t):
    look = 14 * wave(t, 1) + 6 * wave(t, 3, 0.1)
    check = pulse(t, 0.7, 0.15)  # glances down at the clipboard once per loop
    return merge(breathe(t), {
        "Head": {"rot": (4 + 14 * check, 0, look * (1 - check))},
        "Arm_L": {"aim": (-0.12, -0.5 - 0.15 * check, -0.85 + 0.2 * check)},
        "Arm_R": {"aim": (0.12, -0.04 + 0.04 * wave(t, 2), -1)},
        "Board": {"rot": (-10 * check, 0, 0)},
    })


def waiting(t):
    tap = sum(pulse(t, a, 0.05) for a in (0.1, 0.35, 0.6, 0.85))
    return merge(breathe(t, 0.6), {
        "Leg_R": {"rot": (-10 * tap, 0, 0), "loc": (0, 0, 0.02 * tap)},
        "Head": {"rot": (0, 9 * wave(t, 1), 6 * wave(t, 1, 0.25))},
        "Arm_L": {"aim": (-0.1, -0.55, -0.8)},
        "Arm_R": {"aim": (-0.15, 0.55, -0.82)},  # hand behind the back, at ease
        "Body": {"rot": (-2, 3 * wave(t, 1), 0)},
    })


def thinking(t):
    step = wave(t, 4)
    turn = 22 * wave(t, 1)
    return merge(breathe(t), {
        "Root": {"loc": (0.18 * wave(t, 1, 0.25), 0, 0), "rot": (0, 0, turn)},
        "Leg_L": {"rot": (-22 * step, 0, 0), "loc": (0, 0, 0.03 * max(0, step))},
        "Leg_R": {"rot": (22 * step, 0, 0), "loc": (0, 0, 0.03 * max(0, -step))},
        "Body": {"loc": (0, 0, 0.02 * abs(step)), "rot": (3, 0, 0)},
        "Head": {"rot": (12, 10 + 4 * wave(t, 2), -6)},
        "Arm_R": {"aim": (-0.62, -0.5, 0.6 + 0.04 * wave(t, 4))},  # hand on chin
        "Arm_L": {"aim": (-0.1, -0.5 + 0.1 * step, -0.85)},
    })


def tool(t):
    tap = max(0.0, wave(t, 4))
    return merge(breathe(t, 0.5), {
        "Body": {"rot": (-3, 0, 16)},
        "Head": {"rot": (-6, 0, 34 + 3 * wave(t, 2))},
        "Arm_R": {"aim": (0.85, 0.15, 0.42 + 0.12 * tap)},  # points at the board: right side, behind
        "Arm_L": {"aim": (-0.05, -0.7, -0.6)},
        "Board": {"rot": (-14, 0, 0)},
    })


def done(t):
    hop = max(0.0, wave(t, 2)) ** 2
    return {
        "Root": {"loc": (0, 0, 0.09 * hop)},
        "Body": {"rot": (-6, 0, 0), "s": (1, 1, 1 + 0.04 * hop)},
        "Leg_L": {"rot": (-8 * hop, 0, 0)},
        "Leg_R": {"rot": (-8 * hop, 0, 0)},
        "Head": {"rot": (-8, 0, 0)},
        "Arm_R": {"aim": (-0.36, -0.42, 0.83)},  # salute: hand to the cap
        "Arm_L": {"aim": (-0.1, -0.05, -1)},
    }


def error(t):
    shake = wave(t, 8)
    return {
        "Root": {"loc": (0.03 * shake, 0, 0)},
        "Leg_L": {"rot": (9 * wave(t, 6), 0, 0)},
        "Leg_R": {"rot": (-9 * wave(t, 6), 0, 0)},
        "Body": {"rot": (-4, 4 * wave(t, 4), 0)},
        "Head": {"rot": (-6, 0, 22 * wave(t, 6))},
        "Arm_L": {"aim": (-0.55 - 0.25 * wave(t, 4), -0.25, 0.8)},
        "Arm_R": {"aim": (0.55 + 0.25 * wave(t, 4, 0.5), -0.25, 0.8)},
        "Board": {"rot": (20 * wave(t, 8), 0, 0)},
    }


def wave_hello(t):
    """Played once when the player walks into the yard: waves with the free (right) hand."""
    return merge(idle(t), L.greet(t, "R"))


CLIPS = {"Idle": idle, "Waiting": waiting, "Thinking": thinking, "Tool": tool, "Done": done, "Error": error,
         "Wave": wave_hello}


def build(join=True):
    L.fresh_collection(NAME)
    m = materials()
    legs(m)
    torso(m)
    head(m)
    arms(m)
    clipboard(m)
    rig = L.assemble(NAME, BONES, join=join)
    L.bake(rig, NAME, CLIPS, frames=FRAMES)
    return rig
