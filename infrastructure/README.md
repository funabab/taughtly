# Infrastructure

Worker settings live next to each app in `apps/*/wrangler.jsonc`. D1 migrations live here, one folder per database:

- `migrations/runs/`: run state and cloud browser usage ([ADR 0006](../docs/adr/0006-cloud-runs.md)).
- `migrations/capture/`: recorder connections and recordings ([ADR 0008](../docs/adr/0008-capture-extension.md)).

## Development deployment

One Worker serves cloud runs under `/v1/runs` and the recorder under `/capture` ([ADR 0010](../docs/adr/0010-one-worker-and-drafts.md)). These resources exist in the development Cloudflare account, on the Workers Free plan. All names start with `taughtly-dev-`.

| Resource | Name |
|---|---|
| Worker, with the `BrowserSession` Durable Object, a one-minute schedule for runs and an hourly one that deletes old recordings and runs | `taughtly-dev-runs` |
| D1 database for runs | `taughtly-dev-runs` |
| D1 database for recordings | `taughtly-capture-dev` |
| Queue and its dead-letter queue | `taughtly-dev-runs`, `taughtly-dev-runs-dlq` |
| Test website with invented orders | `taughtly-dev-portal`, at [supplier-demo.devfunsho.me](https://supplier-demo.devfunsho.me/orders) |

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

Links to proof screenshots are signed with a random key ([ADR 0011](../docs/adr/0011-proof-screenshots.md)). Without it, runs keep their pictures but give no links. Set one per deployment, and never reuse it:

```sh
openssl rand -base64 32 | tr -d '\n' | pnpm exec wrangler secret put PROOF_LINK_KEY --env dev
```

## Production deployment

This is for the Forge production app, on the same account and the Workers Free plan. It shares the account's daily browser minutes and Queue operations with development.

| Resource | Name |
|---|---|
| Worker, with its own `BrowserSession` and `RunStarter` Durable Objects and two schedules | `taughtly-api` |
| D1 databases | `taughtly-prod-runs`, `taughtly-prod-capture` |
| Queue and its dead-letter queue | `taughtly-prod-runs`, `taughtly-prod-runs-dlq` |

Deploy only from an up-to-date `main` where `pnpm check` passes. The order matters: the Worker must answer before Forge and the recorder point to it.

1. Create the resources once, from `apps/worker` with `.env` in place:

   ```sh
   pnpm exec wrangler d1 create taughtly-prod-runs
   pnpm exec wrangler d1 create taughtly-prod-capture
   pnpm exec wrangler queues create taughtly-prod-runs
   pnpm exec wrangler queues create taughtly-prod-runs-dlq
   ```

   If Wrangler offers to add the databases to the configuration, decline: they are already there by name.

2. Apply the migrations, then deploy the Worker. Do both again for each later release:

   ```sh
   pnpm exec wrangler d1 migrations apply taughtly-prod-runs --remote --env production
   pnpm exec wrangler d1 migrations apply taughtly-prod-capture --remote --env production
   pnpm deploy:production
   ```

   Check that the Worker uses the databases from step 1. The later deploys only say `(inherited)`, so compare the IDs:

   ```sh
   pnpm exec wrangler versions view <version ID from the deploy> --env production
   pnpm exec wrangler d1 list
   ```

3. Check it. None of this opens a browser:

   ```sh
   openssl rand -base64 32 | tr -d '\n' | pnpm exec wrangler secret put PROOF_LINK_KEY --env production   # once
   pnpm exec wrangler secret list --env production   # must list PROOF_LINK_KEY and nothing else
   curl https://taughtly-api.cskwasu2019.workers.dev/health   # {"service":"worker","status":"ok"}
   pnpm verify:runs --url https://taughtly-api.cskwasu2019.workers.dev --portal https://supplier-demo.devfunsho.me --suite production
   ```

   The last command sends a development token and passes only if it is refused.

   Then watch the schedules with `pnpm exec wrangler tail taughtly-api`. On the first deploy they took about 10 minutes to start, and Cloudflare allows [up to 15](https://developers.cloudflare.com/workers/configuration/cron-triggers/). The hourly job can start almost a minute late, and logs `runs_purged`.

4. Deploy Forge from `apps/forge`. The script sets the production address, so do not run `forge deploy -e production` by hand: that would use the development address.

   ```sh
   pnpm build
   pnpm deploy:production
   pnpm forge version details -e production
   pnpm forge storage entities indexes list -e production
   ```

   The version details must show `taughtly-api` as the only remote, the scopes from `manifest.yml` and no license. Every index must be `ACTIVE`.

   Forge may ask you to approve a major version because the address is new. Follow the command it prints, with `TAUGHTLY_API_URL=https://taughtly-api.cskwasu2019.workers.dev` in front.

5. Build the recorder for judges from `apps/browser-extension` with `pnpm zip:production`. `pnpm zip:dev` builds one for the development Worker. Both write the same file name, so check which one you send.

6. Install it on one site to test it: `pnpm forge install -e production --site <site>`. Production and development keep separate data and can be [on the same site](https://developer.atlassian.com/platform/adopting-forge-from-connect/how-to-adopt/), but then Jira shows two Taughtly apps and Rovo two Taughtly agents. A site without the development app gives a cleaner test. We have not tried both on one site.

7. To let others install it, [turn on sharing](https://developer.atlassian.com/platform/forge/distribute-your-apps/) in the [developer console](https://developer.atlassian.com/console/myapps/): open the app, then **Distribution**, and select **Edit** under **Distribution controls**. Choose **Sharing**, fill in the app details, and save. Select **Jira** as the only app, then copy the installation link. Only an admin of a Jira site can install from it. Do not select **Generate new link** later: that breaks the link you already sent.

## The website

The public website is the Worker `taughtly-web` at [taughtly.devfunsho.me](https://taughtly.devfunsho.me). It deploys with the `cf` CLI, which has its own sign-in: run `pnpm exec cf auth login` in `apps/web` once. Then, in `apps/web`:

```sh
pnpm deploy:production
```

This builds the recorder for production, adds its zip to the site as `/taughtly-recorder.zip`, builds the site and deploys it. It replaces a development zip of the same version in `apps/browser-extension/.output`. The owner's facts for the legal pages are in `apps/web/src/site.ts`.

## Undoing a release

To undo a bad Worker release, run `pnpm exec wrangler rollback --env production`. It does not change the databases.

A deployment elsewhere has a different address. Change it in `apps/forge/package.json`, `apps/forge/manifest.yml` and `apps/browser-extension/package.json`. A test in `apps/worker` checks that they agree with the Worker names.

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

The suites are `denied`, `core`, `pages`, `controls`, `writes`, `allowance`, `production` and `signin`. `signin` needs the Worker secret `LOGIN_KEY` (32 random bytes, base64; add it to `.dev.vars` locally, or `openssl rand -base64 32 | wrangler secret put LOGIN_KEY --env dev`), see [ADR 0018](../docs/adr/0018-signed-in-sites.md). The script lists how many browsers each one opens.
