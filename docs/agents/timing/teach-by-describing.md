# Timing log: teach a skill by describing it

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T10:52:29Z | |
| 2. Design decided | 2026-12-22T10:55:09Z | Reading the registry, runtime and practice site. No Rovo or API lookups needed yet. |
| 3. Code written | 2026-12-22T11:02:07Z | One htmlparser2 API lookup in Context7. Two type fixes for `exactOptionalPropertyTypes` and a union `Omit`. Reusing the practice site's own handler as the test fixture saved writing HTML by hand. |
| 4. Automated tests green | 2026-12-22T11:04:01Z | `forge lint` refused an action description over 255 characters; shortened it. `pnpm check` and `pnpm test:e2e` (1.2 min) passed first time after that. |
| 5. First dev deploy | 2026-12-22T11:07:03Z | The other thread's branch was not pushed, so I merged its local branch. It had also taken ADR 0011, so mine became 0012, and 3 merge conflicts needed fixing. Worker deploy took about 25 s, Forge build and deploy about 1 min. |
| 6. First passing draft end to end | 2026-12-22T11:11:54Z | Rovo first called the action with an empty example, so the action asked for one: one extra chat round. Each Rovo action shows a confirm card that needs a click. Typing went into Jira's command palette once until the chat box had focus. |
| 7. PR opened | 2026-12-22T11:20:03Z | Writing up the evidence, the ADR results and the PR body. Cleaning up the test skills in the app came first. |
