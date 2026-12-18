"""
The Analyst: the team's lab scientist. Amber, rolls on tank treads, has a CRT-TV
head with square pixel eyes, lab goggles pushed up, a light bulb on top, a white
lab coat with a tie, a pen pocket, a chest gauge and a glowing flask.

Personality:
  Idle      rolls a little, swirls the flask and studies it
  Waiting   rocks on its treads, taps the flask, glances around
  Thinking  holds the flask up to its eyes, hand on chin, gauge needle creeping
  Tool      runs Python: types fast on an invisible keyboard, needle jumping
  Done      flask raised high, happy bounce, needle in the green
  Error     needle slams into the red, whole body shakes, arms flail
"""

import math

import avlib as L
from avlib import Frame, on

NAME = "Analyst"
EXPORTS = [(NAME, "robots/analyst.glb")]

GAUGE = Frame((0.21, -0.365, 0.93), (90, 0, 0))  # dial centre; local +Z faces the front
FLASK = Frame((0.63, -0.2, 0.6), (0, 0, 0))  # held upright in the right glove

BONES = {
    "Root": ((0, 0, 0), (0, 0, 0.25), None),
    "Body": ((0, 0, 0.45), (0, 0, 1.15), "Root"),
    "Needle": (GAUGE.p(0, 0, 0.0), GAUGE.p(0, 0, 0.1), "Body"),
    "Head": ((0, 0, 1.2), (0, 0, 1.75), "Body"),
    "Arm_L": ((-0.58, 0, 1.0), (-0.62, -0.08, 0.66), "Body"),
    "Arm_R": ((0.58, 0, 1.0), (0.62, -0.08, 0.66), "Body"),
    "Flask": (FLASK.p(0, 0, 0), FLASK.p(0, 0, 0.15), "Arm_R"),
}

FRAMES = {"Idle": 96, "Waiting": 96, "Thinking": 96, "Tool": 48, "Done": 48, "Error": 48, "Wave": 48}


def materials():
    c = L.AGENT_COLORS[NAME]
    return dict(
        body=L.mat("Analyst_Body", c, rough=0.38),
        deep=L.mat("Analyst_Deep", "#c2410c", rough=0.4),
        white=L.mat("AV_White", L.WHITE, rough=0.35),
        coat=L.mat("Analyst_Coat", "#ffffff", rough=0.55),
        ink=L.mat("AV_Ink", L.INK, rough=0.5),
        rubber=L.mat("AV_Rubber", "#5b5470", rough=0.8),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3),
        metal=L.mat("AV_Metal", L.METAL, rough=0.3, metal=0.6),
        screen=L.mat("AV_Screen", L.SCREEN, rough=0.15),
        eyes=L.mat("Analyst_Eyes", c, emit=3.0),
        glow=L.mat("Analyst_Glow", c, emit=2.0),
        light=L.mat("Analyst_Light", "#fff3b0", emit=2.0),
        glove=L.mat("Analyst_Glove", "#93c5fd", rough=0.5),
        lens=L.mat("AV_Lens", "#7dd3fc", rough=0.1, emit=0.4),
        glass=L.mat("AV_FlaskGlass", "#e0f2fe", rough=0.05, alpha=0.4),
        liquid=L.mat("Analyst_Liquid", "#4ade80", emit=1.5),
        red=L.mat("AV_Red", L.RED, rough=0.4),
        green=L.mat("AV_Green", "#22c55e", rough=0.4),
        blue=L.mat("AV_Blue", "#3b82f6", rough=0.4),
        pocket=L.mat("Analyst_Pocket", "#fde68a", rough=0.5),
        tie=L.mat("Analyst_Tie", "#7c3aed", rough=0.45),
    )


