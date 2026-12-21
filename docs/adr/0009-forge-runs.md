# 0009: Test, publish and run skills from Forge, and write results to Jira

- Status: accepted. The proof in real Rovo chat and the real Jira comment are still open.
- Date: 2026-12-21
- Affects: SF-11, SF-12, SF-14, SF-15, SF-24, SF-25, SF-26, V01

## Context

[ADR 0005](0005-forge-skill-registry.md) left every skill as an untested draft, and [ADR 0006](0006-cloud-runs.md) added an API that runs a skill in a cloud browser. This record connects them. Forge stops an [action after 55 seconds and a page call after 25](https://developer.atlassian.com/platform/forge/limits-invocation/), and a run takes about 20 to 50 seconds.

## Decision

**Calling the runtime.** Forge functions call it with [`invokeRemote`](https://developer.atlassian.com/platform/forge/runtime-reference/invoke-remote-api/), so Atlassian signs each request and the runtime takes the site from that signature. The token does not name the person. The registry therefore checks access before each call, and stores who started each run. Only that person can read the run or use its result.

**Waiting.** The page starts a run and reads it every 2 seconds. `run-skill` waits up to 35 seconds, then answers `finished: false` with the run ID, and the agent continues with a new `check-run` tool. An unfinished run is never described as a result.

**Testing.** The author enters inputs and the values they looked up on the website themselves. The test passes only when the run is verified and every expected value matches exactly. "Nothing found" does not pass.

A failed run says in plain words what the page did not show, and repeats the value that was entered. It never says that the record does not exist, because only the site's own message proves that.

Failures that say nothing about the skill leave its test status unchanged: used-up browser time, an outage, a timeout or a full queue. The result is saved with the contract hash, and an older test cannot replace a newer one.

**Publishing.** The owner can publish a draft after a passed test of the exact contract hash. A published skill is visible to everyone on the site. Drafts cannot run, not even for their owner; they can only be tested.

**Writing to Jira.** `add-result-to-work-item` adds one comment, as the user, with Jira's own permission check. It reads the run again and refuses anything without a verified result. Page text becomes plain text only.

**Who sees the comment.** In a service project, a comment is either internal or visible to customers. Jira's [comment API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-comments/) makes it visible by default. The documented way to make it internal is the [service desk API](https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-request/), which needs one more scope, `write:servicedesk-request`. We don't have that scope yet.

We still ask for an internal comment with the undocumented `sd.public.comment` property, but don't rely on it. The person is warned before posting. Afterwards we call the comment internal only when Jira's answer has `jsdPublic: false`. Ordinary projects answer `true` as well, so without that the text says that customers may see it if this is a service project.

The registry claims the delivery before calling Jira, so repeated calls add one comment. If Jira never confirms, the answer is `UNKNOWN_OUTCOME` and nothing is retried. One run can be added to one work item.

**Consent.** When a user has not yet allowed the app to act for them, Forge reports it as an error that must leave the function. Our error handling caught it before, which would have hidden the consent prompt. It now passes through.

## Evidence

A temporary function ran once on the demo site's Forge runtime (development 4.0.0, 2026-12-21 16:45 UTC). It used real Forge storage, a real Forge Invocation Token, and real cloud browser runs on our made-up supplier website. The callers were made up. The function and its skill were removed afterwards.

| Check | Result |
|---|---|
| Run a draft | `TEST_REQUIRED`, nothing started |
| Test PO-2002 with a wrong expected status | Verified run, test failed after 48 seconds, publishing refused |
| Test PO-2002 with the right values | Test passed after 23 seconds, then published |
| Another caller runs it through the agent path with PO-3003 | Verified "Delayed", 2027-01-08, after 25 seconds |
| A different caller reads that run | `RUN_NOT_FOUND` |
| Run with PO-9999 | Verified "nothing matches" after 20 seconds |

Unit tests cover used-up browser time, outages, late test results, repeated deliveries and unconfirmed Jira answers.

Still untested: Rovo calling these tools, the consent prompt, a real comment in Jira, and the page inside Jira. They need a signed-in person.

## Limits

- A published skill cannot be edited, retested or withdrawn, only deleted by its owner. New versions come later.
- Expected values must match exactly, including capitals and date format.
- Run records in Forge, including a test's expected values, are deleted after 30 days.
- The remote points at the development runtime. The manifest declares that it stores user data, because inputs and results are kept there.

## Fallback

If the runtime cannot be reached, tests and runs fail with `PROVIDER_UNAVAILABLE`. The library keeps working, and no skill changes its status.
