// Tiny event bus. The store emits an event here after it updates its state,
// and the 3D world listens for one-off effects (paper planes, puffs, confetti)
// that are not "state" but moments. The 3D world also emits its own moments here
// (step, jump, land, travel, handoff_landed) for the sound (audio/sound.js).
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
