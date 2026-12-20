// Status colours shared by the 3D world and the timeline dots.
//
// Simple version: "good", "trouble" and "careful" each have ONE colour, taken from
// the island itself (grass green, a warm coral, the sticker yellow), instead of the
// stock green and red every template uses. The same three hexes live in styles.css
// (:root --ok / --bad / --warn); change them in both places together.
export const STATUS = { ok: '#74e070', bad: '#f2545b', warn: '#ffcf3f' };
