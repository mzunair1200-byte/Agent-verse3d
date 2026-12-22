// The HTML of the loading screen. vite.config.js writes it (and loading.css) straight into
// index.html, so it is on screen before any of our JavaScript has arrived.
import { AGENT_IDS } from '../data/agents.js';
import { agentLogo, brandMark } from '../ui/logoSvg.js';

export const TIPS = [
  'Step on the fountain to give the four agents a task.',
  'Drag to turn the camera. Press C to put it back.',
  'Press E next to a robot to talk to it.',
  'Press N for night: stars, moon and fireflies.',
  'Keys 1-4 fly you straight to an agent.',
  'The paper planes are real handoffs between agents.',
  'Wade into the pond. It splashes!',
];

const badges = AGENT_IDS.map(
  (id, i) => `<span class="ld-orbit o${i}" data-agent="${id}"><span class="ld-badge">${agentLogo(id)}</span></span>`,
).join('');

export const loadingHtml = `
<div class="loading" id="loading">
  <div class="ld-clouds" aria-hidden="true"><i></i><i></i><i></i></div>
  <svg class="ld-plane" viewBox="0 0 64 40" aria-hidden="true"><path d="M2 18 L62 2 L40 38 L30 24 Z" fill="#fff" stroke="#2b2440" stroke-width="3" stroke-linejoin="round"/><path d="M30 24 L62 2" fill="none" stroke="#2b2440" stroke-width="3" stroke-linecap="round"/></svg>
  <div class="ld-stage">
    <div class="ld-ring" aria-hidden="true">${badges}</div>
    <div class="ld-mark logo-mark alive">${brandMark()}</div>
  </div>
  <div class="ld-title">Agent<span>Verse</span> <em>3D</em></div>
  <div class="ld-bar" role="progressbar" aria-label="Loading the island"><i></i></div>
  <p class="ld-status" role="status">Loading the island…</p>
  <p class="ld-tip"><b>Tip</b> <span>${TIPS[0]}</span></p>
</div>`;
