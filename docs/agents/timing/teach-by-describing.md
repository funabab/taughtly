# Timing log: teach a skill by describing it

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T10:52:29Z | |
| 2. Design decided | 2026-12-22T10:55:09Z | Reading the registry, runtime and practice site. No Rovo or API lookups needed yet. |
| 3. Code written | 2026-12-22T11:02:07Z | One htmlparser2 API lookup in Context7. Two type fixes for `exactOptionalPropertyTypes` and a union `Omit`. Reusing the practice site's own handler as the test fixture saved writing HTML by hand. |
| 4. Automated tests green | 2026-12-22T11:04:01Z | `forge lint` refused an action description over 255 characters; shortened it. `pnpm check` and `pnpm test:e2e` (1.2 min) passed first time after that. |
