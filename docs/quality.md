# Quality, metrics and QA

> Engineering targets, metering, product metrics, reference workflows W1-W5, test matrix E01-E18. Part of the [SkillForge docs](README.md).

## 12. Performance, quality, observability and success metrics

### 12.1 Engineering targets and metering

Approved release target is ≥95% verified completion on a defined supported benchmark, with zero known false-success or unauthorized effects and no unresolved critical/high security findings. The v1 numeric timing/availability values below are planning targets to benchmark (not measured promises). Recalibrate based on provider data, record actuals and owner approval for changed release gates.

| Measure | Initial target / method |
|---|---|
| Supported workflow correctness | ≥95 verified correct completions / 100 eligible independent benchmark runs; count failed/timeout/partial/unknown in numerator exclusion but denominator; separately report human-blocked/outside-supported cases and all-run success. Zero false successes and policy bypass in negative tests. |
| Transfer | Different held-out inputs + layout/task variations; actual ground truth and supported site state; no hardcoded portal implementation. At least five reference workflow types. |
| Activation UX | Median ≤10 min active setup-to-tested-publish for authorized sample, measure user/auth wait separately. No code, no mandatory sales/tutorial/card. |
| Registry latency | P95 <2 s for typical tenant 100 skills, actual sample of 100+ queries; exclude initial auth, report duration and size. |
| Durable run acceptance | P95 <3 s start ack to run ID under reference load, asynchronous; measure queue wait separately. |
| Compile and run | P90 ≤90 s for supported 30 normalized-step compilation / typical 5–15-step lookup respectively, excluding logged human waits; report longer batch/write cases separately. |
| Runtime/budgets | Provisional 10-minute active run cap, 2 concurrent initial per tenant (configurable within provider/approved budgets); finite loop/depth/size/steps and retry caps established via V04/V12 and documented before release. |
| Availability/recovery | Pilot objective 99.5% control plane availability monthly, not SLA; separate provider/portal downtime; worker loss durable state, no duplicate writes; metrics and alert. |
| Accessibility | WCAG 2.2 AA target core screens, keyboard navigation/focus/semantic labels/contrast/announced status, manual and automated review. Reports gaps; critical inaccessible core task blocks release. |
| Safety and distribution | 0 known unverified success, secret leakage, unauthorized effect or cross-tenant access across security suite; resolve critical/high findings; fresh judge install, external reviewer smoke test. |

Meters per run/attempt: browser active/idle minutes, session concurrency, AI provider/model input/output or provider billed units, network/file/storage/requests, queue/workflow invocations, compile/test/repair and failed attempts. Reserve estimated budget atomically before dispatch and before additional costly steps; decrement quota by actual validated telemetry, reconcile duplicates and abandoned leases. Cap per tenant/client/skill, notify at configured threshold, fail safely at limit, no default overage. Prefer deterministic/semantic steps, small validated model for easy classification, more capable model only within authorized budget and data policy, cache reusable non-sensitive context, minimize screenshots, close idle browser, avoid sending unused DOM. User can see aggregate usage and cost estimate (not exact provider invoice); unit economics = total variable cost including failures/compilation amortized / verified production-like tasks. Choose free quota and operator maximum monthly budget using actual pilot P50/P90 and public pricing; no fabricated cost, plan, budget or commitment. Self-host users see own provider allowances and expenses.

Observability: correlation/request/run/attempt/effect IDs, sanitized state transitions, lease/queue depth, latency, misclassification, assertion failures, approval waits, revocation halt, data policy denials, provider outage, usage, delivery and expiry; alert on backlog, critical security, repeated failure and budget. No input/page content/credentials in analytics or error tracking. Usage events only declared properties. SLO/performance test environment documented, no marketing SLA before measurement.

### 12.2 Product metrics and validation

North-star metric: weekly distinct verified agent-executed business tasks per activated tenant. Activation = at least one published skill that passed distinct-input test. Count real agent-invoked production-like runs with all required assertions and delivered/available result; exclude tests/duplicates/retries/canceled/failures/unknown and trivial inflation. Separate new/returning tenant cohorts and tenants with eligibility limitations. Provisional product hypotheses from v1, not traction: ≥50% activation within 7 days of app open, ≥60% of activated tenants first agent run in 7 days, ≥80% drafts testable without technical locator editing, ≥40% eligible week-4 repeat use. Measure manual active time vs human active time including teaching/testing/oversight, net savings after five runs target; report actual sample size, distribution and failures. Safety guardrail zero known unauthorized effects, false success, secret leaks. Interview 8–12 small team operators/solo owners, observe at least 5 first-time teaches, 2–5 pilot tenants over 2–4 weeks in safe authorized data, validate repeat use and time/cost value. Research Marketplace native duplicates and external automation market; external competition a positive demand signal; avoid unsupported customer claims. No price, forecast or adoption promise without pilot.

## 13. Reference workflows and QA plan

### 13.1 Five reference workflows (real test applications, not hardcoded skill templates)

