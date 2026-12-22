# Execution and failure semantics

> Hybrid runtime, run states, evidence, retries, file handling, error codes. Part of the [Taughtly docs](README.md).

## 8. Execution architecture and failure semantics

### 8.1 Hybrid runtime

Run start is asynchronous: require authorized principal, pinned version, validated inputs/context reference, execution mode, optional idempotency key and destination work item. A transaction in authoritative run coordinator claims idempotency/reserves quota and creates durable run with outbox; queue asynchronously after claim; reconcile lost enqueue/callback. Return durable run ID/state promptly, not success. Worker claims expiring lease, rechecks current Forge policy/grants and connection, creates isolated Browser Run context for actor/connection, executes finite typed plan through browser adapter; close explicitly on every terminal path and close waiting idle session unless brief approved takeover needs it. Resume may reconnect/re-auth and verify prior checkpoint. Input/approval/auth waiting persists durable state without holding browser or function open indefinitely. Check per-effect risk, preconditions and policy just in time, model can only select allowed semantic candidate or extract validated fields. Run verify final result independently, store evidence/source and sanitized summary, send authenticated callback and reconcile. Do not execute arbitrary model instructions outside plan. Provider changes are opt-in and only equivalent, authorized capabilities and data policies; no fallback after unknown write.

Execution modes: manual user, assisted approval, autonomous published run, scheduled and event-driven. The last two require explicit trigger and dedicated scoped principal/connection; an event cannot grant authority. Schedules store explicit time zone and DST policy (show next run; require owner choice for ambiguous/skipped local-time occurrence if applicable). Event ID and run idempotency avoid duplicates/feedback loop; validate payload signature/source, current policy, event type and relevance; bound fan-out. Batch validates each item and isolates output, obtains per-item approval if needed; per-tenant concurrency, per-connection session cap and per-resource serialization for writes. Prioritize authorized urgent tasks with fairness/quotas, no starvation. Resource lock key is tenant + connection + stable external resource ID and operation; if identity unclear or external update not verifiable, stop/require review. Do not promise lock over actions by unrelated external systems; verify before/after, reconcile conflicts. Use separate leases and current grants for parallel runs, never share raw context across actors. Retry policy: exponential bounded backoff for safe read/transient provider and authenticated callbacks; idempotency/reconciliation first for writes; no rerun after unknown effect. Permanent schema/policy failure no retry. Cancellation cannot undo already committed operations; report them.

### 8.2 Run lifecycle, evidence and recovery

| State | Meaning / transition |
|---|---|
| Accepted / Queued | Valid authorization, budget and idempotency recorded; queued job or recoverable outbox, no completion implied. |
| Running | Active lease, version pinned, actual step events, verified checkpoints; recheck before effects. |
| Waiting input | Missing value or ambiguity; trusted request and expiry, resume after validated answer within policy. |
| Waiting auth | Expired/missing connection or challenge; trusted reconnect/takeover, close idle browser as safe; resume after verified login. |
| Waiting approval | Exact effect and hash, approval grant and expiry; deny/changed input no effect; current grant validated on resume. |
| Waiting human | Controlled temporary intervention; exclusive operator lease; handback verified, new materially different plan requires retest. |
| Verifying | Actions completed; check required output and independent evidence, including external record/identifier. |
| Succeeded | All required checks pass and verified output delivered/available; separate Jira delivery state; controlled no-result if explicitly defined. |
| Partially succeeded | Some declared effects verified; remaining failed/unattempted; output shows step/child disposition and safe recovery. |
| Needs review / unknown outcome | Missing/ambiguous assertion or possible unconfirmed side effect; no success or auto-retry; human reconciliation. |
| Failed / timed out / canceled | Reason, terminal event and verified completed effects if any; no hidden retry; explicit new attempt/run with lineage where safe. |
| Delivery state (orthogonal) | Jira/comment/attachment/agent callback pending, delivered, denied, failed; external result remains intact; idempotent delivery retry only. |

Transitions must be atomic/monotonic under lease; terminal run events cannot be overwritten by stale callbacks. New attempt has sequence, checkpoint, budget and lineage; retry only if approved and lease current; duplicate same idempotency key/request hash returns original run; different hash conflict. Scope keys per tenant/principal/skill/operation; durable unique constraint or serialized DO ownership; don't promise exactly once side effects on third-party UIs. Before uncertain write retry, reconcile external record using approved unique business ID or independent check; if unavailable, human review. Child completion tracked individually. Approval tied to one effect and input hash; resumes consume it exactly once. Version changes during run do not change pinned version; revocation/suspension overrides pinned legality. Cancellation/revocation halt at earliest safe checkpoint before new effect, show completed/unknown effects. Provider outage retry safe reads/queue until explicit expiry within budget, fallback only pre-authorized and data compatible.

