# Decision register

> Confirmed owner decisions Q01-Q99. Part of the [Taughtly docs](README.md).

## 19. Decision register — confirmed Q01–Q99

This is the traceability record of the owner's answers across eight rounds. “Confirmed” means the owner agreed to the recommendation except where their explicit alternative is reflected. Numbering preserves the asked questions, including the user's repeated final confirmations. Implementation details newly specified to make tests executable (schemas, adapter allocation, benchmark sample size and provisional caps) are proposed engineering design/validation gates, not claims of proven platform behavior. No ACP, Turbo, Redis/PostgreSQL or video-import baseline is implied. The last round additionally mentioned large website changes, nested asset revocation, multiple agents modifying the same resource and composed workflow failures; these are addressed in Q04/Q16–18/Q28–30/Q85–93 and sections 5–8.

### Round 1 — Vision and scope

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q01 Scope | Browser workflows first; expand APIs, desktop and other environments later. | 1–3, SF-59 |
| Q02 Teaching methods | Browser capture, written SOP, conversational instructions, multiple demonstrations, optional locally transcribed voice; exclude uploaded recordings and Loom import initially. | 4, 7; SF-05/07/35/36 |
| Q03 Execution vs generation | Generate portable skills and hosted execution; both models. | 7.6, 8–10; SF-30/49 |
| Q04 Intelligence | Bounded flexible adaptation on reasonable interface changes, not unrestricted objective autonomy. | 7.5, 8; SF-17/23 |
| Q05 Recording infrastructure | Cost-efficient cloud automation, no permanent interactive browser; extension separation clarified Q11, vault for credentials. | 5, 10; SF-04/05/47 |
| Q06 Actions | Broad legitimate business operations progressively supported; critical risk restricted. | 5.3, 7.3; SF-22/45 |
| Q07 Atlassian dependency | Atlassian-first with compatible external agents, not exclusive. | 1, 9; SF-24/25/49 |
| Q08 Agents | Support as many compatible agents as feasible, initially Rovo, Claude Code, Codex, OpenClaw examples; protocol decision Q21 supersedes initial ACP thought. | 9.3, V08 |
| Q09 Audience | General business teams including solo entrepreneurs and AI-first/operations teams, not industry-limited. | 2, 4 |
| Q10 Scope strategy | Complete long-term vision specified; sequential milestones and release cut, no deadline compromise. | 3, 15, 18 |

### Round 2 — Teaching and skill lifecycle

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q11 Separate recording/execution | Chromium extension for recording, on-demand authorized remote headless execution; original browser can close; local later. | 4, 7, 10; SF-04/05/17 |
| Q12 No-recording creation | Draft from instructions and bounded exploration agent; preferred guided automatic exploration with questions. | 7.4; SF-35/37 |
| Q13 Guide agent | See status/preview, pause, temporary human takeover, correct, resume, learn via draft; secrets excluded. | 4, 5, 8; SF-37 |
| Q14 Edit | Natural language, step editing, visual selection, partial re-record, version history, structured advanced editor; no arbitrary hosted executable code. | 7.4; SF-09/10 |
| Q15 I/O | Infer automatically, user marks/corrects variables/constants/results, test distinct inputs. | 7.1/7.4; SF-08/11 |
| Q16 Logic | Conditions, bounded loops/list iteration, alternate outcomes, nesting progressively. | 7.3/8; SF-41/42 |
| Q17 Composition | Reusable existing skills as building blocks, pinned dependencies and typed mapping. | 7.5; SF-42 |
| Q18 Self-improvement | Configurable per-skill repair autonomy, default propose/review/test; only equivalent changes auto-publish when permitted and verified. | 7.5; SF-39 |
| Q19 Testing | Mandatory validated test for autonomous publication; drafts save/share, dry-run vs real approved test distinct. | 7.4; SF-11/12 |
| Q20 Portability | Canonical portable package with JSON, SKILL.md, schemas/resources and optional distinct formats; no secrets. | 7.6; SF-30 |
| Q21 Protocol | Independent core; MCP first, ACP excluded; A2A where Atlassian connector needs it, portable files/API. | 9; SF-25/27/49 |