def treads(m):
    with on("Root"):
        for sx in (-1, 1):
            x = sx * 0.37
            # the rubber belt: a stadium shape seen from the side, 0.24 m wide
            L.slab(f"Track_{sx}", L.rrect_pts(0.92, 0.34, 0.17, steps=8), 0.24, m["ink"], loc=(x, 0, 0.17),
                   rot=(90, 0, 90), bevel=0.03)
            for k in range(9):  # tread lugs on the top and bottom runs
                y = -0.32 + k * 0.08
                for z in (0.005, 0.335):
                    L.rbox(f"Lug_{sx}_{k}_{z}", (0.25, 0.035, 0.02), m["rubber"], loc=(x, y, z), r=0.006, steps=1)
            for k, y in enumerate((-0.29, 0.0, 0.29)):  # road wheels with gold hubcaps
                L.cyl(f"Wheel_{sx}_{k}", 0.115 if k != 1 else 0.1, 0.05, m["metal"], loc=(x + sx * 0.13, y, 0.17), rot=(0, 90, 0))
                L.cyl(f"Hub_{sx}_{k}", 0.045, 0.03, m["gold"], loc=(x + sx * 0.16, y, 0.17), rot=(0, 90, 0))
            L.rbox(f"Fender_{sx}", (0.3, 0.86, 0.045), m["body"], loc=(x, 0, 0.375), r=0.018)
            L.rbox(f"FenderStripe_{sx}", (0.302, 0.4, 0.047), m["deep"], loc=(x, 0, 0.375), r=0.018)
        L.blob("Chassis", (0.24, 0.34, 0.12), m["ink"], loc=(0, 0, 0.36), e=(0.4, 0.5))


def body(m):
    with on("Body"):
        L.blob("Body", (0.52, 0.38, 0.38), m["body"], loc=(0, 0, 0.84), e=(0.42, 0.5))
        L.blob("Waist", (0.42, 0.32, 0.08), m["deep"], loc=(0, 0, 0.49), e=(0.5, 0.6))
        # lab coat: two white lapels in a V with a purple tie between them
        for sx in (-1, 1):
            lapel = [(sx * 0.03, 0.33), (sx * 0.2, 0.33), (sx * 0.09, -0.16), (sx * 0.0, -0.3), (sx * 0.0, 0.1)]
            if sx < 0:
                lapel = list(reversed(lapel))
            L.slab(f"Lapel_{sx}", [(x, y) for x, y, _ in L.fillet([(x, y, 0.03) for x, y in lapel], closed=True)],
                   0.03, m["coat"], loc=(sx * 0.045, -0.372, 0.86), rot=(90, 0, 0), bevel=0.008)
        L.slab("Tie", [(-0.035, 0.2), (0.035, 0.2), (0.05, -0.12), (0, -0.19), (-0.05, -0.12)], 0.02, m["tie"],
               loc=(0, -0.37, 0.92), rot=(90, 0, 0), bevel=0.005)
        L.blob("TieKnot", (0.04, 0.025, 0.035), m["tie"], loc=(0, -0.375, 1.12), e=(0.6, 0.7))
        # pen pocket on the left side of the coat
        L.slab("Pocket", L.rrect_pts(0.17, 0.13, 0.02), 0.02, m["pocket"], loc=(-0.23, -0.385, 0.74), rot=(90, 0, 0), bevel=0.005)
        for k, key in enumerate(("red", "blue", "green")):
            x = -0.28 + k * 0.05
            L.cyl(f"Pen_{k}", 0.014, 0.16, m[key], loc=(x, -0.39, 0.81), rot=(0, (k - 1) * 6, 0))
            L.cyl(f"PenClip_{k}", 0.016, 0.03, m["metal"], loc=(x + (k - 1) * 0.008, -0.392, 0.885), rot=(0, (k - 1) * 6, 0))
        # chest gauge: white dial, red zone, ticks, metal rim (the needle is its own bone)
        L.cyl("Dial", 0.14, 0.03, m["white"], loc=GAUGE.p(0, 0, -0.005), rot=GAUGE.r())
        L.torus("DialRim", 0.142, 0.018, m["metal"], loc=GAUGE.p(0, 0, 0.005), rot=GAUGE.r())
        zone = [(0, 0)] + [(0.12 * math.cos(math.radians(a)), 0.12 * math.sin(math.radians(a))) for a in range(-10, 41, 5)]
        L.slab("RedZone", zone, 0.004, m["red"], loc=GAUGE.p(0, 0, 0.012), rot=GAUGE.r())
        L.slab("GreenZone", [(0, 0)] + [(0.12 * math.cos(math.radians(a)), 0.12 * math.sin(math.radians(a))) for a in range(140, 191, 5)],
               0.004, m["green"], loc=GAUGE.p(0, 0, 0.012), rot=GAUGE.r())
        L.cyl("DialFace", 0.085, 0.006, m["white"], loc=GAUGE.p(0, 0, 0.014), rot=GAUGE.r())
        for k in range(7):
            a = math.radians(-10 + k * 33.3)
            L.rbox(f"Tick{k}", (0.022, 0.006, 0.004), m["ink"], loc=GAUGE.p(0.105 * math.cos(a), 0.105 * math.sin(a), 0.018),
                   rot=GAUGE.r(0, 0, math.degrees(a)), r=0.0)
        L.cyl("Neck", 0.12, 0.12, m["ink"], loc=(0, 0, 1.2))
        # back: a cooling fan
        L.cyl("FanBox", 0.17, 0.05, m["deep"], loc=(0, 0.37, 0.86), rot=(90, 0, 0))
        for k in range(4):
            L.rbox(f"FanGrill{k}", (0.26, 0.02, 0.018), m["ink"], loc=(0, 0.4, 0.78 + k * 0.055), r=0.008)
    with on("Needle"):
        L.slab("Needle", [(-0.008, 0), (0.008, 0), (0.002, 0.1), (-0.002, 0.1)], 0.006, m["ink"],
               loc=GAUGE.p(0, 0, 0.024), rot=GAUGE.r(0, 0, 0))
        L.bolt("NeedleCap", m["gold"], GAUGE.p(0, 0, 0.026), rot=GAUGE.r(), r=0.018)


