// Live mode: connect to the FastAPI backend instead of playing the mock run.
//
// Open the app with  ?ws=ws://localhost:8000/ws/run  and every message the
// backend sends (one JSON event, see docs/EVENTS.md) goes straight into the
// store, exactly like the mock events do.
import { useRun } from '../store/useRun.js';

export function liveUrlFromQuery() {
  try {
    return new URLSearchParams(location.search).get('ws');
  } catch {
    return null;
  }
}

export function connectLive(url) {
  const store = useRun.getState();
  store.setMode('live');
  const ws = new WebSocket(url);
  ws.onopen = () => useRun.getState().setLinkStatus('connected');
  ws.onclose = () => useRun.getState().setLinkStatus('disconnected');
  ws.onerror = () => useRun.getState().setLinkStatus('error');
  ws.onmessage = (msg) => {
    try {
      useRun.getState().ingest(JSON.parse(msg.data));
    } catch (err) {
      console.warn('Bad event from backend', err);
    }
  };
  return () => ws.close();
}
