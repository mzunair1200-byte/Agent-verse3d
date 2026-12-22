"""
Street furniture, in one file: plaza.glb.

  Lamp_<Agent>  a bent wooden post with a hanging lantern. The pennant has the colour of
                the agent the path leads to, so the lamps also show the way
  Signpost      four big arrows, one per house, with lettering on both sides

world/forest.js stamps the lamps along the paths; the signpost stands by the fountain.
"""

import math

import avlib as L
from avlib import on

ANIMATED = False
AO_DISTANCE = 0.35
AO_LIFT = 0.6
EXPORTS = [("Plaza", "plaza.glb")]

# agent: (house, where it stands on the island: x, z). Same as frontend/src/data/agents.js
HOUSES = {"Planner": ("WAR ROOM", 0, -20), "Researcher": ("LIBRARY", -20, 0), "Analyst": ("LAB", 20, 0), "Writer": ("COTTAGE", 0, 20)}
SIGN_AT = (3.6, 3.0)  # the signpost's place (x, z), same as SIGN in world/layout.js
SIGN_Y = {"Planner": 3.4, "Researcher": 2.88, "Analyst": 2.88, "Writer": 2.36}  # above the player's head
# the agent colours, a bit deeper, so the cream letters stand out
PAINT = {"Planner": "#6d3fd6", "Researcher": "#0b7f9c", "Analyst": "#b85c08", "Writer": "#2456c9"}
MAX_TURN = 38  # degrees. An arrow pointing straight away from you cannot be read, so none turns further


def materials():
    m = {k: L.mat(f"{k}_Body", c, rough=0.45) for k, c in L.AGENT_COLORS.items()}
    m.update({f"{k}Paint": L.mat(f"Sign_{k}", c, rough=0.5) for k, c in PAINT.items()})
    m.update(
        wood=L.mat("Plaza_Wood", "#8a5a3b", rough=0.75), wood2=L.mat("Plaza_PaleWood", "#c79461", rough=0.7),
        stone=L.mat("AV_Stone", "#b7b1a8", rough=0.8), iron=L.mat("Plaza_Iron", "#4a4463", rough=0.45, metal=0.2),
        gold=L.mat("AV_Gold", L.GOLD, rough=0.3), cream=L.mat("Plaza_Cream", "#fffdf5", rough=0.6),
        glass=L.mat("Lamp_Window", "#ffe9a8", emit=1.2), leaf=L.mat("Plaza_Leaf", "#5fb548", rough=0.7),
        crystal=L.mat("Plaza_Crystal", "#818cf8", rough=0.25, emit=0.5),
    )
    return m


def lamp(m, agent):
    """Stands at the origin; the lantern hangs 0.5 m in front of it (-Y), over the path."""
    L.lathe("Foot", L.fillet([(0.21, 0, 0), (0.21, 0.1, 0.03), (0.13, 0.2, 0.04), (0.1, 0.22, 0)]), m["stone"], seg=14)
    L.tube("Post", [(0, 0, 0.05), (0, 0.03, 0.8), (0, 0.02, 1.5), (0, -0.02, 2.2)], 0.078, m["wood"], seg=10, per=3, r_end=0.062)
    for z in (0.42, 2.02):
        L.torus(f"Band{z}", 0.076, 0.018, m["gold"], loc=(0, 0.02 if z < 1 else -0.01, z), seg=14, rseg=6)
    L.sphere("Knob", 0.082, m["gold"], loc=(0, -0.022, 2.25), seg=(12, 8))
    # a curved iron arm with a little curl at the end
    L.tube("Arm", [(0, -0.02, 1.86), (0, -0.2, 2.1), (0, -0.42, 2.12), (0, -0.52, 2.0)], 0.024, m["iron"], seg=7, per=5)
    L.tube("Brace", [(0, 0.0, 1.62), (0, -0.16, 1.78), (0, -0.24, 2.09)], 0.016, m["iron"], seg=6, per=4)
    # the lantern
    f = L.Frame((0, -0.52, 1.7))
    L.torus("Ring", 0.035, 0.01, m["iron"], loc=f.p(0, 0, 0.29), rot=(0, 90, 0), seg=10, rseg=5)
    L.lathe("Cap", L.fillet([(0.2, 0.13, 0), (0.185, 0.17, 0.02), (0.07, 0.24, 0.02), (0.03, 0.27, 0)]), m["iron"], loc=f.p(), seg=16)
    L.lathe("Glass", L.fillet([(0, -0.17, 0), (0.1, -0.17, 0.02), (0.145, 0.0, 0.08), (0.13, 0.14, 0), (0, 0.14, 0)]), m["glass"], loc=f.p(), seg=16)
    L.lathe("Base", L.fillet([(0.05, -0.23, 0.01), (0.12, -0.2, 0.01), (0.12, -0.165, 0.01), (0, -0.165, 0)]), m["iron"], loc=f.p(), seg=16)
    for k in range(4):
        a = math.radians(45 + 90 * k)
        c, s = math.cos(a), math.sin(a)
        L.tube(f"Bar{k}", [f.p(c * 0.11, s * 0.11, -0.17), f.p(c * 0.152, s * 0.152, 0.0), f.p(c * 0.14, s * 0.14, 0.15)], 0.01, m["iron"], seg=5, per=3)
    # the pennant: a swallow-tailed flag in the agent's colour, seen from both sides
    L.tube("FlagRod", [(0.0, 0.0, 1.5), (0.44, 0.0, 1.5)], 0.016, m["iron"], seg=6, per=2)
    L.sphere("FlagTip", 0.03, m["gold"], loc=(0.45, 0, 1.5), seg=(8, 6))
    L.slab("Flag", [(-0.15, 0), (0.15, 0), (0.15, -0.5), (0, -0.39), (-0.15, -0.5)], 0.022, m[agent], loc=(0.25, 0, 1.49), rot=(90, 0, 0), bevel=0.006)
    L.slab("FlagTrim", [(-0.152, 0), (0.152, 0), (0.152, -0.05), (-0.152, -0.05)], 0.03, m["cream"], loc=(0.25, 0, 1.45), rot=(90, 0, 0), bevel=0.0)


