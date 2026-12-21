# Architecture

> Service responsibilities, trust boundaries, data authority, provider ports and package layout. Part of the [SkillForge docs](README.md).

### 10.3 Service responsibility and trust boundaries

1. Forge app (control plane): installation/identity, native React UI, context access, permissions/roles, skill registry/versioning/authoring/test/publication governance, current policy, tools and accepted run summaries/audit. Authoritative for skill activation, current grants and native Jira/Confluence access. Provide signed short-lived remote dispatch and scoped control API for verified execution. Native activity and results remain visible/controllable.
2. Companion/edge API (TanStack Start + oRPC in Workers): authenticated companion pages, pairing/connection setup, shared API procedures, authorized remote job control and artifact/evidence URLs, external client authorization. Use Forge verified identity bridge; authenticated standalone self-host instance registers own Forge app; never assume an Atlassian user ID supplied by client. oRPC public application contract shares types with native Forge adapter and companion; pure use cases enforce server validation, don't duplicate policy. UI reactive queries, typed error status; WebSocket/SSE/poll only after auth; no secrets in client bundle.
3. Capture: Chromium extension records explicit authorized events, source-local redaction and preview; sends bounded secure payload for compile. Remote exploration/correction uses temporary session and safe event capture, separate purpose; no raw video. Pair via one-time code/nonce/expiry and origin checks, revoke; browser extension never receives provider credentials or global admin access.
4. Compiler/AI use cases: sanitize and validate event/SOP inputs, provider-neutral structured output, propose typed plan and repairs; no direct ability to publish/authorize/execute. Execution assistance receives minimum data, no secret. Model choice/quality/cost metrics and provenance tracked per compile/run.
5. Run coordinator/data plane: D1 state ledger and durable outbox; coordinate leases, per-resource effect locks, idempotency, metering and queue using validated Cloudflare primitive; recheck control plane current policy before each effect, on pause/resume and delivery. D1 owns detailed run/attempt state and observed evidence; Forge owns accepted summary/policy. No competing active-run writers. Authenticate remote invokes/callbacks (Forge FIT where supported, exact expected token/issuer/audience, signed nonce/expiry, tenant/actor, run/version). Retry callback delivery idempotently, no duplicate side effect. If current permission cannot be checked, fail closed/paused. Reconcile under correlation ID; no eventual cache as authorization. Direct worker may not arbitrarily call global Forge registry.
6. Browser provider: launch isolated allowed sessions on demand, navigate/observe/act/verify within typed contract, obtain narrow credential lease, maintain safe checkpoints, emit bounded progress and close on all terminal paths. No broad host network access to internal resources. Temporary takeover link only verified operator, revoke/expire, exclusive human/executor lock and re-check; if provider cannot secure access, use approved alternate or guided reconnection, not public links. File service validates scope/type/size/scan/mime and delivers access-controlled R2 resources (or provider-neutral equivalent).
7. Protocol adapters: Forge action/rovo:mcp, external MCP, A2A and authenticated triggers route to same application service and all policy checks; no duplicate registry or secrets in adapter. Invoke current actor authorization via verified Forge delegation; external user context mapped to explicit grant (do not assume remote can impersonate product user). If user token unavailable, require approved service context/permission or no context write. A2A uses documented callbacks, no arbitrary callback destinations.
8. Operational metering: budget reservation and actual usage ledger per workspace/run/attempt/model/browser minutes, retries, storage and requests; reconciliation and alert. No sensitive content in operational logs. Admin kill switch. Retention/delete jobs clean orphaned references and revocations. Independent self-host owns all services and data; no managed backend dependency for core. Managed service telemetry opt-in consistent with disclosed privacy; self-host disable optional telemetry.

### 10.4 Workspace and data authority

The authoritative source of truth for each class of state is explicit. Where Forge and remote stores communicate, use unique stable IDs + version/hash + signed policy revision/watermark, not mirrored mutable authority. Remote invokes control check at dispatch and before effect; cache may only deny or shortlist, cannot allow an action based on stale grants. Forge accepted summary references the authoritative run; audit reconciliation handles late callback. Use D1 uniqueness/transaction or chosen serialized coordinator for idempotency, lock fencing and budget reserve under tested concurrency; don't claim transaction semantics spanning Forge/D1. If publication/delivery/outbox cross-service action partially completes, reconcile using deterministic idempotent operation keys. Migrations backward compatible, versioned with rollback/forward plan.