### Round 3 — Intelligence and execution

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q22 AI use | Hybrid deterministic first, model as needed for interpretation/adaptation. | 7–8; SF-17/23/47 |
| Q23 Execution agent | Hosted specialized execution delegation primary plus external portable independent execution. | 9–10; SF-30/49 |
| Q24 Missing data | Authorized source, approved default, ask agent/user, pause/resume; never invent. | 7.1/8; SF-16/21 |
| Q25 Verify | Real expected output, state/confirmation/API where available, custom checks, AI interpretation and human ambiguity; high effect independent proof. | 7–8; SF-18/19 |
| Q26 Autonomy modes | Manual, assisted, autonomous, scheduled, event-driven subject to policy. | 5/8; SF-22/43 |
| Q27 Proactive execution | Schedules, configured task/event/webhook trigger and notifications; agent-invoked primary. | 8/9.5; SF-43/50 |
| Q28 Failure | Bounded recovery/checkpoint/retry/alternate/human intervention; report actual partial/unknown and propose repair; no uncertain write rerun. | 8; SF-20/48 |
| Q29 Parallel/batch | Queued batches, concurrency, priority, grouped cancel/resource caps. | 8; SF-44/47 |
| Q30 Learn from history | Authorized in-tenant execution patterns/repair/reliability, no cross-tenant private training without explicit consent. | 7.5; SF-39/46 |
| Q31 Model provider | Provider-neutral, managed zero-config first, BYOK, approved additional local/native models later. | 10; SF-55 |
| Q32 Cost aware | Deterministic first, model routing, minimal context, on-demand/close idle, budget/caching/usage. | 8/10/12; SF-47 |
| Q33 Suggest skills | Authorized failed discovery/run history → teach suggestions, no hidden monitoring. | 7.5/9; SF-46/52 |

### Round 4 — Atlassian and interoperability

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q34 Products | Jira, Confluence, Rovo, Teamwork Graph and Atlassian Automation priority; JSM later, Loom/Bitbucket future. | 3/9; SF-24–29/50 |
| Q35 Interface | Forge native primary plus companion for extended functionality. | 4/10; SF-01/54 |
| Q36 Jira representation | Central agent, work-item skill selection/recommendation, approved configurable groups if supported. | 9.1/9.4; SF-24/26/52 |
| Q37 Jira depth | Authorized task/comments/attachments/links, progress/evidence, result fields/transitions/follow-up when configured; no auto-close by default. | 9.4; SF-26/51 |
| Q38 Confluence | SOP generation, context, human-readable doc, change detection/review, reporting; no silent update. | 9.5; SF-28 |
| Q39 Rovo teaches | Can request creation/explore/test and publish approval via same lifecycle. | 9.2; SF-24/35 |
| Q40 Teamwork Graph | Material context-aware selection/validation via actual supported query, not superficial bonus. | 9.5; SF-29/V07 |
| Q41 MCP exposure | Generic native/external tools and managed external dynamic per-skill tool exposure; no redeploy. | 9.2–3; SF-25/49 |
| Q42 External context | Scoped skill CRUD/execution with authorized relevant Jira/Confluence context and result, never unrestricted org proxy. | 5/9.3; SF-49/26 |
| Q43 Automation | Configured supported triggers/results, event auth/dedupe and policy. | 9.5; SF-50 |
| Q44 Collaboration | Shared library/collections/owners, collaboration/review/comments/duplicate/projects, solo simple. | 4; SF-38 |
| Q45 Community | Public skill templates, verified metadata/version/customization, ratings/possible paid later; untrusted import and local validation. | 7.6/16; SF-40 |

