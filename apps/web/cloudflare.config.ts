import { defineConfig, defineWorker } from 'cf/config';

export default defineConfig({
  worker: defineWorker({
    name: 'taughtly-web',
    entrypoint: '@tanstack/react-start/server-entry',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['taughtly.devfunsho.me'],
    observability: { enabled: true },
    env: { ASSETS: { type: 'assets' } },
    // The demo clips go through the Worker so it can answer byte-range requests (src/routes/clips.$file.ts).
    assets: { runWorkerFirst: ['/clips/*'] },
  }),
});
