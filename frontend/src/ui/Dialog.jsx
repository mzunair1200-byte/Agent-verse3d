// RPG-style dialog: opens when you ask to talk (E / tap the prompt) in an agent's yard.
// The agent "speaks" its latest reasoning line with a typewriter effect,
// shows the tool in its hand and its recent work log.
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/useAuth.js';
import { useChat } from '../chat/useChat.js';
import { AGENTS, STATUS_LABEL } from '../data/agents.js';
import { useRun } from '../store/useRun.js';
import { IS_TOUCH } from '../input/input.js';

// Reveal `text` a few characters at a time; restarts when the text changes.
function useTypewriter(text, speed = 28) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (!text) return undefined;
    const id = setInterval(() => setN((v) => (v >= text.length ? v : v + 1)), 1000 / speed);
    return () => clearInterval(id);
  }, [text, speed]);
  return text.slice(0, n);
}

const IDLE_LINES = {
  idle: 'Beep boop. Nothing to do yet. Start a run at the fountain!',
  waiting: 'Waiting for my turn. I will start when work is handed to me.',
};

// Chat with this agent. Needs a login (the backend talks to the language model for you).
function ChatBox({ id, name, context }) {
  const user = useAuth((s) => s.user);
  const openAuth = useAuth((s) => s.openAuth);
  const messages = useChat((s) => s.chats[id]);
  const busy = useChat((s) => s.busy);
  const send = useChat((s) => s.send);
  const [text, setText] = useState('');
  const listRef = useRef(null);

  // Keep the newest message in view while the answer types in.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  if (!user) {
    return (
      <div className="chat chat-locked">
        <span>💬 Log in to chat with {name}.</span>
        <button className="btn small" onClick={() => openAuth('login', { reason: `Chatting with ${name} needs an account.` })}>
          Log in
        </button>
      </div>
    );
  }

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    send(id, text, context);
    setText('');
  };

  return (
    <div className="chat">
      {messages.length > 0 && (
        <div className="chat-list" ref={listRef}>
          {messages.map((m, i) => (
            <p key={i} className={`bubble ${m.role}`}>
              {m.text || <span className="typing">…</span>}
            </p>
          ))}
        </div>
      )}
      <form className="chat-form" onSubmit={submit}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Ask ${name} something…`}
          maxLength={600}
          enterKeyHint="send"
          aria-label={`Message ${name}`}
        />
        <button className="btn primary small" disabled={!text.trim() || !!busy}>
          Send
        </button>
      </form>
    </div>
  );
}

export default function Dialog() {
  const id = useRun((s) => s.dialog);
  const agent = useRun((s) => (s.dialog ? s.agents[s.dialog] : null));
  const closeDialog = useRun((s) => s.closeDialog);
  const line = agent ? agent.line || IDLE_LINES[agent.status] || '…' : '';
  const shown = useTypewriter(line);
  if (!id || !agent) return null;
  const a = AGENTS[id];
  const log = agent.log.slice(-4).reverse();

  return (
    <div className="dialog card" style={{ '--c': a.color }} role="dialog" aria-label={`${a.name} dialog`}>
      <div className="dlg-head">
        <div className="avatar">
          <i />
          <i />
        </div>
        <div className="dlg-name">
          <b>{a.name}</b>
          <small>{a.role}</small>
        </div>
        <span className={`pill ${agent.status}`}>{STATUS_LABEL[agent.status]}</span>
        <button className="btn icon close" onClick={closeDialog} aria-label="Close">
          ✕
        </button>
      </div>

      <p className="speech">
        {shown}
        <span className="caret" />
      </p>

      {agent.tool && (
        <div className="tool-row">
          <span className="tool-tag">⚙ Tool in hand</span>
          <code>
            {agent.tool.name}({agent.tool.args ?? ''})
          </code>
        </div>
      )}

      {log.length > 0 && (
        <div className="log">
          {log.map((l, i) => (
            <div key={i} className={l.text.startsWith('Error') ? 'err' : ''}>
              <span>{l.t.toFixed(1)}s</span> {l.text}
            </div>
          ))}
        </div>
      )}

      <ChatBox id={id} name={a.name} context={agent.line} />

      <div className="dlg-foot">
        <small>{IS_TOUCH ? 'Walk away to leave' : 'Walk away or press Esc to leave'}</small>
        <button className="btn small" onClick={closeDialog}>
          Leave
        </button>
      </div>
    </div>
  );
}
