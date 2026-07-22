import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    include: [
      'scripts/**/__tests__/**/*.spec.ts',
      'src/**/*.spec.ts',
      'test/**/*.spec.ts',
    ],
    exclude: ['**/node_modules/**', '**/__fixtures__/**', '**/dist/**'],
    testTimeout: 20_000,
  },
});
