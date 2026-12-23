// The bridge between React and the 3D world.
//
// Simple version: build the world once, then every frame (useFrame) advance
// the run clock and call each system. Events from the store arrive through the
// bus and trigger one-off effects (paper planes, puffs, confetti).
// Labels floating over buildings are normal HTML (drei <Html>), so they stay crisp.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { runFailed } from '../events/schema.js';
import * as THREE from 'three';
import { AGENTS, AGENT_IDS } from '../data/agents.js';
import { STATUS } from '../data/palette.js';
import { bus } from '../events/bus.js';
import { input, IS_TOUCH } from '../input/input.js';
import { useRun } from '../store/useRun.js';
import { buildWorld } from './buildWorld.js';
import { loadRobotModels, loadPlayerModel, loadBuildingModels } from './models.js';
import { loadForest } from './forest.js';
import { loadYards } from './yards.js';
import { skyEnvironment } from './environment.js';
import { createDayNight } from './daynight.js';
import { stepPlayer, stepProps, stepNature, stepZones, animateStations, stepCamera, FOUNTAIN_R } from './systems.js';
import { createGuideArrow } from './guideArrow.js';
import { ISLAND } from './layout.js';
import { useSettings } from '../store/useSettings.js';
import { AgentLogo } from '../ui/Logo.jsx';

const MARK = { idle: 'z', waiting: 'zZ', thinking: '•••', tool: '*', done: '✓', error: '!' };

export default function Game() {
  const { scene, camera, gl, size } = useThree();
  const world = useMemo(() => buildWorld({ lite: IS_TOUCH }), []);
  const guideArrow = useMemo(() => createGuideArrow(world, FOUNTAIN_R), [world]);
  const clock = useRef(0);
  const camTarget = useRef(new THREE.Vector3());
  const dayNight = useRef(null);
  if (window.__av) Object.assign(window.__av, { world, gl, scene, camera }); // ?debug handles for tests

  // Mount the world + sky + fog, and set up the "soft toy" lighting:
  //   - a sky environment map (environment.js): soft light from all around + reflections
  //   - Neutral tone mapping: bright highlights roll off smoothly, colours stay rich
  useEffect(() => {
    scene.add(world.root);
    scene.fog = new THREE.Fog('#d9eefb', 75, 170);
    const env = skyEnvironment(gl);
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = 1.0;
    // Day or night (daynight.js): paints the sky and sets fog/lights/glow for the chosen time.
    dayNight.current = createDayNight({ scene, world, gl });
    if (window.__av) window.__av.dayNight = dayNight.current;
    return () => {
      dayNight.current.dispose();
      dayNight.current = null;
      scene.remove(world.root);
      scene.environment = null;
      env.dispose();
    };
  }, [scene, world, gl]);

  // Blender models (data/models.js) download in the background and replace the
  // code-made robots, player, buildings, plants and yard props as they arrive. Robots arrive with a
  // little puff so the swap looks intended.
  useEffect(() => {
    loadBuildingModels(world.stations);
    loadPlayerModel(world.player);
    loadForest(world);
    loadYards(world.stations);
    loadRobotModels(world.stations, (st) => world.fx.puff(st.npcPos.clone().setY(1.2), '#ffffff', 10, 0.6));
  }, [world]);

  // Quality setting (Options panel). Low: no sun shadows, no falling leaves,
  // smaller confetti. three.js rebuilds the shaders by itself when the number
  // of shadow-casting lights changes, so flipping castShadow is enough.
  // `autoLow` is set by App.jsx when the frame rate stays under 24 fps.
  const low = useSettings((s) => s.quality === 'low' || s.autoLow);
  useEffect(() => {
    world.low = low;
    world.sun.castShadow = !low;
  }, [low, world]);

  // Portrait phones get a wider lens so the island fits.
  const portrait = size.height > size.width;
  useEffect(() => {
    camera.fov = portrait ? 52 : 42;
    camera.updateProjectionMatrix();
  }, [camera, portrait]);

  // Event effects. Each subscription returns its own "unsubscribe".
  useEffect(() => {
    const { stations, fx, island } = world;
    const offs = [
      bus.on('handoff', (ev) => {
        const a = stations[ev.from];
        const b = stations[ev.to];
        if (!a || !b) return;
        fx.puff(a.npcPos.clone().setY(2.4), '#ffffff', 8, 0.7);
        fx.plane(a.npcPos, b.npcPos, ev.payload?.file ?? 'work', AGENTS[ev.from].color, (at) => {
          fx.puff(at, '#ffffff', 12);
          useRun.getState().bumpState();
          bus.emit('handoff_landed', ev);
          island.crystal.userData.pulse = 0.6;
        });
      }),
      // The Planner's review: green sparkle when it approves, orange when it sends the draft back.
      bus.on('review', (ev) => {
        const st = stations[ev.agent];
        if (st) fx.puff(st.npcPos.clone().setY(2.6), ev.verdict === 'approve' ? '#86efac' : '#fdba74', 14, 1.1);
      }),
      bus.on('error', (ev) => {
        const st = stations[ev.agent];
        if (st) fx.puff(st.npcPos.clone().setY(2.6), STATUS.bad, 16, 1.4);
      }),
      bus.on('agent_done', (ev) => {
        const st = stations[ev.agent];
        if (st) fx.puff(st.npcPos.clone().setY(3.2), '#fde047', 10, 0.8);
      }),
      bus.on('run_done', (ev) => {
        if (runFailed(ev)) return; // nothing to celebrate
        fx.confetti(new THREE.Vector3(0, 0, 0), IS_TOUCH || world.low);
        fx.confetti(new THREE.Vector3(world.body.x, 0, world.body.z), true);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [world]);

  // Pointer: tap/click the ground to walk there; drag to orbit the camera; wheel or pinch to zoom.
  // A press that moves less than 12 px is a tap, anything more is a drag.
  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const pointers = new Map();
    let down = null;
    let pinch = null;
    const DRAG = 12; // px before a press counts as a drag
    const onDown = (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId); // keep the drag even if the pointer slides over the HUD
      if (pointers.size === 1) down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), drag: false };
      if (pointers.size === 2) {
        const [p, q] = [...pointers.values()];
        pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), z: input.zoom };
        down = null;
      }
    };
    const onMove = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // One pointer dragging: orbit. A full screen-height drag turns ~1 full circle sideways.
      if (down && pointers.size === 1 && useRun.getState().started) {
        if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG) down.drag = input.cam.dragging = true;
        if (down.drag) {
          const turn = (Math.PI * 2) / el.clientHeight;
          input.cam.yaw -= (e.clientX - down.lx) * turn;
          input.cam.pitch += (e.clientY - down.ly) * turn * 0.6;
        }
        down.lx = e.clientX;
        down.ly = e.clientY;
      }
      if (pinch && pointers.size === 2) {
        const [p, q] = [...pointers.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        input.zoom = THREE.MathUtils.clamp(pinch.z * (pinch.d / d), 0.6, 1.5);
      }
    };
    const onUp = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!pointers.size) input.cam.dragging = false;
      if (!down || down.drag || !useRun.getState().started) {
        down = null;
        return;
      }
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 12 && performance.now() - down.t < 400) {
        const r = el.getBoundingClientRect();
        const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hit = new THREE.Vector3();
        if (ray.ray.intersectPlane(ground, hit) && Math.hypot(hit.x, hit.z) < ISLAND.walk) {
          input.tap = { x: hit.x, z: hit.z };
          world.fx.tapRing(hit);
        }
      }
      down = null;
    };
    const noMenu = (e) => e.preventDefault(); // right-drag orbits too, without the browser menu
    const onWheel = (e) => {
      e.preventDefault();
      input.zoom = THREE.MathUtils.clamp(input.zoom * (1 + Math.sign(e.deltaY) * 0.08), 0.6, 1.5);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('contextmenu', noMenu);
    return () => {
      el.removeEventListener('contextmenu', noMenu);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
    };
  }, [gl, camera, world]);

  // The game loop.
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 20); // a hiccup never teleports anyone
    clock.current += dt;
    const t = clock.current;
    if (useRun.getState().started) stepPlayer(world, dt, camera, camTarget.current, t);
    stepProps(world, dt);
    stepNature(world, dt, t);
    world.reveal.step(dt);
    if (!world.reveal.active) stepZones(world); // no talk prompt before the robots are there
    guideArrow(t);
    animateStations(world, t, dt);
    world.fx.update(dt);
    camTarget.current.copy(stepCamera(world, camera, dt, portrait));
    world.lookFrom(camera); // after the camera: only draw what it can see
    dayNight.current?.update(dt, t, camera);
  });

  // Labels wait until the opening is over: before that, the buildings are not there yet.
  // (Mounting them late also avoids a dev-mode bug: React StrictMode mounts everything
  // twice at startup, and drei's <Html> sometimes lost a label because of it.)
  const revealed = useRun((s) => s.revealed);
  if (!revealed) return null;
  return (
    <>
      {AGENT_IDS.map((id) => (
        <StationLabels key={id} id={id} station={world.stations[id]} />
      ))}
      <Html position={[0, 4.6, 0]} center zIndexRange={[5, 0]} className="no-pe">
        <FountainTag />
      </Html>
    </>
  );
}

