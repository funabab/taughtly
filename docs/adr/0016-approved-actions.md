# 0016: Actions with approval

- Status: accepted
- Date: 2026-12-22
- Affects: SF-11, SF-18, SF-20, SF-22, SF-31, SF-43, SF-56

## Context

Until now every skill only read a website (`effect: "read_only"`). The owner approved the first skills that change something, on 22 December 2026 at about 14:00 WAT, with seven safety rules. They are recorded in [requirements](../requirements.md), "SF-22 first slice". In short:

1. Show the exact change first.
2. One approval per run, for 15 minutes, bound to a hash.
3. Only a Jira user approves, in Jira. Agents can only ask. Schedules and Automation never run changing skills.
4. Tests stop before the submit, except on our practice site.
5. Hard limits on the server: no payments, deletes, sign-ins or uploads, only allowed sites, only the declared request.
6. Keep proof.
7. Practice site only, for now.

Weakening any of them needs the owner again.

## Decision

### The contract

Two fields are added next to what exists. Everything else about a skill stays the same.

```json
"effect": "write",
"submit_request": { "method": "POST", "path": "/updates" }
```

A click step may now declare `"declared_effect": "submit"`. `writeProblems` in `skill-schema` refuses a write skill unless all of these hold:

- It has exactly one submit click.
- It opens exactly one page, as its first step.
- Before the submit it only fills fields. After the submit it only reads the confirmation (`extract`, not `extract_list`).
- It has no `lookup_requests`.
- The button, the request path, the field labels and the input names do not look like a payment, delete, sign-in, credential or upload (`FORBIDDEN_WRITE`).

A read-only skill may not declare a submit step or a `submit_request`.

### The plan and the approval binding

`planChange(contract, inputs)` works out the change from the contract and the typed inputs alone:

- the site;
- the page (origin and path);
- each filled field with its value;
- the button's words;
- `POST <origin><path>`.

The Forge app, the worker and the runtime all derive it the same way, so the change a person reads is the change that is checked.

`approvalHash` is the SHA-256 contract hash of this record:

```
{ purpose: "taughtly-change-approval/v1", contract_hash, version_id, inputs, effect: plan, approver }
```

The flow:

1. A person, or Rovo or an MCP agent on their behalf, asks to run a write skill. Forge stores a **change request** (entity `change-request`) with the plan. Nothing reaches the worker yet.
2. The person opens the Taughtly page in Jira, which lists "Waiting for your approval". It shows every row of the plan and when the approval would end.
3. On **Approve and send**, the page calls the worker directly with `requestRemote('taughtly-api', POST /v1/approvals)`. The worker stores a row in `change_approvals`:
   - the hash;
   - the approver (from the token);
   - the plan;
   - `expires_at` = the database clock + 15 minutes.
4. The page then asks the Forge resolver to run the change. The resolver checks the request is the person's own, still pending, unexpired and for the same contract. It claims the request (conditional write), then starts the run with `approval_id`.
5. The worker recomputes the hash from the run request and checks the approval:
   - it exists;
   - it is unused and unexpired;
   - it has the same hash, which covers the same approver.
   If those hold, it binds the approval to the run with one atomic `UPDATE … WHERE run_id IS NULL AND expires_at > now AND approval_hash = ?`. A unique index on `(tenant_id, run_id)` backs this up. The second use of an approval gets `APPROVAL_INVALID`, and so do other values or another person. An expired approval gets `APPROVAL_EXPIRED`.
6. The job checks once more that the approval's `run_id` is this run before it opens the browser.

### Where each rule is enforced, and why there

