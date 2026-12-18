"""
The Writer: the team's author. A small blue egg balancing on a unicycle, with a
red beret (glowing pom-pom), a striped yellow scarf, a pencil behind its ear, a
spiral notepad in one hand and a feather quill in the other.

Personality:
  Idle      always balancing: tiny wobbles, wheel rocking back and forth
  Waiting   taps the quill on its chin, looks around
  Thinking  gazes up for ideas, quill on chin, scarf swaying
  Tool      writes the report: head down, quill scribbling on the notepad
  Done      holds the page up proudly, wheel spins a full turn
  Error     loses its balance: big wobbles, arms windmilling, scarf flapping
"""

import math

import avlib as L
from avlib import Frame, on

NAME = "Writer"
EXPORTS = [(NAME, "robots/writer.glb")]

HUB = 0.31  # wheel axle height
PAD = Frame((-0.36, -0.22, 0.86), (30, 0, -22))  # notepad in the left hand, tipped back to be read
QUILL = Frame((0.43, -0.16, 0.86), (-25, 0, 18))  # quill in the right hand, feather up

BONES = {
    "Root": ((0, 0, 0), (0, 0, 0.2), None),
    "Wheel": ((-0.12, 0, HUB), (0.12, 0, HUB), "Root"),  # along the axle: "roll" spins the wheel
    "Body": ((0, 0, HUB), (0, 0, 1.2), "Root"),  # pivots at the axle, so leaning looks like balancing
    "Scarf": ((0.14, -0.22, 1.38), (0.2, -0.27, 1.05), "Body"),
    "Head": ((0, 0, 1.44), (0, 0, 1.95), "Body"),
    "Arm_L": ((-0.34, 0, 1.2), (-0.41, -0.06, 0.92), "Body"),
    "Arm_R": ((0.34, 0, 1.2), (0.41, -0.06, 0.92), "Body"),
    "Pad": (PAD.p(0, 0, 0), PAD.p(0, 0.1, 0), "Arm_L"),
    "Quill": (QUILL.p(0, 0, 0), QUILL.p(0, 0, 0.15), "Arm_R"),
}

FRAMES = {"Idle": 96, "Waiting": 96, "Thinking": 96, "Tool": 48, "Done": 48, "Error": 48, "Wave": 48}


def materials():
    c = L.AGENT_COLORS[NAME]
    return dict(
        body=L.mat("Writer_Body", c, rough=0.38),
        deep=L.mat("Writer_Deep", "#1e40af", rough=0.4),
        white=L.mat("AV_White", L.WHITE, rough=0.35),
        ink=L.mat("AV_Ink", L.INK, rough=0.5),
        rubber=L.mat("AV_Rubber", "#5b5470", rough=0.8),
        metal=L.mat("AV_Metal", L.METAL, rough=0.3, metal=0.6),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3),
        eyes=L.mat("Writer_Eyes", c, emit=3.0),
        light=L.mat("Writer_Light", c, emit=2.0),
        screen=L.mat("AV_Screen", L.SCREEN, rough=0.15),
        glow=L.mat("Writer_Glow", c, emit=2.0),
        blush=L.mat("Writer_Blush", "#fb7185", emit=1.2),
        beret=L.mat("Writer_Beret", "#b91c1c", rough=0.55),
        scarf=L.mat("Writer_Scarf", "#fde047", rough=0.6),
        stripe=L.mat("Writer_Stripe", "#f97316", rough=0.6),
        paper=L.mat("AV_Paper", "#fffdf5", rough=0.7),
        lines=L.mat("Writer_Lines", "#94a3b8", rough=0.6),
        feather=L.mat("Writer_Feather", "#ffffff", rough=0.5),
        pencil=L.mat("Writer_Pencil", "#facc15", rough=0.5),
        eraser=L.mat("Writer_Eraser", "#f472b6", rough=0.6),
        wood=L.mat("AV_Wood", "#e8c79b", rough=0.6),
    )