### Round 5 — Infrastructure and open source

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q46 Stack | TypeScript, pnpm workspaces no Turborepo; TanStack Start + oRPC, React/Tailwind/Shadcn, Forge, Playwright, Cloudflare-native D1/KV/services, Zod/testing. No Next/Nest/Postgres/Redis baseline. | 10 |
| Q47 Hosting | Cloudflare-first serverless with Forge, provider-neutral core, no unnecessary microservices. | 10; V04/V10 |
| Q48 Budget | Use public Cloudflare costs and aggressive optimization; no fixed dollar cap given. Measure actual consumption; owner approve operator ceiling before public scaling. | 10.2/12/V12 |
| Q49 Browser | Cloudflare Browser Run initially, pluggable provider/self-host alternatives. | 10; V03 |
| Q50 Extension | Chromium Chrome/Edge first; compatible browsers test; Firefox/Safari later. | 4/7; SF-05/A04 |
| Q51 Capture | Structured interaction/DOM semantic/navigation/limited network metadata, sanitized screenshots and markers, no video or secret capture. | 7.4; SF-05/06 |
| Q52 Voice | Optional client-side Whisper-class transcript, no server audio, user edits; performance spike. | 7.4; SF-36/V13 |
| Q53 AI | Workers AI first; reliable approved external providers and BYOK, provider-role abstraction, benchmark actual models. | 10.1/12; SF-55/V05 |
| Q54 Data | Forge control registry + Cloudflare remote runtime/D1/KV/R2/vault; authoritative split, no duplication. | 10.4 |
| Q55 Live execution | Status, sanitized preview and temporary takeover only when needed; no continuous live feed by default. | 5/8/10; SF-37 |
| Q56 Self-host/portability | Deploy to Cloudflare button objective, own resources, no hard lock-in, future Node/local deployment; validated separate Forge setup. | 10; SF-53/59/V10 |
| Q57 Repo | Modular monorepo, DRY, single shared contracts and core, pnpm only; no unnecessary separately deployed services. | 10.6 |
| Q58 Open source | Entire codebase open source, no sensitive information; licence selected Q73. | 16; SF-58 |

### Round 6 — Security and governance

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q59 Identity | Atlassian login initially, linked independent identities later; no separate signup. | 4/5; SF-01/54 |
| Q60 Workspace | Installation boundary, personal/project/team within, later independent identity. | 5/10 |
| Q61 External login | Public, authorized interactive/cloud session, encrypted reuse, vault, OAuth/API key/service account progressively; never agent secrets. | 5.2; SF-04/33 |
| Q62 Share connections | Personal/team/workspace grants without disclosing credentials. | 5.2/10.4 |
| Q63 Granular roles | RBAC plus resource operations; solo owner simple. | 5.1; SF-03/56 |
| Q64 Sites | Explicit user-origin authorization during teaching subject to admin policy; new domain requires grant. | 5.3/11 |
| Q65 Approval | Risk-based low autonomous, medium configurable, high explicit initially, critical blocked; exact one-use allowed effect. | 5.3; SF-22/56 |
| Q66 MFA/CAPTCHA | Human pause, secure temporary takeover/reconnect and verified resume; no circumvention. | 5.2/8; SF-21/37 |
| Q67 Sensitive evidence | Redact source-local, suppress/mask fields, disable screenshots, delete/retain policy and provider constraints. | 7/11; SF-06/19/31 |
| Q68 Retention | Recording 7 d, unused screenshots delete, evidence 30 d, metadata 90 d, skill until delete, sessions expiry, credentials revoke/delete; configurable privacy limits. | 11.1 |
| Q69 External agent auth | Scoped delegated, OAuth/credentials, explicit skill/action permissions, expiry, usage and revoke. | 5/9; SF-49/54 |
| Q70 Self-host control | Own resources/data/AI/vault/retention, disable optional telemetry, no managed backend dependency; validate Forge registration. | 10/16; SF-53 |
| Q71 Audit | Actor/version/run/effect/approval/result/repair, permission-aware sanitized history. | 11; SF-31/56 |

