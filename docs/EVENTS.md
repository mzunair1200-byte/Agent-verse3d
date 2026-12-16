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
| `run_done` | optional `text`, optional `report` (Markdown) | With a `report`: confetti, "Run complete!" banner, report button. Without one the run counts as failed: "Run stopped", no confetti |

## Example

```json
{ "t": 0.0,  "type": "run_start" }
{ "t": 0.6,  "type": "agent_start", "agent": "planner", "text": "New task! Let me break it into steps.", "tokens": 180 }
{ "t": 6.3,  "type": "handoff", "from": "planner", "to": "researcher", "payload": { "file": "plan.json" } }
{ "t": 11.0, "type": "tool_call", "agent": "researcher", "tool": { "name": "web_search", "args": "engine=groq" }, "text": "Searching the web…" }
{ "t": 28.0, "type": "error", "agent": "analyst", "tool": { "name": "run_python" }, "text": "KeyError: 'units_sold'" }
{ "t": 52.3, "type": "run_done" }
```

The backend runner is `backend/app/runner.py` (LangGraph: planner → researcher → analyst → writer, each calling Groq).
