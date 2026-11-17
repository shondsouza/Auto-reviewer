import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import process from 'node:process';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3000';
const target = { target: API_ORIGIN, changeOrigin: true };
const proxy = { '/api': target, '/auth': target };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Same arrangement as production: the page and the API share one origin, so the session cookie
  // is first-party. Start the server on port 3000 (npm run dev in server/), or set API_ORIGIN to
  // use another one, e.g. API_ORIGIN=https://pr-sentinel-server.onrender.com npm run preview
  // (logged-out demo data only: the session cookie is set for the remote host, not localhost).
  server: { proxy },
  preview: { proxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
  },
});
