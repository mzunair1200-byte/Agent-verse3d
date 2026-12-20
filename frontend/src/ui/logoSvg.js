// The AgentVerse logos, as plain SVG text.
//
// Simple version: one main mark (a floating island with the four agents joined by their
// handoff path, and the shared-state crystal in the middle) plus one badge per agent.
// Each agent has its own silhouette and symbol, so you can tell them apart even without colour:
//   Planner    hexagon  + a task that splits into two steps
//   Researcher circle   + a magnifying glass
//   Analyst    squircle + bars with a rising arrow
//   Writer     page     + a pencil
//
// They are text (not React) so the same drawing can be used by the React UI, the static
// splash in index.html and public/favicon.svg. Flat colours only (no ids or gradients), which
// means any number of copies can sit on one page without clashing.
// Class names starting with "bm-" are animated in styles.css (and in the index.html splash).
import { AGENTS } from '../data/agents.js';

export const INK = '#2b2440';

const AGENT_COLORS = Object.fromEntries(Object.entries(AGENTS).map(([id, a]) => [id, a.color]));

/** The main logo mark: a floating island with the four agents on it. */
export function brandMark() {
  const node = (cx, cy, c, cls) =>
    `<g class="${cls}"><circle cx="${cx}" cy="${cy}" r="8" fill="${c}" stroke="${INK}" stroke-width="3.5"/>` +
    `<circle cx="${cx - 2.6}" cy="${cy - 2.8}" r="2" fill="#fff" opacity=".85"/></g>`;
  return (
    `<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="AgentVerse 3D logo">` +
    `<ellipse class="bm-shadow" cx="64" cy="118" rx="38" ry="6.5" fill="${INK}" opacity=".18"/>` +
    `<g class="bm-island">` +
    // the earth sides, then the grassy top
    `<path d="M12 52 L64 80 L64 106 L12 78 Z" fill="#a8744b"/>` +
    `<path d="M116 52 L64 80 L64 106 L116 78 Z" fill="#865a38"/>` +
    `<path d="M64 24 L116 52 L64 80 L12 52 Z" fill="#74e070"/>` +
    `<path d="M64 31 L103 52 L64 73 L25 52 Z" fill="#92ec8a"/>` +
    // the outline and the edges between the faces
    `<g fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">` +
    `<path d="M64 24 L116 52 L116 78 L64 106 L12 78 L12 52 Z"/>` +
    `<path d="M12 52 L64 80 L116 52 M64 80 L64 106" stroke-width="4"/></g>` +
    // the handoff path: planner -> researcher -> analyst -> writer
    `<path d="M64 35 L32 52 L96 52 L64 70" fill="none" stroke="${INK}" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round"/>` +
    // the shared-state crystal in the middle
    `<g class="bm-crystal"><path d="M64 41 L71 52 L64 63 L57 52 Z" fill="#7ee7ff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
    `<path d="M62 46 L60.5 52" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>` +
    node(64, 33, AGENT_COLORS.planner, 'bm-n1') +
    node(31, 52, AGENT_COLORS.researcher, 'bm-n2') +
    node(97, 52, AGENT_COLORS.analyst, 'bm-n3') +
    node(64, 71, AGENT_COLORS.writer, 'bm-n4') +
    `</g></svg>`
  );
}

// ---- the four agent badges ---------------------------------------------------------------

// The badge shape, drawn twice: first dark and 3 px lower (the sticker's "pop" shadow), then in colour.
function badge(shape, color) {
  return (
    `<g transform="translate(0 3)" fill="${INK}" stroke="${INK}" stroke-width="4" stroke-linejoin="round">${shape}</g>` +
    `<g fill="${color}" stroke="${INK}" stroke-width="4" stroke-linejoin="round">${shape}</g>`
  );
}
const line = `stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"`;

const AGENT_BADGES = {
  // A task splits into steps.
  planner: () =>
    badge('<path d="M32 4 L55 17 V43 L32 56 L9 43 V17 Z"/>', AGENT_COLORS.planner) +
    `<path d="M32 24 V29 M22 29 H42 M22 29 V33 M42 29 V33" fill="none" ${line}/>` +
    `<circle cx="32" cy="19" r="5.5" fill="#fff" ${line}/>` +
    `<rect x="16.5" y="33" width="11" height="9" rx="2.5" fill="#fff" ${line}/>` +
    `<rect x="36.5" y="33" width="11" height="9" rx="2.5" fill="#fff" ${line}/>`,
  // A magnifying glass.
  researcher: () =>
    badge('<circle cx="32" cy="30" r="26"/>', AGENT_COLORS.researcher) +
    `<path d="M38 36 L49 47" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>` +
    `<path d="M38 36 L49 47" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".6"/>` +
    `<circle cx="28" cy="26" r="12" fill="#fff" ${line}/>` +
    `<path d="M21 24 A8 8 0 0 1 27 18" fill="none" stroke="${AGENT_COLORS.researcher}" stroke-width="2.4" stroke-linecap="round"/>`,
  // Bars going up.
  analyst: () =>
    badge('<rect x="5" y="4" width="54" height="52" rx="16"/>', AGENT_COLORS.analyst) +
    `<rect x="13" y="37" width="10" height="11" rx="2.5" fill="#fff" ${line}/>` +
    `<rect x="27" y="29" width="10" height="19" rx="2.5" fill="#fff" ${line}/>` +
    `<rect x="41" y="20" width="10" height="28" rx="2.5" fill="#fff" ${line}/>` +
    `<path d="M14 27 L27 19 L35 23 L47 12 M41 11.5 L47 12 L46.5 18" fill="none" ${line}/>`,
  // A page with a folded corner and a pencil.
  writer: () =>
    badge('<path d="M14 4 H38 L53 19 V47 Q53 56 44 56 H14 Q9 56 9 51 V9 Q9 4 14 4 Z"/>', AGENT_COLORS.writer) +
    `<path d="M38 4 V15 Q38 19 42 19 H53" fill="#fff" opacity=".85" ${line}/>` +
    `<g transform="rotate(40 31 31)"><rect x="27" y="13" width="8" height="22" rx="2" fill="#fff" ${line}/>` +
    `<path d="M27 35 H35 L31 43 Z" fill="${INK}" ${line}/><path d="M27 19 H35" fill="none" ${line}/></g>` +
    `<path d="M14 49 q4 -4 8 0 t8 0 t8 0" fill="none" ${line}/>`,
};

/** A version for tiny sizes (tab icon): no floor shadow and a tight crop, so the island fills the square. */
export function faviconMark() {
  return brandMark()
    .replace('viewBox="0 0 128 128"', 'viewBox="6 16 116 98"')
    .replace(/<ellipse class="bm-shadow"[^>]*\/>/, '');
}

/** One agent's badge. `id` is planner, researcher, analyst or writer. */
export function agentLogo(id) {
  const draw = AGENT_BADGES[id];
  if (!draw) return '';
  return (
    `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${id} logo">` +
    draw() +
    `</svg>`
  );
}