// Name plate over the building + status marker over the robot.
// These are normal HTML elements pinned to a 3D point: drei's <Html position=[x,y,z]>
// projects that world point to the screen every frame, so the card follows the building
// as the camera moves. The status icon changes because we subscribe to this agent's
// status in the store (only this component re-renders when it changes).
function StationLabels({ id, station }) {
  const a = AGENTS[id];
  const status = useRun((s) => s.agents[id].status);
  const near = useRun((s) => s.near === id);
  return (
    <>
      <Html position={station.labelPos} center zIndexRange={[5, 0]} className="no-pe">
        <div className={`place ${near ? 'hide' : ''}`} style={{ '--c': a.color }}>
          <AgentLogo id={id} size={30} />
          <div>
            <b>{a.place}</b>
            <span>{a.name}</span>
          </div>
        </div>
      </Html>
      <Html position={station.markerPos} center zIndexRange={[5, 0]} className="no-pe">
        <div className={`marker ${status}`} style={{ '--c': a.color }}>
          {MARK[status]}
          {status === 'error' && <span className="marker-word">Failed</span>}
        </div>
      </Html>
    </>
  );
}

// Little tag over the fountain: shared-state version, or "start here".
function FountainTag() {
  const version = useRun((s) => s.version);
  const keys = useRun((s) => s.keys);
  const phase = useRun((s) => s.phase);
  if (phase === 'idle') return <div className="fountain go">Step in to give a task</div>;
  return (
    <div className="fountain">
      <b>Shared state</b> v{version} · {keys} keys
    </div>
  );
}
