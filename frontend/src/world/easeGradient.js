// Eased gradient stops for canvas gradients.
//
// Simple version: a normal gradient changes colour at a steady rate and then stops dead.
// The eye sees that as a faint hard line where the fade ends. An eased gradient changes
// slowly at both ends and fastest in the middle, so the fade melts into the next colour.
// Mechanics: per colour channel, a monotone cubic curve (PCHIP) through the key colours
// with the slope forced to 0 at both ends. The CSS version of the same maths produced
// the `--sky` stops in styles.css.
function curve(xs, ys) {
  const n = xs.length;
  const d = ys.slice(1).map((y, i) => (y - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array(n).fill(0); // ends stay 0: that is the ease
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const w1 = 2 * (xs[i + 1] - xs[i]) + (xs[i] - xs[i - 1]);
    const w2 = xs[i + 1] - xs[i] + 2 * (xs[i] - xs[i - 1]);
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    return (2 * t ** 3 - 3 * t ** 2 + 1) * ys[i] + (t ** 3 - 2 * t ** 2 + t) * h * m[i]
      + (-2 * t ** 3 + 3 * t ** 2) * ys[i + 1] + (t ** 3 - t ** 2) * h * m[i + 1];
  };
}

/** Add eased colour stops to a canvas gradient. keys: [[position 0..1, THREE.Color], ...] (sRGB 0..255 output). */
export function addEasedStops(gradient, keys, steps = 14) {
  const xs = keys.map((k) => k[0]);
  const chans = ['r', 'g', 'b'].map((ch) => curve(xs, keys.map((k) => k[1][ch])));
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const [r, g, b] = chans.map((f) => Math.max(0, Math.min(255, Math.round(f(x) * 255))));
    gradient.addColorStop(x, `rgb(${r}, ${g}, ${b})`);
  }
}
