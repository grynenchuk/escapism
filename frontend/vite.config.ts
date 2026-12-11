import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const api = process.env.API_URL ?? 'http://127.0.0.1:8010';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': '/src' } },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: { '/api': api, '/health': api },
    // File events do not cross from Windows or macOS into containers.
    watch: { usePolling: true, interval: 500 },
  },
  test: {
    environment: 'jsdom',
    setupFiles: 'src/test/setup.ts',
    restoreMocks: true,
  },
});
