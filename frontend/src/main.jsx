import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { useRun } from './store/useRun.js';
import { input } from './input/input.js';

// Debug handle for automated tests and the browser console: open with ?debug
if (new URLSearchParams(location.search).has('debug')) window.__av = { useRun, input };

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
