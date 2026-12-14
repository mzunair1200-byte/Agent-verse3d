# AgentVerse 3D: project notes for Claude

Read this first. It explains what we're building and where everything is, so you
don't need to scan the whole folder.

## What it is

A Web Technologies semester project (COMSATS Wah, instructor Sir Ikramul Haq).
Team: Muhammad Zunair (FA24BSE059) and Muhammad Sultan Abbas (FA24BSE013).

AgentVerse 3D is a **task-agnostic multi-agent platform** you can watch as a game.

- **Backend (in `backend/`, accounts only so far):** FastAPI + SQLite. Sign up / log in (bcrypt password
  hashes, JWT tokens) and a login-protected `/ws/run` WebSocket placeholder. The multi-agent part
  (LangGraph + Groq streaming every agent step as a JSON event over that socket) is not built yet.
- **Frontend (built, in `frontend/`):** a cartoon 3D island, a "playground" in the
  spirit of Bruno Simon's site, but with our own look (no car, no copied scenes).
  You walk a character around the island. Each agent lives in its own building.
  Walk into a yard to "talk" to that agent and see what it is doing live.

The world **is** the data: buildings react because real agents are working.
A handoff is a paper plane flying between buildings; an error sets the lab on fire.

## The four agents (demo workflow)

| id | Name | Building | Colour | Position (x, z) |
|---|---|---|---|---|
| planner | Planner | War Room (tower, kanban board) | #8b5cf6 | (0, -20) |
| researcher | Researcher | Library (giant books, telescope) | #06b6d4 | (-20, 0) |
| analyst | Analyst | Lab (chart screen, beakers; catches fire on error) | #f59e0b | (20, 0) |
| writer | Writer | Cottage (giant pencil, mailbox, paper pile) | #3b82f6 | (0, 20) |

The fountain in the centre is the **shared LangGraph state**. Its version goes up each time a handoff lands.
All agent data lives in `frontend/src/data/agents.js`. To add an agent, start there.

## Stack

React 19 + Vite 8, three.js 0.187 through React Three Fiber 9 and drei 10, zustand 5 for state.
Physics: **Rapier** (`@dimforge/rapier3d-compat`, WebAssembly, lazy-loaded as its own chunk before the app renders).
Props (crates, balls, barrels, logs) are real Rapier bodies; every static collider circle becomes a solid pillar.
The player is NOT a Rapier body: player movement and static collisions are circle maths in `systems.js`, and
the player shoves props with impulses (heavy props push back). You can jump onto crates/barrels/logs.
Trees and bushes are not physics bodies: they wobble on a spring when bumped (`stepNature`) and drop leaves.
Island size lives in `world/layout.js` (grass radius 34, walk radius 32.8, named prop/scenery SPOTS).
All 3D models are currently code-built (toon shading + inverted-hull outlines). Nature uses lumpy
merged blobs (`toolkit.lumpy/merge/addOrganic`) so a whole tree is 2-3 draw calls; grass and flowers are instanced.
**Blender only** for real models later. Never suggest Unity or Unreal.

## Run it

```bash
# backend (first time: py -3.13 -m venv .venv && .venv\Scripts\pip install -r requirements-dev.txt)
cd backend
.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000   # docs: http://localhost:8000/docs
.venv\Scripts\python -m pytest -q                                                    # 13 auth tests

# frontend
cd frontend
npm install
npm run dev          # http://localhost:5173 (also on your LAN, so you can open it on a phone)
npm run build        # production build to frontend/dist (base './', works from any folder)
```

URL options:
- `?api=http://host:8000`: backend address (default: same host as the page, port 8000; or VITE_API_URL).
- `?ws=ws://localhost:8000/ws/run`: live mode. Events come from the backend instead of the mock run.
- `?debug`: exposes `window.__av = { useRun, input, world }` for tests and the browser console.

## How it works (simple version first)

Events come in, the store turns them into "who is doing what", and the 3D world only
reacts to the store. The world never talks to LangGraph.

