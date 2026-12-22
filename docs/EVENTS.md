# Event contract: backend → frontend

The FastAPI backend sends one JSON object per WebSocket message. The frontend
(`frontend/src/store/useRun.js`) applies each event to its state and plays the matching effect.
The frontend connects to `/ws/run` when you give the agents a task.

## Client → server

`{ "type": "start", "task": "..." }` (task max 500 chars). One run at a time per user; the socket stays open for the next task.

On both sockets the first message must be `{ "type": "auth", "token": "<JWT>" }` (within 10 seconds).
If a run may not start (daily limit, or one is already going), the answer is `{ "type": "rejected", "text": "why" }`.

There is also `/ws/chat` for chatting with one agent (see `backend/app/routers/chat.py`).

## Common fields

| Field | Type | Notes |
|---|---|---|
| `t` | number | Seconds since the run started |
| `type` | string | One of the types below |
| `agent` | string | Agent id: `planner`, `researcher`, `analyst`, `writer` |
| `text` | string | Optional. One human-readable line (shown in the agent's dialog) |
| `tokens` | number | Optional. Tokens used by this step (added to the run total) |

## Types

| type | Extra fields | What the world does |
|---|---|---|
| `run_start` | optional `run_id` (its id in the user's run history, `GET /runs/{run_id}`) | All agents go to "waiting"; a new run begins |
| `agent_start` | `agent`, `text` | Robot wakes up, starts "thinking" |
| `thinking` | `agent`, `text` | Thinking pose, speech line updates |
| `tool_call` | `agent`, `tool: {name, args}`, `text` | Station tool animation (books orbit, steam, pencil scribbles) |
| `tool_result` | `agent`, `text` | Back to thinking; result added to the agent's log |
| `error` | `agent`, `text`, optional `tool: {name}` | Red eyes, error toast; the lab catches fire |
| `agent_done` | `agent`, `text` | Celebrate pose, green check marker |
| `handoff` | `from`, `to`, `payload: {file}` | Paper plane carrying `file` flies between buildings; fountain version +1 |
| `review` | `agent` (always `planner`), `verdict` (`approve` or `revise`), `round` (1, 2...), `text` (first fix, or the approval) | Green sparkle + chime when approved; orange puff when the draft is sent back (a `handoff` planner → writer with `feedback.md` follows) |
| `run_done` | optional `text`, optional `report` (Markdown) | With a `report`: confetti, "Run complete!" banner, report button. Without one the run counts as failed: "Run stopped", no confetti |

## Example

```json
{ "t": 0.0,  "type": "run_start" }
{ "t": 0.6,  "type": "agent_start", "agent": "planner", "text": "New task! Let me break it into steps.", "tokens": 180 }
{ "t": 6.3,  "type": "handoff", "from": "planner", "to": "researcher", "payload": { "file": "plan.json" } }
{ "t": 11.0, "type": "tool_call", "agent": "researcher", "tool": { "name": "web_search", "args": "engine=groq" }, "text": "Searching the web…" }
{ "t": 28.0, "type": "tool_call", "agent": "analyst", "tool": { "name": "calculator", "args": "pct_change(1.2, 1.8)" }, "text": "Calculating pct_change(1.2, 1.8)" }
{ "t": 28.1, "type": "tool_result", "agent": "analyst", "text": "pct_change(1.2, 1.8) = 50" }
{ "t": 44.0, "type": "handoff", "from": "writer", "to": "planner", "payload": { "file": "draft.md" } }
{ "t": 49.5, "type": "review", "agent": "planner", "verdict": "revise", "round": 1, "text": "1. Add a conclusion." }
{ "t": 49.5, "type": "handoff", "from": "planner", "to": "writer", "payload": { "file": "feedback.md" } }
{ "t": 71.0, "type": "review", "agent": "planner", "verdict": "approve", "round": 2, "text": "Looks good. Approved!" }
{ "t": 71.0, "type": "run_done", "report": "# ..." }
```

The backend runner is `backend/app/runner.py` (LangGraph): planner → researcher → analyst (with a calculator
tool) → writer → review by the planner. If the planner asks for changes the draft goes back to the writer, at
most twice (`MAX_REVISIONS`); no new review round starts after 150 s (`REVIEW_DEADLINE`).
A run may take 240 s in total (`AV_RUN_SECONDS`). When time is up and a draft exists, the busy agent sends `agent_done` and
`run_done` carries that draft; without a draft it sends `error`, and `run_done` has no report. Tools in `tool_call`:
`web_search` (researcher), `calculator` (analyst, see `backend/app/tools.py`), `groq.chat` (a plain model call).

## Saved events

Every run's events are stored (`run_events` table, at most 400 per run, `text` cut to 300 characters) and returned as
`events` by `GET /runs/{id}`. A saved `run_done` has no `report` (it is on the run itself); it has `ok: true/false` instead.
