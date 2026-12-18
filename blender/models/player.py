"""
The player: the young explorer you walk around the island with. Yellow hoodie
with drawstrings and a kangaroo pocket, an AgentVerse badge, rolled-up jeans,
red sneakers, and a big coral backpack with a sleeping mat and a water bottle.

It has a real rig (hips, spine, head, upper arms, forearms, thighs, shins, feet),
so knees and elbows bend, and four animations the game blends by speed:
  Idle   breathing, weight shifting from foot to foot, looking around
  Walk   a bouncy walk: heel down, push off, knee lifts, arms swing opposite
  Run    leaning in, high knees, heels kicking back, elbows bent and pumping
  Jump   tucked legs, arms thrown up (held while in the air)
Walk and Run are one full cycle each (two steps), in place: the game moves the
player and plays the cycle at the speed that matches the ground covered.
"""

import math

import avlib as L
from avlib import Frame, on

NAME = "Player"
EXPORTS = [(NAME, "player.glb")]

# The skeleton: (head, tail, parent). Joints sit where a kid's would: hip at 0.75 m,
# knee at 0.45, ankle at 0.13, shoulder at 1.42, elbow at 1.15, neck at 1.68.
# "_L" is the side at -X (the player's right hand as you look at its face).
BONES = {
    "Root": ((0, 0, 0), (0, 0, 0.3), None),
    "Hips": ((0, 0, 0.78), (0, 0, 0.95), "Root"),
    "Spine": ((0, 0, 0.92), (0, 0, 1.6), "Hips"),
    "Head": ((0, 0, 1.68), (0, 0, 2.3), "Spine"),
}
for _side, _sx in (("L", -1), ("R", 1)):
    BONES.update({
        f"UpperArm_{_side}": ((_sx * 0.44, 0, 1.42), (_sx * 0.445, -0.01, 1.15), "Spine"),
        f"Forearm_{_side}": ((_sx * 0.445, -0.01, 1.15), (_sx * 0.44, -0.03, 0.82), f"UpperArm_{_side}"),
        f"Thigh_{_side}": ((_sx * 0.17, 0, 0.75), (_sx * 0.17, 0, 0.45), "Hips"),
        f"Shin_{_side}": ((_sx * 0.17, 0, 0.45), (_sx * 0.17, 0, 0.13), f"Thigh_{_side}"),
        f"Foot_{_side}": ((_sx * 0.17, 0, 0.13), (_sx * 0.17, -0.2, 0.06), f"Shin_{_side}"),
    })

FPS = 24
FRAMES = {"Idle": 96, "Walk": 24, "Run": 16, "Jump": 24, "Stretch": 72}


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
    with on("Spine"):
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
    with on("Hips"):
        L.blob("Hips", (0.31, 0.25, 0.14), m["jeans"], loc=(0, 0, 0.8), e=(0.7, 0.8))
        L.rbox("BeltLoop", (0.04, 0.02, 0.06), m["jeans2"], loc=(0.12, -0.24, 0.84), r=0.008)


def backpack(m):
    with on("Spine"):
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
        x = sx * 0.44
        with on(f"UpperArm_{side}"):
            L.sphere(f"Shoulder_{side}", 0.12, m["hoodie"], loc=(x, 0, 1.42))
            L.tube(f"Sleeve_{side}", [(x, 0, 1.42), (x + sx * 0.008, -0.005, 1.28), (x + sx * 0.005, -0.01, 1.15)], 0.1, m["hoodie"], r_end=0.095)
            L.sphere(f"Elbow_{side}", 0.094, m["hoodie"], loc=(x + sx * 0.005, -0.01, 1.15))
        with on(f"Forearm_{side}"):
            L.tube(f"Forearm_{side}", [(x + sx * 0.005, -0.01, 1.15), (x + sx * 0.003, -0.015, 1.03), (x, -0.02, 0.92)], 0.092, m["hoodie"], r_end=0.088)
            L.torus(f"Cuff_{side}", 0.085, 0.035, m["hoodie2"], loc=(x, -0.02, 0.9))
            L.mitten(f"Hand_{side}", m["skin"], (x, -0.03, 0.8), size=0.1, side=-sx)


