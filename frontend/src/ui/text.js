// Small text helpers for the UI.

// A line that opens with a quotation mark "hangs" it: the mark sits outside the text
// block, so the letters of every line start on the same edge (styles.css `.hang`).
const OPENING_QUOTE = /^\s*["“„‘'«]/;
export const hang = (text) => (typeof text === 'string' && OPENING_QUOTE.test(text) ? 'hang' : '');
