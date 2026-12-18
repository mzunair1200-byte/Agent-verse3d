"""
The Researcher: the team's scholar. Cyan, hovers on a little jet, wears big round
glasses and bushy eyebrows, has a satellite dish on its head, a satchel of
scrolls, and always carries an open book.

Personality:
  Idle      hovers, dish slowly scanning, glances at the book
  Waiting   looks around, drums its fingers on the book cover
  Thinking  reads closely, pages flip, scratches its head
  Tool      web search! dish spins fast, looks up, points at the sky
  Done      happy spin in the air, arms up
  Error     the jet sputters, it sinks, dish droops, head shakes
"""

import math

import avlib as L
from avlib import Frame, on

NAME = "Researcher"
EXPORTS = [(NAME, "robots/researcher.glb")]

# The open book: where the hand holds it, tilted towards the reader.
BOOK = Frame((0.4, -0.2, 0.66), (48, 0, -18))

BONES = {
    "Root": ((0, 0, 0), (0, 0, 0.2), None),
    "Jet": ((0, 0, 0.3), (0, 0, 0.08), "Root"),
    "Body": ((0, 0, 0.5), (0, 0, 1.2), "Root"),
    "Head": ((0, 0, 1.32), (0, 0, 1.9), "Body"),
    "Dish": ((0, 0, 1.93), (0, 0, 2.05), "Head"),
    "Bowl": ((0, 0, 2.06), (0, -0.08, 2.16), "Dish"),
    "Arm_L": ((-0.4, 0, 1.12), (-0.46, -0.05, 0.8), "Body"),
    "Arm_R": ((0.4, 0, 1.12), (0.46, -0.05, 0.8), "Body"),
    "Book": (BOOK.p(0, 0, -0.02), BOOK.p(0, 0.1, -0.02), "Arm_R"),
    "Page": (BOOK.p(0, -0.13, 0.016), BOOK.p(0, 0.13, 0.016), "Book"),
}

FRAMES = {"Idle": 96, "Waiting": 96, "Thinking": 96, "Tool": 48, "Done": 48, "Error": 48, "Wave": 48}


def materials():
    c = L.AGENT_COLORS[NAME]
    return dict(
        body=L.mat("Researcher_Body", c, rough=0.38),
        deep=L.mat("Researcher_Deep", "#0e7490", rough=0.4),
        white=L.mat("AV_White", L.WHITE, rough=0.35),
        ink=L.mat("AV_Ink", L.INK, rough=0.5),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3),
        screen=L.mat("AV_Screen", L.SCREEN, rough=0.15),
        eyes=L.mat("Researcher_Eyes", c, emit=3.0),
        glow=L.mat("Researcher_Glow", c, emit=2.0),
        flame=L.mat("Researcher_Flame", "#a5f3fc", emit=3.0),
        light=L.mat("Researcher_Light", c, emit=2.0),
        leather=L.mat("AV_Leather", "#9a5b34", rough=0.6),
        paper=L.mat("AV_Paper", "#fffdf5", rough=0.7),
        cover=L.mat("Researcher_Cover", "#dc2626", rough=0.5),
        metal=L.mat("AV_Metal", L.METAL, rough=0.3, metal=0.6),
    )


def thruster(m):
    with on("Root"):
        L.lathe("Nozzle", L.fillet([(0, 0.27, 0), (0.1, 0.27, 0.02), (0.13, 0.33, 0.02), (0.22, 0.5, 0.04), (0, 0.52, 0)]),
                m["ink"])
        L.torus("JetRing", 0.13, 0.03, m["glow"], loc=(0, 0, 0.3))
        for k in range(4):  # little fins
            a = k * 90 + 45
            L.rbox(f"Fin{k}", (0.03, 0.12, 0.1), m["deep"],
                   loc=(0.19 * math.cos(math.radians(a)), 0.19 * math.sin(math.radians(a)), 0.39), rot=(0, 0, a + 90), r=0.012)
    with on("Jet"):  # the flame: the Jet bone scales it to flicker
        L.lathe("Flame", L.fillet([(0, 0.04, 0), (0.06, 0.12, 0.03), (0.1, 0.26, 0.02), (0, 0.29, 0)]), m["flame"])


