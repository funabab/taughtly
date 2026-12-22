# Timing log: scheduled checks

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T12:52:12Z | |
| 2. Design decided | 2026-12-22T12:54:03Z | Reading the add-result path, the worker's browser budget and issue #15. Three Forge doc lookups: scheduled trigger intervals, offline impersonation, and the scope for `mypermissions`, which turned out to need a new scope (`read:jira-work`). |
| 3. Code written | 2026-12-22T12:58:47Z | The comment code assumed the person in session, so it had to take a named account for offline impersonation. Small fixes: a helper put in the wrong file, an extra block left by a scripted edit. |
| 4. Tests green | 2026-12-22T13:00:40Z | One new test was wrong: it created the check after the first slot. `pnpm check` passed after that fix. `forge lint` asks for a major-version approval because the scopes changed. `pnpm test:e2e` was not run because the website did not change. |
| 5. First dev deploy | 2026-12-22T13:01:43Z | No unmerged `origin/m1/*` branches at the time. The install needed `forge install --upgrade` for the new scope. |
| 6. Real check passed | 2026-12-22T13:27:32Z | A comment from the 13:09 UTC slot was posted at 13:11:09. Most of this phase was waiting for the slot and the next 5-minute trigger. The first schedule saved 08:00 because the automated fill of the time box never reached React; I deleted it and typed the time. Another thread deployed development at 13:05 without this work, so I merged `m1/skill-versions` (3 conflicts, plus their ADR 0014), ran `pnpm check` again and redeployed at 13:17. Finding the comment took a Jira API read, because my log watcher looked for log events that a successful run does not write. |
| 7. PR opened | 2026-12-22T13:30:39Z | Writing the ADR evidence, covering the owner's name in the screenshot, and this log. |
