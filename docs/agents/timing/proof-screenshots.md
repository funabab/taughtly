# Timing log: proof screenshots

| Phase | UTC | Notes |
|---|---|---|
| 1. Start | 2026-12-22 10:52:13 | |
| 2. Design decided | 2026-12-22 10:54:48 | Read ADRs 0006 and 0009 and the run path. Checked R2 (enabled, not used) and looked up D1 limits, Playwright screenshot options and Forge image permissions. |
| 3. Code written | 2026-12-22 10:58:42 | |
| 4. Automated tests green | 2026-12-22 11:01:27 | `pnpm check` and `pnpm test:e2e` (30 passed, 2 skipped) pass. New `proof` suite in verify-runs passed against `wrangler dev` with local Chrome (2 local browsers, 0 cloud minutes), and so did `core`. Lost a few minutes to a local secrets file whose JSON quoting wrangler did not unescape, and to two formatter rounds. |
