// Physics with Rapier (a small, fast physics engine compiled to WebAssembly).
//
// Simple version: Rapier owns a little invisible copy of the world made of
// simple shapes: the island is a big flat cylinder, every tree/building/rock is
// a solid pillar, and each prop (crate, ball, barrel, log) is a real body that
// can slide, roll, bounce, stack and tip over. Every frame we step that world
// and copy each body's position and rotation onto its 3D mesh.
//
// The player is NOT a Rapier body (their movement stays in systems.js, which is
// easy to tune). Instead, when the player walks into a prop we give the prop a
// push (an "impulse"), and heavy props push the player back a little.
import { ISLAND } from './layout.js';

// Rapier is big (~3 MB of WebAssembly), so it is loaded as its own file,
// in parallel with the rest of the app, and cached by the browser after that.
let RAPIER = null;
/** Load the physics engine once, before the world is built (see main.jsx). */
export async function initPhysics() {
  if (RAPIER) return;
  const mod = await import('@dimforge/rapier3d-compat');
  await mod.default.init();
  RAPIER = mod.default;
}

const STEP = 1 / 60; // physics runs at a fixed 60 steps a second

export function createPhysics(colliders) {
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 }); // a bit stronger than real gravity: snappier, more cartoon
  world.timestep = STEP;

  // The ground: grass on top, the lower beach ring around it.
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cylinder(0.5, ISLAND.grass).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
  world.createCollider(RAPIER.ColliderDesc.cylinder(0.6, ISLAND.sand).setTranslation(0, -1.0, 0).setFriction(0.9), ground);

  // Every static circle (trees, buildings, rocks, lamps…) becomes a solid pillar.
  for (const c of colliders) {
    world.createCollider(RAPIER.ColliderDesc.cylinder(3, c.r).setTranslation(c.x, 3, c.z).setFriction(0.6), ground);
  }

  const bodies = [];
  /**
   * Add a dynamic prop. `shape` is one of:
   *   { box: [hx, hy, hz] } | { ball: r } | { cyl: [halfHeight, r] }
   * `mesh` is the group to move; its origin must be the shape's centre.
   */
  function addBody(mesh, shape, o = {}) {
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(mesh.position.x, mesh.position.y, mesh.position.z)
      .setRotation(mesh.quaternion)
      .setLinearDamping(o.linDamp ?? 0.15)
      .setAngularDamping(o.angDamp ?? 0.4)
      .setCcdEnabled(!!o.ccd); // fast, small things (balls) shouldn't tunnel through walls
    const body = world.createRigidBody(desc);
    let cd;
    if (shape.box) cd = RAPIER.ColliderDesc.cuboid(...shape.box);
    else if (shape.ball) cd = RAPIER.ColliderDesc.ball(shape.ball);
    else cd = RAPIER.ColliderDesc.cylinder(...shape.cyl);
    cd.setDensity(o.density ?? 1).setFriction(o.friction ?? 0.7).setRestitution(o.bounce ?? 0.1);
    world.createCollider(cd, body);
    const entry = {
      mesh,
      body,
      shape,
      kind: o.kind,
      mass: body.mass(),
      r: o.r, // footprint radius for player pushes
      home: { p: { ...body.translation() }, q: { ...body.rotation() } },
      lost: 0, // seconds spent off the walkable island (respawns after a while)
    };
    bodies.push(entry);
    return entry;
  }

  // Fixed-step clock: run as many 1/60 s steps as real time needs (max 4 per frame).
  let acc = 0;
  function step(dt) {
    acc = Math.min(acc + dt, STEP * 4);
    while (acc >= STEP) {
      world.step();
      acc -= STEP;
    }
    for (const b of bodies) {
      const p = b.body.translation();
      const q = b.body.rotation();
      b.mesh.position.set(p.x, p.y, p.z);
      b.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    }
  }

  function reset(b) {
    b.body.setTranslation(b.home.p, true);
    b.body.setRotation(b.home.q, true);
    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    b.lost = 0;
  }

  return { world, bodies, addBody, step, reset };
}
