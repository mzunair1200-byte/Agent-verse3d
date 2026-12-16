// Chat with an agent: one WebSocket to the backend (/ws/chat), one conversation per agent.
//
// In plain words: you type a message, we send it with the agent's id. The backend asks the
// language model (as that agent) and sends the answer back in small pieces, which we glue
// onto the last chat bubble so it looks like the robot is typing.
// Needs a login, like live mode. The socket opens when you first send a message.
import { create } from 'zustand';
import { AGENT_IDS } from '../data/agents.js';
import { useAuth } from '../auth/useAuth.js';
import { apiBase } from '../auth/api.js';

const UNAUTHORIZED = 4401;
const MAX_CHARS = 600; // same limit as the backend

const emptyChats = () => Object.fromEntries(AGENT_IDS.map((id) => [id, []]));

let socket = null;
let queue = []; // messages typed while the socket is still connecting

export const useChat = create((set, get) => ({
  chats: emptyChats(), // { agentId: [{ role: 'user' | 'agent' | 'error', text }] }
  busy: null, // agent id currently answering (one reply at a time)

  /** Send `text` to `agent`. `context` is what the agent is doing right now (optional). */
  send: (agent, text, context = '') => {
    text = text.trim().slice(0, MAX_CHARS);
    if (!text || get().busy) return;
    const { token } = useAuth.getState();
    if (!token) return;
    set((s) => ({
      busy: agent,
      chats: { ...s.chats, [agent]: [...s.chats[agent], { role: 'user', text }, { role: 'agent', text: '' }] },
    }));
    const payload = JSON.stringify({ agent, text, context });
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(payload);
    else {
      queue.push(payload);
      if (!socket || socket.readyState > WebSocket.OPEN) connect(token);
    }
  },

  /** Forget everything (on log out). */
  reset: () => {
    disconnect();
    set({ chats: emptyChats(), busy: null });
  },
}));

// Change the last bubble of one agent's chat.
function patchLast(agent, fn) {
  useChat.setState((s) => {
    const list = [...s.chats[agent]];
    list[list.length - 1] = fn(list[list.length - 1]);
    return { chats: { ...s.chats, [agent]: list } };
  });
}

// The "agent" bubble that was waiting for text becomes an error bubble.
function fail(agent, text) {
  patchLast(agent, () => ({ role: 'error', text }));
  useChat.setState({ busy: null });
}

function connect(token) {
  const ws = new WebSocket(`${apiBase().replace(/^http/, 'ws')}/ws/chat`);
  socket = ws;
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'auth', token })); // always first
    queue.forEach((m) => ws.send(m));
    queue = [];
  };
  ws.onmessage = (msg) => {
    let ev;
    try {
      ev = JSON.parse(msg.data);
    } catch {
      return;
    }
    if (ev.type === 'chunk') patchLast(ev.agent, (m) => ({ ...m, text: m.text + ev.text }));
    else if (ev.type === 'end') useChat.setState({ busy: null });
    else if (ev.type === 'error') fail(ev.agent, ev.text);
  };
  ws.onclose = (e) => {
    if (socket !== ws) return; // an old socket closing after a newer one opened
    socket = null;
    const agent = useChat.getState().busy;
    queue = [];
    if (e.code === UNAUTHORIZED) {
      useAuth.getState().logout();
      useAuth.getState().openAuth('login', { reason: 'Your login expired. Please log in again.' });
    }
    if (agent) fail(agent, e.code === UNAUTHORIZED ? 'Please log in again to chat.' : "Couldn't reach the backend. Is it running?");
  };
}

function disconnect() {
  const ws = socket;
  socket = null;
  queue = [];
  if (ws) ws.close();
}