| Workflow | Demonstrate / test / verify |
|---|---|
| W1 Supplier order status | Record A in actual self-created/authorized portal; test B; Rovo uses Jira issue ID C, team/SOP policy context and actual C status/ETA. A missing ID or wrong returned ID must not be marked successful; attach verified evidence. |
| W2 Invoice creation | Demonstrate authorized disposable invoice workflow from extension or chat, infer customer/items/currency, preview effect and approve exact test write; verify new record/ID and values. Duplicate timeout cannot recreate; unknown status reconciled. No transfer of money. |
| W3 Customer support investigation | Use linked issue and permitted SOP plus alternate supplier/team applicability; discover skill or compose customer/order/status children; report partial status, write authorized Jira comment and configured action. Context changes selection; test actual graph query where available. |
| W4 Monthly report | Set date/time zone, iterate list within limit, extract/generate/download safe report, verify file checksum/type/period/records; event/schedule or explicit agent invocation, deliver approved artifact. Deny upload to unapproved destination; no hardcoded result. |
| W5 Approval-dependent operation | Test low/medium record update or authorized message/draft, pause for auth/approval, exact diff and one-use hash; deny/expire or changed input prevents effect; verify approved result, partial failure and resume. Human correction/retest shown. |

Use original mock business portals with dummy data and real browser navigation/form state/files. No fake screenshots masquerading as runtime, predetermined answer or per-portal hardcoded executor. Demonstrate both recorded and SOP/chat-based source; at least two distinct workflows created fresh without code/redeploy; benchmark ≥100 eligible held-out runs across five varieties, multiple valid/invalid values/layout variants, manual verification ground truth. Include distinct negative suite; track unable/blocked cases even when not eligible supported benchmark; report denominator, failure taxonomy, environment/provider and latency. Test independent fresh tenant with new user and agent; malicious content and auth tests. User agreed threshold ≥95%, stricter than v1.

### 13.2 Test matrix and release verification

| Test ID | Scenario and required result |
|---|---|
| E01 | Fresh install, new actor, extension pairing, W1 record A/test B/publish/run C from different device; real result and authorized Jira reference; original browser closed. |
| E02 | SOP/chat and collaborative exploration learns different workflow; asks missing info, user corrects safe step; valid test and publish; no auto code. |
| E03 | Unseen values, invalid/not-found/wrong record, substantial layout change; semantic fallback bounded, false result fails/repair draft, no mutation. |
| E04 | New published skill appears in real Rovo and authorized native/external MCP without redeploy; unauthenticated/other user cannot discover; external client can invoke. |
| E05 | Concurrent publication while running; original pinned version used; updated active version only new run; child version pinned; nested revocation stops future effects. |
| E06 | Scope/domain/permission revoke during queue or execution and after evidence; halt safely, prevent new effects, deny evidence, report completed. Cross-tenant IDs denied. |
| E07 | MFA/CAPTCHA/session expiry; pause, trusted one-time takeover/handback, no credential logs, expiry cleanup; unsupported challenge safe fail. |
| E08 | Medium/high effect, exact approval deny/expire/change hash/replay; no effect; true approved write independently verified, blocked critical/unknown. |
| E09 | Duplicate idempotency/event/callback, worker crash, uncertain write, concurrent agents same record; no duplicate known effect/issue comment, reconcile/review, safe lease and retry. |
| E10 | Compound skill with loop bounds and partial child failure; verified children retained, no rerun writes, scoped compensation only, nested ACL/loop/cycle guards. |
| E11 | Actual file download/generate/upload approved; content/type/size/hash validation; blocked malicious/macro/executable or destination; redacted evidence access expiry. |
| E12 | Provider/Atlassian outage, budget exceeded, active cancellation, idle waiting; explicit state, authorized fallback only, browser closed, no false success. |
| E13 | Jailbreak/page prompt injection, blocked redirect/DNS/SSRF, unauthorized graph data, secret typed, forged token/callback; all deny/sanitize before leak/effect. |
| E14 | A2A assignment, task ID/callback permissions, input/auth wait and expiry; actual verified Jira task result, independent writeback failure. Native Rovo fallback separate. |
| E15 | Confluence SOP change and conflict, graph actual approved query alters ranking, unauthorized source absent; Automation authenticated event dedupe/missing grant; no feedback loop. |
| E16 | Import malicious package, export secret-free portable skill, self-host Cloudflare fresh account and own resources, migration rebind/retest; uninstall cancels/revokes/delete/retention. |
| E17 | UI keyboard/accessibility, responsive review, locale/time zone, missing states, onboarding without card; no technical training; no leaked traces. |
| E18 | Fresh judge installation, Marketplace/extension store compliant build, public repo build/deploy docs, MCP reference client setup, exact supported capability evidence. |

Unit: domain schema, safe predicates, policy, role intersection, context ranking, output checks, capture redaction, hash, event/idempotency/lease, approval and state machine, lock arbitration, budgets, URL constraints, expiry. Provider contracts: actual Cloudflare Browser Run/Workers AI/D1/Queues/Workflows/Forge scopes and callback integration, plus fake instances and portable Node core. E2E: real browser, native Forge on fresh site, tenant denial, actual external client. AI eval: structured output validity, variable inference/transfer, ambiguity and injection, repair equivalence, model provider/cost comparison. Accessibility performance and recovery load; CI lint/typecheck/pnpm unit/contract/eval and staged integration; audit vulnerabilities and dependency licences; no public secrets; manual usability and independent review. Test report includes exact versions/date, pass/fail by SF-ID, reference fixture, actual observations, unsupported capabilities and blockers. No release on unresolved critical/high security or reproducible false-success.
