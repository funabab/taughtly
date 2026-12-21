// Worker entry point. Wires the development fixture (synthetic records and
// local-only tokens, see fixture.ts) behind the provider-neutral ports.
// The production deployment replaces the fixture registry and token store
// with Forge/D1-backed implementations and adds bindings in wrangler.jsonc.
//
// Fixture tokens are seeded lazily on the first request of each isolate
// rather than with top-level await, so seeding is reliable under every
// Worker module loader and isolate lifecycle.

import { systemClock } from '@taughtly/contracts';
import { InMemoryAccessTokenStore } from './auth.js';
import { createDevelopmentFixtureRegistry, seedDevelopmentTokens } from './fixture.js';
import { createMcpApp } from './server.js';

const tokenStore = new InMemoryAccessTokenStore();
const app = createMcpApp({
  registry: createDevelopmentFixtureRegistry(),
  tokenStore,
  clock: systemClock,
});

let seeded: Promise<void> | undefined;

export default {
  async fetch(request: Request): Promise<Response> {
    seeded ??= seedDevelopmentTokens(tokenStore, systemClock);
    await seeded;
    return app.fetch(request);
  },
};
