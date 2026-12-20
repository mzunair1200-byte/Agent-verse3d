# Enhancement plan (UI/UX + presentation features)

Source: "AgentVerse 3D Comprehensive Enhancement Report" (20 Dec 2026), checked against the code as of
commit `ee7f2b5`. Read `CLAUDE.md` first (file map, rules). This file is the work order: do the phases
**in order**, one commit per phase, and stop after each phase so the user can test it locally.

## Ground rules (read before touching anything)

1. **No big backend restructuring.** Presentation is the goal. The only backend change allowed is Phase 4
   (saving events). Do not rename event types, do not add new agents.
2. **Keep the visual style.** The report suggests a flat SaaS look (`#F7F8FC`, Inter, Plus Jakarta Sans). Do
   **not** do that: the world is a soft toy / cartoon island and the UI is "sticker" style (Fredoka + Nunito,
   `--ink` borders, `--pop` shadow, `--paper` cards, see top of `frontend/src/styles.css`). A flat dashboard
   would clash with it. Take the report's *ideas* (command centre, timeline, inspector), use our *style*.
   The agent colours in the report already match `frontend/src/data/agents.js`
   (planner `#8b5cf6`, researcher `#06b6d4`, analyst `#f59e0b`, writer `#3b82f6`): keep using that file as
   the only source of agent colours.
3. **Events drive everything.** UI state comes from `store/useRun.js` (`applyEvent`) and the event bus. Never
   set an agent's status by hand. Keep the event names in `docs/EVENTS.md`; the report's `mission_started`,
   `agent_handoff`, ... are *suggested* names. Map them to ours, do not rename ours:

   | Report name | Our event |
   |---|---|
   | mission_started / mission_completed / mission_failed | `run_start` / `run_done` (with or without `report`) |
   | agent_started / agent_completed | `agent_start` / `agent_done` |
   | tool_started / tool_completed | `tool_call` / `tool_result` |
   | agent_handoff | `handoff` |
   | review_started | `review` (verdict approve / revise) |

4. **Do not hide the 3D scene.** New panels are collapsible, small on phones, and never cover the centre of
   the screen. Check 1366x768 desktop and a phone in landscape (390x844 portrait and 844x390).
5. **Reuse, don't rebuild.** Already in the repo: task window (`ui/TaskModal.jsx`, has example chips),
   agent dialog with log + chat (`ui/Dialog.jsx`), run history (`ui/HistoryPanel.jsx`, `store/useHistory.js`,
   `/api/runs`), report viewer with Markdown renderer (`ui/ReportModal.jsx`), stats (`useRun.stats`), glowing
   buildings and status markers, minimap, options panel, day/night. Extend these.
6. **Code style:** comments in plain English, simple version first (see existing files). Frontend is plain
   JavaScript (no TypeScript). Add tests for any backend change; run `npm run build` for the frontend.
7. **Git:** commit as Muhammad Zunair `<232339233+mzunair1200-byte@users.noreply.github.com>`, **no
   "Co-Authored-By: Claude" or other AI attribution**, push to `main`. No PRs unless asked. Never commit
   `.env`, `.secret_key`, keys.
8. After each phase: update `CLAUDE.md` (file map + Status) and, if events changed, `docs/EVENTS.md`.

## What is already done (do not redo)

| Report item | State |
|---|---|
| Agent states idle/working/done/failed/waiting on buildings | Done (glow, status markers, red lab fire on error) |
| Agent inspection panel | Mostly done: `Dialog.jsx` shows reasoning, tool in hand, work log, chat. Phase 3 adds the missing facts |
| Review round + review count | Done (`review` event, Planner reviews, max 2 revisions) |
| Run history, reopen old reports | Done (`HistoryPanel`) |
| Task examples | Partly (4 chips in `TaskModal`); Phase 2 turns them into templates |
| Responsive / touch controls / sound options | Done |

## Phase 1: Command-centre polish (report 3.1, 3.3)

Goal: first impression. The HUD should look like one designed system.

