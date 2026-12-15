// Run history: the list of your past runs, and the one you are reading.
//
// Simple version: opening the panel asks the backend for your runs. Clicking one
// downloads its report and shows it in the report window. Nothing is cached for
// long: the list is fetched again each time the panel opens, so new runs appear.
import { create } from 'zustand';
import { runsApi } from '../auth/api.js';
import { useAuth } from '../auth/useAuth.js';

// Run an API call with the current token. A 401 means the login expired:
// log out and show the login window instead of a confusing error.
async function withToken(call) {
  const { token, logout, openAuth } = useAuth.getState();
  try {
    return await call(token);
  } catch (e) {
    if (e.status === 401) {
      logout();
      useHistory.getState().reset();
      openAuth('login', { reason: 'Your login expired. Log in again to see your runs.' });
    }
    throw e;
  }
}

const fresh = () => ({ open: false, runs: [], loading: false, error: null, viewing: null, busyId: null });

export const useHistory = create((set, get) => ({
  ...fresh(),

  // Open the panel (needs an account) and load the list.
  openHistory: async () => {
    if (!useAuth.getState().user) {
      useAuth.getState().openAuth('login', { reason: 'Log in to see your past runs.' });
      return;
    }
    set({ open: true, loading: true, error: null });
    try {
      set({ runs: await withToken(runsApi.list), loading: false });
    } catch (e) {
      set({ loading: false, error: e.status === 401 ? null : e.message });
    }
  },
  closeHistory: () => set({ open: false }),

  // Download one run's report and show it.
  view: async (id) => {
    set({ busyId: id, error: null });
    try {
      const run = await withToken((t) => runsApi.get(t, id));
      set({ viewing: run, busyId: null });
    } catch (e) {
      set({ busyId: null, error: e.status === 401 ? null : e.message });
    }
  },
  closeView: () => set({ viewing: null }),

  remove: async (id) => {
    set({ busyId: id, error: null });
    try {
      await withToken((t) => runsApi.remove(t, id));
      set({ runs: get().runs.filter((r) => r.id !== id), busyId: null });
    } catch (e) {
      set({ busyId: null, error: e.status === 401 ? null : e.message });
    }
  },

  // Logged out: forget everything.
  reset: () => set(fresh()),
}));
