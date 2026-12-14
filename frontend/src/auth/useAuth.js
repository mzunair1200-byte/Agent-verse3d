// Login state (a small zustand store, separate from the run store).
//
// Simple version: `user` is who is logged in (or null). Live mode asks for a
// login; when you log in from that prompt, the live connection it was waiting
// for starts automatically (`pendingLive`).
import { create } from 'zustand';
import { authApi, tokenStore } from './api.js';

export const useAuth = create((set, get) => ({
  user: null,
  token: tokenStore.get(),
  checked: false, // finished checking a saved token on page load
  modal: null, // null | 'login' | 'signup'
  reason: null, // why the modal opened, shown at the top of it
  pendingLive: null, // live URL to connect to right after logging in
  busy: false,
  error: null,

  // On page load: is the saved token still valid?
  restore: async () => {
    const { token } = get();
    if (!token) return set({ checked: true });
    try {
      const user = await authApi.me(token);
      set({ user, checked: true });
    } catch (e) {
      if (e.status === 401) tokenStore.clear(); // expired or fake: forget it
      set({ token: e.status === 401 ? null : token, user: null, checked: true });
    }
  },

  openAuth: (modal = 'login', { reason = null, pendingLive = null } = {}) => set({ modal, reason, pendingLive, error: null }),
  closeAuth: () => set({ modal: null, reason: null, pendingLive: null, error: null }),
  switchMode: (modal) => set({ modal, error: null }),

  // Shared by login and signup: store the token, close the modal, report the pending live URL.
  _done: ({ access_token, user }) => {
    tokenStore.set(access_token);
    const pending = get().pendingLive;
    set({ token: access_token, user, modal: null, reason: null, pendingLive: null, busy: false, error: null });
    return pending;
  },
  login: async (login, password) => {
    set({ busy: true, error: null });
    try {
      return get()._done(await authApi.login(login, password));
    } catch (e) {
      set({ busy: false, error: e.message });
      return null;
    }
  },
  signup: async (username, email, password) => {
    set({ busy: true, error: null });
    try {
      return get()._done(await authApi.signup(username, email, password));
    } catch (e) {
      set({ busy: false, error: e.message });
      return null;
    }
  },
  logout: () => {
    tokenStore.clear();
    set({ user: null, token: null });
  },
}));
