import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { useRun } from './store/useRun.js';
import { input } from './input/input.js';
import { initPhysics } from './world/physics.js';
import { initSound } from './audio/sound.js';
import { islandIsLoading, loadingFailed } from './loading/loading.js';

// Debug handle for automated tests and the browser console: open with ?debug
if (new URLSearchParams(location.search).has('debug')) window.__av = { useRun, input };

initSound(); // stays silent until the player's first click or key press

// The physics engine is WebAssembly: load it once, then start the app.
// The loading screen is already in the page (src/loading) and stays on top until the island is ready.
initPhysics().then(() => {
  islandIsLoading();
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}).catch((err) => {
  console.error(err);
  loadingFailed("The island couldn't load. Check your connection and reload the page.");
});
