# AgentVerse 3D

Watch AI agents work together on a tiny cartoon island. Walk around, visit each agent's
building, talk to it, and see handoffs, tool calls and errors happen live in 3D.

- `frontend/`: React + React Three Fiber playground (works on desktop and phones)
- `docs/EVENTS.md`: the JSON event format the backend streams
- `CLAUDE.md`: project notes, architecture and file map

## Quick start

You need Python 3.13+, Node 20+ and a [Groq API key](https://console.groq.com/keys).

```bash
# backend
cd backend
py -3.13 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
copy .env.example .env        # then put your GROQ_API_KEY in it
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000

# frontend (second terminal)
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

Sign up, walk onto the fountain and give the agents a task.

**Controls:** WASD to walk, Shift to run, Space to jump, E to talk, 1–4 to fast travel, click the ground to walk.
On phones, use the joystick, tap the ground, and tap the bottom bar to fast travel.

## Hosting

**Backend:** any host that runs a Docker image with WebSockets (`backend/Dockerfile`). Set these environment variables:

| Variable | Value |
|---|---|
| `GROQ_API_KEY` | your key |
| `AV_SECRET_KEY` | a long random text. Without it, every redeploy logs everyone out |
| `AV_DATABASE_URL` | a PostgreSQL address, or `sqlite:////data/agentverse.db` on a persistent disk mounted at `/data`. The default file is wiped on redeploy |
| `AV_CORS_ORIGIN_REGEX` | your frontend's address, e.g. `^https://your-app\.vercel\.app$`. Without it browsers are refused |
| `AV_RUNS_PER_USER`, `AV_RUNS_TOTAL`, `AV_CHATS_PER_USER`, `AV_CHATS_TOTAL` | daily limits (see `backend/.env.example`) |

Run exactly **one** instance with one worker: limits and running tasks live in its memory.

**Frontend:** a static site. Build it with the backend's address, then upload `frontend/dist`:

```bash
VITE_API_URL=https://your-backend.example.com npm run build
```

On Vercel or Netlify, set the folder to `frontend`, the build command to `npm run build`, the output to `dist`, and add
`VITE_API_URL` as a build variable. Make sure gzip or brotli is on (the first download is about 2 MB compressed).
