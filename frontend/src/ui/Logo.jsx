// The logos as React components (the drawings live in logoSvg.js).
//   <BrandMark/>   the main island mark; add `alive` to make it bob and the agents pulse
//   <Wordmark/>    "AgentVerse 3D" written out, in the sticker style
//   <AgentLogo/>   one agent's badge (planner, researcher, analyst, writer)
// The markup is fixed text we wrote ourselves (no user input), so setting it as HTML is safe.
import { agentLogo, brandMark } from './logoSvg.js';

const MARK = brandMark();
const BADGES = {};

export function BrandMark({ size = 40, alive = false, className = '' }) {
  return (
    <span
      className={`logo-mark ${alive ? 'alive' : ''} ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: MARK }}
    />
  );
}

export function AgentLogo({ id, size = 28, className = '' }) {
  BADGES[id] ??= agentLogo(id);
  return (
    <span
      className={`agent-logo ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: BADGES[id] }}
    />
  );
}

export function Wordmark({ className = '' }) {
  return (
    <span className={`logo ${className}`}>
      Agent<span>Verse</span> <em>3D</em>
    </span>
  );
}
