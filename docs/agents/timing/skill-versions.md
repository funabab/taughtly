# Timing log: edit a skill and publish version 2

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T12:52:24Z | |
| 2. Design decided | 2026-12-22T12:54:13Z | Reading the registry, runs, store and form code. One Forge docs lookup for transaction and value-size limits, which set the 20-version cap. |
| 3. Code written | 2026-12-22T13:01:42Z | The edit form had to keep parts it does not show (field extras, extra checks, lookup requests), and the plain-words diff needed a step-matching pass. |
| 4. Tests green | 2026-12-22T13:03:30Z | Worktree had no installed dependencies, so the first `pnpm check` failed until `pnpm install`. A few Biome and type fixes. |
| 5. First dev deploy | 2026-12-22T13:06:01Z | The scheduled-checks thread had deployed new scopes from an unpushed branch and taken ADR 0013, so `forge lint` asked for scope approval. Renamed this ADR to 0014 and deployed from a local merge with that branch (three keep-both conflicts). |
| 6. Real check passed | 2026-12-22T13:09:15Z | Rovo asked for the order number before running and needed the confirm card clicked. The library needed a reload after publishing (index lag). Three cloud runs. |
| 7. PR opened | 2026-12-22T13:13:29Z | Writing the evidence, timing notes and PR text. |