def unicycle(m):
    with on("Wheel"):
        L.torus("Tyre", 0.24, 0.07, m["ink"], loc=(0, 0, HUB), rot=(0, 90, 0))
        L.torus("Rim", 0.18, 0.022, m["metal"], loc=(0, 0, HUB), rot=(0, 90, 0))
        L.cyl("Hub", 0.05, 0.12, m["gold"], loc=(0, 0, HUB), rot=(0, 90, 0))
        for k in range(8):  # spokes
            a = math.radians(k * 45)
            L.tube(f"Spoke{k}", [(0, 0.04 * math.cos(a), HUB + 0.04 * math.sin(a)), (0, 0.17 * math.cos(a), HUB + 0.17 * math.sin(a))],
                   0.008, m["metal"])
        for sx, sgn in ((-1, 1), (1, -1)):  # cranks and pedals (opposite each other)
            L.rbox(f"Crank_{sx}", (0.025, 0.03, 0.16), m["metal"], loc=(sx * 0.1, 0, HUB + sgn * 0.07), r=0.008)
            L.rbox(f"Pedal_{sx}", (0.1, 0.06, 0.025), m["ink"], loc=(sx * 0.15, 0, HUB + sgn * 0.15), r=0.01)


def body(m):
    with on("Body"):
        for sx in (-1, 1):  # the fork
            L.tube(f"Fork_{sx}", [(sx * 0.09, 0, HUB), (sx * 0.085, 0, 0.5), (sx * 0.06, 0, 0.66)], 0.022, m["deep"])
        L.blob("ForkCrown", (0.11, 0.05, 0.035), m["deep"], loc=(0, 0, 0.67), e=(0.5, 0.6))
        L.cyl("SeatPost", 0.025, 0.12, m["metal"], loc=(0, 0, 0.73))
        L.blob("Saddle", (0.13, 0.17, 0.05), m["ink"], loc=(0, 0.02, 0.79), e=(0.6, 0.8), taper=(0, -0.2))
        # the egg body
        L.blob("Body", (0.36, 0.33, 0.44), m["body"], loc=(0, 0, 1.06), e=(0.95, 0.95), taper=(-0.16, -0.1))
        L.blob("Belly", (0.17, 0.045, 0.21), m["white"], loc=(0, -0.295, 0.96), rot=(-10, 0, 0), e=(0.9, 0.9))
        for k, z in enumerate((1.08, 0.97, 0.86)):
            L.bolt(f"Button{k}", m["gold"], loc=(0, -0.345 + 0.012 * k, z), rot=(80 + 4 * k, 0, 0), r=0.022)
        # scarf wrapped round the neck (the hanging end is on its own bone)
        L.torus("ScarfWrap", 0.22, 0.075, m["scarf"], loc=(0, 0, 1.4), scale=(1, 0.95, 1))
        for k, z in enumerate((1.36, 1.44)):
            L.torus(f"ScarfStripe{k}", 0.222, 0.072, m["stripe"], loc=(0, 0, z), flat=0.25, scale=(1, 0.95, 1))
        L.blob("ScarfKnot", (0.07, 0.06, 0.06), m["scarf"], loc=(0.13, -0.22, 1.38), e=(0.8, 0.8))
    with on("Scarf"):
        L.tube("ScarfTail", [(0.14, -0.24, 1.37), (0.19, -0.3, 1.22), (0.21, -0.3, 1.04)], 0.06, m["scarf"], flat=0.35, r_end=0.055)
        for k, z in enumerate((1.18, 1.1)):
            L.torus(f"TailStripe{k}", 0.058, 0.012, m["stripe"], loc=(0.2 + 0.003 * k, -0.3, z), rot=(0, 8, 0), flat=1.0,
                    scale=(1, 0.38, 1))
        for k in range(4):  # fringe
            x = 0.18 + k * 0.016
            L.tube(f"Fringe{k}", [(x, -0.3, 1.02), (x + 0.004, -0.3, 0.97)], 0.009, m["stripe"])


