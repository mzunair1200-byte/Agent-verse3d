// The bar across the top: logo, run status, current mission, account, day/night, menu.
// It can be folded down to just the logo and the status.
import { useAuth } from '../auth/useAuth.js';
import { useChat } from '../chat/useChat.js';
import { disconnectRun } from '../events/socket.js';
import { useHistory } from '../store/useHistory.js';
import { useRun } from '../store/useRun.js';
import { useSettings } from '../store/useSettings.js';
import { BrandMark } from './Logo.jsx';

export default function TopBar() {
  const task = useRun((s) => s.task);
  const phase = useRun((s) => s.phase);
  const failed = useRun((s) => s.failed);
  const folded = useSettings((s) => s.collapsed.top);
  const night = useSettings((s) => s.night);
  return (
    <header className={`card topbar ${folded ? 'folded' : ''}`}>
      <div className="brand">
        <BrandMark size={34} />
        <span className="brand-long">AgentVerse </span>
        <span>3D</span>
      </div>
      <span className={`pill ${failed ? 'error' : phase}`}>{failed ? 'failed' : phase}</span>
      {!folded && (
        <>
          <h1 className="top-title" title={task}>
            {task || 'No mission yet'}
          </h1>
          <div className="top-actions">
            <Account />
            <button
              className="btn small menu-btn sky-btn"
              onClick={useSettings.getState().toggleNight}
              aria-label={night ? 'Switch to day' : 'Switch to night'}
              title={night ? 'Day (N)' : 'Night (N)'}
            >
              {night ? '☀' : '☾'}
            </button>
            <button className="btn small menu-btn" onClick={useSettings.getState().openOptions}>
              Menu
            </button>
          </div>
        </>
      )}
      <button
        className="link"
        onClick={() => useSettings.getState().togglePanel('top')}
        aria-expanded={!folded}
        aria-label={folded ? 'Expand top bar' : 'Collapse top bar'}
      >
        {folded ? '▸' : '◂'}
      </button>
    </header>
  );
}

// Who is logged in. Running agents and chatting need an account.
function Account() {
  const user = useAuth((s) => s.user);
  const { openAuth, logout } = useAuth.getState();
  const signOut = () => {
    disconnectRun();
    useChat.getState().reset();
    useHistory.getState().reset();
    logout();
  };
  if (!user) {
    return (
      <button className="link" onClick={() => openAuth('login')}>
        Log in
      </button>
    );
  }
  return (
    <span className="who">
      <b>{user.username}</b>
      <button className="link" onClick={useHistory.getState().openHistory}>
        My runs
      </button>
      <button className="link" onClick={signOut}>
        Log out
      </button>
    </span>
  );
}
