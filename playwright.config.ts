import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://localhost:3000';

export default defineConfig({
  testDir: 'tests/e2e',
  projects: [
    {
      name: 'web',
      testMatch: '*.spec.ts',
      testIgnore: 'extension/**',
      use: { ...devices['Desktop Chrome'], baseURL, trace: 'retain-on-failure' },
    },
    // Starts its own browser, sample shop and local capture API on fixed ports, so one file at a time.
    { name: 'extension', testMatch: 'extension/*.spec.ts', timeout: 45_000, workers: 1 },
  ],
  webServer: { command: 'pnpm dev', url: baseURL, reuseExistingServer: !process.env.CI },
});
