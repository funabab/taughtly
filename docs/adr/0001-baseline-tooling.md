# 0001: Baseline tooling

- Status: accepted
- Date: 2026-12-21
- Affects: SF-58

## Context

The [tech stack](../tech-stack.md) fixes the main technologies but leaves the linter, the test runner version and dependency policy open.

## Decision

- Biome handles linting and formatting in one tool. It also blocks provider imports in the core packages.
- Vitest stays on 4.x because `@cloudflare/vitest-pool-workers` 0.23.0 requires `^4.1.0`. That package is needed later to test D1 and Durable Objects.
- Workspace packages export TypeScript source, and each app bundles what it uses. Packages have no build step.
- pnpm's release-age check stays on, so brand-new versions wait before they can be installed. Install scripts run only for packages listed under `allowBuilds`.

- `apps/web` is configured in `cloudflare.config.ts` and depends on Cloudflare's `cf` package, because version 2 of the Cloudflare Vite plugin no longer reads `wrangler.jsonc`. The other two Workers still use Wrangler.

## Consequences

- `app.rovo` metadata is not in the Forge manifest yet. Forge [requires it](https://developer.atlassian.com/platform/forge/manifest-reference/#rovo) for apps with a `rovo:skill` module from 5 January 2027, so add it together with the first Rovo module.
- `apps/forge` turns the shared `noEmit` option off, because Forge's bundler reads that `tsconfig.json` and fails without output.
- `@forge/bridge` pulls in Atlaskit packages that declare React 18 as a peer, while the workspace uses React 19. pnpm reports this as a warning. Recheck it during V01 inside a real Forge site.
- Cloudflare bindings (D1, KV, R2, Queues, Workflows, Durable Objects) are not declared yet, because V04 selects the combination.