def signpost(m):
    L.lathe("SignFoot", L.fillet([(0.36, 0, 0), (0.34, 0.12, 0.04), (0.17, 0.26, 0.05), (0.13, 0.27, 0)]), m["stone"], seg=18)
    L.tube("SignPole", [(0, 0, 0.05), (0, 0, 3.86)], 0.105, m["wood"], seg=12, per=3, r_end=0.09)
    for z in (0.5, 2.05):
        L.torus(f"SignBand{z}", 0.105, 0.024, m["gold"], loc=(0, 0, z), seg=18, rseg=6)
    # a stone like the one over the fountain, held by a gold cup
    L.lathe("Cup", L.fillet([(0.1, 3.8, 0.01), (0.15, 3.93, 0.02), (0.1, 3.95, 0)]), m["gold"], seg=16)
    L.lathe("Crystal", [(0, 3.88), (0.17, 4.1), (0, 4.4)], m["crystal"], seg=6)
    for k in range(9):  # ivy climbing the pole
        a, z = k * 1.15, 0.3 + k * 0.17
        L.blob(f"Ivy{k}", (0.075, 0.05, 0.02), m["leaf"], loc=(0.115 * math.cos(a), 0.115 * math.sin(a), z), rot=(0, 62, math.degrees(a)), e=(1, 0.7), seg=(8, 4))

    for agent, (house, x, z) in HOUSES.items():
        dx, dy = x - SIGN_AT[0], -(z - SIGN_AT[1])  # Blender's y points away from the camera
        west = dx < 0
        tilt = math.degrees(math.atan2(dy, abs(dx)))  # up from the east-west line
        tilt = max(-MAX_TURN, min(MAX_TURN, tilt))
        f = L.Frame((0, 0, SIGN_Y[agent]), (0, 0, 180 - tilt if west else tilt))
        w, h = 1.98, 0.23
        arrow = lambda g: [(-0.26 - g, -h - g), (w - 0.3 + g * 0.4, -h - g), (w + g * 1.3, 0), (w - 0.3 + g * 0.4, h + g), (-0.26 - g, h + g), (-0.12 - g, 0)]
        L.slab(f"{agent}Plank", arrow(0.045), 0.1, m["wood2"], loc=f.p(), rot=f.r(90, 0, 0), bevel=0.02)
        L.slab(f"{agent}Paint", arrow(-0.015), 0.13, m[f"{agent}Paint"], loc=f.p(), rot=f.r(90, 0, 0), bevel=0.012)
        for side in (-1, 1):
            face = L.Frame((0.93, side * 0.0675, 0), (90, 0, 0 if side < 0 else 180), f)
            L.label(f"{agent}House{side}", house, 0.27, m["cream"], face.p(0, 0.045, 0), face.r(), depth=0, curve=1)
            L.label(f"{agent}Name{side}", agent, 0.13, m["cream"], face.p(0, -0.145, 0), face.r(), depth=0, curve=1)
            for sz in (-1, 1):
                L.sphere(f"{agent}Nail{side}{sz}", 0.026, m["gold"], loc=f.p(0.0, side * 0.115, sz * 0.13), seg=(8, 5))


def build(join=True):
    coll = L.fresh_collection("Plaza")
    m = materials()
    nodes = {}
    for k, agent in enumerate(HOUSES):
        name, x = f"Lamp_{agent}", (k + 1) * 1.6
        have = set(coll.objects)
        with on(name):
            lamp(m, agent)
        for ob in set(coll.objects) - have:
            ob.location.x += x
            ob.name = f"{name}.{ob.name}"
        nodes[name] = ((x, 0, 0), None)
    with on("Signpost"):
        signpost(m)
    nodes["Signpost"] = ((0, 0, 0), None)
    L.assemble_nodes("Plaza", nodes, join=join)
