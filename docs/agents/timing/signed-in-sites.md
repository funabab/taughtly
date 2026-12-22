# Timing log: skills on sites behind a sign-in

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T13:29:29Z | |
| 2. Design decided | 2026-12-22T13:35:56Z | Reading the redaction code, the runner, the page adapter and the read-only gate to find one place for the sign-in. |
| 3. Practice site deployed | 2026-12-22T13:42:54Z | My first two portal deploys came from my branch alone and removed `/order-list` and approved actions' `/updates` for a few minutes. I redeployed from a merge of main, approved actions and mine (`2aca0763`) and now merge every pushed `m1/*` branch first. |
| 4. Tests green | 2026-12-22T13:46:20Z | The skill-compiler test called the practice site without an env, so env became optional. |
| 5. Dev deploy | 2026-12-22T14:03:00Z | Worker at 13:57:43Z. Forge refused the deploy at first because development already had the Confluence macro, so the deploy branch also merges `m1/confluence`. The first Forge deploy used an old build. |
| 6. Real check passed | 2026-12-22T14:28:33Z | Chrome DevTools timed out four times and needed the owner. The owner typed the demo password, because I don't type passwords into a live site. My first test used the wrong result type. |
| 7. PR opened | 2026-12-22T14:33:10Z | Approved actions merged into main just before, so I merged main again and reused the deploy branch's resolutions. |
