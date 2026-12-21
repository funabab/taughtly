# 0008: Capture extension, pairing and recording storage

- Status: accepted. A real code from Jira and the Edge browser are still untested.
- Date: 2026-12-21
- Affects: SF-04, SF-05, SF-06, SF-54, V02, A04

## Context

People teach a skill by doing the task once in their own browser. The recorder must be useful on its own, ask for as little access as possible ([Chrome Web Store policy](https://developer.chrome.com/docs/webstore/program-policies/policies)), and never carry a shared secret. Its recordings must reach the verified person in Jira who made them.

## Decision

**Access.** The manifest asks for `activeTab`, `scripting`, `sidePanel` and `storage`. Sites are optional permissions, requested one at a time at Start and given back when recording ends. Only https sites can be recorded. Incognito is not allowed.

**Capture.** A page script reports trusted clicks, typing, choices, page changes and marked results from one tab. It stops on sign-in pages and while a password box is visible. Sign-in pages, frames, new tabs and other sites leave a marked gap, never a guess. Each step names the nearest titled section, because two forms on a page can have identical controls.

**Marking a result.** A skill needs a marked result, so the panel asks for one as soon as a result page opens. Every attempt gets a visible answer: the saved value, or the reason nothing was saved. Several values at once are refused rather than guessed. Review can go back to the page and continue the same recording while its tab is open. Sending without a result takes a second press.

**Redaction.** Card numbers, keys, email addresses, phone numbers and query values are covered in the page, before a step is stored. The worker scans again and refuses a recording that still holds a secret. Pattern matching can miss things, so the person reviews every step first.

**One reviewed document.** Steps stay in the browser session until the person presses Send, then arrive as one recording. [api.md](../api.md) describes `capture.start/append/stop` with a recording lease. Sending steps as they happen would put them on the server before anyone had reviewed them, so there is no lease. **This differs from the PRD wording and needs the owner's confirmation.**

**Pairing.** Jira shows an 8-character code that works once, for 5 minutes. The recorder swaps it for a 24-hour token bound to its own extension origin. The worker stores only SHA-256 hashes, and allows 10 attempts a minute per address. Either side can end the connection. The worker trusts a Jira caller only after checking the signature, issuer, app and expiry of the [Forge invocation token](https://developer.atlassian.com/platform/forge/remote/essentials/).

**Storage.** Recordings and pairings live in their own D1 database, scoped to installation and person. Recordings are deleted after 7 days and ended pairings after 30. D1's [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) can restore deleted rows for a further 7 days on the Workers Free plan and 30 on Paid.

**Without Jira.** Recording, review and Copy work without pairing.

## Limits

- 500 steps, 10 sites and 512 KB for each recording.
- Not recorded: embedded frames, closed shadow roots, browser dialogs, file names, and values set by a script or by the browser's autofill.
- The API address is built into the extension, so a new address needs a new release.
- **CPU.** Workers Free allows [10 ms of CPU for each request](https://developers.cloudflare.com/workers/platform/limits/#cpu-time). Sending measured 11 ms for 10 steps, 19 ms for 100, and 52 to 74 ms for 500. All succeeded, but Cloudflare may refuse them under load. If so, the steps stay in the browser and sending again is safe. Production use needs Workers Paid, a cost for the owner to approve ([#17](https://github.com/funabab/taughtly/issues/17)).

## Evidence

2026-12-21, macOS, Google Chrome 159.0.8154.112 and Playwright's Chromium.

| Check | Command | Result |
|---|---|---|
| Capture, review, send and seven negative tests, against the real worker code with a local database | `pnpm exec playwright test --project=extension` | Pass in both browsers |
| The release zip records two tasks on a public site and sends them to the deployed worker; both compile to drafts | `LIVE_ZIP=<zip> pnpm exec playwright test --project=extension live.spec` | Pass in Google Chrome |
| The Jira view gets a code, shows the recorder and disconnects it | `forge-panel.spec`, with a stand-in for Jira's bridge and a test signing key | Pass, **simulated Jira** |
| Two builds of the zip are identical | `pnpm zip` twice, compare SHA-256 | Same hash |

In the live check the pairing code was written to the database by the test, because no signed-in Jira session was available. Chrome's own permission prompt cannot be pressed by a test, so access was granted on `chrome://extensions` first.

Untested: a code from real Jira, a person pressing Chrome's permission prompt, Microsoft Edge, Windows.

## Consequences

- The recorder never holds a shared secret, and a stolen token expires within a day.
- If Forge Remote is unavailable, people can still record and copy steps, then paste them as a written procedure.