### Round 7 — Commercial, distribution, quality

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q72 Business model | Free managed hackathon/no card, OSS self-host/BYOK, optional future subscription/usage after validation. | 16; SF-61 |
| Q73 Licence | Apache 2.0. | 16; SF-58 |
| Q74 Consumption | Quotas/budget/browser/model/time/concurrency, dashboard, alerts, no unexpected paid overage; measured allowances. | 12; SF-47/61 |
| Q75 Distribution | Marketplace, GitHub, Chrome/Edge stores, website, Deploy to Cloudflare, MCP directory progressively. | 14/16 |
| Q76 Onboarding | Simple managed install/create/test/publish, optional extension for capture; guided validated self-host configuration. | 4; SF-02/53 |
| Q77 References | Order status, invoice, support investigation, monthly report, approval workflow; true learned executions. | 13.1 |
| Q78 Bonus tracks | Target all four with actual proof, no superficial claim or deadline tradeoff. | 14/17 |
| Q79 Quality | ≥95% supported benchmark, zero known false success, no unresolved high/critical findings, transfer, install, docs, accessibility/recovery. | 12/13/18 |
| Q80 Testing | Unit/contract/integration/E2E/AI eval/regression/security/performance/fresh install and extension tests. | 13.2 |
| Q81 Docs | User/admin/dev/contributor, ADR, schema/API/deploy/troubleshooting/security version controlled. | 16; SF-58 |
| Q82 International | i18n, locale/date/currency/time/Unicode, English initially; privacy regions verified. | 4; SF-60 |
| Q83 Name | Taughtly, chosen by the owner on 21 December 2026 to replace the working name SkillForge ([ADR 0003](adr/0003-product-name.md)). Trademark check before public branding. | A01/16 |
| Q84 Milestones | Quality-gated milestones with **external review and critical blockers prioritized**; submit compliant early, continue independent work while reviews pending. | 14/15; SF-62 |

### Round 8 — Edge cases and final release

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q85 Skill version change | Pin runtime and children to immutable version; new runs active permitted version, never switch mid-run. | 7.5/8; E05 |
| Q86 Revocation mid-run | Stop further effects at safe checkpoint incl child/grant/connection revoke; report completed/unknown, new auth to resume. | 5/7.5/8; E06 |
| Q87 Conflicting instructions | Mandatory security > workspace policy > approved contract > authorized context > user task > web data, ask on material conflict. | 5.4; E13/E15 |
| Q88 Partial success | Explicit completed/failed/unattempted/unknown effect, safe checkpoint retry separate from already completed writes. | 8; E09/E10 |
| Q89 Undo | Version rollback, cancel pending, explicitly authorized compensating skill where possible; no generic reversible claim. | 7.5/8; SF-13/42 |
| Q90 Provider unavailable | Bounded safe retry/queue, preauthorized compatible data-safe fallback, preserve state and honest failure. | 8; SF-48/E12 |
| Q91 File ops | Authorized download/upload/generate, validated content/type/size/ACL, expiry, risk and verification. | 8.3; SF-45 |
| Q92 Async | Durable ID, background, statuses/wait/callback, timeout/cancel, avoid idle billable sessions. | 8; SF-16/19/21 |
| Q93 Duplicate | Idempotency incl retries and concurrent same-resource coordination, unknown write reconcile before retry; no promise exactly once external effects. | 8; E09 |
| Q94 Community trust | Untrusted import, schema/source/dependencies, grants/domain/rebind/test before publish; no arbitrary code. | 7.6; SF-40 |
| Q95 Uninstall | Revoke and cancel/halt, invalidate grants, export prior where possible, retain/delete per policy; no automatic restore. | 11.1; SF-57 |
| Q96 Migration | Portable safe workspace/version/config/audit backups; no ordinary secret/grant export; rebind/retest. | 10.4; SF-57 |
| Q97 Unavailable capability | Explicit official docs and tested feasibility gate, record limitation, safe fallback, owner approval for material change. | 14.2 |
| Q98 Living PRD | Source of truth with implementation status, ADRs, updated acceptance/test/blocker links; report discrepancies rather than silently change. | 18 |
| Q99 Quality release | Polish browser teach/SOP, native Rovo/Jira/MCP context, tested versioned execution, human help, secure auth/policy/evidence, open/self-host/docs and actual bonus proof; community/desktop etc not blocking. | 3/15/17/18 |

### Later decisions

| Decision | Confirmed answer | Requirements / section |
|---|---|---|
| Q100 Confluence (22 Dec 2026) | The Confluence live answer macro stays on development only. Production stays Jira-only, because making the app cross-product is one-way while installations exist, and cross-product apps can only be listed on Marketplace as paid, which conflicts with Q72. PR #60 stays open and unmerged. | 9.5; [ADR 0017](adr/0017-confluence-live-answers.md) |
