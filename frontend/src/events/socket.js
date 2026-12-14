// Live mode: connect to the FastAPI backend instead of playing the mock run.
//
// Live mode needs a login. goLive(url) either connects right away (logged in)
// or opens the login window and connects as soon as you've logged in.
// Every message the backend sends (one JSON event, see docs/EVENTS.md) goes
// straight into the store, exactly like the mock events do.
import { useRun } from '../store/useRun.js';
import { useAuth } from '../auth/useAuth.js';
import { defaultLiveUrl } from '../auth/api.js';

const UNAUTHORIZED = 4401; // the backend closes with this when the token is missing/expired

let socket = null;

export function liveUrlFromQuery() {
  try {
    return new URLSearchParams(location.search).get('ws');
  } catch {
    return null;
  }
}

/** Switch to live mode (asks for a login first if needed). */
export function goLive(url = defaultLiveUrl()) {
  const { user, token, openAuth } = useAuth.getState();
  if (!user || !token) {
    openAuth('login', { reason: 'Live mode shows your real agent runs, so it needs an account.', pendingLive: url });
    return;
  }
  connect(url, token);
}

/** Leave live mode and go back to the demo run. */
export function leaveLive() {
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  useRun.getState().leaveLive();
}

function connect(url, token) {
  leaveLive();
  const store = useRun.getState();
  store.setMode('live');
  store.setLinkStatus('connecting…');
  const full = `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
  const ws = new WebSocket(full);
  socket = ws;
  ws.onopen = () => useRun.getState().setLinkStatus('connected');
  ws.onerror = () => useRun.getState().setLinkStatus('error');
  ws.onclose = (e) => {
    socket = null;
    if (e.code === UNAUTHORIZED) {
      // The token was rejected: log out and ask again, then reconnect.
      useAuth.getState().logout();
      useRun.getState().leaveLive();
      useAuth.getState().openAuth('login', { reason: 'Your login expired. Please log in again.', pendingLive: url });
      return;
    }
    useRun.getState().setLinkStatus('disconnected');
  };
  ws.onmessage = (msg) => {
    try {
      useRun.getState().ingest(JSON.parse(msg.data));
    } catch (err) {
      console.warn('Bad event from backend', err);
    }
  };
}
