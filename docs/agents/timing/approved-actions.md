# Timing log: actions with approval

| Phase | UTC time | What slowed it down |
|---|---|---|
| 1. Start | 2026-12-22T12:58:43Z | |
| 2. Design decided | 2026-12-22T13:02:15Z | Checking how Forge Invocation Tokens differ between UI calls (with a principal) and Rovo, MCP, schedule and Automation calls (without), because the approval rule rests on that difference. |
| 3. Code written | 2026-12-22T13:20:00Z (about) | The change crosses every layer: contract rules and the change plan, the approval hash, the D1 approval store, the worker's approval and run checks, the runner's checks before the submit, the request gate, the Forge change requests and Rovo action, the approval card and the practice site's form. |
| 4. Tests green | 2026-12-22T13:21:07Z | A capture test that is flaky under load needed a rerun. |
| 5. First dev deploy | 2026-12-22T13:38:16Z (worker), 13:39:26Z (Forge) | Two rounds of merge conflicts with list results (13 files, both features kept) and one with scheduled checks. The ADR number moved to 0016 when list results took 0015. |
| 6. Real check passed | 2026-12-22T13:52:00Z (Rovo answer), cleanup 13:54:37Z | The other thread deployed the practice site twice without `/updates`. One run got a 404 before it opened the page, and one got a 404 after sending, which ended as needs review, as it should. I redeployed the site with both pages. Forge refused the change request entity with undeclared attributes, so I wrapped it in a declared `record` attribute. The new attribute took about two minutes to be accepted after the deploy. Four cloud runs in all. |
| 7. PR opened | 2026-12-22T14:04:17Z | Merging confluence, demo clips and signed-in sites into a deploy-only branch before the final deploy. The signed-in-sites thread had already resolved the shared runner, gate and portal conflicts on its deploy branch, so I reused that resolution. Its tests needed the new page methods and the options form of `runSkill`. The merge also showed that a changing skill could include a sign-in step, so the deploy branch refuses that, and this branch notes it for whichever lands second. |