- Top bar (small, collapsible) with: logo "AgentVerse 3D", a live status pill (idle / running / done /
  failed, reuse the existing `pill` classes), current mission title (truncate), and the existing Menu /
  night buttons. Account row (`AccountRow` in `Hud.jsx`) moves into it or stays in the left column; pick
  whichever leaves more room for the world.
- Left column becomes an **Agents panel**: four compact cards (name, colour dot, status word, one-line
  activity, tool chip when using a tool) read from `useRun.agents`. Clicking a card does what hotbar keys
  1-4 do today (fast travel) and, on a second click, opens the inspector (Phase 3).
- Mission summary strip: agents (4), handoffs, tool calls, tokens, time (from `useRun.stats` and `t`).
- Every panel has a collapse button; remember the choice in `useSettings` (persist like `night`).
- Spacing, radius, font sizes: only through CSS variables at the top of `styles.css`. Add variables
  instead of repeating numbers. No new fonts.
- Do not change 3D code in this phase.

Done when: desktop and phone-landscape screenshots show the panels, all collapsible, the island visible.

## Phase 2: Mission templates (report 4.1)

- New `frontend/src/data/missions.js`: list of `{ id, title, icon, blurb, prompt }`. Start with the report's
  four: Research a Topic, Business Analysis, Generate a Report, Startup Strategy. Prompts contain a clear
  placeholder like `[topic]`.
- `TaskModal.jsx`: show the templates as cards above the textarea (replace the 4 chips, keep one or two
  quick examples if there is room). Choosing one fills the textarea, selects the placeholder so typing
  replaces it, and focuses it. The user can still edit freely. Max 500 characters still applies.
- "Save as my template" (report 5.4) is optional: keep a small list in `localStorage` (`av_templates`),
  no backend.

Done when: pick a template, edit, run, and the run works exactly as before.

## Phase 3: Agent inspector + yard labels (report 3.4, 3.5)

- Add to `data/agents.js` per agent: `role` (one sentence), `tools` (names shown as chips: Planner none/review,
  Researcher `web_search`, Analyst `calculator`, Writer none), and `outputs` (file names it hands over).
- Extend `Dialog.jsx` (it is the inspector; do not build a second one): header with role, current status,
  tool chips (highlight the one in use now), current task (`useRun.task`), last activity time, and the
  latest output line. Keep chat and the work log.
- The same inspector opens from an Agents-panel card (Phase 1) without walking there, but only while no
  other modal is open.
- 3D: floating name label and status icon already exist (`world/` labels, `reveal.js` gates them). Only
  check they stay readable at night and on phones; no new 3D work unless something is broken.

Done when: clicking an agent card shows role, tools, status, last output, in all four statuses.

## Phase 4: Save events, then the Workflow timeline (report 4.2, 6.5)

Why the backend is touched: the `runs` table stores only task/report/tokens/seconds. Timeline for *old*
runs, analytics, and replay all need the events.

Backend (small, with tests):
- `models.py`: add `events: Mapped[str] = mapped_column(Text, default="[]")` to `Run` (JSON array).
  There are no migrations: `create_all` only adds tables, not columns. **Choose one and say which:**
  (a) new table `run_events(id, run_id FK ondelete CASCADE, seq, data TEXT)` (no migration needed, preferred), or
  (b) the column plus a small startup `ALTER TABLE` guard. Go with (a).
- `history.py` `Recorder.see()`: append each event (cap at 400 events per run, drop the long `report` text
  and cut `text` to 300 chars) and write them in `finish()`.
- `routers/runs.py`: `GET /api/runs/{id}` also returns `events` (list). Keep `RunSummary` small.
- Tests in `backend/tests/test_runs.py`: events saved, capped, deleted with the run, hidden from other users.

Frontend:
- New `ui/Timeline.jsx`: a collapsible bottom-left (desktop) or sheet (phone) list built from `useRun.feed`
  / a new `useRun.timeline` (full ordered list for the current run, not trimmed like `feed`). One row per
  event: coloured agent dot, event type icon, short description (`describe(ev)` in `events/schema.js`),
  time `t`, and status (running / ok / error). Group handoffs as "Planner -> Researcher (plan.json)".
  Auto-scroll while running. Review events show the verdict colour.