def head(m):
    with on("Head"):
        L.blob("Head", (0.34, 0.31, 0.31), m["white"], loc=(0, 0, 1.75), e=(0.9, 0.9))
        # a rounded face screen, like the rest of the team: big eyes, blush and a smile
        L.blob("Screen", (0.25, 0.06, 0.18), m["screen"], loc=(0, -0.245, 1.73), rot=(-6, 0, 0), e=(0.75, 0.7))
        for sx in (-1, 1):
            L.blob(f"Eye_{sx}", (0.045, 0.02, 0.065), m["eyes"], loc=(sx * 0.095, -0.3, 1.77), rot=(-6, 0, sx * -10))
            L.blob(f"Shine_{sx}", (0.013, 0.008, 0.013), m["white"], loc=(sx * 0.095 - 0.015, -0.317, 1.8), rot=(-6, 0, 0))
            L.blob(f"Cheek_{sx}", (0.04, 0.012, 0.022), m["blush"], loc=(sx * 0.17, -0.29, 1.69), rot=(-6, 0, sx * -24))
            L.cyl(f"Ear_{sx}", 0.055, 0.05, m["body"], loc=(sx * 0.335, 0, 1.75), rot=(0, 90, 0))
        L.torus("Smile", 0.045, 0.011, m["glow"], loc=(0, -0.304, 1.68), rot=(84, 0, 0), arc=140)
        # beret with a glowing pom-pom
        L.blob("Beret", (0.32, 0.31, 0.085), m["beret"], loc=(0.04, 0.02, 2.0), rot=(-6, 16, 0), e=(0.75, 0.95))
        L.torus("BeretBand", 0.24, 0.025, m["deep"], loc=(0.02, 0.01, 1.955), rot=(-6, 16, 0))
        L.sphere("PomPom", 0.055, m["light"], loc=(0.065, 0.02, 2.1))
        # a pencil tucked behind the right ear
        L.cyl("Pencil", 0.018, 0.26, m["pencil"], loc=(0.31, 0.06, 1.84), rot=(68, 0, 12))
        L.cyl("PencilEraser", 0.019, 0.04, m["eraser"], loc=(0.28, 0.17, 1.89), rot=(68, 0, 12))
        L.lathe("PencilTip", [(0, -0.03, 0), (0.018, -0.03, 0), (0.004, 0.02, 0), (0, 0.025, 0)], m["wood"],
                loc=(0.335, -0.065, 1.79), rot=(-112, 0, 12), seg=10)


def arms(m):
    for side, sx in (("L", -1), ("R", 1)):
        with on(f"Arm_{side}"):
            L.sphere(f"Shoulder_{side}", 0.075, m["deep"], loc=(sx * 0.34, 0, 1.2))
            L.tube(f"Arm_{side}", [(sx * 0.34, 0, 1.2), (sx * 0.4, -0.02, 1.06), (sx * 0.41, -0.06, 0.95)],
                   0.06, m["body"], r_end=0.055)
            L.torus(f"Cuff_{side}", 0.055, 0.022, m["white"], loc=(sx * 0.41, -0.062, 0.94), rot=(-10, 0, 0))
            L.mitten(f"Hand_{side}", m["white"], (sx * 0.41, -0.075, 0.86), rot=(-10, 0, 0), size=0.08, side=-sx)


def notepad(m):
    with on("Pad"):
        f = PAD
        L.rbox("PadBack", (0.24, 0.02, 0.32), m["deep"], loc=f.p(), rot=f.r(), r=0.012)
        L.rbox("PadPaper", (0.21, 0.014, 0.28), m["paper"], loc=f.p(0, -0.014, -0.01), rot=f.r(), r=0.004)
        for k in range(5):
            L.rbox(f"PadLine{k}", (0.15, 0.004, 0.01), m["lines"], loc=f.p(0.0, -0.022, 0.07 - k * 0.045), rot=f.r(), r=0.0)
        for k in range(6):  # spiral binding
            L.torus(f"Spiral{k}", 0.016, 0.004, m["metal"], loc=f.p(-0.09 + k * 0.036, -0.012, 0.155), rot=f.r(0, 90, 0))


def quill(m):
    with on("Quill"):
        f = Frame((0, 0, 0), (0, 0, 0), QUILL)
        f.m = f.m @ L.Matrix.Scale(1.45, 4)  # a big, readable quill
        # feather: a leaf shape with a few notches, standing in the quill's plane
        side = [(0.0, 0.06), (0.028, 0.1), (0.042, 0.16), (0.03, 0.2), (0.04, 0.24), (0.025, 0.3), (0.012, 0.35), (0.0, 0.38)]
        outline = side + [(-x * 0.8, y) for x, y in reversed(side[1:-1])]
        L.slab("Feather", outline, 0.01, m["feather"], loc=f.p(0, 0, 0), rot=f.r(90, 0, 0), bevel=0.004)
        L.tube("Shaft", [f.p(0, -0.007, 0.02), f.p(0, -0.007, 0.2), f.p(0.004, -0.007, 0.37)], 0.006, m["wood"])
        L.lathe("Nib", [(0, 0, 0), (0.01, 0.0, 0), (0.0, -0.07, 0)], m["gold"], loc=f.p(0, 0, 0.02), rot=f.r(), seg=10)


# ---------------------------------------------------------------------------
# Animations (see avlib for the conventions)
# ---------------------------------------------------------------------------
wave, pulse, ease = L.wave, L.pulse, L.ease
CHIN = (-0.6, -0.55, 0.62)  # right arm reaching to the chin


