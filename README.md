# AgentVerse 3D

Watch AI agents work together on a tiny cartoon island. Walk around, visit each agent's
building, talk to it, and see handoffs, tool calls and errors happen live in 3D.

- `frontend/`: React + React Three Fiber playground (works on desktop and phones)
- `docs/EVENTS.md`: the JSON event format the backend streams
- `CLAUDE.md`: project notes, architecture and file map

## Quick start

```bash
cd frontend
npm install
npm run dev
```

The app opens in demo mode, which plays a recorded run with mock events. Walk onto the fountain to start the run.
Add `?ws=ws://localhost:8000/ws/run` to the URL to connect to the live backend.

**Controls:** WASD to walk, Shift to run, Space to jump, E to talk, 1–4 to fast travel, click the ground to walk.
On phones, use the joystick, tap the ground, and tap the bottom bar to fast travel.
