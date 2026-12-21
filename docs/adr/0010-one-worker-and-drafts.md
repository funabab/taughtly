# 0010: One worker for runs and recordings, and recordings as skill drafts

- Status: accepted. The path from a real recorder connected in Jira is still open.
- Date: 2026-12-21
- Affects: SF-06, SF-08, SF-11, V01, V05

## Context

Cloud runs ([ADR 0006](0006-cloud-runs.md)) and the recorder ([ADR 0008](0008-capture-extension.md)) were built apart, each with its own Worker and its own check of the Forge token. Every remote in the Forge manifest is something an administrator must accept, and a second one later asks for consent again.

## Decision

**One Worker, one remote.** One Worker serves `/v1/runs` and `/capture`. Runs and recordings keep separate D1 databases. The manifest has one remote, `taughtly-api`.

**One token check.** `packages/adapters` holds the only check of the Forge token, with the strictest rule of each earlier version: signature, issuer, app, an age of at most five minutes, and a real installation ID. Recordings also need the person in the token. The development signing key can start runs in separate `development:` tenants, and never works for recordings.

**Recordings open in the skill form.** The page reads the recording, because only its requests name the person. A Forge function compiles it and stores nothing. The compiled skill then fills the normal form, so everything stays editable.

**Every question needs an answer.** Each open question is a statement in the form with a checkbox. It goes away when an edit settles it, and needs a new tick when an edit changes it. The draft cannot be saved, and so cannot be tested, while one is open. A recording without a draft shows why, not an empty form. The form does this check. The registry does not store the questions, and still requires a passed test before publishing.

**What the form cannot hold.** The form reads all results after the last step. A result marked earlier becomes a question.

## Evidence

- Two recordings made by the extension on our sample website compile, open in the form, and save. This used the real page code with a stand-in for Jira.
- Those recordings showed that the compiler opened the result page again after the click, without the order number. That is fixed, with tests.
- Both drafts, exactly as the form saves them, then ran in the real cloud browser (2026-12-21 17:01 UTC). "Look up an order" was recorded with PO-1001 and returned "Delayed" for PO-3003 after 11 seconds. "Read a report" returned "Return report" after 32 seconds, including a wait for the first run.
- The recorder's release zip sent both recordings to the deployed Worker. Its connection code was written to the database directly, because only Jira can ask for one.
- The deployed Worker passes the `denied` checks. A recording request with the development key gets `401`.

Still untested: a recorder connected with a code from real Jira, and opening that recording there.

## Consequences

- A fault in one part of the Worker can stop both. Splitting it later needs a new remote and new consent.
- A recording above Forge's request limit of about 500 KB cannot open as a draft. The recorder allows 512 KB, and a normal recording is a few KB.
