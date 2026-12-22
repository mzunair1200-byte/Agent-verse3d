import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { loadingHtml } from './src/loading/markup.js';

// Writes the loading screen into index.html, so the browser can show it straight away,
// while the big 3D and physics files are still downloading.
const loadingScreen = {
  name: 'loading-screen',
  transformIndexHtml(html) {
    const css = readFileSync(new URL('./src/loading/loading.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const put = (page, marker, content) => {
      if (!marker.test(page)) throw new Error(`index.html has no ${marker} comment for the loading screen`);
      return page.replace(marker, () => content);
    };
    return put(put(html, /<!-- loading-style -->/, `<style>${css}</style>`), /<!-- loading-screen[^>]*-->/, loadingHtml);
  },
};

// base './' makes the build work from any folder (GitHub Pages, a phone preview, etc.)
export default defineConfig({
  base: './',
  plugins: [react(), loadingScreen],
  build: { chunkSizeWarningLimit: 2000 },
});
