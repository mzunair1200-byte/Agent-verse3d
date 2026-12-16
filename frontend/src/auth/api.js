// Talking to the FastAPI backend (backend/): sign up, log in, "who am I?".
//
// Where is the backend? By default the same computer as the page, port 8000
// (so it also works when you open the game on your phone over Wi-Fi).
// Override with ?api=http://host:8000 or VITE_API_URL at build time.
// VITE_API_URL=/ means "same address as the page" (used on Vercel, see vercel.json).
const TOKEN_KEY = 'av_token';

export function apiBase() {
  const q = new URLSearchParams(location.search).get('api');
  const url = q || import.meta.env.VITE_API_URL || `${location.protocol}//${location.hostname}:8000`;
  return new URL(url, location.origin).href.replace(/\/$/, '');
}

/** The live-mode WebSocket address on the same backend. */
export const defaultLiveUrl = () => apiBase().replace(/^http/, 'ws') + '/ws/run';

// The login token is kept in localStorage so you stay logged in after a refresh.
export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// FastAPI errors come as { detail: "text" } or, for bad input, { detail: [{ loc, msg }, ...] }.
function readableError(body, status) {
  const d = body?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d.length) {
    const field = d[0].loc?.[d[0].loc.length - 1];
    const msg = String(d[0].msg || 'is not valid').replace(/^Value error, /, '');
    return field ? `${field[0].toUpperCase()}${field.slice(1)}: ${msg}` : msg;
  }
  return `Request failed (${status})`;
}

async function request(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(apiBase() + path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(`Can't reach the backend at ${apiBase()}. Is it running?`, 0);
  }
  if (res.status === 204) return null; // e.g. DELETE: nothing to read
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(readableError(data, res.status), res.status);
  return data;
}

export const authApi = {
  signup: (username, email, password) => request('/auth/signup', { method: 'POST', body: { username, email, password } }),
  login: (login, password) => request('/auth/login', { method: 'POST', body: { login, password } }),
  me: (token) => request('/auth/me', { token }),
};

// Run history (backend/app/routers/runs.py). Every call needs the login token.
export const runsApi = {
  list: (token) => request('/runs', { token }),
  get: (token, id) => request(`/runs/${id}`, { token }),
  remove: (token, id) => request(`/runs/${id}`, { method: 'DELETE', token }),
};
