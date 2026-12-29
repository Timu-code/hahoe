import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    // As in a browser that asks for Korean: Node says the language of the system it runs on
    setupFiles: ['./vitest.setup.ts'],
  },
});
