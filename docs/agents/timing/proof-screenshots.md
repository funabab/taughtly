# Timing log: proof screenshots

| Phase | UTC | Notes |
|---|---|---|
| 1. Start | 2026-12-22 10:52:13 | |
| 2. Design decided | 2026-12-22 10:54:48 | Read ADRs 0006 and 0009 and the run path. Checked R2 (enabled, not used) and looked up D1 limits, Playwright screenshot options and Forge image permissions. |
| 3. Code written | 2026-12-22 10:58:42 | |
| 4. Automated tests green | 2026-12-22 11:01:27 | `pnpm check` and `pnpm test:e2e` (30 passed, 2 skipped) pass. New `proof` suite in verify-runs passed against `wrangler dev` with local Chrome (2 local browsers, 0 cloud minutes), and so did `core`. Lost a few minutes to a local secrets file whose JSON quoting wrangler did not unescape, and to two formatter rounds. |
| 5. First dev deploy | 2026-12-22 11:03:31 | Worker `taughtly-dev-runs` version `e280c471` (migration 0002 applied, `PROOF_LINK_KEY` set), Forge development 6.0.0, upgraded on one-atlas-i6j6e. The new image permission made Forge ask for a major-version approval, and the site install needed `forge install --upgrade`: two extra commands, about a minute. |
| 6. Real end-to-end check | not passed (2026-12-22 11:04:15) | Blocked: the demo site's Atlassian session in Chrome had expired (login page). Stopped as instructed, about 1 minute after starting. No cloud browser minutes used. |
| 7. PR opened | 2026-12-22 11:04:26 | Opened with the end-to-end check still pending. |
| 6b. Real end-to-end check passed | 2026-12-22 11:27:16 | Second attempt, started 11:20:46 after the session was restored, against Forge development 6.1.0 and Worker `5c05d417`, both deployed by the teach-by-describing thread (no redeploy by me). Rovo on SECOPS-165 answered with a proof link that opened the supplier page showing PO-3003 Delayed; Add result wrote an internal note with the link; a skill test in the app showed the picture. Rovo's confirm step and each cloud run took about a minute, which was most of the time. 2 cloud browser runs used. |
| 8. Evidence added to the PR | 2026-12-22 11:27:45 | Four screenshots with the owner's name and avatar covered, this log and the ADR evidence. |