def body(m):
    with on("Body"):
        L.blob("Body", (0.4, 0.37, 0.44), m["body"], loc=(0, 0, 0.88), e=(0.9, 0.9), taper=(-0.12, -0.1))
        L.blob("Belly", (0.2, 0.04, 0.2), m["white"], loc=(0, -0.335, 0.8), rot=(-8, 0, 0), e=(0.7, 0.7))
        # open-book emblem on the belly
        for sx in (-1, 1):
            L.slab(f"Emblem_{sx}", L.rrect_pts(0.085, 0.11, 0.015), 0.018, m["body"],
                   loc=(sx * 0.048, -0.372, 0.81), rot=(82, sx * -14, 0), bevel=0.005)
        L.rbox("EmblemSpine", (0.012, 0.02, 0.11), m["gold"], loc=(0, -0.376, 0.81), rot=(-8, 0, 0), r=0.005)
        L.torus("Collar", 0.22, 0.065, m["white"], loc=(0, 0, 1.27))
        L.cyl("Neck", 0.085, 0.1, m["ink"], loc=(0, 0, 1.32))
        # satchel: strap from the left shoulder to a bag on the right hip
        L.tube("Strap", [(-0.3, -0.18, 1.18), (-0.05, -0.37, 1.0), (0.22, -0.32, 0.74), (0.36, -0.12, 0.6)], 0.022,
               m["leather"], flat=0.45)
        L.tube("StrapBack", [(-0.3, -0.18, 1.18), (-0.25, 0.25, 1.1), (0.12, 0.35, 0.78), (0.36, 0.05, 0.6)], 0.022,
               m["leather"], flat=0.45)
        L.blob("Bag", (0.08, 0.16, 0.13), m["leather"], loc=(0.43, -0.03, 0.58), rot=(0, 0, 8), e=(0.45, 0.5))
        L.blob("BagFlap", (0.085, 0.165, 0.06), m["deep"], loc=(0.44, -0.03, 0.66), rot=(0, 0, 8), e=(0.4, 0.5))
        L.rbox("BagBuckle", (0.02, 0.05, 0.04), m["gold"], loc=(0.52, -0.04, 0.63), r=0.008)
        for k, (y, rx) in enumerate(((-0.06, -10), (0.05, 8))):  # scrolls poking out
            L.cyl(f"Scroll{k}", 0.03, 0.2, m["paper"], loc=(0.42, y, 0.74), rot=(rx, 6, 0))
            L.cyl(f"ScrollTie{k}", 0.033, 0.02, m["cover"], loc=(0.42, y, 0.74), rot=(rx, 6, 0))


def head(m):
    with on("Head"):
        L.blob("Head", (0.36, 0.33, 0.32), m["white"], loc=(0, 0, 1.62), e=(0.8, 0.85))
        L.blob("Screen", (0.27, 0.06, 0.17), m["screen"], loc=(0, -0.265, 1.6), e=(0.5, 0.5))
        L.torus("Smile", 0.04, 0.011, m["glow"], loc=(0, -0.322, 1.52), rot=(90, 0, 0), arc=120)
        for sx in (-1, 1):
            L.blob(f"Eye_{sx}", (0.055, 0.02, 0.065), m["eyes"], loc=(sx * 0.1, -0.322, 1.615))
            # big round glasses, bridge, arms back to the ears
            L.torus(f"Lens_{sx}", 0.092, 0.014, m["gold"], loc=(sx * 0.1, -0.345, 1.615), rot=(90, 0, 0))
            L.tube(f"Temple_{sx}", [(sx * 0.19, -0.33, 1.63), (sx * 0.29, -0.2, 1.65), (sx * 0.33, -0.02, 1.64)], 0.01, m["gold"])
            # bushy professor eyebrows
            L.blob(f"Brow_{sx}", (0.075, 0.03, 0.026), m["white"], loc=(sx * 0.105, -0.33, 1.74), rot=(0, sx * -12, 0), e=(0.7, 0.8))
            L.cyl(f"Ear_{sx}", 0.07, 0.06, m["body"], loc=(sx * 0.355, 0, 1.62), rot=(0, 90, 0))
            L.cyl(f"EarRing_{sx}", 0.04, 0.03, m["deep"], loc=(sx * 0.39, 0, 1.62), rot=(0, 90, 0))
        L.tube("Bridge", [(-0.012, -0.35, 1.63), (0, -0.355, 1.645), (0.012, -0.35, 1.63)], 0.011, m["gold"])
        L.blob("Tuft", (0.07, 0.07, 0.05), m["body"], loc=(0.0, 0.08, 1.93), e=(0.7, 0.8))
    with on("Dish"):
        L.cyl("Mast", 0.03, 0.14, m["ink"], loc=(0, 0, 1.99))
        L.sphere("MastJoint", 0.045, m["metal"], loc=(0, 0, 2.06))
    with on("Bowl"):
        f = Frame((0, 0, 2.07), (32, 0, 0))  # the dish faces forward and up
        prof = [(0, 0.0, 0), (0.06, 0.006, 0.02), (0.2, 0.075, 0.03), (0.27, 0.13, 0.015), (0.255, 0.145, 0.0),
                (0.18, 0.095, 0.03), (0.05, 0.05, 0.01), (0, 0.046, 0)]
        L.lathe("DishBowl", L.fillet(prof), m["white"], loc=f.p(), rot=f.r())
        L.torus("DishRim", 0.262, 0.012, m["body"], loc=f.p(0, 0, 0.138), rot=f.r())
        L.tube("Feed", [f.p(0, 0, 0.05), f.p(0, 0, 0.14), f.p(0, 0, 0.21)], 0.012, m["ink"])
        for k in range(3):
            a = math.radians(90 + 120 * k)
            L.tube(f"FeedLeg{k}", [f.p(0.2 * math.cos(a), 0.2 * math.sin(a), 0.11), f.p(0, 0, 0.2)], 0.007, m["ink"])
        L.sphere("Beacon", 0.045, m["light"], loc=f.p(0, 0, 0.235))


