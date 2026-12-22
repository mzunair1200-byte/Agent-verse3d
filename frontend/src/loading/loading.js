// Runs the loading screen (its HTML is already in the page, see markup.js).
//
// Simple version: there is ONE loading screen and it is never redrawn, only updated.
//   1. While our code downloads, the bar creeps forward by itself (loading.css). We can't measure
//      that part, because the code that would measure it is what is being downloaded.
//   2. Once the code is here, islandIsLoading() takes the bar over from exactly where it is and
//      moves it the rest of the way with the real downloads (store/useLoad.js). It never goes back.
//      Each agent's badge lights up when that agent's robot has really arrived.
//   3. When everything is in, it fades out and is removed. On a very slow connection it stops
//      waiting after MAX_MS: the models then swap in by themselves.
import { useLoad } from '../store/useLoad.js';
import { TIPS } from './markup.js';

const MIN_MS = 1800; // since the page opened, so it never just flashes by
const MAX_MS = 12000; // since the models started downloading
const FADE_MS = 700; // a bit more than the CSS transition

const screen = document.getElementById('loading');
const find = (sel) => screen.querySelector(sel);
const bar = find('.ld-bar');
const fill = find('.ld-bar i');
const status = find('.ld-status');
const say = (text) => { if (status.textContent !== text) status.textContent = text; };

let tip = 0;
const tips = setInterval(() => {
  tip = (tip + 1) % TIPS.length;
  const next = find('.ld-tip').cloneNode(true); // a new element, so its little fade-in plays again
  next.querySelector('span').textContent = TIPS[tip];
  find('.ld-tip').replaceWith(next);
}, 2800);

/** Call right before the app starts: from here on the bar shows the real downloads. */
export function islandIsLoading() {
  // Where did the creeping bar get to? Freeze it there and go on from that point.
  const at = new DOMMatrix(getComputedStyle(fill).transform).m41 / fill.offsetWidth;
  const start = Math.round((1 + at) * 100);
  let percent = start;
  const move = (to) => {
    percent = Math.max(percent, to);
    fill.style.transform = `translateX(${percent - 100}%)`;
    bar.setAttribute('aria-valuenow', percent);
  };
  fill.style.animation = 'none';
  move(start);
  fill.getBoundingClientRect(); // apply it now, so the next move slides from here
  say('Raising the island…');

  let leaving = false;
  const leave = () => {
    if (leaving) return;
    leaving = true;
    clearTimeout(tooSlow);
    stop();
    move(100);
    say('All set!');
    // Two frames: let the island draw itself with the last model behind the screen first.
    const fade = () => requestAnimationFrame(() => requestAnimationFrame(() => {
      screen.classList.add('leaving');
      setTimeout(() => { clearInterval(tips); screen.remove(); }, FADE_MS);
    }));
    setTimeout(fade, Math.max(450, MIN_MS - performance.now())); // 450: time to see the bar fill up
  };

  const update = ({ parts, total, done, last, robots }) => {
    if (!total) return;
    const here = Object.values(parts).reduce((sum, part) => sum + part, 0) / total;
    for (const id of Object.keys(robots)) find(`[data-agent="${id}"]`).classList.add('lit');
    move(Math.round(start + (100 - start) * here));
    if (last) say(`Loaded the ${last}`);
    if (done >= total) leave();
  };
  const tooSlow = setTimeout(leave, MAX_MS);
  const stop = useLoad.subscribe(update);
}

/** The app could not start: say so and stop pretending to load. */
export function loadingFailed(text) {
  clearInterval(tips);
  screen.classList.add('failed');
  say(text);
}