```
mockRun.js (timed events)  ─┐
                            ├─> store/useRun.js  applyEvent()  -> agents' status, feed, stats
socket.js (?ws= live)      ─┘          │
                                       └─> bus.emit(type, ev) -> one-off effects (planes, puffs, confetti)
world/Game.jsx useFrame loop: tick(dt) -> stepPlayer -> stepProps (push + physics step) -> stepNature -> stepZones -> animateStations -> fx.update -> stepCamera (also moves the sun/shadow box with the player)
React HUD (ui/*) subscribes to small slices of the store.
```

- **State** (`store/useRun.js`, zustand): `applyEvent` is a pure reducer. `tick(dt)` plays mock
  events on a clock; `ingest(ev)` applies live events. Effects are emitted *after* state updates.
- **Input** (`input/input.js`): one plain mutable `input` object (keys, joystick, tap, travel, zoom).
  Keyboard, touch joystick and taps all write into it; the game loop reads it. `live.player` is
  published for the minimap without React renders. `IS_TOUCH` switches on the phone UI.
- **World** (`world/`): imperative three.js builders, added to the R3F scene once in `Game.jsx`.
- **HUD** (`ui/`): HTML on top of the canvas, sticker style (3px ink border, hard `0 5px 0` shadow).

## Auth (login only gates live mode)

