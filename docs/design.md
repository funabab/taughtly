# UX and design

> Onboarding, product surfaces, primary journeys, accessibility and localization. Part of the [SkillForge docs](README.md).

## 4. User experience and product surfaces

### 4.1 Identity and onboarding

Managed users authenticate through Atlassian installation identity. Tenant boundary is the verified Forge installation/site, not email domain; teams/projects and private libraries within it. No separate signup required. Cross-product installation access is explicitly verified; avoid merging tenants based on email. Companion and extension use short-lived pairing from the currently authenticated Forge UI, tenant/actor scoped and revocable. Independent linked identities may be supported later; APIs and remote sessions use scoped tokens, not ambient browser cookies or shared global account IDs.

Managed onboarding: Install app → open native SkillForge → try safe sample or Create skill → choose method and authorize relevant domain → record using extension or teach through SOP/chat → review result → test → publish to Me or explicit team/project → Try in Rovo. The extension is necessary only to demonstrate in existing browser; exploration runs through cloud worker; ordinary execution needs neither extension nor recording browser open. Self-hosted onboarding: Deploy to Cloudflare → guided resource/migration and secret setup → register own Forge app and configure authorized remote/MCP connection → validate permissions and provider/health → install → sample. Document any manual approval step rather than promising a one-step Atlassian install. No card necessary to try managed sample; self-hosted customers may incur their own provider costs.

### 4.2 Information architecture

| Surface | Functional experience |
|---|---|
| Native home / Skill Library | Search and filter by intent, status, owner, domain, version, team, last test; Create skill; collections, sample, recent runs; clear access and freshness facts. |
| Skill creation | Choose Record browser, Describe / chat, Link or paste SOP, or combine examples; collect outcome, approved domains, constraints; optional client-side voice. |
| Extension recorder | Paired workspace/actor, user explicitly grants origin; start, pause, resume, stop, result marker, annotations, event review/redaction. Indicate active recording visibly; no capture outside designated tabs/origins. |
| Collaborative teaching | Preview status/sanitized page, agent asks questions, pause and temporarily take over authorized session, correct step, resume. Separate learning from production run; no unreviewed effects. |
| Draft editor | Intent, inputs, outputs, evidence, preconditions, domains, risk, typed workflow steps, conditional branches, iteration, child skills, assertions; natural language change, step edit/reorder, visual element select, re-record partial step, advanced structured editor and versions. |
| Test Lab | Select test data and connection, preview effects, test/production mode, expected outputs, live state, step outcomes and evidence, failure guidance, retest; testing has distinct records and permissions. |
| Skill detail | Owner/audience, active version, validated test, freshness, usage, procedure refs, policies, run action, Try in Rovo, pin/export/duplicate/retire/revoke/rollback. |
| Execution center / run detail | Queue, filter by caller/skill, pinned version, context sources, actual step events, partial/unknown effects, outputs, files, verification, requests, retry/cancel/resume/reconciliation. No fake progress. |
| Connections and vault | Origin, owner, scope, account display label, auth type, expiry/health, reconnection, sharing and revoke; secrets never displayed after setup; no raw auth export. |
| Approval inbox | Exact proposed effect, destination, value diff, risk, version, input hash, expiry, approver/decision; deny or approved once; show current status and next safe step. |
| Jira work item panel | Eligible skills with reasons, assign or explicitly invoke, context input preview, run status, verified result/evidence links, separate Jira delivery state and configurable field/comment/transition/follow-up actions. |
| Rovo chat and agent | Discover, inspect, create/test/publish request, run, status, ask/approve via trusted links; recommend teach on missing capability; return source, caveats and run ID. |
| Confluence integration | Link/import authorized SOP, version references, generate optional editable skill docs/report, flag changed source, approve updated contract. |
| Automation/settings | Authenticated triggers, schedules and quotas, concurrency, dedupe, projects, roles, policies, emergency suspension, data retention, metering and audit export. |
| Companion web | TanStack Start experience for complex editing or takeover, external client connections, account linkage and self-host setup. Not a required parallel dashboard for ordinary Forge usage. |
| Community area (P2) | Browse templates, trusted publisher metadata, import drafts, review, test and approve local grants. Never execute unreviewed imported package. |

### 4.3 Primary journeys and system messaging

**Teach from demonstration:** In a browser the user already uses, authorize extension for selected tab/origin. Manually log in or use existing session before starting capture; capture only explicit recorded action signals, not login secrets. Example order lookup A. Mark output/result; stop and review sanitized events. Compile parameters (order ID, status, ETA), intent, semantic steps, allowed effect and assertions. Confirm inferred fields and resolve questions. In Test Lab use B through an independently authorized cloud session, inspect actual result; repair as needed. Publish immutable version; discover via Rovo and try C on another device. Original recording browser may be closed. Connection setup for remote execution is separate; no silent transfer of cookies from local browser.

**Teach from SOP or chat:** Paste/link authorized procedure or state objective. Compiler produces draft, or authorized exploration agent opens temporary browser to establish a bounded plan. Ask about ambiguity, missing target URL, account, parameter source, expected result or effect. User sees observations and may pause/take over to correct. Exploration is read-only or simulated until separately approved exact side effect; generated draft still requires test. SOP is versioned source, not direct runtime authority. No video upload, Loom import or server-side audio transcription at first. Optional client-side voice text later; user edits transcript.

**Run from agent:** Rovo or MCP caller discovers matching approved version, retrieves required inputs/effects; asks for missing data or retrieves within granted context. Start run; a durable run ID and state are returned. On result, show output, source, verified checks, evidence link and state. On missing info/auth/approval pause with safe in-product action. On unsupported site, ambiguous result, stale policy, failure or no compatible skill, be explicit and offer repair or teach. Only post Jira comments/update configured fields with permission. No completion claim from queuing or opaque model confidence.

**Repair and compose:** Failed selector, partial effect or revised SOP creates a diagnostic and proposed change. Owner edits or records a replacement snippet, views diff, tests alternate data, publishes new version (or approved auto-repair policy for behavior-preserving cases). Larger skill references other tested immutable skills and maps inputs/outputs in typed contract; verify combined effect and dependencies before publish. Show dependent skill freshness and revocation.

**Accessibility / interaction:** Keyboard-operable native UI, visible focus, clear status updates and accessible labels; mobile-friendly library/review/status, desktop-first capture/visual editing and takeover. Design with Atlassian-compatible patterns and own coherent branding; use progressive disclosure, no mandatory tutorial or technical syntax. English first; i18n-ready copy, Unicode, locale-aware dates, currencies and number formats, explicit IANA time zones; store canonical timestamps/amount semantics independent of display. Support RTL and translation expansion later by validating layout. Do not claim regional residency before approval/testing.