**Evidence standard:** check actual identity and output type, expected value range/allowed status, fresh source, proof of record creation/update or confirmed absence where specified; screenshot only as supporting redacted proof, not sole truth; use authorized API response when supported; store run/step IDs, timestamp, assertion result, source URL stripped secrets, hash/access/expiry and provenance. AI assessment may indicate uncertainty, not confirm consequential result alone. Evidence reference links verify current access; file links expire; human can inspect source and exact step; no secret/PII in generic agent traces. For failed/partial, clearly list completed verified, failed, unattempted and uncertain operations. Use approved compensating skill only with its own grants, verify compensation separately, no generic undo promise.

### 8.3 File handling

Files are scoped object references, not raw paths. Validate approved media type, extension and magic bytes/content, configurable provider-compatible size and compressed expansion bounds, malware/suspicious screening (block unknown unsupported formats), checksum/provenance, purpose and ACL before processing. Downloads from authorized origin; signed upload/download link short-lived and actor scoped; no public object access. Upload only to approved destination/effect with current approval, verify attachment/record result. Generate safe CSV/PDF/text using supported library; escape formula injection, no macros/executable scripts. Do not automatically feed full documents into model; extract minimum needed permitted fields, treat as untrusted content. Retention 30 days for evidence/files by default, shorter where no need; delete after purpose where possible. Limit file and model context usage; cleanup on expiry/uninstall; separate artifact links from auth credentials. Include actual file flows in reference benchmarks; if particular scan or provider download/upload is unavailable, do not advertise that operation until validated.

### 8.4 Error contract and recovery

| Error code / class | Handling |
|---|---|
| SKILL_NOT_FOUND / AMBIGUOUS | Suggest eligible candidates or ask user to teach/clarify; no invented skill. |
| ACCESS_DENIED / REVOKED / DOMAIN_BLOCKED | Generic deny without metadata leak; stop future effects, show appropriate admin/owner path. |
| UNSUPPORTED_OPERATION / EFFECT_UNKNOWN | Block or ask owner for correct procedure/risk review; do not broaden plan. |
| INPUT_INVALID / INPUT_REQUIRED | Typed field validation and trusted input prompt; no invented data. |
| AUTH_REQUIRED / SESSION_EXPIRED | Reconnect securely, manual challenge, no credentials in chat; safe expiry. |
| LOGIN_MISSING / SIGN_IN_REFUSED / NEEDS_PERSON | A skill's stored login was deleted, the site turned it down, or the site asked for a two-factor code, "remember me" or single sign-on. Say which, name the site and never the login; a site admin stores the login again or a person signs in ([ADR 0018](adr/0018-signed-in-sites.md)). |
| APPROVAL_REQUIRED / EXPIRED / DENIED | Exact effect preview, one-use token hash, no effect without valid approval. |
| TEST_REQUIRED | No passed test of this exact contract, so publishing is refused; run the test, then publish. |
| RESULT_NOT_VERIFIED | The run has no verified result, so nothing is written to Jira. |
| SELECTOR_CHANGED / PAGE_CHANGED | Bounded equivalent alternative only; significant change → repair draft and retest. |
| ASSERTION_FAILED / OUTPUT_INVALID | Record actual observations; not verified success; return mismatch/negative branch if defined. |
| PARTIAL / UNKNOWN_OUTCOME / RESOURCE_CONFLICT | Show verified/uncertain effects, no duplicate write retry; reconcile/manual review; scoped lock/optimistic check. |
| IDEMPOTENCY_CONFLICT | Same key different payload rejected; caller inspects existing run or explicitly creates new. |
| QUOTA / TIMEOUT / PROVIDER_UNAVAILABLE | Stop/queue/safe backoff within budget and permission; no indefinite active browser. |
| JIRA_WRITEBACK_FAILED / DELIVERY_DENIED | Preserve verified external result, show separate delivery issue; retry delivery only if authorized. |
| FILE_BLOCKED / DATA_POLICY_DENIED | Do not open/upload/send to model; return safe reason and permitted recovery. |
