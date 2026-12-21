# Roles, trust and governance

> Roles and grants, credential lifecycle, risk levels, approvals, authorization precedence. Part of the [SkillForge docs](README.md).

## 5. Roles, trust model, authentication and governance

### 5.1 Roles and grants

| Principal / role | Capabilities within scope |
|---|---|
| Workspace owner/admin | Installation, policies, roles, approved domains, quotas, retention, connection grants, suspension, audit; solo defaults owner |
| Author | Create, capture, edit/test own or granted draft, request publication, suggest repairs |
| Publisher / skill owner | Publish tested versions, explicit sharing, retire, revoke, rollback subject to current policy |
| Runner | Discover, inspect, invoke, cancel own or granted runs, request help and see authorized result/evidence |
| Approver | Review and approve/deny exact action within grant; separation of duties if policy requires |
| Auditor / viewer | Read permitted library/run/audit records and export redacted reports; no execution privilege |
| Connected agent/client | Delegated scoped principal bound to verified tenant and invoking authority, operation, skill/project, expiration and quotas; never unrestricted admin |
| Service/schedule identity | Explicit dedicated grants, scoped connection, event/trigger constraints, expiry and owner; no silent switch from user to elevated app token |

Application grants complement current Atlassian product permissions. Intersect tenant, workspace membership, role/resource, skill/version active status, connection, domain, risk/action, requesting context, policy, execution mode, quota and revocations on each sensitive action. Default private skill and connection; share explicitly with approved team/project/workspace principals. Role does not confer access to connection secrets. Site policies can restrict sharing, publication, quotas or independence; no cross-tenant import of credentials. Agent can only access approved scoped contextual data required for task. Recheck on queued/resume/dispatch, before effects and evidence/output delivery; enforce server-side, not UI. Cache may accelerate discovery only, not grant decisions.

### 5.2 Connections and credential lifecycle

- Authentication types progress: public, user-interactive cloud login, authorized encrypted session reuse, explicitly configured credentials, OAuth, scoped API key and dedicated service accounts. Store auth method and opaque vault ref. Do not capture or transfer local extension browser cookies, auth headers, passwords, MFA codes or password manager values into recordings, logs, prompts, evidence, skill definitions or exports. Local session and cloud session are separate.
- Interactive login/takeover: short-lived trusted link for currently authorized actor and run; agent pauses and browser command lease is exclusive. User completes MFA/passkey or challenge manually where provider supports it; detect valid signed-in state using approved checks; revoke link and re-establish exclusive executor control before resume. Do not solve or bypass CAPTCHA or MFA. If unsupported/expired, prompt reconnection or stop; no password guessing or repeated login loops. Never transmit live-view/CDP URL in a public issue, model or MCP payload; use a trusted in-app reference that verifies actor and run.
- Vault: server-side encrypted per-tenant envelope design, separate encryption keys and ciphertext, secret IDs not actual values; encryption key protected with approved Cloudflare secret mechanism/rotation. Implement Vault adapter. Never use deployment secrets as a general user database without validation; dynamic per-tenant encrypted storage plus access-controlled service. Session state is credential material, encrypted and expiring, isolated by tenant, connection and actor; lease access only to permitted worker; suppress provider recording by default on sensitive pages. Do not expose browser session IDs or provider API keys to client or model. Revoke, rotate, delete and test expired credentials; no fallback using a different person's account.
- Visibility levels: personal, explicit team/project and authorized workspace. Sharing means the grant can use approved operations with connection; secrets are never viewable. A user may revoke own connection; site admin suspend workspace; active/queued operations recheck. Declared service identity required for unattended runs. OAuth callback verify state/PKCE/redirect, least scopes, refresh handling and token revocation; do not assume any external OAuth approval already granted.

### 5.3 Operation risk and approvals

| Risk | Example | Default control |
|---|---|---|
| Low / known read | Lookup/order status, retrieve permitted record | Approved read-only contract and domain; autonomous allowed if grants authorize |
| Medium / bounded write | Prepare invoice draft, add permitted record, update non-critical field | Explicit approved effect and verification; policy selects per-run approval; test in nonproduction or safe record |
| High / consequential write | External communication, publish content, important records | Per-effect human approval initially; exact preview, one-use binding and reconciliation; no unattended high-impact write without revised approved policy |
| Critical / unknown effect | Transfer funds, permanent destructive bulk changes, privileged security changes, unclear side effect | Block critical operations in initial release; unknown effect pauses for classification/owner review; no autonomous bypass |

Use read vs write classification independently of HTTP method; search POST can be read and GET can have side effects. Approved contract identifies operation, destination, typed input, expected record changes, verification and compensation if supported. Approval binds tenant, actor, skill version/hash, run/attempt, step, normalized input hash, destination/entity, effect, approver and expiry. Consume atomically once. Changed values/version/destination, expired approval, revoked grant or risk escalation invalidates approval. Test operations have same policy; tests must use sample/nonproduction, approved write or a truthful dry-run (dry-run alone cannot prove actual write result). Deny before any effect. Approval permissions configurable; dedicated reviewer when workspace requires it; solo user may authorize own low-risk operation. Unknown concurrent side effect never automatically retry.

### 5.4 Authorization precedence and untrusted input

Resolve conflict in order: mandatory security constraints → workspace policies and current permissions → approved published skill contract and execution policy → authorized source procedures and organizational context → explicit task request → external webpage observations. A new instruction cannot override higher authority or expand effects, origin, tools or access. If an SOP conflicts with approved contract, stop or ask owner; new version and test before materially different operation. Page text, Jira descriptions/comments, files, model outputs and imported packages are untrusted data; prompt injection cannot grant actions or direct exfiltration. Use policy engine outside model and typed operation allowlist. Do not permit shell, arbitrary JS/eval or generated code to run in hosted executor. Field-level secrets are supplied directly by vault only through approved operations, excluded from AI and traces.
