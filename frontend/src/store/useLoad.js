// How far the island's downloads are (the Blender models), for the loading screen (src/loading).
//
// Simple version: every model download in world/models.js calls trackAsset("planner robot") when it
// starts. It gets back two functions: `progress` says how much of the file is here, `finish` says it is
// done (success or failure: a failed one just keeps the code-made version). So the bar shows real progress.
import { create } from 'zustand';

export const useLoad = create(() => ({
  parts: {}, // how much of each file is here, 0 to 1: { "planner robot": 0.4, ... }
  total: 0, // downloads started
  done: 0, // downloads finished
  last: '', // the one that finished most recently, e.g. "planner robot"
  robots: {}, // { planner: true, ... } once that agent's robot has arrived
}));

const TYPICAL_BYTES = 350_000; // about one model

export function trackAsset(label) {
  const put = (part) => useLoad.setState((s) => ({ parts: { ...s.parts, [label]: part } }));
  useLoad.setState((s) => ({ total: s.total + 1 }));
  put(0);
  return {
    // The server does not always say how big a file is (compressed files); then we guess from a typical
    // size. The last 10% is kept for `finish`: the model still has to be unpacked.
    progress: ({ loaded, total }) => put(0.9 * (total ? Math.min(1, loaded / total) : 1 - Math.exp(-loaded / TYPICAL_BYTES))),
    finish: () => {
      put(1);
      useLoad.setState((s) => {
        const id = label.endsWith(' robot') ? label.slice(0, -6) : null;
        return { done: s.done + 1, last: label, robots: id ? { ...s.robots, [id]: true } : s.robots };
      });
    },
  };
}