def legs(m):
    for side, sx in (("L", -1), ("R", 1)):
        x = sx * 0.17
        with on(f"Thigh_{side}"):
            L.lathe(f"Thigh_{side}", L.fillet([(0, 0.42, 0), (0.122, 0.42, 0.03), (0.135, 0.72, 0.05), (0, 0.78, 0)]), m["jeans"],
                    loc=(x, 0, 0))
        with on(f"Shin_{side}"):
            L.sphere(f"Knee_{side}", 0.123, m["jeans"], loc=(x, 0, 0.45))
            L.lathe(f"Shin_{side}", L.fillet([(0, 0.2, 0), (0.12, 0.2, 0.02), (0.123, 0.46, 0.02), (0, 0.47, 0)]), m["jeans"],
                    loc=(x, 0, 0))
            L.torus(f"Rollup_{side}", 0.125, 0.04, m["jeans2"], loc=(x, 0, 0.23))
            L.cyl(f"Sock_{side}", 0.085, 0.08, m["white"], loc=(x, 0, 0.16))
        with on(f"Foot_{side}"):
            # chunky sneaker
            L.blob(f"Shoe_{side}", (0.135, 0.21, 0.085), m["shoe"], loc=(x, -0.06, 0.1), e=(0.6, 0.75), taper=(-0.1, -0.15))
            L.blob(f"Sole_{side}", (0.145, 0.225, 0.03), m["sole"], loc=(x, -0.065, 0.03), e=(0.3, 0.7))
            L.blob(f"ToeCap_{side}", (0.11, 0.08, 0.05), m["sole"], loc=(x, -0.21, 0.07), e=(0.7, 0.8))
            for k in range(3):  # laces
                L.rbox(f"Lace_{side}_{k}", (0.11, 0.02, 0.014), m["white"], loc=(x, -0.11 + k * 0.05, 0.175 - k * 0.006),
                       rot=(-25, 0, 0), r=0.005)


# ---------------------------------------------------------------------------
# Animation
# ---------------------------------------------------------------------------
# Rotation signs (see avlib): a hanging limb swings FORWARD with rx < 0, a knee
# bends (foot goes back) with rx > 0, an elbow bends (hand comes forward) with
# rx < 0, a foot points its toes UP with rx < 0. rz > 0 turns towards +X.
# Leg left = the "_L" side. Phase: at t = 0 the _L foot is in front, touching down.

LEG = 0.62  # hip to ankle, metres: used to keep the planted foot on the ground


def wave(t, cycles=1.0, phase=0.0):
    return math.sin(2 * math.pi * (t * cycles + phase))


def merge(*poses):
    out = {}
    for p in poses:
        for bone, v in p.items():
            out.setdefault(bone, {}).update(v)
    return out


def drop_for(angle_deg):
    """How far the hips sink so a straight leg at this angle still reaches the ground."""
    return LEG * (1 - math.cos(math.radians(angle_deg)))


def leg(side, swing_deg, knee_deg, foot_deg):
    return {f"Thigh_{side}": {"rot": (swing_deg, 0, 0)},
            f"Shin_{side}": {"rot": (knee_deg, 0, 0)},
            f"Foot_{side}": {"rot": (foot_deg, 0, 0)}}


def arm(side, swing_deg, elbow_deg, out_deg=7):
    sx = -1 if side == "L" else 1
    return {f"UpperArm_{side}": {"rot": (swing_deg, -sx * out_deg, 0)},
            f"Forearm_{side}": {"rot": (-elbow_deg, 0, 0)}}


def gait(t, stride, knee_lift, stance_knee, arm_swing, elbow, lean, bounce, twist, flight=0.0):
    """One locomotion cycle (two steps). The two legs are half a cycle apart.

    For each leg, phase p runs 0..1: 0..0.5 = on the ground (stance: the foot slides
    from front to back under the body), 0.5..1 = in the air (swing: knee lifts, the
    foot comes forward again)."""
    pose = {}
    lowest = 0.0
    for side, offset in (("L", 0.0), ("R", 0.5)):
        p = (t + offset) % 1.0
        a = 2 * math.pi * p
        thigh = -stride * math.cos(a)  # forward (-) at contact, back (+) at toe-off
        if p < 0.5:  # stance: a little give in the knee mid-step, foot flat on the ground
            knee = stance_knee * math.sin(a) + 4
            foot = -(thigh + knee) + 10 * max(0.0, (p - 0.35) / 0.15)  # flat, then push off with the toes
            lowest = max(lowest, drop_for(abs(thigh)) + 0.012 * stance_knee * math.sin(a) / 10)
        else:  # swing: knee folds up and opens again before the heel lands
            knee = knee_lift * math.sin(math.pi * (p - 0.5) / 0.5) ** 1.3 + 4
            foot = -12 + 8 * math.sin(math.pi * (p - 0.5) / 0.5)  # toes up, ready to land on the heel
        pose.update(leg(side, thigh, knee, foot))
        # the arm on this side swings against its leg
        pose.update(arm(side, -thigh / stride * arm_swing, elbow + 0.35 * elbow * max(0.0, -math.cos(a))))
    up = flight * max(0.0, math.sin(4 * math.pi * t - 0.9))  # running: off the ground between steps
    pose["Hips"] = {"loc": (0, 0, -lowest + up - bounce * (0.5 - 0.5 * math.cos(4 * math.pi * t))),
                    "rot": (0, 3 * wave(t, 1, 0.25), twist * wave(t, 1, 0.25))}
    pose["Spine"] = {"rot": (lean, -2 * wave(t, 1, 0.25), -twist * 1.6 * wave(t, 1, 0.25))}
    pose["Head"] = {"rot": (-lean * 0.6 + 2 * wave(t, 2), 0, twist * 0.5 * wave(t, 1, 0.25))}
    return pose


