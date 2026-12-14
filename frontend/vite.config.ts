import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';

// The local Docker stack (nginx with a self-signed certificate). Set API_URL for the dev stack on 8010.
const target = process.env.API_URL ?? 'https://localhost:8443';
const api: ProxyOptions = {
  target,
  changeOrigin: true,
  secure: false,
  // The API accepts writes only from its own site, so requests are sent as if from it.
  configure: (proxy) => {
    proxy.on('proxyReq', (request) => {
      if (request.getHeader('origin')) request.setHeader('origin', new URL(target).origin);
    });
  },
};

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
