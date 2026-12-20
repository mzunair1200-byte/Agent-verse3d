import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { useRun } from './store/useRun.js';
import { input } from './input/input.js';
import { initPhysics } from './world/physics.js';
import { initSound } from './audio/sound.js';

// Debug handle for automated tests and the browser console: open with ?debug
if (new URLSearchParams(location.search).has('debug')) window.__av = { useRun, input };

initSound(); // stays silent until the player's first click or key press

// The physics engine is WebAssembly: load it once, then start the app.
// Until then the page shows the splash inside #root (index.html); React replaces it.
initPhysics().then(() => {
  const text = document.getElementById('splash-text');
  if (text) text.textContent = 'Waking up the robots…';
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}).catch((err) => {
  console.error(err);
  const text = document.getElementById('splash-text');
  if (text) text.textContent = "The island couldn't load. Check your connection and reload the page.";
});
