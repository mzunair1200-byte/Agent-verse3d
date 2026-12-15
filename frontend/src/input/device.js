// Is this a phone or tablet? Kept in its own file (no imports) so any module,
// including the stores, can read it without creating an import cycle.
export const IS_TOUCH =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || ('ontouchstart' in window && window.innerWidth < 1024));
