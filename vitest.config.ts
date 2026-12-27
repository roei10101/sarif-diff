import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      include: ['src/core/**', 'src/cli/**'],
      exclude: ['**/*.test.ts', 'src/core/testing.ts', 'src/cli/bin.ts'],
      thresholds: { lines: 95, branches: 90 },
    },
  },
});
