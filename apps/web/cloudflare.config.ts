import { defineConfig, defineWorker } from 'cf/config';

export default defineConfig({
  worker: defineWorker({
    name: 'skillforge-web',
    entrypoint: '@tanstack/react-start/server-entry',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    observability: { enabled: true },
  }),
});
