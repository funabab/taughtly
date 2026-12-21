# 0006: Cloud runs: run API, state and the browser

- Status: accepted for read-only skills; operator takeover and writes follow in a later record
- Date: 2026-12-21
- Affects: SF-16, SF-17, SF-18, SF-19, SF-48, V03, V04, A07

## Context

A published skill must run in a cloud browser when Forge asks, once per request, with a result that was checked. The development account has no Workers Paid subscription, and the owner wants to stay on Workers Free for now. That plan shapes the design:

| Limit on Workers Free | Value | Source |
|---|---|---|
| Browser time | 10 minutes a day for the whole account | [Browser Run limits](https://developers.cloudflare.com/browser-run/limits/) |
| New browsers | 1 every 20 seconds, 3 open at once | same |
| CPU per Worker call | 10 ms | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| CPU per Durable Object call | 30 s | [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/) |
| Queue operations | 10,000 a day, messages kept 24 hours | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |

## Decision

**API.** `POST /v1/runs` stores the run and returns at once. `GET /v1/runs/{id}` reads it. Shared Zod schemas are in `packages/contracts/src/run-api.ts`. The caller sends the whole immutable skill version and its hash, so the runtime never reads the Forge registry.

**Identity.** The endpoint verifies the [Forge Invocation Token](https://developer.atlassian.com/platform/forge/remote/essentials/): signature against Atlassian's keys, issuer, our own app ID as audience, and age. The tenant is the installation in that token, and a request that names a tenant is refused. `startRun` and `readRun` take a tenant that is already verified, so another caller, such as the MCP server, can use them behind its own authentication.

**State.** D1 is the only authority. One transaction per change, a unique idempotency key, a lease with a fence number that rises on every takeover, and an outbox row written with the run. Cloudflare Queues only carries "look at this run". A scheduled job each minute resends lost messages and requeues crashed runs. The SQL also runs on Node's built-in SQLite, which the unit tests use.

**Browser.** One `BrowserSession` Durable Object per run owns the browser. It uses `@cloudflare/playwright`, a new isolated context, and [guardrails](https://developers.cloudflare.com/browser-run/features/guardrails/) that limit the browser to the hosts in the contract. Recording is off. It closes the browser on every path, and an alarm closes it if the code crashes.

**Budget.** Three caps, each reserved in D1 before a browser opens: 45 seconds per run, 570 seconds per day, and the provider's own count of time used. When a cap is reached the run fails with `BROWSER_ALLOWANCE_USED` and no browser opens.

**Waiting.** A run that finds no free browser comes back after 20 seconds for each unfinished run ahead of it, at least once a minute. Before, all waiting runs came back at the same moment for one browser.

**Deletion.** Every hour, runs that finished 30 days ago are deleted: the skill, inputs, result, events, messages, browser usage and anything left in the run's `BrowserSession`. This is the limit for execution evidence in [security](../security.md), and the Forge app keeps its own run records as long. Security allows 90 days for metadata; we do not use that. Unfinished runs are never deleted. Neither is a run with an unresolved write, because its record keeps the resource closed. That cannot happen while skills are read-only, and the write record must set a limit for it. If clearing one run fails, that run stays for the next hour and the others are deleted.

**Production.** `env.production` in `apps/worker/wrangler.jsonc` has its own Worker, databases, queues and Durable Objects. It has no development key, so test tokens get `401`.

**Result.** `succeeded` means the record matched the request and every assertion passed. A page that reports no matching record gives a verified `not_found`. Everything else is a typed failure.

### Contract details settled here

- `fill` works on text fields, on lists by exact visible label, and on checkboxes and switches with a boolean. Anything else fails with `UNSUPPORTED_OPERATION`.
- A role locator may add `within`, the name of the surrounding section. It follows the recorder's rule first, then rows, list items and groups.
- A locator that matches more than one visible element fails. The runtime never picks the first.

### What "read-only" guarantees

`declared_effect` is only the author's claim, so the runtime does not trust it.

| Enforced | Not enforced |
|---|---|
| Requests other than GET, HEAD and OPTIONS are blocked, and the run fails with `EFFECT_BLOCKED` | A site that changes data on a GET request |
| A POST search works only when the contract lists its exact path in `lookup_requests` | What the server does with a listed POST path |
| Page analytics beacons and WebSockets are blocked without failing the run | WebRTC and WebTransport are not blocked by our code. Guardrails cover HTTP and HTTPS only |
| Service workers are off, so they cannot send requests unseen | |

Review of the contract before publication therefore still matters, above all for click targets and `lookup_requests`.

## Evidence

All results are from 21 December 2026 (UTC). The target is our own fixture site in `examples/supplier-portal` with invented orders. Commands are in [infrastructure](../../infrastructure/README.md).

**Real Cloudflare: deployed Worker, D1, Queue, Durable Objects and Browser Run on Workers Free**

| Suite | Result |
|---|---|
| `core`: two orders give two different verified results; five simultaneous identical requests make one run; a late duplicate returns the finished run; a changed request with the same key is a conflict; another tenant cannot read the run | pass |
| `denied`: garbage and altered tokens, wrong hash, internal address, wrong input type, caller-supplied tenant | pass |
| `pages`: verified "not found", redesigned page, stale page, sign-in page, redirect to another site | pass |
| `controls`: list, checkbox and switch inside the second of two equal sections; missing option; wrong type; ambiguous button | pass |
| `writes`: reviewed POST search allowed, unreviewed POST search blocked, hidden write behind a lookup blocked | pass |

All five suites ran on the build in the pull request (Worker version `a46c16ae`).

| Measurement | Value |
|---|---|
| Browser sessions that day, all closed by our code | 34 |
| Browser time in total, from our usage table | 168.1 s (2.8 minutes) |
| Browser time per finished run (16 runs) | 3.0 to 9.6 s, median 4.8 s |
| Request to result, two runs sent together | 10.7 s and 29.3 s |
| Request to result for the same two runs with four others waiting | 29.1 s and 116.4 s |
| CPU of a start request, median and maximum | 2 ms and 6 ms (14 ms and 22 ms before validation moved into a Durable Object) |
| CPU of a status request, median and maximum | 1 ms and 17 ms |
| Queue deliveries for 14 runs, up to eight sent at a time | 282 |

All 795 recorded calls succeeded. A few status requests went over the 10 ms CPU limit and were not stopped, but Cloudflare may stop them if that happens often.

**Local simulator with local Chrome.** The same five suites pass. `allowance` also passes: with the daily cap used up, the run fails with `BROWSER_ALLOWANCE_USED` and no browser opens. This was not repeated on Cloudflare.

**Deletion, waiting and production, added later the same day.** None of these used a cloud browser.

| Check | Where | Result |
|---|---|---|
| A run is deleted at 30 days and kept a minute before; another tenant's run with the same ID stays; unfinished runs stay; a failed cleanup works on the next try | Unit tests on SQLite | pass |
| The hourly job deletes two old runs and keeps a recent and an unfinished one | `wrangler dev`, with local D1 and Durable Objects | pass |
| The same development token gets past the token check with the development settings and gets `401` with the production settings | Unit test and `wrangler dev` | pass |
| Queue deliveries for 14 runs sent together: 105 before, 49 now, with the same finish time | Model with a virtual clock and the real run state code | pass |
| The hourly job deleted a test run that finished 31 days ago and kept one of 29 days | Development deployment | pass |
| Health, no secrets, and `401` for a development token | Production deployment, versions `b1d84ef7` and `38385876` | pass |
| Both schedules run without errors | Both deployments | pass |

The production Worker has not run a skill yet, and its cleanup has found nothing to delete so far. The new waiting rule has not been measured with several real browsers.

**Not proven.** The checks above used development tokens. Since then, runs started from Jira with real Forge tokens have reached the development deployment: seven by 19:20 UTC, of which six succeeded. The production Worker has not seen a real Forge token yet. Crash recovery is covered by unit tests only so far; the V04 failure tests follow in the next record.

## Consequences

- The Free plan starts one browser every 20 seconds, so runs that arrive together wait: about 20 seconds for each run ahead.
- Each retry costs one of the 10,000 free [Queue operations](https://developers.cloudflare.com/queues/platform/pricing/) a day. An earlier version of this record counted three. The busiest test used about 20 deliveries per run; the new waiting rule should at least halve that.
- If the runs ahead end early, a waiting run can start up to a minute later than it could have.
- Development and production share the account's 10 browser minutes, browser starts and Queue operations. Development tests can use up what production needs.
- Forge production and development use the same app ID, so the production Worker accepts real Atlassian tokens from both. Their data stays apart, because each installation is its own tenant.
- After a run is deleted, its idempotency key can start a new run.
- The whole account shares 10 browser minutes a day. The owner decides about Workers Paid later ([#17](https://github.com/funabab/taughtly/issues/17)).
- `actor_account_id` is what our Forge app says. For calls from a Forge function, the token itself does not name the user. Forge must check the user's grant before calling.
- A token can be replayed until it expires. A replayed start returns the same run because of the idempotency key.
- Cloudflare's D1 backups can restore deleted runs for up to 7 more days on the Free plan.
- The development deployment accepts test tokens from one developer key. They only reach `development:` tenants. A production deployment must not set `DEVELOPMENT_JWKS`.
- If Browser Run becomes unsuitable, another provider implements `SkillPagePort` and a new session owner. The interpreter and the coordinator do not change.