| Entity / storage owner | Key fields and semantics |
|---|---|
| Installation / Forge | Verified install/site, product availability, actor mapping, policy revision, suspension, caps and settings. |
| Membership/Grant / Forge | Tenant, principal, role, resource/project/connection scope, operations, expiration/revision, grant source and revoke. |
| Skill / Forge | Tenant, skill ID, owner, title, collection, visibility, active version, lifecycle and freshness. |
| Draft / Forge | Revision, author(s), contract schema, sanitized provenance and test refs, review status. Optimistic revision for editing. |
| SkillVersion / Forge | Immutable version ID, contract, canonical hash, child version pins, validation metadata, publisher/time, test freshness; active pointer separate. |
| SOP/ContextRef / Forge | Authorized product, stable ref/version, source policy and mapping; don’t persist unnecessary content. |
| Connections / policy Forge + vault D1 | Tenant/actor/service, origin, account alias, allowed operations/grants, opaque encrypted vault/session ref, expiry/status. Forge grants authority; D1 vault owner restricts resolution. |
| Recorder / D1 + R2 | Tenant/author, paired session, authorized domain, sanitized events/ref, annotations/result marker, expiry; raw 7 days default. Forge draft links ID only. |
| Run / D1, summary Forge | Tenant, actor/agent, idempotency key + request hash, version/hash, input redacted, context refs, mode, status, output, separate delivery state, lease/cap, start/end. |
| RunAttempt/StepEffect / D1 | Attempt seq, node/child, leased worker/fence, start/end, pre/post checks, effect identity, safe checkpoint, completed/unknown status, cost. Stable unique effect key; never overwrite confirmed proof. |
| QueueOutbox / D1 | Event/job ID, run ID, enqueue state/attempt, deadline, dedupe and error; durable reconciliation/dead-letter. |
| Approval / authoritative coordinator + Forge policy | Tenant/run/version/node/effect+hash, approver, expiry/decision, consumed atomic; recheck current Forge role and policy before effect. |
| Trigger / Forge + D1 schedule | Owner/service grant, skill/version policy, event schema, source, schedule/time zone, dedupe and budget; disabled by revocation. |
| Evidence/Artifact / D1 index + R2 | Tenant/run/node, type, redacted payload/ref/checksum, verified assertions, sanitized source, ACL, retention; no public urls. |
| Budget/Usage / D1 + coordinator | Tenant/run/attempt reservation, actual browser/model/storage/requests, caps, currency estimate/provider usage and reconciliation; cap not eventually-consistent cache. |
| ExternalClient / policy Forge + secret metadata D1 | Tenant, delegated identity/resource scopes, token hash/ref, expiry/revoke and consent; tokens only secure storage. |
| Audit / Forge + D1 normalized events | Tenant, actor, target/version, action, reason, timestamp, policy revision, run/effect/result, sanitized data. Stable event IDs; restrict and retain per policy. |
| Cached discovery/read preference / KV | Tenant-scoped cache key + revision/expiry; no authorization or locks. Stale result revalidated before use. |

All indexed queries include tenant and actor/resource grant. No cross-tenant direct ID fallback. Files encrypted and access enforced through server; signed links short duration. Design deletion/backup policy and test expiry/deletion by entity. Deletion of capture does not mutate immutable approved contract; remove references or show expired evidence and preserve only permitted minimal audit metadata. Secrets revoked/deleted on connection revocation or uninstall. Workspace export includes safe contract/version, selected audit/config sans credentials and active grants; destination maps roles/connections/domain and retests. No duplicate authoritative tenant copies.

### 10.6 Provider interfaces and package layout

Core contracts (logical TypeScript interfaces): BrowserProvider (capabilities, start/close, observe sanitized, act typed, extract, takeover grant/revoke and checkpoint), AiProvider (structured completion with privacy/budget, model metadata, token usage), RegistryPort (read immutable and current grants via auth), RunCoordinatorPort (atomic reserve/lease/effect/state/lock/outbox), QueuePort/scheduler (enqueue/dedupe/ack/dead-letter), VaultPort (put/lease/revoke/rotate/delete, no secret export), EvidencePort (put/get signed ACL/delete), ContextProvider (authorized Jira/Confluence/graph context), AuditPort, MeteringPort and Clock. Capability negotiation prevents unsupported actions; adapters return typed error and actual outcome. Core domain reusable in Workers and Node; no Cloudflare globals outside adapters. DRY: one canonical schema, policy check, action result envelope, migration model and testing fixture for all integrations; do not duplicate business rules in extension, companion, Forge or MCP. No Turborepo; pnpm workspace scripts with shared TypeScript config and strict lint/test.

```text
skillforge/
  apps/
    forge/              # manifest, native UI, resolver/actions/registry
    web/                # TanStack Start, oRPC companion on Workers
    browser-extension/  # Chromium recorder, local redaction
    worker/             # Cloudflare job runtime / dispatch
    mcp-server/         # external protocol adapter (can share Worker deploy)
  packages/
    skill-schema/       # canonical declarative contract + validation
    skill-compiler/     # model-neutral recording/SOP -> draft
    execution-engine/   # interpreter, lifecycle, effect/approval logic
    agent-orchestration/ # discovery, composition, repair, verification
    contracts/          # provider ports, shared oRPC/API schema/events
    adapters/           # cloudflare, atlassian, node/fakes, AI/browser
    shared-ui/          # reusable compatible UI components
    shared-utils/       # shared minimal utilities/telemetry
  infrastructure/       # Cloudflare bindings, migrations, Forge setup
  tests/                # fixtures, provider contracts, E2E/evaluations
  examples/             # authorized sample portals and skill packages
  docs/                 # user/admin/dev/contributor/ADRs/PRD
  pnpm-workspace.yaml
```

Deployment units: Forge app plus Cloudflare Worker web/API and execution worker/queue consumer (M0 may combine where safe), external MCP route on same service or separate only for access/isolation. Remote Cloudflare resources bound per environment; separate production/staging/dev secrets, test data and roles; no environment IDs or keys in public source. Minimal infra-as-config and migration commands, health/diagnostics, provider accounting, emergency stop. One-click deployment config with placeholder bindings, migrate and validate; provide manual steps if required by Cloudflare/Forge; fresh customer account is acceptance. Node deployment later runs same contract interpreter via alternate port implementations; tests establish provider neutrality now. No redundant parallel microservices simply to match folders.
