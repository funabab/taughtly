# 0011: Proof screenshots

- Status: accepted
- Date: 2026-12-22
- Affects: SF-18, SF-24, SF-25, SF-26

## Context

The owner approved proof screenshots on 2026-12-22. A person reading a result should be able to see the page Taughtly read it from: in the Rovo answer, in the Jira note and on the test screen. [Execution](../execution.md) section 8.2 allows a screenshot "only as supporting redacted proof, not sole truth", says file links expire, and [security](../security.md) keeps execution evidence for 30 days with access control. Nothing here may need a payment method.

## Decision

**What is taken.** One JPEG of the visible part of the page (`fullPage: false`, quality 60, one pixel per CSS pixel), taken by the browser session right after the skill finished with the page. Nothing in between changes the page, so it shows what the result was read from. It is taken for a verified result and for a failure while the page is still on an allowed site, so an author can see why a test failed. It is not taken when the page left the allowed sites. A picture larger than 1.5 MB is dropped. Taking it is best effort: if it fails, the run keeps its result and has no proof.

**Where it is kept.** In the runs D1 database, table `run_proofs`, one row per run, as a BLOB. A typical picture is 50 to 200 KB, well under D1's 2 MB row limit, and the free plan's 5 GB covers about 25,000 of them. R2 is enabled on the account, but D1 is enough and needs nothing new: the picture is deleted in the same transaction as its run, and the unit tests run the same SQL on Node's SQLite. The worker writes it before it marks the run finished, so a finished run already has its picture.

**Who can open it.** A signed link: `/v1/proofs/<token>` on the run worker. The token names the site's tenant, the run and an expiry, and carries an HMAC-SHA-256 signature made with the worker secret `PROOF_LINK_KEY`. It cannot be guessed or changed, and it is valid for 7 days. The worker makes a fresh link each time the run is read, so the Forge app, which already limits a run to the person who started it, is the only way to get one. Anyone who has a link can open it until it expires, so it is treated like the result text it sits next to. The image answer is `private, no-store`, `nosniff`, `no-referrer` and `noindex`. An expired, altered or unknown link gets the same `404`. Without `PROOF_LINK_KEY` the worker still keeps pictures but gives no links.

**Where it shows.**

| Place | What it shows |
|---|---|
| Run API (`GET /v1/runs/{id}`) | `proof: { url, expires_at }` or `null` |
| Rovo, MCP and Automation answer line | `… (read from … at …) Proof: <link>` |
| Jira note from `add-result-to-work-item` | A `Proof (valid 7 days): <link>` line |
| Test screen in the Forge app | The picture, which opens full size in a new tab |

The Forge app lists both worker addresses under `permissions.external.images`, so the test screen can load the picture.

**Deletion.** `run_proofs` is one of the tables deleted with a run after 30 days ([ADR 0006](0006-cloud-runs.md)). D1's free plan can restore it for 7 more days.

## Evidence

All from 22 December 2026 (UTC).

| Check | Where | Result |
|---|---|---|
| Signed links: own run opens, expiry at exactly 7 days, other key, altered payload or signature, extra parts all refused | Unit tests | pass |
| The proof endpoint serves the JPEG with private headers, and the same `404` for an expired link, an unknown run, another tenant, a guessed path, a missing key and a POST | Unit tests, with D1's BLOB-as-array behaviour | pass |
| A run's picture is deleted with the run at 30 days, kept a minute before; a later attempt replaces it; over 1.5 MB is refused | Unit tests on SQLite | pass |
| Answer line ends with `Proof: <link>`; the note gets the link in both comment APIs; a link with markup characters is left out | Unit tests | pass |
| `verify-runs --suite proof`: a verified PO-1001 run and a failed run on the redesigned page both link a JPEG (22 KB and 13 KB, 1280×720), links expire in 7 days, altered links and another tenant get `404` | `wrangler dev` with local Chrome against supplier-demo.devfunsho.me | pass |
| `verify-runs --suite core` still passes | same | pass |
| Health, and `404` for a guessed proof link | Development Worker `e280c471` | pass |
| Rovo on SECOPS-165 asked about PO-3003: the answer ends with `Proof: <link>`; the link opens the supplier page showing PO-3003 Delayed | Demo site, Forge development 6.1.0, Worker `5c05d417` (deployed 11:06 by the teach-by-describing thread, with this branch merged) | pass |
| Add result writes an internal note with a clickable `Proof (link valid 7 days)` link | same | pass |
| A skill test in the app shows the picture under the result, with the link's expiry | same | pass |

The real check used 2 cloud browser runs. Screenshots are in `docs/agents/timing/proof-screenshots/`. Opened directly, Chrome's own image viewer logs CSP errors because `default-src 'none'` blocks its inline styles, so the picture shows top-left instead of centred. This is cosmetic and the strict policy stays.

The link payload is readable base64: it shows the installation ID and the run ID, but grants nothing without the signature.

## Consequences

- A link in a Jira note stops working after 7 days. The note still has the result, its source and the run ID. After 30 days the picture is gone.
- Anyone the person forwards a link to can open it within those 7 days. The link shows only what the answer already says, as a picture.
- The picture shows whatever the page shows, including other records on the same screen. Only skills on allowed sites take one, and only the viewport.
- Each run uses a little more browser time, about the time of one screenshot.
- Rotating `PROOF_LINK_KEY` ends every link at once.
- If D1 becomes too small, the pictures move to R2 behind the same port and link.
