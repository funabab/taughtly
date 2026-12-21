import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,packages}/*/{src,ui}/**/*.test.ts', 'tests/contracts/**/*.test.ts'],
  },
});