def arms(m):
    for side, sx in (("L", -1), ("R", 1)):
        with on(f"Arm_{side}"):
            L.sphere(f"Shoulder_{side}", 0.08, m["ink"], loc=(sx * 0.4, 0, 1.12))
            L.tube(f"Arm_{side}", [(sx * 0.4, 0, 1.12), (sx * 0.45, -0.02, 0.95), (sx * 0.46, -0.05, 0.82)],
                   0.065, m["body"], r_end=0.058)
            L.torus(f"Cuff_{side}", 0.058, 0.024, m["white"], loc=(sx * 0.46, -0.052, 0.81), rot=(-8, 0, 0))
            L.mitten(f"Hand_{side}", m["white"], (sx * 0.46, -0.065, 0.73), rot=(-8, 0, 0), size=0.085, side=-sx)


def book(m):
    with on("Book"):
        for sx in (-1, 1):  # two covers in a shallow V, a block of pages on each
            half = Frame((0, 0, 0), (0, sx * -10, 0), BOOK)
            L.rbox(f"Cover_{sx}", (0.2, 0.28, 0.018), m["cover"], loc=half.p(sx * 0.103, 0, -0.02), rot=half.r(), r=0.006)
            L.rbox(f"Pages_{sx}", (0.185, 0.26, 0.028), m["paper"], loc=half.p(sx * 0.097, 0, 0.002), rot=half.r(), r=0.005)
            for k in range(4):
                L.rbox(f"Text_{sx}_{k}", (0.12, 0.012, 0.003), m["deep"], loc=half.p(sx * 0.1, 0.08 - k * 0.045, 0.017),
                       rot=half.r(), r=0.0)
        L.cyl("Spine", 0.014, 0.28, m["cover"], loc=BOOK.p(0, 0, -0.022), rot=BOOK.r(90, 0, 0))
        L.slab("Ribbon", [(-0.008, 0), (0.008, 0), (0.008, -0.12), (0, -0.105), (-0.008, -0.12)], 0.003, m["gold"],
               loc=BOOK.p(0.01, -0.13, 0.0), rot=BOOK.r())
    with on("Page"):  # one loose page that flips from right to left
        L.rbox("Page", (0.18, 0.25, 0.004), m["paper"], loc=BOOK.p(0.094, 0, 0.02), rot=BOOK.r(0, -10, 0), r=0.0)


# ---------------------------------------------------------------------------
# Animations (see avlib for the conventions)
# ---------------------------------------------------------------------------
wave, pulse, ease = L.wave, L.pulse, L.ease


def hover(t, k=1.0):
    return {
        "Body": {"loc": (0, 0, 0.035 * k * wave(t, 2))},
        "Root": {"loc": (0, 0, 0.02 * k * wave(t, 2, 0.15))},
        "Jet": {"s": 1.0 + 0.12 * wave(t, 12) + 0.06 * wave(t, 7, 0.3)},
    }


def merge(*poses):
    out = {}
    for p in poses:
        for bone, v in p.items():
            out.setdefault(bone, {}).update(v)
    return out


