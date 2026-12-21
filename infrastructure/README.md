# Infrastructure

Worker settings live next to each app in `apps/*/wrangler.jsonc`. D1 migrations live here, one folder per database:

- `migrations/runs/`: run state and cloud browser usage ([ADR 0006](../docs/adr/0006-cloud-runs.md)).
- `migrations/capture/`: recorder connections and recordings ([ADR 0008](../docs/adr/0008-capture-extension.md)).

## Development deployment

One Worker serves cloud runs under `/v1/runs` and the recorder under `/capture` ([ADR 0010](../docs/adr/0010-one-worker-and-drafts.md)). These resources exist in the development Cloudflare account, on the Workers Free plan. All names start with `taughtly-dev-`.

| Resource | Name |
|---|---|
| Worker, with the `BrowserSession` Durable Object, a one-minute schedule for runs and an hourly one that deletes old recordings | `taughtly-dev-runs` |
| D1 database for runs | `taughtly-dev-runs` |
| D1 database for recordings | `taughtly-capture-dev` |
| Queue and its dead-letter queue | `taughtly-dev-runs`, `taughtly-dev-runs-dlq` |
| Test website with invented orders | `taughtly-dev-portal` |

To create the same set in another account, copy `apps/worker/.env.example` to `apps/worker/.env`, add the account ID, and run these from `apps/worker`:

```sh
pnpm exec wrangler d1 create taughtly-dev-runs
pnpm exec wrangler d1 create taughtly-capture-dev
pnpm exec wrangler queues create taughtly-dev-runs
pnpm exec wrangler queues create taughtly-dev-runs-dlq
pnpm exec wrangler d1 migrations apply taughtly-dev-runs --remote --env dev
pnpm exec wrangler d1 migrations apply taughtly-capture-dev --remote --env dev
pnpm deploy:dev
pnpm exec wrangler deploy -c ../../examples/supplier-portal/wrangler.jsonc
```

For test runs without Atlassian, let the Worker accept your local development key. It never works for recordings. Its data stays in separate `development:` tenants. Never set this on a production deployment.

```sh
node scripts/dev-token.ts | pnpm exec wrangler secret put DEVELOPMENT_JWKS --env dev
```

## Checking it

```sh
# Local Worker and local Chrome. Uses no cloud browser time.
printf "DEVELOPMENT_JWKS='%s'\n" "$(node scripts/dev-token.ts)" > .dev.vars
pnpm exec wrangler d1 migrations apply taughtly-dev-runs --local --env dev
pnpm exec wrangler d1 migrations apply taughtly-capture-dev --local --env dev
pnpm dev
pnpm verify:runs --portal <portal origin> --suite core

# Deployed Worker and real Browser Run. Each browser uses about 3 seconds of the daily allowance.
pnpm verify:runs --url <worker origin> --portal <portal origin> --suite core
```

The suites are `denied`, `core`, `pages`, `controls`, `writes` and `allowance`. The script lists how many browsers each one opens.