- Replace or merge with the current event feed (`Feed` in `Hud.jsx`); do not keep two lists of the same
  thing. The feed is hidden on small screens today, so the timeline must have a phone layout.
- Old runs: opening a run from History loads its `events` and shows the same timeline.

Done when: live run fills the timeline; reopening a saved run shows the same timeline; tests pass.

## Phase 5: Report screen + mission analytics (report 4.3, 4.4)

- `ReportModal.jsx`: add a header (mission title, status pill, date), a **Copy** button (clipboard),
  **Download .md** (Blob), **Print / Save as PDF** (`window.print()` with a `@media print` stylesheet that
  hides everything except the report). Optional table of contents from `##` headings. Keep the existing
  Markdown renderer (do not add a library).
- Analytics card (shown in the done banner and at the top of the report): total time, handoffs, tool calls,
  review rounds, errors, tokens, **and per-agent share of activity** (count events per agent). All of it
  computed from the saved/live events, never hard-coded. A tiny bar per agent (CSS only, no chart library)
  is enough.
- Put the calculation in one pure function `summarize(events)` in `events/schema.js` (or a new
  `events/summary.js`) with a few unit-style checks if a test runner is added; the same function serves
  live and saved runs.

Done when: a finished run shows correct numbers that match the event list; Copy / Download / Print work.

## Phase 6: Presentation mode + recorded demo (report 4.5)

- `useSettings`: `presentation` flag, key **P** and a button in Options.
- When on: hide account row, hotbar hints, minimap, controls help; keep agent status chips, current mission,
  and the timeline (larger text); camera follows the active agent automatically (reuse the fast-travel
  camera move that the hotbar uses, trigger it on `agent_start`); the report opens by itself on `run_done`.
  Escape leaves the mode.
- **Recorded demo** ("Play recorded run" button, shown in the task window and Options): replays a saved
  list of events from `frontend/src/data/demoRun.json` through the normal `ingest()` with the original
  timing (`t`). A visible label **"Recorded demo, not live AI"** stays on screen the whole time (required by
  the report). Generate the JSON once from a real run via the Phase 4 events endpoint; do not invent events.
  It needs no login and no backend, so it works if Groq or Vercel misbehave.
- Reconnect behaviour: if the socket drops mid-run, the quest card already says so; add a clear
  "Connection lost. Retry / Play recorded demo" choice.

Done when: P toggles the mode, the recorded demo plays end to end offline (turn the backend off to prove it).

## Phase 7 (optional, only if time): Mission replay and agent comparison (report 5.1, 5.2)

- Replay: History row gets "Replay"; feeds saved events into the 3D world at original speed with a scrubber
  and 1x / 2x. Reuse the Phase 6 demo player; it is the same code with a different source.
- Comparison: table in the analytics card (events, tool calls, time active per agent) across all of the
  user's runs. Needs one small read-only endpoint at most.
- Extra agents (report 5.3): **do not start**. Out of scope for now.

## Final checks (report section 9)

- `cd backend && python -m pytest -q` (all pass), `cd frontend && npm run build` (no errors).
- Playwright-style walkthrough: sign up, template -> run -> watch timeline -> report -> copy -> history ->
  reopen old run -> presentation mode -> recorded demo with the backend off.
- Resolutions: 1366x768, 1920x1080, phone portrait and landscape. Panels must not cover the player.
- Deployed on Vercel: run once on the live URL before presenting. Groq free limits are ~100 requests/day and
  a run now makes up to ~9 calls; avoid burning the quota while testing (use the recorded demo).

## Presentation script (report 10)

Intro -> problem (chat hides collaboration) -> solution (observable 3D) -> architecture (React/R3F,
FastAPI, LangGraph graph with review loop, WebSocket events, Groq) -> the four agents -> **live run** (point at
a real handoff plane and the calculator / search tool call) -> review loop (Planner sends the draft back) ->
report + analytics -> future scope (replay, more agents, performance comparison). Say clearly that the plane is
a real `handoff` event, not decoration. Keep the recorded demo ready as the fallback.