def head(m):
    with on("Head"):
        L.blob("Head", (0.45, 0.34, 0.31), m["white"], loc=(0, 0, 1.5), e=(0.3, 0.38))
        L.blob("Screen", (0.34, 0.06, 0.22), m["screen"], loc=(0, -0.3, 1.47), e=(0.35, 0.38))
        for sx in (-1, 1):
            L.rbox(f"Eye_{sx}", (0.1, 0.03, 0.11), m["eyes"], loc=(sx * 0.12, -0.355, 1.49), r=0.025)
        L.rbox("Mouth", (0.13, 0.025, 0.022), m["glow"], loc=(0, -0.355, 1.37), r=0.01)
        # TV knobs on one side, speaker slots on the other
        for k, z in enumerate((1.56, 1.42)):
            L.cyl(f"Knob{k}", 0.05, 0.05, m["gold"], loc=(0.47, -0.08, z), rot=(0, 90, 0))
            L.rbox(f"KnobMark{k}", (0.012, 0.012, 0.06), m["ink"], loc=(0.497, -0.08, z), rot=(25 * (k * 2 - 1), 0, 0), r=0.0)
        for k in range(4):
            L.rbox(f"Speaker{k}", (0.03, 0.16, 0.018), m["ink"], loc=(-0.45, 0, 1.41 + k * 0.05), r=0.008)
        # goggles pushed up on the forehead, held by a strap
        L.torus("Strap", 0.395, 0.02, m["ink"], loc=(0, 0.02, 1.7), flat=1.6, scale=(1.08, 0.83, 1))
        for sx in (-1, 1):
            f = Frame((sx * 0.13, -0.31, 1.72), (78, 0, 0))
            L.lathe(f"Goggle_{sx}", L.fillet([(0, -0.03, 0), (0.1, -0.03, 0.02), (0.1, 0.04, 0.02), (0.075, 0.045, 0), (0, 0.045, 0)]),
                    m["metal"], loc=f.p(), rot=f.r())
            L.cyl(f"GoggleLens_{sx}", 0.074, 0.02, m["lens"], loc=f.p(0, 0, 0.04), rot=f.r())
            L.blob(f"Shine_{sx}", (0.022, 0.01, 0.012), m["white"], loc=f.p(-0.03, 0.03, 0.05), rot=f.r(0, 0, 30))
        L.tube("GoggleBridge", [(-0.04, -0.33, 1.735), (0, -0.335, 1.745), (0.04, -0.33, 1.735)], 0.014, m["metal"])
        # the light bulb (glows while the agent works)
        screw = [(0, 1.79, 0)]
        for k in range(5):
            screw += [(0.075, 1.8 + k * 0.026, 0), (0.065, 1.813 + k * 0.026, 0)]
        screw += [(0.07, 1.93, 0), (0, 1.93, 0)]
        L.lathe("BulbBase", screw, m["metal"], seg=20)
        L.lathe("Bulb", L.fillet([(0, 1.92, 0), (0.06, 1.93, 0.02), (0.065, 1.98, 0.04), (0.14, 2.07, 0.1), (0.12, 2.2, 0.1), (0, 2.23, 0)], steps=6),
                m["light"])


