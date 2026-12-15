// Player options (sound, quality) plus whether the Options panel is open.
//
// Simple version: a tiny zustand store, separate from the run store because
// these choices belong to the player, not to a run. Sound and quality are
// saved in localStorage so they survive a page reload.
import { create } from 'zustand';
import { IS_TOUCH } from '../input/device.js';

const KEY = 'av_settings';

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

const saved = load();

export const useSettings = create((set, get) => ({
  // Sound on/off. Nothing plays sounds yet (next idea #4); the sound code will read this flag.
  sound: saved.sound ?? true,
  // 'high' or 'low'. Low turns off sun shadows, falling leaves and some confetti,
  // and keeps the render resolution lower. Phones start on low.
  quality: saved.quality ?? (IS_TOUCH ? 'low' : 'high'),
  optionsOpen: false,

  setSound: (sound) => {
    set({ sound });
    persist(get());
  },
  setQuality: (quality) => {
    set({ quality });
    persist(get());
  },
  openOptions: () => set({ optionsOpen: true }),
  closeOptions: () => set({ optionsOpen: false }),
  toggleOptions: () => set((s) => ({ optionsOpen: !s.optionsOpen })),
}));

function persist({ sound, quality }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ sound, quality }));
  } catch {
    /* private mode or storage full: the setting just isn't remembered */
  }
}