READ = (0.05, -0.62, -0.55)  # right arm holding the book up to read


def idle(t):
    glance = pulse(t, 0.4, 0.14)
    return merge(hover(t), {
        "Head": {"rot": (6 + 14 * glance, 0, 16 * wave(t, 1) * (1 - glance))},
        "Dish": {"roll": 40 * wave(t, 1, 0.1)},
        "Bowl": {"rot": (6 * wave(t, 2), 0, 0)},
        "Arm_R": {"aim": (0.1, -0.5, -0.85)},
        "Arm_L": {"aim": (-0.12, -0.05 + 0.04 * wave(t, 2), -1)},
    })


def waiting(t):
    drum = sum(pulse(t, a, 0.04) for a in (0.2, 0.26, 0.32, 0.7, 0.76, 0.82))
    return merge(hover(t, 0.7), {
        "Head": {"rot": (0, 8 * wave(t, 1, 0.25), 28 * wave(t, 1))},
        "Dish": {"roll": -30 * wave(t, 1)},
        "Arm_R": {"aim": READ},
        "Arm_L": {"aim": (0.3, -0.72, -0.5 + 0.12 * drum)},  # drums fingers on the book
    })


def thinking(t):
    flip = ease((t % 0.5) / 0.5 * 2.2 - 0.6)  # the page turns twice per loop
    return merge(hover(t), {
        "Body": {"rot": (6, 0, 0)},
        "Head": {"rot": (18, 6 * wave(t, 1), 0)},
        "Arm_R": {"aim": (0.0, -0.75, -0.35)},
        "Arm_L": {"aim": (-0.35, -0.05, 1.0), "rot": (0, 0, 14 * wave(t, 6))},  # scratches its head
        "Page": {"roll": -170 * flip},
        "Dish": {"roll": 20 * wave(t, 2)},
    })


def tool(t):
    return merge(hover(t, 1.4), {
        "Body": {"rot": (-10, 0, 0)},
        "Head": {"rot": (-16, 0, 10 * wave(t, 1))},
        "Dish": {"roll": 720 * t},  # spins fast while searching the web
        "Bowl": {"rot": (-12 + 10 * wave(t, 2), 0, 0)},
        "Arm_L": {"aim": (-0.3, -0.25, 1.0)},  # points at the sky
        "Arm_R": {"aim": (0.15, -0.4, -0.9)},
        "Jet": {"s": 1.35 + 0.15 * wave(t, 16)},
    })


def done(t):
    return merge(hover(t, 1.2), {
        "Root": {"rot": (0, 0, 360 * ease(t * 1.25)), "loc": (0, 0, 0.12 * math.sin(math.pi * min(1.0, t * 1.25)))},
        "Head": {"rot": (-10, 0, 0)},
        "Arm_L": {"aim": (-0.7, -0.1, 0.7)},
        "Arm_R": {"aim": (0.6, -0.4, 0.7)},
        "Dish": {"roll": 360 * t},
    })


def error(t):
    sputter = 0.35 + 0.65 * abs(wave(t, 5)) * (0.6 + 0.4 * wave(t, 13))
    return {
        "Root": {"loc": (0.02 * wave(t, 9), 0, -0.16 + 0.03 * wave(t, 3))},
        "Jet": {"s": sputter},
        "Body": {"rot": (8 * wave(t, 3), 6 * wave(t, 4), 0)},
        "Head": {"rot": (8, 0, 24 * wave(t, 6))},
        "Bowl": {"rot": (55, 0, 0)},  # the dish droops
        "Arm_L": {"aim": (-0.75, -0.2, 0.4 + 0.3 * wave(t, 4))},
        "Arm_R": {"aim": (0.75, -0.2, 0.4 + 0.3 * wave(t, 4, 0.5))},
    }


def wave_hello(t):
    """Played once when the player walks into the yard: waves with the free (left) hand."""
    return merge(idle(t), L.greet(t, "L"))


CLIPS = {"Idle": idle, "Waiting": waiting, "Thinking": thinking, "Tool": tool, "Done": done, "Error": error,
         "Wave": wave_hello}


def build(join=True):
    L.fresh_collection(NAME)
    m = materials()
    thruster(m)
    body(m)
    head(m)
    arms(m)
    book(m)
    rig = L.assemble(NAME, BONES, join=join)
    L.bake(rig, NAME, CLIPS, frames=FRAMES)
    return rig
