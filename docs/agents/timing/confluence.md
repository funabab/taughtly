# Timing log: Confluence live answers

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T13:27:06Z | |
| 2. Design decided | 2026-12-22T13:31:00Z | Checking that the demo site has Confluence, and reading the Forge docs on macros and multi-product compatibility. These showed a shared installation and storage, no new scopes, and the paid-only Marketplace rule. |
| 3. Code written | 2026-12-22T13:34:30Z | Choosing how the macro and its custom configuration share the Jira page's Custom UI resource. |
| 4. Tests green | 2026-12-22T13:36:54Z | Unit test field titles, and Biome formatting. |
| 5. First dev deploy | 2026-12-22T13:50:51Z | The slowest phase. Three in-flight branches were deploying to development at the same time. List-results and approved-actions conflicted in 13 files. Then approved-actions deployed a storage attribute it had not pushed, so every other deploy failed with "Failed to validate custom entities" until it pushed. The ADR moved to 0017 because 0015 and 0016 were taken. |
| 6. Real check passed | 2026-12-22T13:54:30Z | `forge install -p confluence`, then one cloud run. Publishing the page needed a second click on Update. |
| 7. PR opened | 2026-12-22T13:55:21Z | Writing the evidence, timing and PR text. |
