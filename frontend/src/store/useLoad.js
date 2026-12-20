// How far the island's downloads are (the Blender models), for the loading screen.
//
// Simple version: every model download in world/models.js calls trackAsset("planner robot") when it
// starts and runs the function it gets back when it ends (success or failure, a failed one
// just keeps the code-made version). The loading screen reads the counts: real progress, not a fake bar.
import { create } from 'zustand';

export const useLoad = create(() => ({
  total: 0, // downloads started
  done: 0, // downloads finished
  last: '', // the one that finished most recently, e.g. "planner robot"
  robots: {}, // { planner: true, ... } once that agent's robot has arrived
}));

export function trackAsset(label) {
  useLoad.setState((s) => ({ total: s.total + 1 }));
  return () =>
    useLoad.setState((s) => {
      const id = label.endsWith(' robot') ? label.slice(0, -6) : null;
      return { done: s.done + 1, last: label, robots: id ? { ...s.robots, [id]: true } : s.robots };
    });
}