def balance(t, k=1.0):
    """The constant unicycle wobble: body leans one way, head and arms correct the other."""
    side = k * (5 * wave(t, 2) + 2 * wave(t, 5, 0.3))
    fwd = k * 3 * wave(t, 3, 0.1)
    return {
        "Body": {"rot": (fwd, side, 0)},
        "Head": {"rot": (-fwd * 0.6, -side * 0.7, 0)},
        "Wheel": {"roll": -fwd * 6},
        "Scarf": {"rot": (6 * wave(t, 3, 0.2), -side * 1.5, 0)},
    }


def merge(*poses):
    out = {}
    for p in poses:
        for bone, v in p.items():
            out.setdefault(bone, {}).update(v)
    return out


def idle(t):
    s = 5 * wave(t, 2)
    return merge(balance(t), {
        "Arm_L": {"aim": (-0.25 - s * 0.02, -0.45, -0.85)},
        "Arm_R": {"aim": (0.25 + s * 0.02, -0.15, -0.95)},
        "Head": {"rot": (0, 0, 14 * wave(t, 1))},
    })


def waiting(t):
    tap = sum(pulse(t, a, 0.04) for a in (0.1, 0.2, 0.6, 0.7))
    return merge(balance(t, 0.8), {
        "Arm_R": {"aim": (CHIN[0], CHIN[1], CHIN[2] - 0.08 * tap)},
        "Arm_L": {"aim": (-0.2, -0.5, -0.8)},
        "Head": {"rot": (-4, 8 * wave(t, 1), 20 * wave(t, 1, 0.25))},
        "Quill": {"rot": (14 * tap, 0, 0)},
    })


def thinking(t):
    return merge(balance(t, 0.7), {
        "Arm_R": {"aim": CHIN},
        "Arm_L": {"aim": (-0.25, -0.5, -0.8)},
        "Head": {"rot": (-18, 0, 12 * wave(t, 1)), "loc": (0, 0, 0)},
        "Quill": {"rot": (0, 0, 10 * wave(t, 4))},
    })


def tool(t):
    zig = wave(t, 8)
    line = (t * 4) % 1.0
    return merge(balance(t, 0.5), {
        "Arm_L": {"aim": (0.25, -0.85, -0.35)},  # notepad held up in front
        "Arm_R": {"aim": (-0.2 + 0.25 * line, -0.85, -0.3 + 0.05 * zig)},  # scribbling across the page
        "Head": {"rot": (20, 0, -6 + 8 * line)},
        "Quill": {"rot": (8 * zig, 0, 0)},
    })


def done(t):
    hop = max(0.0, wave(t, 2)) ** 2
    return {
        "Root": {"loc": (0, 0, 0.05 * hop)},
        "Wheel": {"roll": -360 * t},
        "Body": {"rot": (-4, 4 * wave(t, 2), 0)},
        "Head": {"rot": (-12, 0, -10)},
        "Arm_L": {"aim": (-0.45, -0.3, 0.85)},  # holds the page up high
        "Arm_R": {"aim": (0.6, -0.2, 0.6 + 0.2 * wave(t, 4))},
        "Pad": {"rot": (-20, 0, 0)},
        "Scarf": {"rot": (10 * wave(t, 2), 0, 0)},
    }


def error(t):
    side = 18 * wave(t, 2)
    return {
        "Body": {"rot": (6 * wave(t, 3), side, 0)},
        "Head": {"rot": (-6, -side * 0.5, 16 * wave(t, 6))},
        "Wheel": {"roll": 40 * wave(t, 2, 0.25)},
        "Arm_L": {"aim": (-0.8, -0.3 * wave(t, 4), 0.5 + 0.4 * wave(t, 4, 0.25))},  # windmilling
        "Arm_R": {"aim": (0.8, 0.3 * wave(t, 4), 0.5 + 0.4 * wave(t, 4, 0.75))},
        "Scarf": {"rot": (30 * wave(t, 4), -side * 2, 0)},
        "Quill": {"rot": (30 * wave(t, 8), 0, 0)},
    }


def wave_hello(t):
    """Played once when the player walks into the yard: waves with the free (right) hand."""
    return merge(idle(t), L.greet(t, "R"))


CLIPS = {"Idle": idle, "Waiting": waiting, "Thinking": thinking, "Tool": tool, "Done": done, "Error": error,
         "Wave": wave_hello}


def build(join=True):
    L.fresh_collection(NAME)
    m = materials()
    unicycle(m)
    body(m)
    head(m)
    arms(m)
    notepad(m)
    quill(m)
    rig = L.assemble(NAME, BONES, join=join)
    L.bake(rig, NAME, CLIPS, frames=FRAMES)
    return rig
