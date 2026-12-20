import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';

// Forward browser API requests to the backend running locally; override with API_URL when needed.
const target = process.env.API_URL ?? 'http://127.0.0.1:8010';
const api: ProxyOptions = {
  target,
  changeOrigin: true,
  secure: false,
  // Origin is passed through unchanged: the API accepts writes only from ESC_ALLOWED_ORIGINS
  // (the browser's own origin, e.g. http://localhost:5173).
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': '/src' } },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: { '/api': api, '/health': api, '/media': api },
    // File events do not cross from Windows or macOS into containers.
    watch: { usePolling: true, interval: 500 },
  },
  test: {
    environment: 'jsdom',
    setupFiles: 'src/test/setup.ts',
    restoreMocks: true,
  },
});
