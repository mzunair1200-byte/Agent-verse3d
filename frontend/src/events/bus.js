// Tiny event bus. The store emits an event here after it updates its state,
// and the 3D world listens for one-off effects (paper planes, puffs, confetti)
// that are not "state" but moments.
const listeners = new Map();

export const bus = {
  on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type).delete(fn); // call to unsubscribe
  },
  emit(type, payload) {
    listeners.get(type)?.forEach((fn) => fn(payload));
  },
};