def arms(m):
    for side, sx in (("L", -1), ("R", 1)):
        with on(f"Arm_{side}"):
            L.sphere(f"Shoulder_{side}", 0.12, m["ink"], loc=(sx * 0.58, 0, 1.0))
            L.tube(f"Sleeve_{side}", [(sx * 0.58, 0, 1.0), (sx * 0.63, -0.03, 0.84), (sx * 0.62, -0.08, 0.7)],
                   0.1, m["coat"], r_end=0.095)
            L.torus(f"Cuff_{side}", 0.09, 0.03, m["body"], loc=(sx * 0.62, -0.085, 0.69), rot=(-10, 0, 0))
            L.mitten(f"Glove_{side}", m["glove"], (sx * 0.62, -0.1, 0.58), rot=(-10, 0, 0), size=0.12, side=-sx)


def flask(m):
    with on("Flask"):
        f = Frame((0, 0, 0), (0, 0, 0), FLASK)
        f.m = f.m @ L.Matrix.Scale(1.35, 4)  # a big, readable flask
        L.lathe("FlaskGlass", L.fillet([(0, -0.08, 0), (0.1, -0.08, 0.03), (0.035, 0.08, 0.04), (0.035, 0.16, 0.01),
                                        (0.03, 0.16, 0), (0.03, 0.08, 0.04), (0.09, -0.07, 0.02), (0, -0.07, 0)], steps=4),
                m["glass"], loc=f.p(), rot=f.r())
        L.torus("FlaskLip", 0.036, 0.01, m["glass"], loc=f.p(0, 0, 0.16), rot=f.r())
        L.lathe("Liquid", L.fillet([(0, -0.07, 0), (0.088, -0.07, 0.02), (0.055, 0.0, 0.0), (0, 0.0, 0)], steps=3),
                m["liquid"], loc=f.p(), rot=f.r())
        for k, (x, z, r) in enumerate(((0.0, 0.05, 0.018), (0.012, 0.11, 0.013), (-0.008, 0.2, 0.02), (0.01, 0.25, 0.012))):
            L.sphere(f"Bubble{k}", r, m["liquid"], loc=f.p(x, 0, z))


# ---------------------------------------------------------------------------
# Animations (see avlib for the conventions)
# ---------------------------------------------------------------------------
wave, pulse, ease = L.wave, L.pulse, L.ease
GREEN, MID, RED = 70.0, 0.0, -62.0  # needle angles (degrees around the dial)


def merge(*poses):
    out = {}
    for p in poses:
        for bone, v in p.items():
            out.setdefault(bone, {}).update(v)
    return out


def idle(t):
    swirl = (0.06 * math.cos(math.tau * t * 4), 0.06 * math.sin(math.tau * t * 4))
    return {
        "Root": {"loc": (0, 0.04 * wave(t, 1), 0)},
        "Body": {"loc": (0, 0, 0.012 * wave(t, 2)), "rot": (2 * wave(t, 1), 0, 0)},
        "Head": {"rot": (8, 0, 14 + 4 * wave(t, 2))},
        "Arm_R": {"aim": (0.1 + swirl[0], -0.55 + swirl[1], -0.8)},
        "Arm_L": {"aim": (-0.15, -0.1, -1)},
        "Needle": {"roll": MID + 10 * wave(t, 2)},
    }


