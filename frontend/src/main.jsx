import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { useRun } from './store/useRun.js';
import { input } from './input/input.js';
import { initPhysics } from './world/physics.js';

// Debug handle for automated tests and the browser console: open with ?debug
if (new URLSearchParams(location.search).has('debug')) window.__av = { useRun, input };

// The physics engine is WebAssembly: load it once, then start the app.
initPhysics().then(() => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
