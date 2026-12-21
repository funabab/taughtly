// Worker entry point. Wires the development fixture (synthetic records and
// local-only tokens, see fixture.ts) behind the provider-neutral ports.
// The production deployment replaces the fixture registry and token store
// with Forge/D1-backed implementations and adds bindings in wrangler.jsonc.
//
// The fixture tokens are public strings, so they are seeded only when
// MCP_DEV_FIXTURE is "true". Only the local `dev` script sets it: a deployed
// Worker without it accepts no tokens at all.
//
// They are seeded lazily on the first request of each isolate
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

interface Env {
  MCP_DEV_FIXTURE?: string;
}

let seeded: Promise<void> | undefined;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (env.MCP_DEV_FIXTURE === 'true') {
      seeded ??= seedDevelopmentTokens(tokenStore, systemClock);
      await seeded;
    }
    return app.fetch(request);
  },
};