The demo (mock run) is open to everyone. **Live mode needs an account**: "Go live" (quest card) or a `?ws=`
link opens the Log in / Sign up window first, then connects. Token: JWT in localStorage (`av_token`), sent as
`/ws/run?token=...` (browsers can't set WebSocket headers). The backend closes with code **4401** on a
bad/expired token; the frontend logs out and asks again. Endpoints: `POST /auth/signup`, `POST /auth/login`
(username or email), `GET /auth/me` (Bearer). Protect new routes with `Depends(get_current_user)`.
Secrets: `backend/.secret_key` is generated on first run (gitignored); settings in `backend/.env` (see `.env.example`).
The game ignores keyboard input while you type in a form (`input.js`).

## File map

```
frontend/
  index.html              fonts (Fredoka, Nunito, JetBrains Mono), viewport-fit=cover for phones
  vite.config.js          base './'
  src/
    main.jsx              React root (+ ?debug handle)
    App.jsx               <Canvas> (shadows="percentage", flat, adaptive dpr) + HUD layers
    styles.css            all UI styles; phone (max-width 700px) and landscape (max-height 500px) rules
    data/agents.js        AGENTS, AGENT_IDS, STATUS_LABEL
    events/schema.js      event types, describe(ev) (one sentence per event), eventColor(ev)
    events/mockRun.js     MOCK_RUN: ~52 s recorded run, incl. an analyst KeyError at 28 s + retry; sample report
    events/bus.js         tiny pub/sub for one-off effects
    events/socket.js      live WebSocket mode (?ws=)
    store/useRun.js       zustand store (run, phase, agents, feed, stats, near/dialog, report)
    input/input.js        shared input object, keyboard hook, IS_TOUCH
    world/toolkit.js      toon material M(), add() with outline, seeded rnd, canvasTex, toWorld
    world/layout.js       island size constants + SPOTS (reserved places for props, pond, dock, picnic)
    world/island.js       sea, beach, plaza, fountain, paths, lamps, benches, signpost, pond, scattered nature, grass/flowers, clouds, dock
    world/nature.js       builders: oak, pine, palm, bush, rock, stump, mushrooms, bench
    world/physics.js      Rapier setup: ground, static pillars, addBody(), fixed 60 Hz step, reset()
    world/stations.js     4 buildings + fx refs (orbiting books, fire/smoke/siren, pencil...); robots come from robots.js
    world/robots.js       one distinct robot per agent (build + per-status personality poses): Planner (legs, cap,
                          clipboard), Researcher (hovers, glasses, dish, book), Analyst (treads, TV face, gauge,
                          beaker), Writer (unicycle, beret, quill, notepad). animateRobot() runs every frame.
    world/player.js       the explorer character (leg/arm pivots for walk cycle)
    world/props.js        physics props: crate pyramids, beach balls, barrels, logs
    world/effects.js      paper plane (handoff), puff, tap ring, confetti, falling leaves
    world/buildWorld.js   assembles everything: sky, lights, colliders, player body (spawn -3.5, 4.5)
    world/systems.js      per-frame systems: player, props (push/stand/respawn), nature sway, zones, station animation, follow camera
    world/Game.jsx        R3F bridge: useFrame loop, bus subscriptions, pointer tap/pinch/wheel, Html labels
    ui/Hud.jsx            quest card, minimap + pause, event feed (desktop), error toast, done banner, talk prompt, hotbar
    ui/Dialog.jsx         RPG-style agent dialog (typewriter line, tool in hand, recent log)
    ui/Minimap.jsx        canvas minimap (rotated to match the camera)
    ui/Joystick.jsx       touch joystick + jump button
    ui/StartScreen.jsx    title screen with controls
    ui/ReportModal.jsx    report.md viewer (tiny built-in markdown renderer)
docs/EVENTS.md            the event contract for the backend
backend/
  app/main.py             FastAPI app, CORS (localhost + private LAN), routers, /health
  app/config.py           settings from env / backend/.env; secret key auto-generated to .secret_key
  app/db.py, models.py    SQLAlchemy + SQLite, User table
  app/schemas.py          request/response models (validation)
  app/security.py         bcrypt hashing, JWT create/verify
  app/deps.py             get_current_user (Bearer), user_from_token
  app/routers/auth.py     /auth/signup, /auth/login, /auth/me
  app/routers/live.py     /ws/run (token required; placeholder until the agent runner exists)
  tests/                  pytest suite (uses a throwaway DB)
frontend/src/auth/        api.js (fetch + token storage), useAuth.js (zustand login state)
frontend/src/ui/AuthModal.jsx  log in / sign up window
```

## Controls

Desktop: WASD/arrows walk, Shift run, Space jump, E talk, Esc leave, 1-4 fast travel, P pause,
R restart (when idle/done), click the ground to walk, mouse wheel to zoom.
Phone: joystick, tap the ground to walk, jump button, tap a hotbar slot to fast travel, pinch to zoom.
Walking onto the fountain (or "Start now") starts the mock run. Walking into a yard (4.4 m from the robot) shows a "Talk to ..." prompt; the dialog opens only when the player presses E or taps it.

## Event contract (summary; full version in docs/EVENTS.md)

```json
{ "t": 11.0, "type": "tool_call", "agent": "researcher",
  "tool": { "name": "web_search", "args": "q=\"EV sales\"" }, "text": "Searching the web…", "tokens": 120 }
```
Types: `run_start`, `agent_start`, `thinking`, `tool_call`, `tool_result`, `error`, `agent_done`,
`handoff` (`from`, `to`, `payload.file`), `run_done`.

## Status

Done:
- Walkable playground frontend: island, 4 stations, character, pushable props, follow camera
  (swings to a side view in yards), occluder hiding, event effects, full HUD, mobile controls.
- Tested in headless Chromium on desktop (1280x800) and iPhone 13 portrait: full mock run plays
  to the end with no page errors. A test of the fountain start, ball pushing and landscape phone
  was interrupted before it finished, so re-check those on a real phone.

Next ideas (not started):
1. Agent runner in the backend: LangGraph graph with these 4 agents + Groq, streaming the events above
   through the existing login-protected `/ws/run` socket.
2. Blender models (`.glb`) replacing the primitive robots, character and buildings; animations as NLA
   actions (idle, walk, thinking, error, celebrate) played with drei `useAnimations`.
3. Sound (footsteps, plane whoosh, error siren), a light/dark or day/night toggle, run history and replay.
4. Hosting: Netlify/Vercel or GitHub Pages from `frontend/dist`.

Known warnings: "THREE.Clock deprecated" comes from inside R3F; safe to ignore.

## Working conventions

- Zunair is backend-strong (Python, LangGraph, Groq) and learning frontend/JS. Explain complex logic
  in simple everyday English first, then the mechanics. Casual, direct, no filler.
- Clean, well-commented code. Keep the "world only reacts to the store" rule.
- Original art direction: don't recreate Bruno Simon's site (no car, no copied scenes or look).
- Mock data in `mockRun.js` is sample/demo data, labelled as such in the report.