def waiting(t):
    tap = sum(pulse(t, a, 0.04) for a in (0.15, 0.4, 0.65, 0.9))
    return {
        "Root": {"loc": (0, 0.06 * wave(t, 2), 0)},
        "Body": {"rot": (-4 * wave(t, 2), 0, 0)},
        "Head": {"rot": (0, 8 * wave(t, 1), 24 * wave(t, 1, 0.25))},
        "Arm_R": {"aim": (0.05, -0.75, -0.6)},
        "Arm_L": {"aim": (0.35, -0.75, -0.5 + 0.12 * tap)},
        "Needle": {"roll": MID + 5 * wave(t, 4)},
    }


def thinking(t):
    return {
        "Body": {"loc": (0, 0, 0.01 * wave(t, 2)), "rot": (3, 0, -6)},
        "Head": {"rot": (-4, 8 + 5 * wave(t, 1), -6)},
        "Arm_R": {"aim": (-0.35, -0.75, 0.35 + 0.05 * wave(t, 2))},  # flask up to its eyes
        "Arm_L": {"aim": (0.55, -0.55, 0.45)},  # hand on chin
        "Flask": {"rot": (0, 18 * wave(t, 2), 0)},
        "Needle": {"roll": MID + 30 * t if t < 0.8 else MID + 24 * (1 - (t - 0.8) / 0.2)},
    }


def tool(t):
    k = wave(t, 12)
    return {
        "Body": {"loc": (0, 0, 0.01 * abs(k)), "rot": (6, 0, 0)},
        "Head": {"rot": (14 + 3 * wave(t, 6), 0, 4 * wave(t, 2))},
        "Arm_L": {"aim": (0.05, -0.9, -0.42 + 0.1 * k)},  # typing fast
        "Arm_R": {"aim": (-0.05, -0.9, -0.42 - 0.1 * k)},
        "Needle": {"roll": MID + 40 * wave(t, 5) * wave(t, 3, 0.2)},
    }


def done(t):
    hop = max(0.0, wave(t, 2)) ** 2
    return {
        "Root": {"loc": (0, 0, 0.06 * hop)},
        "Body": {"rot": (-6, 0, 0), "s": (1, 1, 1 + 0.05 * hop)},
        "Head": {"rot": (-12, 0, 0)},
        "Arm_R": {"aim": (0.35, -0.2, 0.9)},  # flask raised high
        "Arm_L": {"aim": (-0.7, -0.15, 0.6 + 0.15 * wave(t, 2))},
        "Flask": {"rot": (0, 15 * wave(t, 4), 0)},
        "Needle": {"roll": GREEN + 4 * wave(t, 6)},
    }


def error(t):
    shake = wave(t, 10)
    return {
        "Root": {"loc": (0.035 * shake, 0, 0)},
        "Body": {"rot": (-6, 6 * wave(t, 5), 0)},
        "Head": {"rot": (-8, 0, 20 * wave(t, 7))},
        "Arm_L": {"aim": (-0.7, -0.3, 0.5 + 0.35 * wave(t, 4))},
        "Arm_R": {"aim": (0.7, -0.3, 0.5 + 0.35 * wave(t, 4, 0.5))},
        "Flask": {"rot": (25 * wave(t, 8), 0, 0)},
        "Needle": {"roll": RED + 6 * wave(t, 16)},
    }


def wave_hello(t):
    """Played once when the player walks into the yard: waves with the free (left) hand."""
    return merge(idle(t), L.greet(t, "L"))


CLIPS = {"Idle": idle, "Waiting": waiting, "Thinking": thinking, "Tool": tool, "Done": done, "Error": error,
         "Wave": wave_hello}


def build(join=True):
    L.fresh_collection(NAME)
    m = materials()
    treads(m)
    body(m)
    head(m)
    arms(m)
    flask(m)
    rig = L.assemble(NAME, BONES, join=join)
    L.bake(rig, NAME, CLIPS, frames=FRAMES)
    return rig
