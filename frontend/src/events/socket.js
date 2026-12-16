// The live connection to the FastAPI backend (/ws/run).
//
// Simple version: you give the agents a task, and we open a WebSocket (if there isn't one yet),
// send {"type":"start","task":...}, and every message that comes back (one JSON event, see
// docs/EVENTS.md) goes straight into the store. The socket stays open for the next task.
// A run needs a login: the token is the first message (not in the URL, because URLs end up in server logs).
import { useRun } from '../store/useRun.js';
import { useAuth } from '../auth/useAuth.js';
import { defaultLiveUrl } from '../auth/api.js';

const UNAUTHORIZED = 4401; // the backend closes with this when the token is missing/expired

let socket = null;

/** Send `task` to the agents. Returns false if there is no login or the task is empty. */
export function submitTask(task) {
  task = task.trim();
  const { token } = useAuth.getState();
  if (!task || !token || useRun.getState().phase === 'running') return false;
  useRun.getState().beginTask(task);
  const start = JSON.stringify({ type: 'start', task });
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(start);
  else connect(token, start);
  return true;
}

/** Close the connection (on log out). */
export function disconnectRun() {
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  useRun.getState().clearRun();
}

function connect(token, firstMessage) {
  if (socket) socket.close();
  const store = useRun.getState();
  store.setLinkStatus('connecting');
  const ws = new WebSocket(defaultLiveUrl());
  socket = ws;
  ws.onopen = () => {
    useRun.getState().setLinkStatus('connected');
    ws.send(JSON.stringify({ type: 'auth', token }));
    ws.send(firstMessage);
  };
  ws.onerror = () => useRun.getState().setLinkStatus('error');
  ws.onclose = (e) => {
    if (socket !== ws) return;
    socket = null;
    const s = useRun.getState();
    if (e.code === UNAUTHORIZED) {
      // The token was rejected: log out and ask again.
      useAuth.getState().logout();
      s.clearRun();
      useAuth.getState().openAuth('login', { reason: 'Your login expired. Please log in again.', pendingLive: true });
      return;
    }
    // Closed mid-run or before it started: stop waiting and say why on the quest card.
    if (s.phase === 'running') s.abortRun(s.link === 'error' ? 'error' : 'disconnected');
    else s.setLinkStatus('disconnected'); // a finished run stays on screen
  };
  ws.onmessage = (msg) => {
    try {
      const ev = JSON.parse(msg.data);
      // Not allowed to start (daily limit, or already running in another tab).
      if (ev.type === 'rejected') useRun.getState().abortRun('connected', ev.text);
      else useRun.getState().ingest(ev);
    } catch (err) {
      console.warn('Bad event from backend', err);
    }
  };
}
