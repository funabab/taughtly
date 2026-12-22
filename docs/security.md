# Security, privacy and retention

> Threats with their negative tests, retention defaults, uninstall and deletion. Part of the [Taughtly docs](README.md).

## 11. Security, privacy, lifecycle and operational policies

Security is a release gate, not a later milestone. Least privilege and independent validation apply to teaching, testing, execution, repair, import and external client surfaces. Product restrictions described above are mandatory, not user-disableable. Workspace can impose more restrictive rules. Conduct threat modeling and security review before external submissions; review developer/vendor/site terms, Atlassian acceptable-use and Marketplace security/privacy obligations, relevant jurisdictions and data residency before commercial availability. Legal/privacy approval is a task, not a compliance certification. No actual customer or former-employer data, credentials, tokens or PII in examples, recordings, public Git history or demo.

| Boundary / threat | Requirement and negative test |
|---|---|
| Forged Forge/agent/remote request | Verify token signature/issuer/audience/expiry, installation, actor, API scopes, nonce/replay and callback allowlist; wrong tenant, forged ID, stale signed request and privilege fallback denied. |
| Tenant / connection / object access | All tenant/principal scopes server-derived; direct ID, guessed evidence URL, child skill and batch cross-tenant tests deny; isolated browser contexts, encrypted isolated credentials and lease expiry. |
| Prompt injection | Treat webpage text, attachments, SOP and model as untrusted. Never let model grant authorization; malicious content asking to disclose token, change goal or visit domain ignored or blocked. |
| Network / URL attack | Explicit approved origin and necessary dependencies; enforce scheme/path, redirect, DNS/IP and request policy; deny internal/metadata endpoints, SSRF, DNS rebinding, file URLs, unknown hosts and arbitrary exfiltration. Check network-control feasibility in Browser Run; if unenforceable use approved adapter or block unsupported flow. No page content grants permission. |
| Secret capture | Source-local redaction and suppression on auth/sensitive fields, no actual typed passwords/cookies/headers/model prompt; screenshots and provider traces sanitized/disabled; encrypted session vault tested. Protect encryption keys separate from ciphertext, rotate/delete; least-privilege service. |
| Takeover misuse | Verify actor/tenant/run before granting short-lived session interaction; exclusive handoff, no untrusted/public URL, no parallel agent, expiry/revoke, revalidate when returning; record redacted audit only. Authentication challenge manual. |
| Concurrent writes and duplicate messages | Durable idempotency + single-owner effect lease/fence; repeated event and conflict tests; reconcile unknown external state, don't claim exactly-once UI; no automatic retry of ambiguous writes. |
| Changed version/revocation | Active run pinned old version but permission overrides it; revoke nested skill/connection or admin pause blocks any further effect; stable completed evidence, no auto rollback. |
| Malicious imported package | Schema/checksum/dependency/source/rights, no arbitrary code, review permissions, rebind, test; no trust from publisher alone; no secret export or hidden instruction. |
| File risks | Validate type, content/size/checksum and origin/destination, restrict file server, malware/unsupported block, sanitize model text, expiry/delete; no arbitrary code or public URL. |
| LLM / vendor privacy | Minimize/strip private payload, only consented providers/region policy, optional BYOK, no training by default, no prompts/evidence in AI gateway logs unless explicitly safe/authorized. No cross-tenant learning. |
| Usage and recovery | Per-tenant quotas, resource/time/loop caps, safe pause/cancel, metering and reconciliation, explicit no unexpected paid charges; provider outage returns known state. |
| Supply chain and app stores | Apache 2.0 source and compliant dependencies/notices, lockfiles, dependency/security scan, secret scanning CI, signed release provenance where supported, reviewed extension permissions, no remote executable code in extension, no unlicensed materials. |

Stored logins for signed-in sites ([ADR 0018](adr/0018-signed-in-sites.md)): AES-GCM in the runs database, bound to the site and website, under the Worker secret `LOGIN_KEY`, which is never stored with them. Only a Jira site admin stores or deletes one; deleting removes the only copy. Tests search run records, answers, errors and logs for the test password.

### 11.1 Confirmed retention and access defaults

| Data | Default / controls |
|---|---|
| Structured raw recording | Up to 7 days after compilation, delete earlier on request/when no longer needed. |
| Screenshots not needed as evidence | Delete after processing; optional capture off on sensitive pages, provider recordings off by default. |
| Execution evidence and file artifacts | 30 days; access-controlled, shorten or delete; do not retain full browser content. |
| Sanitized execution and audit metadata | 90 days, restricted export, no credentials; permit shorter / approved longer subject to policy. |
| Published skill definition and versions | Until deleted or retired per workspace retention; minimal audit lineage distinct from content. |
| Session state / credentials | Session expiry or revocation; credentials until explicitly disconnected/deleted, encrypted; never ordinary export. |
| Optional analytics | Only declared aggregate/metadata consent, tenant scoped, disable in self-host; no audio/business inputs. |

User approves these as configurable defaults; privacy/contract constraints can override them. Document backup deletion window and test actual expiry and deletion, including R2/configured provider artifacts and references; no guarantee until validated. Uninstall event: immediately invalidate grants, dispatch/callback, pair/client/connection leases and schedules, cancel queued/running at safe checkpoints, disable evidence access as applicable, retain/delete per explicit policy, offer authorized export before uninstall where possible; reinstallation does not restore active grants automatically. Self-host user has cleanup script/docs for services Atlassian cannot delete. Data subject/export/delete support path, audit receipt, incident contact and vulnerability process; no sensitive information in public support reports. Disclose retention, sub-processors, egress, purposes and geographic constraints; no unsupported region claims. Critical/high security findings block launch.