def walk(t):
    return gait(t, stride=26, knee_lift=55, stance_knee=12, arm_swing=24, elbow=16,
                lean=5, bounce=0.0, twist=6)


def run(t):
    return gait(t, stride=42, knee_lift=105, stance_knee=26, arm_swing=40, elbow=78,
                lean=15, bounce=0.03, twist=9, flight=0.07)


def idle(t):
    shift = wave(t, 1)  # weight moves from one foot to the other and back
    look = wave(t, 1, 0.1)
    pose = merge(
        leg("L", 2 * shift, 5 + 4 * max(0, shift), -2 * shift - 5 - 4 * max(0, shift)),
        leg("R", -2 * shift, 5 + 4 * max(0, -shift), 2 * shift - 5 - 4 * max(0, -shift)),
        arm("L", 3 + 2 * wave(t, 2), 14 + 3 * wave(t, 2, 0.2)),
        arm("R", 3 + 2 * wave(t, 2, 0.5), 14 + 3 * wave(t, 2, 0.7)),
    )
    pose["Hips"] = {"loc": (0.03 * shift, 0, -0.012 - 0.006 * abs(shift)), "rot": (0, -3 * shift, 0)}
    pose["Spine"] = {"loc": (0, 0, 0.008 * wave(t, 4)), "rot": (1.5 * wave(t, 4, 0.25), 3 * shift, 0), "s": 1.0}
    pose["Head"] = {"rot": (-3 + 3 * wave(t, 2, 0.3), -2 * shift, 22 * look * abs(look))}
    return pose


def jump(t):
    k = wave(t, 1)  # a little wiggle so the held pose feels alive
    pose = merge(
        leg("L", -55 + 4 * k, 85, -10),
        leg("R", -25 - 4 * k, 60, -5),
    )
    # arms thrown up and out in a V ("aim" = where the arm points, so no angle maths)
    for side, sx in (("L", -1), ("R", 1)):
        pose[f"UpperArm_{side}"] = {"aim": (sx * (0.62 + 0.05 * k), -0.2, 0.76)}
        pose[f"Forearm_{side}"] = {"rot": (-25, 0, 0)}
    pose["Hips"] = {"loc": (0, 0, 0.12), "rot": (4, 0, 0)}
    pose["Spine"] = {"rot": (-3, 0, 0)}
    pose["Head"] = {"rot": (-8, 0, 0)}
    return pose


def stretch(t):
    """A big stretch, played now and then when you stand still for a while (3 s, once).

    Arms sweep up through the sides, hands meet above the head, the back arches a
    little and the head tips back to look at the sky; then everything settles back
    into the idle pose. `up` is the envelope: 0 at both ends, 1 while stretched."""
    up = L.ease(t / 0.28) * (1 - L.ease((t - 0.62) / 0.28))
    shake = 0.03 * wave(t, 6) * up  # a little tremble at full stretch
    pose = idle(t)
    for side, sx in (("L", -1), ("R", 1)):
        down = (sx * 0.12, -0.05, -1.0)
        high = (sx * (0.16 + shake), 0.08, 1.0)
        aim = [d + (h - d) * up for d, h in zip(down, high)]
        aim[0] += sx * 0.9 * math.sin(math.pi * up)  # out to the side on the way up and down
        pose[f"UpperArm_{side}"] = {"aim": tuple(aim)}
        pose[f"Forearm_{side}"] = {"rot": (-14 - 10 * up, 0, 0)}
    pose["Hips"] = {"loc": (0, 0, -0.012 + 0.03 * up)}  # up on the toes a bit
    pose["Spine"] = {"rot": (-9 * up, 0, 0)}  # arch back
    pose["Head"] = {"rot": (-24 * up, 0, 0)}  # look at the sky
    pose.update(leg("L", 0, 4, -4 + 14 * up))
    pose.update(leg("R", 0, 4, -4 + 14 * up))
    return pose


CLIPS = {"Idle": idle, "Walk": walk, "Run": run, "Jump": jump, "Stretch": stretch}


def build(join=True):
    L.fresh_collection(NAME)
    m = materials()
    head(m)
    body(m)
    backpack(m)
    arms(m)
    legs(m)
    rig = L.assemble(NAME, BONES, join=join)
    L.bake(rig, NAME, CLIPS, frames=FRAMES)
    return rig
