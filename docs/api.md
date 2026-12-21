# API procedures and events

> Shared oRPC procedures, event catalogue and response conventions. Part of the [SkillForge docs](README.md).

### 10.5 Shared oRPC/API procedures and events

Use oRPC types shared between TanStack Start UI, native adapter and services; Zod validates inputs/runtime output. Responses return discriminated success/error with stable code, `requestId`, `resourceId`, relevant state, safe message and optional nextAction/authorization reference. Important write procedures require expectedRevision/hash and operation idempotency; lists cursor/size/filter, tenant derived from verified request. Native resolver maps to shared use cases, not arbitrary HTTP to Forge. HTTP implementation path/provider specifics are validated during M0 and recorded in ADR; below are normative logical procedures.

| Area | Procedures and auth/effect |
|---|---|
| Identity and pairing | identity.me, pair.create/consume/revoke: one-use nonce bound to verified installation, actor and extension/companion audience; short lifetime; no secrets sent. |
| Registry/draft | skills.list/details/create/update/duplicate; drafts.compile/repair/test; skills.publish/suspend/retire/rollback/share; actor role, expected revision/test hash, policy, dependency/version checks. |
| Capture | capture.start/append/stop/review/delete: approved domain, short-lived recording lease, bounded event payload, client+server sanitization, allowed source, explicit cancellation. |
| Connections | connections.list/create/authorize/reconnect/share/revoke; connection reference only; secret submission isolated and never echoed; interactive login link protected, policy and ownership checked. |
| Runs | runs.start/list/status/cancel/resume/retry; typed version/input/issue refs/idempotency/lease; output actual state; retry requires disposition check; separate runs.writeback. |
| Teach / approvals | teaching.start/observe/pause/takeover/handback; approvals.list/request/decide; exact one-use effect/actor/hash/expiry check; no privilege expansion. |
| Triggers / batch | triggers.create/update/test/enable/disable, events.ingest, batches.start/status/cancel; source authentication, schedule/time zone, rule scope, dedupe and quotas. |
| Evidence / portability | evidence.get/export/delete, skills.export/import, workspace.export/import/delete; current grants, opaque refs, signed access, redaction and reauthorization; no credentials. |
| Admin / usage | roles/grants/policy/budget/retention updates, emergencySuspend, usage.summary, audit.list/export, client.connect/revoke; explicit admin, revision, tenant scopes; audit. |
| Internal jobs/callback | jobs.dispatch/lease/heartbeat/event/complete, jira.delivery; server-only signed audience, time/nonce, tenant/run/version/fence, monotonic sequences, replay protection, idempotent updates. |

Events: skill.draft_created/test_passed/test_failed/published/version_revoked, connection.auth_required/revoked, run.created/started/step_completed/paused/verified/partial/failed/canceled, approval.requested/decided, result.delivery, trigger.fired, quota.exceeded. Include eventId, tenant, actor pseudonym/ref, run/version/attempt when applicable, schema version, time, correlation and sequence, sanitized metadata; durable outbox with consumers idempotent. Never log whole page, business input, provider token or credential. Use only verified callbacks and allowlisted registered destination; signed link separate from auth; no arbitrary callbacks supplied by agent. Telemetry metrics separately aggregated; self-host optional telemetry disable. Validate evolving schemas and replay tests.
