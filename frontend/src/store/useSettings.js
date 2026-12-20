// Player options (sound, quality, day/night, folded panels) plus whether the Options panel is open.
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

// Small screens (phone portrait or landscape) start with the big panels closed,
// so the island stays visible. A player's own choice always wins (saved).
const SMALL_SCREEN = window.matchMedia('(max-width: 700px), (max-height: 500px)').matches;

export const useSettings = create((set, get) => ({
  // Sound effects and music on/off (read by audio/sound.js).
  sound: saved.sound ?? true,
  // 'high' or 'low'. Low turns off sun shadows, falling leaves and some confetti,
  // and keeps the render resolution lower. Phones start on low.
  quality: saved.quality ?? (IS_TOUCH ? 'low' : 'high'),
  // Night mode: moonlight, stars, glowing lamps and fireflies (world/daynight.js).
  night: saved.night ?? false,
  // Which HUD panels are folded away: top bar, mission card, agents, timeline.
  collapsed: { top: false, mission: false, agents: SMALL_SCREEN, timeline: false, ...saved.collapsed },
  // Set by App.jsx when the frame rate stays under 24 fps: the same as Low quality, for this visit only.
  autoLow: false,
  setAutoLow: (autoLow) => set({ autoLow }),
  optionsOpen: false,
  // Presentation mode (key P). Not saved: a reload always starts in the normal view.
  presentation: false,
  togglePresentation: () => set((s) => ({ presentation: !s.presentation, optionsOpen: false })),

  setSound: (sound) => {
    set({ sound });
    persist(get());
  },
  setQuality: (quality) => {
    set({ quality });
    persist(get());
  },
  setNight: (night) => {
    set({ night });
    persist(get());
  },
  toggleNight: () => get().setNight(!get().night),
  togglePanel: (name) => {
    set((s) => ({ collapsed: { ...s.collapsed, [name]: !s.collapsed[name] } }));
    persist(get());
  },
  openOptions: () => set({ optionsOpen: true }),
  closeOptions: () => set({ optionsOpen: false }),
  toggleOptions: () => set((s) => ({ optionsOpen: !s.optionsOpen })),
}));

function persist({ sound, quality, night, collapsed }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ sound, quality, night, collapsed }));
  } catch {
    /* private mode or storage full: the setting just isn't remembered */
  }
}
