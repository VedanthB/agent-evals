import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import vueDevTools from 'vite-plugin-vue-devtools';

// https://vite.dev/config/
export default defineConfig({
  // Vue DevTools overlays the page, so it is opt-in: VUE_DEVTOOLS=1 pnpm dev.
  plugins: [vue(), tailwindcss(), ...(process.env.VUE_DEVTOOLS === '1' ? [vueDevTools()] : [])],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // In development the API runs on its own port; the built app is served by the API.
    proxy: { '/api': 'http://127.0.0.1:8080' },
  },
});
