import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/helpers/setup.js'],
    // mongodb-memory-server may download a mongod binary on the very first run.
    testTimeout: 15000,
    hookTimeout: 120000,
    coverage: { provider: 'v8', include: ['src/**'], exclude: ['src/index.js'] },
  },
});
