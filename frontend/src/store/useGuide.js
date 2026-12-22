// The guide for new players: which of the three first steps they are on.
//
// Simple version: the guide watches what you really do and moves on by itself.
//   walk   reach the fountain
//   task   start a run (your own task, or the recorded sample)
//   visit  open a robot's dialog
//   ready  "that's it", then the guide is gone
// It shows once per browser (remembered in localStorage). Options > "Show guide" brings it back.
// The card is ui/Guide.jsx and the arrow on the ground is world/guideArrow.js; both only read this store.
import { create } from 'zustand';
import { AGENT_IDS } from '../data/agents.js';
import { bus } from '../events/bus.js';
import { useRun } from './useRun.js';

const KEY = 'av_guide_done';

function wasSeen() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false; // private mode: the guide simply shows again next time
  }
}
function remember() {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* not remembered, no harm done */
  }
}

export const useGuide = create((set, get) => ({
  step: wasSeen() ? null : 'walk', // walk | task | visit | ready | null (no guide)
  go: (step) => {
    if (step === get().step) return;
    if (step === 'ready') remember();
    set({ step });
    bus.emit('guide_step', step); // a small chime
  },
  close: () => {
    remember();
    set({ step: null });
  },
  restart: () => set({ step: useRun.getState().phase === 'running' ? 'visit' : 'walk' }),
}));

useRun.subscribe((s, before) => {
  const { step, go } = useGuide.getState();
  if (step === 'walk' && s.taskOpen) go('task');
  else if ((step === 'walk' || step === 'task') && s.phase === 'running') go('visit');
  else if (step === 'visit' && s.dialog && !before.dialog) go('ready');
});

/** The robot worth visiting: the one that is working, or else the next in line. */
export function robotToVisit(agents) {
  const first = (...statuses) => AGENT_IDS.find((id) => statuses.includes(agents[id].status));
  return first('thinking', 'tool') ?? first('waiting') ?? 'writer';
}
