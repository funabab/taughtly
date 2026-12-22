# 0014: Edit a published skill, publish a new version and roll back

- Status: accepted
- Date: 2026-12-22
- Affects: SF-12, SF-13, SF-15, SF-38, Q14, Q19, Q85

## Context

The owner approved editing on 22 December 2026: a person opens a published skill, changes its name, description, inputs, steps or expected results, tests the change and publishes it as the next version. They can compare versions and roll back. Until now a contract could not change after saving ([ADR 0005](0005-forge-skill-registry.md), "Limits").

The rules come from the owner and from section 7.4 of the [skill specification](../skill-spec.md): published versions are immutable, a new version needs its own passed test (Q19), Rovo and MCP run the current version, every run records its version, a new run never switches version mid-way (Q85), and a rollback goes only to a version that already passed its test.

## Decision

**One skill record, a pointer and a pending edit.** The existing `skill` entity stays the one place that says what runs. Its `contract`, `contractHash` and `test` are the current version, so discovery, details and `run-skill` are unchanged and always see the current version. Two optional fields are added, so records saved before this still read:

- `nextVersion`: the edit in progress for a published skill, with its own contract, hash and test. Only the owner sees it. Agents never see or run it.
- `history`: what happened to the current pointer, newest last: `published` or `rolled_back`, the version, its hash, the account that did it and when. At most 50 entries.

**Published versions are kept in their own entity.** Each published contract is written once to a new `skill-version` custom entity, keyed `skillId:versionId`, with the passed test that let it out and who published it. Nothing ever updates a row there. A skill keeps at most 20 published versions, so deleting a skill and all its versions fits one 25-operation transaction ([Forge limits](https://developer.atlassian.com/platform/forge/limits-kvs-ce/)).

**Editing.** The edit form is the create form, filled from the current contract. Fields the form does not show, such as POST lookups and checks it cannot draw, are kept as they were if they still make sense.

- A draft that was never published is changed in place. It was never a version anyone could run. Its test goes back to untested.
- A published skill gets a `nextVersion` with the next number (v2, v3 …). Saving again replaces that pending edit, never a published version. The current version keeps running meanwhile.

**Testing.** "Test" on a published skill with a pending edit tests the pending edit. The verdict is saved on whichever contract matches the run's exact hash, so a test of v2 can never count for v1, or the other way round.

**Publishing.** Publishing a pending edit needs a passed test of its exact hash. One transaction writes the new version row and moves the pointer, checked against the revision the person saw. Skills published before this have no version rows: the first new publish writes the old contract as v1 in the same transaction.

**Rolling back.** The owner picks an earlier published version. The pointer moves to that row's contract, hash and test in one checked write, and `history` records who and when. No new test is needed, because the row holds the passed test of that exact hash. A pending edit is kept. The next edit gets a new number, so numbers are never reused.

**Runs.** A run already stores `versionId` and `contractHash`, and the runtime receives the whole contract when it starts, so a run that started on v1 finishes on v1 even if v2 is published meanwhile. The run report and the agent's `get-skill-details` and `discover-skills` answers name the version.

**Comparing.** The page compares any two versions, or the pending edit with the current one, by name, description, inputs, steps and results, in plain words. It runs in the browser from the stored contracts.

**Who.** Only the owner can edit, publish or roll back, as before; roles and grants are still not built. Anyone who can see a published skill can see its versions and history.

**No new scopes.** The change adds one custom entity to the manifest and resolver functions behind the existing page.

## Evidence

Checked on 2026-12-22 on the development site (Forge development 7.1.0), with a throwaway skill "Versions test: order status" against supplier-demo.devfunsho.me. Three real cloud browser runs in all.

1. Made the skill, tested v1 with PO-2002 (passed: In transit, 2026-12-29) and published v1.
2. Edited it: new name and the "Expected delivery" result removed. The library showed "v2 in progress" while v1 stayed current. Tested v2 with PO-3003 (passed: Delayed). The versions page listed the changes in plain words ([screenshot](../agents/evidence/skill-versions-1-v2-tested.png)).
3. Published v2. History: "Published v2 in place of v1".
4. Asked Rovo to run the skill for PO-3003 and say which version ran. It answered "Delivery status: Delayed … Version v2 of the skill ran", read at 13:08 UTC ([screenshot](../agents/evidence/skill-versions-2-rovo-v2.png)).
5. Rolled back to v1 with no new test. The page said "v1 is current again" and history recorded who and when ([screenshot](../agents/evidence/skill-versions-3-rolled-back.png)).
6. Deleted the test skill.

Unit tests cover the same flow with an in-memory store, plus the refusals (stale revision, unchanged edit, untested or stale test, 21st version, rolling back to the current or an unknown version) and the legacy v1 backfill.

## Consequences

- At most 20 published versions per skill. The 21st is refused with `QUOTA` and the person is asked to delete and recreate, which is rare for a lookup.
- History is capped at 50 entries; older entries drop off. The version rows themselves stay until the skill is deleted.
- Rolling back does not re-check the website. If the site changed since, the next run fails with its own error, as any run would.
- The library lists skills through a Forge index, which is eventually consistent, so a skill just published can take a reload to appear. This was true before this change.
- Roles, admin approval and an audit export are still not built (SF-56). When they are, `history` is the source to copy from.
