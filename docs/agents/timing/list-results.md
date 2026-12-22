# Timing log: lists and tables as results

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T12:52:38Z | |
| 2. Design decided | 2026-12-22T12:54:35Z | Reading the contract, runner, page adapter, registry and form code to see where a list must pass through. |
| 3. Code written | 2026-12-22T13:05:25Z | The list touches every layer: contract rules, the in-page table reader, the runner, test judging, the Rovo answer, the ADF and service-desk notes, the form, the run panel and the practice site. |
| 4. Tests green | 2026-12-22T13:06:51Z | A few type and Biome fixes. Local `verify-runs --suite lists` then needed the dev JWKS variable and local D1 migrations. Running its cases in parallel timed out local Chrome, so they run one after another. |
| 5. First dev deploy | 2026-12-22T13:19:22Z | Two other branches had deployed to Forge development and not merged into main yet (scheduled checks with a new scope, skill versions), so `forge lint` asked for a scope change until I deployed from a merge of all of them. That meant five merge conflicts. The practice site gave "Page not found" for about 30 seconds after its deploy. |
| 6. Real check passed | 2026-12-22T13:41:00Z | Rovo's first table had its columns in alphabetical order because Forge storage sorts object keys, so I added `column_order`, redeployed and made v2. The approved-actions branch then redeployed the practice site without `/order-list`, so the v2 test hit HTTP 404 until I redeployed the site with both branches' pages. Four cloud runs in all. |
| 7. PR opened | 2026-12-22T13:45:24Z | Merging main again (scheduled checks had landed) and writing the ADR, evidence and PR text. |