| Rule | Enforced in | Why there |
|---|---|---|
| 1. Show the exact change | `planChange` (core), the approval card in the Jira page, the `run-skill`/`check-change` answer to agents | One function, so the words shown and the hash cannot drift apart. |
| 2. One run, 15 minutes, hash-bound | Worker: `change_approvals` row, hash recomputed from the run request, atomic bind, DB-clock expiry. Runtime: page, values and form target compared with the plan before the click | The worker holds the only state that a client cannot forge. The runtime is the only place that sees the real page. |
| 3. Only a Jira user, in Jira | Worker `/v1/approvals` accepts only a Forge Invocation Token **with a principal**. Forge sends a principal only for calls from a UI module (the Jira page). Rovo actions, MCP tools, scheduled triggers and Automation call through `invokeRemote` with no principal, so they cannot approve. A run with `trigger: schedule` or `automation` on a write skill is refused (`ACCESS_DENIED`) by the worker, and Forge refuses to schedule one | The token, not the caller's claim, decides. Rovo's own "Confirm" button for an action is not an approval: it only lets `run-skill` ask. |
| 4. Tests make no real change | Worker picks the mode: a write skill under test on a site that is not in `PRACTICE_ORIGINS` runs as `dry_run`, which checks the page, every field's read-back value and the form target, then stops before the click. On the practice site a test needs an approval like any run | The worker decides, so a client cannot ask for a submitting test. |
| 5. Hard limits | Runtime `RequestGate` in the Playwright adapter blocks every non-GET request and every websocket. It lets exactly one request through, once: the declared method and exact URL, after `allowSubmit`, closing again after 6 s. Before the click the runtime refuses `multipart`, file inputs, card fields, password fields, a form target other than the plan, and forbidden words in the real target path. The schema refuses them in the contract | Belt and braces: the contract cannot declare them, and the browser cannot send them even if the page tries. |
| 6. Proof | `change_approvals` (who, what hash, plan, when, which run, when used); run record; proof picture before the submit (`run_proofs_before`) and after (ADR 0011's `run_proofs`), signed links with a `kind` | Reuses ADR 0011's storage, signing and 7-day expiry. |
| 7. Practice site only | `PRACTICE_ORIGINS` worker variable; the practice site's new `/updates` page | Other sites can only dry-run in tests. Real changes elsewhere need the owner to widen this. |

A write run is never retried automatically:

- A second delivery of the job (attempt > 1) stops with `UNKNOWN_OUTCOME` and the run needs review.
- A browser crash during the submit, or any error after the request went out, does the same.
- A site answer of 400 or more after the submit does the same, because the request may have had an effect.

### Product

- **Library and run screens** mark these skills with a **Changes data** badge. The Run button reads "Review change". The library does not offer Schedule for them.
- **Approval card** in the Jira page lists the site, the page, each field and value, the button, `POST <path>` and the end time. It has **Approve and send** and **Not now**.
- **Result** shows the confirmation values, the before and after pictures side by side, and "Change sent" or "Test passed: the form was sent on the practice site".
- **Rovo**: the agent prompt and the `use-taught-skills` skill say Rovo can never approve and that "yes" in chat is not an approval. `run-skill` returns `approvalRequired` with the change in words. A new `check-change` action (also an MCP tool) reports whether it was approved and returns the answer, which starts "Change sent." and has both proof links.
- **Practice site**: supplier-demo.devfunsho.me gets `/updates`, a made-up "Request a delivery update" form. It takes an order number and a message of up to 200 characters. Success shows a random `UPD-XXXXXX` reference. Nothing is stored. Unknown orders get a 400 with an error message. `/orders` is byte-identical (pinned by `practice-site.test.ts`).

### Platform notes

- **No new Forge scopes.** `forge lint`: no issues. The new `change-request` entity keeps index fields next to the full change in a `record` attribute of type `any`. Forge refuses (`UNPROCESSABLE_ENTITY`) entity values with undeclared attributes. A newly added attribute took about two minutes to be accepted after deploy.
- **D1 migration** `infrastructure/migrations/runs/0003_change_approvals.sql` adds `change_approvals` and `run_proofs_before`. It was applied to `taughtly-dev-runs`. Production needs it before the production worker deploy.
- Core packages stay provider-neutral: `planChange`, `approvalHash` and the write rules live in `skill-schema`. The runner's submit checks live in `execution-engine`, behind the new `SkillPagePort` methods (`value`, `formTarget`, `allowSubmit`, `waitForSubmit`). Playwright code stays in `adapters`.

## Evidence

Dev deploy on 22 Dec 2026:

- worker `taughtly-dev-runs`, version `a9360d9a`;
- Forge development, deployed 13:39Z and redeployed through 13:45Z;
- practice site `taughtly-dev-portal`, version `a81cd39b`.

The final dev deploy, at 14:02Z (worker version `18a27857`) and 14:03Z (Forge app version 7.12.0), was built from the deploy-only branch `deploy/approved-actions-dev`. That branch is this work merged with the unmerged confluence, demo-clips and signed-in-sites branches, so that no one's work was wiped from development. The live practice site serves both `/updates` and the signed-in-sites pages. Whichever of this branch and signed-in sites reaches main second must add a rule refusing `sign_in` steps in a write skill. The deploy branch already has that rule, with a test.

Four Browser Run sessions were used. No secrets appear below.

**Unit and integration tests** (`pnpm check`, 379 tests) cover:

- the contract rules (11 refusals);
- the hash changing with each bound field;
- runner dry run, submit, mismatch, blocked request, `UNKNOWN_OUTCOME` after send, and approval required;
- the SQL approval store (atomic use, expiry, reuse);
- worker approvals: bind, reuse, other values, other person, expired, schedule, automation, a dry run away from the practice site, CORS and an anonymous 403;
- Forge change requests for a test, a use, an agent and a schedule refusal.

**The real worker code under `wrangler dev`** (`verify-runs.ts`), all PASS:

| Suite | Result |
|---|---|
| `refusals` | `APPROVAL_REQUIRED`; 403 without a person; schedule and automation `ACCESS_DENIED`; other values and another person `APPROVAL_INVALID` |
| `expired` | An approval made at 13:27Z, used at 13:53Z: `APPROVAL_EXPIRED` |
| `changes` | Dry run on a non-practice address stopped before the submit; one approved submit; second use refused; before and after proofs |

**Real check in Jira** (`one-atlas-i6j6e`, development app; screenshots cropped to the app):

1. Created "Request a delivery update" with "Fill in a sample that sends a change". The test showed the exact change for approval ([1](../agents/evidence/approved-actions-1-test-approval.png)). After approval the form was sent on the practice site: PO-2002, `UPD-AAXXL3`, before and after pictures ([2](../agents/evidence/approved-actions-2-test-passed.png)). Published as v1.
2. Asked Rovo (Taughtly agent) to request an update for PO-3003. Rovo showed the site, page, fields, button and `POST /updates`, said nothing was sent, and sent the person to Jira ([3](../agents/evidence/approved-actions-3-rovo-asks.png)). The page listed it under "Waiting for your approval" ([4](../agents/evidence/approved-actions-4-approve-in-jira.png)). After approval: "Change sent", `UPD-RJ74AH` ([5](../agents/evidence/approved-actions-5-change-sent.png)). Rovo's answer: "Change sent. Order number: PO-3003; Reference number: UPD-RJ74AH (read from https://supplier-demo.devfunsho.me/updates at 2026-12-22 13:52 UTC) Proof before: … Proof after: …" ([6](../agents/evidence/approved-actions-6-rovo-answer.png)).
3. Scheduling the changing skill was refused by the server: "Only published skills that only read a website can run on a schedule." ([7](../agents/evidence/approved-actions-7-schedule-refused.png)).
4. The audit rows in `change_approvals` (dev D1) show four approvals. Each is used once, within 3 seconds, by its own run, and each expires 15 minutes after it was given.
5. The test skill was deleted. "Look up a supplier order" is kept.

One real run, at 13:47Z, ended as `needs_review` / `UNKNOWN_OUTCOME`. Another thread had just redeployed the practice site without `/updates`, so the sent form got a 404. The runtime did what rule 2 and SF-20 ask: it reported that the request went out, did not retry, and did not claim success.

## Consequences

- Rovo and agents never approve. A person always opens the Jira page. This is one extra step in chat, and it is deliberate. A Rovo action with its own confirmation was allowed by the owner, but it is not used: its call reaches us without a principal, so the server could not tell a person's confirmation from an agent's.
- The approval covers the plan derived from the contract, not what a page might add. A site that adds hidden fields still submits them. The check covers the fields the skill fills, the page and the target request. Hidden fields are a reason to keep real changes to sites the owner approves.
- Only `POST` to an exact path and a single page with a form are supported. Multi-step wizards, JSON APIs and other methods need a new decision.
- Widening beyond the practice site means changing `PRACTICE_ORIGINS` and the policy. Both need the owner.
- Fallback: set every write skill to fail at the worker by refusing `effect: "write"` in `startRun`. That is one line, and read-only skills are untouched.
