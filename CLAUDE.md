# AgentVerse 3D: project notes for Claude

Read this first. It explains what we're building and where everything is, so you
don't need to scan the whole folder.

## What it is

A Web Technologies semester project (COMSATS Wah, instructor Sir Ikramul Haq).
Team: Muhammad Zunair (FA24BSE059) and Muhammad Sultan Abbas (FA24BSE013).

AgentVerse 3D is a **task-agnostic multi-agent platform** you can watch as a game.

- **Backend (in `backend/`):** FastAPI + SQLite. Sign up / log in (bcrypt password hashes, JWT tokens).
  `/ws/run` (login required): the client sends `{type:"start", task}`; `app/runner.py` runs a LangGraph graph
  Planner -> Researcher -> Analyst -> Writer -> (Planner reviews -> back to Writer, at most 2 times), each calling Groq (`app/llm.py`, default model
  `openai/gpt-oss-120b`, set `GROQ_API_KEY` in `backend/.env`), and streams every step as a JSON event.
  `/ws/chat` (login required): streaming chat with one agent (personas in `app/agents.py`).
  `/runs` (login required): run history. Every live run is saved per user (`app/history.py` Recorder).
  The Researcher searches the web during a run (Groq's built-in `browser_search`, same API key). No code execution yet;
  chat has no web access.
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
The pond has no wall: you can wade in. `island.pond.depthAt(x, z)` gives the water depth (0 on land, up to
0.9 in the middle); `groundUnder` starts from it, wading slows you (up to 45%), steps/landings in water
call `splash()` (pond ripple ring via `island.pond.ripple` → water.js `uWake` uniforms + small droplets) and
the 'step'/'land' events carry `water: true` for the splash sounds.
Trees and bushes are not physics bodies: they wobble on a spring when bumped (`stepNature`) and drop leaves.
Island size lives in `world/layout.js` (grass radius 34, walk radius 32.8, named prop/scenery SPOTS).
The 4 robots, the player and the 4 station buildings are Blender models (`frontend/public/models/*.glb`),
made by Python scripts in `blender/` (see blender/README.md), and so are the plants (`nature.glb`, drawn by world/forest.js)
and the yard props (`yards.glb`, placed by world/yards.js). Code-made stand-ins show until they load; the nature ones use lumpy merged blobs (`toolkit.lumpy/merge/addOrganic`) so a whole tree is
2-3 draw calls; grass and flowers are instanced.
**Blender only** for real models. Never suggest Unity or Unreal.
How the models get in (`world/models.js`, list in `data/models.js`): the island first builds with the code-made
robots/player/houses, then each .glb downloads and replaces its code version (so a missing file never breaks
the game). Robots: one AnimationMixer, clip `<Model>_<Status>` per status, plus a one-shot `<Model>_Wave`
(played when you walk into the yard and the robot is idle/waiting/done: `n.greetT`). On top of the clips,
`lookAround()` turns the `Head` node toward the player within 9 m (`n.lookAt`, clamped ~70 deg / 25 deg) and
`bumpRobot()` rocks a robot you run into (a spring on the model's x/z tilt; 'bump' sound). Player: rigged, clips
`Player_Idle/Walk/Run/Jump/Stretch` (Stretch plays once after 7-12 s standing still); the code player is hidden (`player.body.visible=false`) and `animatePlayer()`
(models.js, called from `stepPlayer` step 5) blends the clips every frame from the measured speed: Walk/Run
share one phase timed by distance (WALK_METRES 3, RUN_METRES 4 per cycle), Jump takes over in the air, and it
returns true when a foot lands (the 'step' sound). An old static player.glb with joint empties still works
(`attachJointPlayer`), and with no .glb the code walk cycle runs (`stepCodePlayer` in systems.js).
Buildings: replace `station.shell` (the code house); yard fx props stay. Materials ending in `_Eyes`, `_Light`,
`_Window` are special (blink/red on error, pulse, glow/red Lab windows).
Art direction (chosen by Zunair): "soft toy" look. Smooth light, satin MeshStandardMaterial everywhere
(`toolkit.surface/M`), glossy clear-coated MeshPhysicalMaterial on robots/player, baked AO from Blender, a sky
environment map (`world/environment.js`), Neutral tone mapping, soft shadows, NO ink outlines
(`toolkit.OUTLINES = false`; the outline code is kept so the old cartoon look is one switch away).

## Run it

Local project root on Zunair's Windows laptop: `E:\web semester project\Agent-verse3d`
(the path has spaces, so keep it in quotes in terminal commands). Windows, so use `.venv\Scripts\...`.

```bash
# backend (first time: py -3.13 -m venv .venv (3.14 also works) && .venv\Scripts\pip install -r requirements-dev.txt,
#   then copy .env.example to .env and put your GROQ_API_KEY in it; restart after changing .env)
cd backend
.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000   # docs: http://localhost:8000/docs
.venv\Scripts\python -m pytest -q                                                    # 88 tests (auth, chat, runner, review loop, calculator, run history, Groq error logging; the LLM is faked, no key needed)

# frontend
cd frontend
npm install
npm run dev          # http://localhost:5173 (also on your LAN, so you can open it on a phone)
npm run build        # production build to frontend/dist (base './', works from any folder)
```

URL options:
- `?api=http://host:8000`: backend address (default: same host as the page, port 8000; or VITE_API_URL).
- `?debug`: exposes `window.__av = { useRun, input, world }` for tests and the browser console.

## How it works (simple version first)

Events come in, the store turns them into "who is doing what", and the 3D world only
reacts to the store. The world never talks to LangGraph.

```
socket.js (/ws/run events)  -> store/useRun.js  applyEvent()  -> agents' status, feed, stats
                                       │
                                       └─> bus.emit(type, ev) -> one-off effects (planes, puffs, confetti)
world/Game.jsx useFrame loop: stepPlayer -> stepProps (push + physics step) -> stepNature -> reveal.step -> stepZones -> animateStations -> fx.update -> stepCamera (camera kept as smoothed yaw/pitch/distance around the player plus the
player's orbit; entering a yard resets the orbit; also moves the sun/shadow box and sets live.camYaw for the minimap)
React HUD (ui/*) subscribes to small slices of the store.
```

- **State** (`store/useRun.js`, zustand): `applyEvent` is a pure reducer; `ingest(ev)` applies each
  backend event. `openTask/beginTask/abortRun` handle starting a run. Effects are emitted *after* state updates.
- **Input** (`input/input.js`): one plain mutable `input` object (keys, joystick, tap, travel, zoom,
  cam = camera orbit yaw/pitch from dragging; C resets it).
  Keyboard, touch joystick and taps all write into it; the game loop reads it. `live.player` is
  published for the minimap without React renders. `IS_TOUCH` switches on the phone UI.
- **World** (`world/`): imperative three.js builders, added to the R3F scene once in `Game.jsx`.
- **HUD** (`ui/`): HTML on top of the canvas, sticker style (3px ink border, hard `0 5px 0` shadow).

## Auth (running agents and chatting need an account)

There is no demo run any more. Walking around the island is open to everyone. **Giving the agents a task** (fountain,
"Give a task", R) and **chatting with an agent** need an account: the Log in / Sign up window opens first. Token: JWT in localStorage (`av_token`), sent as
the first WebSocket message `{type:"auth", token}` (never in the URL: URLs end up in logs; see `deps.open_socket`). The backend closes with code **4401** on a
bad/expired token; the frontend logs out and asks again. Endpoints: `POST /auth/signup`, `POST /auth/login`
(username or email), `GET /auth/me` (Bearer). Run history: `GET /runs`, `GET /runs/{id}`, `DELETE /runs/{id}`
(only your own runs; someone else's id answers 404). Protect new routes with `Depends(get_current_user)`.
Secrets: `backend/.secret_key` is generated on first run (gitignored); settings in `backend/.env` (see `.env.example`).
The game ignores keyboard input while you type in a form (`input.js`).

Security headers (CSP and others) are set in `vercel.json` `headers`. A new outside script, font, image or API
address must be added to the CSP there, or the live site blocks it (the Vite dev server sends no CSP).

## File map

```
frontend/
  index.html              fonts (Fredoka, Nunito, JetBrains Mono), viewport-fit=cover, meta + Open Graph tags (the site URL in them is
                          hardcoded to the Vercel address: change it if the domain changes), eased splash sky
  public/og.png           1200x630 link preview;  public/apple-touch-icon.png  180x180 home-screen icon
  vite.config.js          base './'
  src/
    main.jsx              React root (+ ?debug handle)
    App.jsx               <Canvas> (shadows="percentage", flat, adaptive dpr) + HUD layers
    styles.css            all UI styles; phone (max-width 700px) and landscape (max-height 500px) rules
    data/agents.js        AGENTS, AGENT_IDS, STATUS_LABEL
    data/palette.js       STATUS colours (ok / bad / warn) for the 3D parts; same hexes as --ok/--bad/--warn in styles.css
    ui/FileName.jsx       file name cut in the MIDDLE (start shrinks, `-v2.md` stays); used for outputs and the download name
    ui/text.js            hang(text): 'hang' class when a line opens with a quote mark (see .hang in styles.css)
    world/easeGradient.js eased stops for canvas gradients (the 3D sky)
    events/schema.js      event types, describe(ev) (one sentence per event), eventColor(ev)
    events/bus.js         tiny pub/sub for one-off effects
    audio/sound.js        connects sound to the game: listens to the bus and the stores, starts on the first click
    audio/engine.js       volume knobs, compressor, shared reverb room, noise helper (no game knowledge)
    audio/music.js        the lo-fi loop: pad, bass, swung drums, plucked lead + echo (Am9 Fmaj7 Cmaj7 G6, 88 BPM)
    audio/sfx.js          effects: FM bells, blips, whooshes, a jingle per agent, per-tool sounds
    events/socket.js      submitTask(): opens /ws/run, sends the task, feeds events to the store
    chat/useChat.js       chat with an agent over /ws/chat (streamed reply)
    data/missions.js      mission templates (with a [placeholder]) and quick examples for the task window
    ui/TaskModal.jsx      "What should the agents work on?" window
    store/useRun.js       zustand store (phase, task, agents, feed, stats, near/dialog, report, taskOpen)
    input/input.js        shared input object, keyboard hook, IS_TOUCH
    world/toolkit.js      materials surface()/M(), add() (outline only if OUTLINES), lumpy blobs, seeded rnd, canvasTex, toWorld
    world/environment.js  sky environment map (soft light + reflections for every material)
    world/daynight.js     day/night: paints the sky, mixes fog/lights/water colours by t (0 day..1 night),
                          stars, moon, fireflies, warm light pools under lamps, lamp/window glow.
                          Toggle: useSettings.night (saved), key N, the sun/moon button, Options panel
    world/layout.js       island size constants + SPOTS (reserved places for props, pond, dock, picnic)
    world/island.js       sea, beach, plaza, fountain, paths, lamps, benches, signpost, pond, scattered nature, grass/flowers, clouds, dock
    world/nature.js       builders: oak, pine, palm, bush, rock, stump, mushrooms, bench
    world/physics.js      Rapier setup: ground, static pillars, addBody(), fixed 60 Hz step, reset()
    world/stations.js     4 stations: code house in a `shell` group (replaced by the Blender building) + yard and fx
                          refs (orbiting books, fire/smoke/siren, pencil...); robots come from robots.js
    world/robots.js       one distinct robot per agent (build + per-status personality poses): Planner (legs, cap,
                          clipboard), Researcher (hovers, glasses, dish, book), Analyst (treads, TV face, gauge,
                          beaker), Writer (unicycle, beret, quill, notepad). animateRobot() runs every frame.
    world/models.js       loads the Blender .glb files (robots, player, buildings): glossy toy / satin materials + AO,
                          _Eyes/_Light/_Window materials by name, robot status -> clip (<Model>_<Status>) cross-fades
    world/forest.js       draws the Blender plants and lamps: one InstancedMesh per look, only those in view, light versions far away
                          and for shadows. The plant groups from nature.js still do the bumping, swaying and hiding
    world/yards.js        swaps in the Blender yard props and points station.fx at the moving ones
    world/culling.js      no shadows for stations out of view
    data/models.js        ROBOT_MODELS, PLAYER_MODEL, BUILDING_MODELS: which .glb replaces which code-made model
    world/player.js       the explorer character (leg/arm pivots for walk cycle)
    world/water.js        water shaders: sea (shallows, sun glints, beach foam), pond (real mirror via Reflector,
                          skipped on Low), fountain (basin with caustics + ripples, falling curtain, 6 rim jets, spray)
    world/props.js        physics props: crate pyramids, beach balls, barrels, logs
    world/effects.js      paper plane (handoff), puff, tap ring, confetti, falling leaves
    world/buildWorld.js   assembles everything: sky, lights, colliders, player body (spawn -3.5, 4.5)
    world/reveal.js       the opening: only the plaza at first, then the island grows and the buildings rise
    world/systems.js      per-frame systems: player, props (push/stand/respawn), nature sway, zones, station animation, follow camera
    world/Game.jsx        R3F bridge: useFrame loop, bus subscriptions, pointer tap/pinch/wheel, Html labels
    ui/Hud.jsx            lays out the HUD: mission card + summary strip, minimap, timeline, error toast, done banner, talk prompt, hotbar
    ui/TopBar.jsx         logo, run status, mission title, account, day/night, menu (collapsible)
    ui/AgentsPanel.jsx    one card per agent; click = fast travel, click again in the yard = dialog
    ui/Panel.jsx          collapsible HUD card (folded state in useSettings.collapsed)
    ui/Dialog.jsx         RPG-style agent dialog / inspector (typewriter line, task, tools, files, last activity, log,
                          chat box); opens in a yard or from the "i" button in AgentsPanel (useRun.inspect)
    ui/Minimap.jsx        canvas minimap (rotated to match the camera)
    ui/Joystick.jsx       touch joystick + jump button
    ui/StartScreen.jsx    title screen with controls
    loading/              the ONE loading screen. markup.js + loading.css are written into index.html by
                          vite.config.js (visible before any JS); loading.js moves its bar and lights the badges.
                          Never render a second one in React: that made the bar restart and the page jump
    ui/Logo.jsx           <BrandMark/>, <Wordmark/>, <AgentLogo id/> (React wrappers)
    ui/logoSvg.js         the logo drawings as SVG text: main island mark + one badge per agent (own shape + symbol)
    store/useGuide.js     guide for new players: walk -> task -> visit -> ready, moves on by what the player does;
                          shown once per browser (localStorage `av_guide_done`), Options > "Show guide" restarts it
    ui/Guide.jsx          its card (replaces the idle mission card);  world/guideArrow.js  the yellow ground arrow
    store/useLoad.js      counts model downloads (world/models.js load()) for the loading bar
    events/demo.js        replays data/demoRun.json (one real recorded run) through ingest(), no backend
    ui/Presentation.jsx   key P: camera follows the working agent, report opens itself; ui/DemoBadge.jsx
    events/summary.js     summarize(events): the run totals and per-agent share (live and saved runs)
    ui/Analytics.jsx      those numbers, in the done banner and on the report
    ui/ReportModal.jsx    report.md viewer (built-in markdown: headings, lists, ---, tables, quotes, code, bold/italic/links)
    ui/OptionsPanel.jsx   options and help: sound, quality, "I'm stuck" respawn, controls (Menu button or H)
    ui/Controls.jsx       the controls list (start screen + options panel)
    store/useSettings.js  player options (sound, quality; saved in localStorage) + optionsOpen
    store/useHistory.js   run history: list, open (viewing) and delete past runs via runsApi
    ui/HistoryPanel.jsx   "My runs" window (opened from the account row); old reports open in ReportModal
docs/EVENTS.md            the event contract for the backend
blender/                  Blender 4.2+ model scripts (tested with 5.3). README = how to build + the rules
  avlib.py                shared toolkit: smooth shapes (blob/lathe/tube/torus/slab/rbox), palette, rig, pose
                          baking (rot/aim/roll per bone, t = 0..1 loop), AO bake to vertex colours (Cycles),
                          .glb export with the game's settings
  make_model.py           build one model inside Blender (set MODEL at the top, Run Script)
  build_all.py            build + export every model: blender -b -P blender/build_all.py [-- names] [--save]
  models/                 planner, researcher, analyst, writer (robots), player, buildings (all 4 in one script), nature, yards, plaza
frontend/public/models/   exported .glb files: robots/<agent>.glb, player.glb, buildings/<agent>.glb
backend/
  app/main.py             FastAPI app, CORS (localhost + private LAN), routers, /health
  app/config.py           settings from env / backend/.env; secret key auto-generated to .secret_key
  app/db.py, models.py    SQLAlchemy + SQLite, User, Run and RunEvent tables (events saved per run, max 400)
  app/schemas.py          request/response models (validation)
  app/security.py         bcrypt hashing, JWT create/verify
  app/deps.py             get_current_user (Bearer), user_from_token, open_socket (WebSocket login + Origin check)
  app/limits.py           daily run/chat limits, login and signup rate limits (in memory, so ONE worker only)
  Dockerfile              container for hosting (see README, "Hosting")
  app/routers/auth.py     /auth/signup, /auth/login, /auth/me
  app/routers/live.py     /ws/run (token required; starts a run on {type:"start", task})
  app/routers/chat.py     /ws/chat (token required; streamed chat with one agent)
  app/routers/runs.py     /runs history API (list, get, delete; own runs only)
  app/history.py          Recorder: saves a live run as it streams; marks cut-off runs "stopped" on startup
  app/runner.py, llm.py, agents.py   LangGraph workflow, Groq wrapper, agent personas
                          llm._create() switches to a backup model (AV_GROQ_FALLBACKS) when one is rate limited;
                          the runner tells the player once per agent (a `thinking` event)
  app/tools.py            the Analyst's safe calculator (Groq function-calling tool)
  tests/                  pytest suite (uses a throwaway DB)
frontend/src/auth/        api.js (fetch + token storage + runsApi), useAuth.js (zustand login state)
frontend/src/ui/AuthModal.jsx  log in / sign up window
```

## Controls

Desktop: WASD/arrows walk, Shift run, Space jump, E talk, Esc leave, 1-4 fast travel,
R restart (when idle/done), H options and help, click the ground to walk, mouse wheel to zoom,
drag (left or right button) to orbit the camera, C resets the camera.
Phone: joystick, tap the ground to walk, jump button, tap a hotbar slot to fast travel, pinch to zoom,
one-finger drag on the world to orbit the camera.
Walking onto the fountain (or "Give a task") opens the task window. Walking into a yard (4.4 m from the robot) shows a "Talk to ..." prompt; the dialog opens only when the player presses E or taps it.

## Event contract (summary; full version in docs/EVENTS.md)

```json
{ "t": 11.0, "type": "tool_call", "agent": "researcher",
  "tool": { "name": "web_search", "args": "q=\"EV sales\"" }, "text": "Searching the web…", "tokens": 120 }
```
Types: `run_start`, `agent_start`, `thinking`, `tool_call`, `tool_result`, `error`, `agent_done`,
`handoff` (`from`, `to`, `payload.file`), `review` (`verdict` approve/revise, `round`, `text`),
`run_done` (optional `report` Markdown).
Client -> server: `{ "type": "start", "task": "..." }` on `/ws/run`. Chat uses `/ws/chat` (see `routers/chat.py`).

## Current work order

`docs/PLAN.md` is the plan for the UI/UX and presentation upgrade (command-centre HUD, mission templates,
agent inspector, saved events + timeline, report screen + analytics, presentation mode + recorded demo).
Work through its phases in order, one commit per phase, and stop after each phase for the user to test.
Phases 1 (command-centre HUD), 2 (mission templates), 3 (agent inspector), 4 (saved events + timeline), 5 (report screen + analytics) and
6 (presentation mode + recorded demo) are built; phase 7 is not started.

## Status

Done:
- Walkable playground frontend: island, 4 stations, character, pushable props, follow camera
  (swings to a side view in yards), occluder hiding, event effects, full HUD, mobile controls.
- Backend: accounts (JWT), live agent runs (LangGraph + Groq, `/ws/run`), streaming agent chat (`/ws/chat`).
  Verified with a real Groq key from a script: chat reply streams, a full 4-agent run finishes in ~13 s.
- Frontend: demo run removed; the fountain / "Give a task" opens a task window; dialog has a chat box;
  event feed hidden on small screens (the quest card already shows the latest event).
- Tested in headless desktop Chrome with a faked LLM (Dec 2026): fountain -> sign up -> task -> run -> report, chat,
  My runs, failed run, logout mid-run. Also one full run with the real Groq key (69 s). Still to do: a real phone.
- A `run_done` without a `report` means the run failed (`runFailed` in `events/schema.js`, `failed` in the store).
- Groq model: `llama-3.3-70b-versatile` was gone from our account, so the default is `openai/gpt-oss-120b`
  (a reasoning model: it spends part of max_tokens on thinking, so keep token limits generous).
- Options and help panel (idea 1): Menu button / H. Sound on/off controls effects and music.
  Quality low = no sun shadows, no falling leaves, smaller confetti, dpr capped at 1 (phones default to low).
  "I'm stuck" sets `input.respawn`; `stepPlayer` moves the player to `SPAWN` (`world/layout.js`).
- Better reports (idea 2): the report renderer handles bold, italic, code, links (http/https only), lists, ---, quotes, code blocks.

- Sound (idea 4, redone Dec 2026): everything is synthesized with Web Audio (no audio files). Music is a lo-fi loop
  (`audio/music.js`) whose drums get louder while a run is going (`sound.js` `mood()`) and darker at night. Effects
  (`audio/sfx.js`) use FM bells + reverb; each agent has its own start jingle (planner C-E-G, researcher scan pings,
  analyst ticks, writer falling pen) and tools have sounds (`web_search` radar ping, `calculator` key clicks).
  It only listens to the bus; it starts on the first click/key (browser rule) and is suspended while sound is off
  or the tab is hidden. Checked offline with an OfflineAudioContext (no clipping, mean about -26 dB); not yet listened
  to on real speakers, so levels may need a tweak (music fader in `engine.js`, effects fader `sfx` there too).
- Branding: logos in `ui/logoSvg.js` (main island mark, four agent badges), used in the top bar, agent cards, hotbar,
  yard labels, dialog, title screen, loading screen; `public/favicon.svg` is generated from the same drawing.
  The loading screen (`src/loading`) uses the same drawings; the build writes them into `index.html`.

- Researcher web search (idea 5, first half): `llm.search()` + `read_search()` turn Groq's search log into real links;
  `runner.add_sources()` drops links to pages nobody opened and appends "## Sources". If the search fails the run goes on
  from model memory and says so. Every prompt starts with today's date (the model otherwise assumes 2024).
- Review loop: the Writer's draft goes back to the Planner (handoff `draft.md`), which answers "VERDICT: APPROVE" or
  "VERDICT: REVISE" plus up to 4 fixes (`agents.REVIEW_RULES`, parsed by `runner.read_review`; unclear = approve).
  Revise sends `feedback.md` to the Writer. At most `MAX_REVISIONS` = 2 rounds, and none start after `REVIEW_DEADLINE`
  = 150 s into the run (keeps runs under Vercel's 5-minute limit). Each verdict is a `review` event (green/orange puff).
- Analyst calculator (idea 5, second half): `app/tools.py` `calculate()` evaluates arithmetic safely by walking the
  Python AST (whitelisted operators and functions incl. pct_change, cagr; no names, no attributes, size limits).
  `llm.complete_with_tools()` uses Groq function calling; `runner.analyse_with_calculator` allows up to 4 calls
  (shown as `calculator` tool_call/tool_result events). If tool calling fails, the Analyst falls back to a plain answer.
  Tested live on Dec 19 2026: the calculator runs and the final answer goes through.
- Groq error logging: when Groq refuses a request, `llm._log_error` writes the reason, status and model to the server
  log (logger `agentverse.llm`, Vercel runtime logs); a reply that stopped at max_tokens is logged too (`_log_if_cut`).
  The player still sees the friendly message. Rate limits are not logged (the HTTP log already shows the 429s).
- Groq free limits (Dec 2026): 8,000 tokens/minute and ~100 requests/day, and one search can use 6-30k tokens. Agents wait
  (a `thinking` event says so) up to 90 s, 3 times (`runner.patiently`), so a run takes about 1-2 minutes.
- Time limit: `runner.run_task` stops a run after `RUN_SECONDS` (`AV_RUN_SECONDS`, 240 s) so Vercel's 5-minute cut never
  hits it. With a draft in the state the player gets that draft; without one the busy agent sends an `error`. A Groq wait
  that would not fit in the time left is not started (`OutOfTime`). Tests: `tests/test_time_limit.py`.

- Run history (idea 3): table `runs` (task, status running/done/error/stopped, report, error, tokens, seconds).
  `/ws/run` records each run; `run_start` carries `run_id`. "My runs" in the account row lists, opens and deletes runs.
  Times are returned as UTC (SQLite drops the zone; `schemas.RunSummary.as_utc` adds it back).
  The table is created by `create_all` on startup; there are no migrations yet (fine while only new tables are added).

- Opening (`world/reveal.js`, ~3 s after Play): everything is built up front, only shrunk. It is visual only (colliders exist
  from the start). Fast travel, talk prompts and floating labels wait until `useRun.revealed`. Skipped for
  prefers-reduced-motion. New things added to `root` pop up by themselves; set `userData.pad` (radius) on wide ones.

Next ideas (1-4 done, rest not started). Ideas 1-7 come from comparing with bruno-simon.com (features only; we do not copy its look).
Suggested order (not decided yet): 1 and 2 first because they are small and useful, then the rest.
1. Options and help panel: sound on/off, quality setting (low turns off some effects), an "I'm stuck" respawn
   button, and a controls list that can be opened any time (today controls show only on the start screen).
2. Better reports: the report viewer's tiny Markdown renderer must handle bold, bullets and `---`
   (they show as raw symbols today).
3. Run history: save each task and report per user (backend table + a list in the UI) so old runs can be reopened.
4. Sound: footsteps, paper plane whoosh, error siren, a short music loop (CC0 music is available).
5. Done: real agent tools (Researcher web search, Analyst calculator). Possible later: charts from the numbers.
6. Done: limits per user and for the whole site (`app/limits.py`, numbers in `backend/.env`).
7. Fun extras: a full map (open with M), island secrets to find, gamepad support, public short messages.
8. Done: Blender models for all 4 robots (6 status animations each), the player and the 4 buildings.
   The player is rigged with Idle/Walk/Run/Jump clips (blender/models/player.py).
   Also done: Blender trees/bushes/rocks and yard props, robots 1.3x bigger (`ROBOT` in world/layout.js),
   models glued per finish (avlib.flatten) and meshopt-packed (`npm run pack-models` after every Blender export).
   Lamps (2 per path, flag in the agent's colour) and the signpost are Blender too (`plaza.glb`).
   Possible later: agent logo signs on the houses, player hair and face, ground detail.
9. Done: day/night toggle (world/daynight.js). Also done: robots wave/look at you/wobble when bumped,
   player landing squash + lean into turns (`squashAndLean` in systems.js) + idle stretch.
10. Hosting: live on Vercel (frontend + backend as one project, `vercel.json`): https://agent-verse3d-d32f.vercel.app/
   Fly.io files (`backend/fly.toml`, Dockerfile) are kept as a backup option but unused. Vercel needs PostgreSQL.
   New backend route prefixes must also be added to `rewrites` in `vercel.json`. Limits are per process, so only
   approximate on Vercel (moving them to the database would fix that).

Known warnings: "THREE.Clock deprecated" comes from inside R3F; safe to ignore.

## Working conventions

- Zunair is backend-strong (Python, LangGraph, Groq) and learning frontend/JS. Explain complex logic
  in simple everyday English first, then the mechanics. Casual, direct, no filler.
- Clean, well-commented code. Keep the "world only reacts to the store" rule.
- Original art direction: don't recreate Bruno Simon's site (no car, no copied scenes or look).
- The demo/mock run was removed on purpose: every run is a real task typed by the user.
- Git commits: author is Muhammad Zunair. Do NOT add "Co-Authored-By: Claude", "Claude-Session"
  or any other AI attribution lines to commit messages or PR descriptions.

## UI rules (keep these when adding or changing screens)

These came from a "does not look vibe-coded" polish pass. Break one only on purpose.

- **Five font sizes**, as tokens: `--fs-xs` 12, `--fs-s` 14, `--fs-m` 16, `--fs-l` 24, `--fs-xl` 40. No raw `px` font sizes.
  Nothing under 12px, and no weight under 500 on small text (the lightest weight we load is 600).
- **One reading edge** inside every window: `--pad` (16px). Don't invent a new side padding for a new modal.
- **Greys are one temperature** (the violet of the ink): `--muted`, `--tint`, `--gray-2`, `--line`. No stock slate or neutral grey.
- **Status colours** come from the island, not a template: `--ok` grass, `--bad` coral, `--warn` sticker yellow, each with `-soft`
  (backgrounds) and `-ink` (text) versions. Text on a soft background uses the `-ink` colour. The 3D side reads `data/palette.js`.
  Trouble is always said in words as well as colour (status text, the "Failed" tag on the marker, a "!" on the minimap).
- **Gradients are eased** (slow at both ends, no hard line where a fade stops): `--sky` in styles.css, the scrim on `.start`,
  the 3D sky in `world/daynight.js` via `easeGradient.js`. The loading bar stripes are a pattern on purpose.
- **Buttons never wrap** (`white-space: nowrap`; long labels get an ellipsis). Windows never scroll sideways: long words wrap
  (`overflow-wrap: anywhere`) and scroll boxes are `overflow-x: hidden`.
- **Heights use `svh`** (with a `vh` line before it for old browsers), so full-screen parts don't jump when the address bar hides.
- **Focus ring:** one global `:focus-visible` outline. Never write `outline: none` without a replacement.
- **Codes and file names:** `font-variant-numeric: slashed-zero` on `code`, `kbd`, ids. The webfont build of JetBrains Mono has no `zero`
  feature (checked with fontTools), but its default zero is already dotted, so 0 and O are never confused; fonts that have the
  feature use it. File names go through `<FileName>` so they are cut in the middle.
- **Error messages are ours, never Groq's wording:** `backend/app/llm.py` `_our_message()` maps each kind of failure (bad key, model gone,
  too big, search unsupported, 5xx, timeout...) to our own sentence with what the player can do. Groq's exact reason only goes to the server log.
- **Quotes** that open with a quotation mark get `hang` (mark outside the text block).
- **Frame rate floor of 24 fps:** `App.jsx` lowers the resolution first; if the average stays under 24 fps it sets `autoLow`
  (same as Low quality, this visit only). Avoid `backdrop-filter` and animated `filter` over the canvas: they cost frames.
