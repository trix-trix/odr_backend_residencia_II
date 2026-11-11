import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';

// In development the API is another origin; proxying keeps the SESSION cookie
// and the CSRF token on one origin, so no CORS is needed.
const api = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      // Read the contracts from source: their compiled output is deleted and rewritten on
      // every change, and a request in that window fails with an unresolved import.
      '@residencia/contracts': path.resolve(
        import.meta.dirname,
        '../../packages/contracts/src/index.ts',
      ),
    },
  },
  server: {
    proxy: {
      '/api': api,
      '/oauth2': api,
      '/login/oauth2': api,
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    // Tests cover the mediation screens; `mediationEnabled` tests switch it off themselves.
    env: { VITE_MEDIATION: 'true' },
  },
});
