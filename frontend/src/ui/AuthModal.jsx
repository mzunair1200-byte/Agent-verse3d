// Log in / Sign up window. Opens when you try to use live mode (or press
// "Log in" on the start screen / HUD). The recorded run never needs it, so it is offered here too.
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/useAuth.js';
import { playDemo } from '../events/demo.js';
import { useRun } from '../store/useRun.js';

export default function AuthModal() {
  const modal = useAuth((s) => s.modal);
  const reason = useAuth((s) => s.reason);
  const wantsTask = useAuth((s) => !!s.pendingLive); // opened because they wanted to give a task
  const busy = useAuth((s) => s.busy);
  const error = useAuth((s) => s.error);
  const { closeAuth, switchMode, login, signup } = useAuth.getState();
  const [form, setForm] = useState({ login: '', username: '', email: '', password: '' });
  const first = useRef(null);

  useEffect(() => {
    if (modal) first.current?.focus();
  }, [modal]);
  useEffect(() => {
    if (!modal) return undefined;
    const onKey = (e) => e.key === 'Escape' && closeAuth();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, closeAuth]);

  if (!modal) return null;
  const isSignup = modal === 'signup';
  const field = (name) => ({
    value: form[name],
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  const submit = async (e) => {
    e.preventDefault();
    const pending = isSignup ? await signup(form.username.trim(), form.email.trim(), form.password) : await login(form.login.trim(), form.password);
    setForm((f) => ({ ...f, password: '' }));
    if (pending) useRun.getState().openTask(); // we were on our way to give a task: carry on
  };

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && closeAuth()}>
      <form className="card auth" onSubmit={submit} aria-label={isSignup ? 'Sign up' : 'Log in'}>
        <button type="button" className="btn icon close" onClick={closeAuth} aria-label="Close">
          X
        </button>
        <div className="auth-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!isSignup} className={!isSignup ? 'on' : ''} onClick={() => switchMode('login')}>
            Log in
          </button>
          <button type="button" role="tab" aria-selected={isSignup} className={isSignup ? 'on' : ''} onClick={() => switchMode('signup')}>
            Sign up
          </button>
        </div>
        {reason && <p className="auth-reason">{reason}</p>}

        {isSignup ? (
          <>
            <label>
              Username
              <input ref={first} {...field('username')} autoComplete="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" title="3–24 letters, numbers or _" />
            </label>
            <label>
              Email
              <input {...field('email')} type="email" autoComplete="email" required />
            </label>
          </>
        ) : (
          <label>
            Username or email
            <input ref={first} {...field('login')} autoComplete="username" required />
          </label>
        )}
        <label>
          Password
          <input {...field('password')} type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} required minLength={isSignup ? 8 : 1} maxLength={72} />
          {isSignup && <small>At least 8 characters.</small>}
        </label>

        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="btn primary auth-go" disabled={busy}>
          {busy ? 'One moment…' : isSignup ? 'Create account' : 'Log in'}
        </button>
        <p className="auth-switch">
          {isSignup ? 'Already have an account? ' : 'New here? '}
          <button type="button" onClick={() => switchMode(isSignup ? 'login' : 'signup')}>
            {isSignup ? 'Log in' : 'Create an account'}
          </button>
        </p>
        {wantsTask && (
          <p className="auth-switch">
            Just looking?{' '}
            <button type="button" onClick={() => { closeAuth(); playDemo(); }}>
              Watch a sample run
            </button>
          </p>
        )}
      </form>
    </div>
  );
}
