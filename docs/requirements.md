# Functional requirements

> Implementation checklist: SF-01 to SF-62 with priorities and acceptance criteria. Part of the [Taughtly docs](README.md).

## 6. Functional requirements and acceptance criteria

The original SF-01–SF-34 IDs are retained where relevant, with scope broadened; SF-35+ capture discovery decisions. Each ID is a product requirement with executable or documented independent acceptance test. P0 is core, P1 target-quality or enriched, P2 planned. Validate directly in clean tenants and independent inputs. Requirements conditional on platform availability are not deemed met without testing. Detail in later sections is normative; this table is the implementation checklist.

**Split-priority interpretation:** For an ID marked P0/P1, baseline P0 is the safe core behavior; target P1 is the remaining advanced capability. SF-23: deterministic alternate locator/checks and safe stop in P0, AI repair assistance in P1. SF-37: user can pause, guide/answer and safely resume in P0, tested interactive takeover and correction-to-draft in P1. SF-41: bounded conditions/finite list iteration in P0, advanced alternatives/nesting plus SF-42 in P1. SF-45: bounded approved file extraction/download and retention in P0, validated upload/generation in P1; any file operation advertised must be independently verified. SF-53: managed provision and fresh install in P0, independent customer Cloudflare deployment proof in P1. SF-60: accessible keyboard/label/status and i18n foundation in P0, broader locale and accessibility verification in P1 (core accessibility never deferred). Full Q99 quality release requires the applicable P1 acceptance gates. No unsupported operation may be advertised simply because its requirement exists.

### 6.1 Installation, capture and compiler

| ID / Priority | Requirement | Acceptance criteria |
|---|---|---|
| SF-01 / P0 | Native Forge installation and Atlassian identity | Clean site installs and opens app without separate account; installation/actor verified; missing entitlement/scopes explained; no developer tenant IDs hardcoded. |
| SF-02 / P0 | Guided onboarding and sample | First user sees Create skill/sample; independent actual portal automation with varying seeded inputs; onboarding skip; no mandatory credit card. |
| SF-03 / P0 | Domain policy, tenancy and roles | Explicit selected permitted origin; revoked user/other tenant cannot record, run or inspect. Default private; grant changes take effect before further effects. |
| SF-04 / P0 | External connections, secure auth | New cloud browser authorizes permitted account independent of recorder; password excluded from capture/model/logs; expiry pauses, revoke works. |
| SF-05 / P0 | Chromium extension capture | Chrome and Edge tested; pair, per-origin permission, visible start/pause/resume/stop, mark result, local structured events; no event from paused/unapproved/auth tabs. |
| SF-06 / P0 | Redact before capture transmission | Drop secrets and sensitive metadata; sanitize DOM/media/network metadata locally; user review/delete; raw tokens absent in recording/telemetry/model tests. |
| SF-07 / P0 | AI compiler and typed draft | Valid schema with goal, inputs/outputs, versioned steps, origins, effect and assertions; invalid response rejected/bounded repair; no auto-publish. |
| SF-08 / P0 | Infer variables, constants and outcomes | Distinguish sample value from runtime parameter; user can mark/correct; test with different input yields matching real output, not recorded value. |
| SF-09 / P0 | No-code draft editor | Natural-language changes produce reviewable diff, step add/edit/reorder/remove, parameters and assertions, human-readable steps; invalid revision blocks test. |
| SF-10 / P1 | Instructional correction and branching | Re-record a failed part, select alternative element, add a demonstration or branch, inspect diff, independently retest/publish; no silent contract mutation. |
| SF-35 / P0 | SOP and conversational creation | Paste/link permitted SOP or describe goal; produce draft and/or bounded exploratory session, questions for missing fields, prohibited effect stops. |
| SF-36 / P1 | Optional local voice annotations | User explicitly opts in, local client transcription (benchmark Whisper-class model), editable text; audio never sent or retained by server; disabled on unsupported devices. |
| SF-37 / P0/P1 | Collaborative teaching and takeover | Temporary authorized interaction, pause exclusive agent lease, user correction recorded safely (not secrets), verify handback and create draft changes; expire access. |

#### SF-04 first slice: skills on sites behind a sign-in

Approved by the owner on 22 December 2026, about 14:30 WAT, with the safety rules below. Design in [ADR 0018](adr/0018-signed-in-sites.md).

A skill can read pages that need a login, such as the account area of a supplier portal. It signs in with a login a Jira site admin stored for one website.

| Rule | What it means |
|---|---|
| Only a site admin stores the login | A username and password for one allowed origin. The Forge app checks, on its server, that the person holds Jira's "Administer Jira" permission before it stores or deletes one. The runtime encrypts it with a key only the Worker holds, and decrypts it only inside a run, to fill in the sign-in form in the cloud browser. |
| The login never leaks | Not in recordings, the skill contract, Rovo, MCP, Jira notes, logs, run records, error messages or proof pictures. The contract names it only by an opaque reference. Proof pictures black out the sign-in form, every password box and any text of the login the page shows. Tests search outputs and logs for the test password. |
| Read-only | A signed-in skill may send only the sign-in form's own POST, once, during sign-in. Everything else stays read-only unless the skill is also an approved action. |
| First version limits | No two-factor codes, no "remember me" and no sign-in through Google or other providers. If the site asks for one of these, the run stops with "Needs a person". |
| Practice site first | A made-up sign-in page on the practice site, with one test account, a ten-minute session cookie and an account page that shows "Your open invoices". The test password is a non-secret demo value in the practice site's configuration. `/orders` is unchanged. |
| Deleting the login | Removes the only copy. Skills that use it then fail with `LOGIN_MISSING` and say why. |

| Works | Does not work yet |
|---|---|
| One sign-in form with a username and one password box, on an allowed website | Two-factor codes, "remember me", single sign-on, sign-in spread over several pages |
| Adding a "Sign in with stored login" step in the skill form, or from a recording that skipped a sign-in form | Choosing the login from Rovo when teaching by describing |
| Read-only skills on signed-in pages | Changes on signed-in pages, until approved actions are merged |

#### SF-35 first slice: teach a skill by describing it in Rovo chat

Approved by the owner on 22 December 2026. Design in [ADR 0012](adr/0012-teach-by-describing.md).

A person describes a lookup in Rovo chat, such as "Make a skill that looks up an order's delivery status on https://supplier-demo.devfunsho.me/orders. Input is the order number." Rovo asks for one real example value if none was given, then calls the `draft-skill` action. Taughtly reads the page and saves a draft that only its owner sees. The person opens the Taughtly app in Jira to test and publish it. Read-only, allowed sites and the passed-test rule for publishing are unchanged.

| Works | Does not work yet |
|---|---|
| Server-rendered pages with one GET search form and up to 3 text fields | Pages that build their form or results with JavaScript |
| Fields found by their label, ID or name; one named submit button | Forms that search with POST, sign-in pages, several steps or several pages |
| Results labelled by `dt`/`dd`, a table header cell and its cell, or `aria-labelledby`, with a test ID or DOM ID | Results without a test ID or DOM ID, or with no label next to them |
| A check that the record shown is the one asked for, when the page repeats the input | Choosing from a list, checkboxes and other non-text inputs |
| The site's "nothing matches" message, when it has a test ID or DOM ID | Editing the draft's steps from chat; the draft is changed in the app only |
| Says what is missing, and what the page shows, instead of guessing | External MCP clients: the action is on the Rovo agent only |

Acceptance: a description of the practice site's order lookup produces a draft that passes its test with PO-2002 ("In transit") without edits, publishes, and answers "Delayed" for PO-3003 in Rovo. A description the page cannot satisfy saves nothing and names what is missing.

### 6.2 Test, publish, discover and distribute

| ID / Priority | Requirement | Acceptance criteria |
|---|---|---|
| SF-11 / P0 | Mandatory independent test | Different input and expected result verified in real browser; unsafe writes blocked or specifically approved in safe test; failed assertions prevent autonomous publish. |
| SF-12 / P0 | Versioned publication | Publish immutable tested contract hash with validation record and grants; new draft does not mutate published version; activate atomically or reconcile failing activation. |
| SF-13 / P0 | Lifecycle, share, revoke and rollback | Authorized owner grants audience explicitly; revoke/retire rejects new runs and stops further prohibited actions; rollback only to still-authorized validated version. |
| SF-14 / P0 | Contextual discovery | Rank candidates by approved scope, semantics and contextual applicability; give reason and required input; ambiguity asks caller; unauthorized candidate invisible. |
| SF-15 / P0 | Contract retrieval | Authorized role receives actual immutable version, schemas, effects and connection requirements; newly published skill discovered without manifest change; no secret leakage. |
| SF-30 / P0 | Portable skill package | Export approved version in JSON and SKILL.md, schemas, fixtures/assertions, approved documentation, manifest/checksums; redact private data, no credentials/grants. Independent host rebinds tools and tests. |
| SF-38 / P1 | Team library collaboration | Collections, ownership, shared draft/review/comments, duplicate template, version history, explicit sharing; concurrent edit conflicts surfaced, no overwrites. |
| SF-39 / P1 | Self-improving version policy | Diagnose repeated failures, create bounded repair proposal; default owner approval then test/publish; configurable auto-activate only equivalent behavior, approved policy and independent regression pass; material changes require human. |
| SF-40 / P2 | Community marketplace/templates | Browse/import template metadata/version/source; scan contract, review permission and rebind connection; import as untrusted draft; no automatic code execution or activation. |

### 6.3 Execution, risk and orchestration

| ID / Priority | Requirement | Acceptance criteria |
|---|---|---|
| SF-16 / P0 | Authorized asynchronous start | Validate tenant/caller/version/input/grants/budget; atomically reserve idempotency and create run; duplicate same request returns same run; conflicting payload rejected. |
| SF-17 / P0 | Bounded hybrid execution | Real independent browser worker, typed operations and semantic locators; model fallback constrained to current approved goal/step/origin/effect; out-of-scope action blocks. |
| SF-18 / P0 | Successful result verification | Typed output and required assertions with evidence; mismatched ID, stale result, ambiguous effect not success; no model-only proof for consequential writes. |
| SF-19 / P0 | State, progress and evidence | Durable run ID, actual step/state events, permitted redacted evidence, outputs and distinct delivery outcome; no fake progress, links access-controlled. |
| SF-20 / P0 | Cancel, safe retry, partial state | Stop before next effect; recover only proven idempotent/safe operations; distinguish unknown and already completed; resume safe checkpoint or human review. |
| SF-21 / P0 | Authentication/input pause | Expired auth/parameter/approval wait; secure user action; provider challenges manual; close idle sessions where possible; resume with current policy or expire without hidden action. |
| SF-22 / P0 | Approval-controlled legitimate writes | Exact effect preview and one-time approval when required; deny/changed hash no write; prove actual result, reconcile unknown side effects before retry. |
| SF-23 / P0/P1 | Bounded adaptation | Reasonable locator/layout variation works under same policy and checks; substantial change stops, repair draft + independent test; no new domain/effect. |
| SF-41 / P0/P1 | Conditions, lists, loops and alternative paths | Typed predicates, explicit branch/otherwise, finite iteration and budget; no arbitrary code, invalid data pauses/fails; nested scopes enforced. |
| SF-42 / P1 | Composable skills | Child versions pinned, inputs/outputs validated, cycle/depth limit, all nested grants and effects checked; completed children retained; failure path/compensation only approved. |
| SF-43 / P1 | Scheduled/event-driven runs | Configured schedule/time zone or authenticated trigger, explicit service grants; idempotent event and loop prevention; no trigger on revoked skill. |
| SF-44 / P1 | Batch / parallel / priority | Bound by tenant/connection/resource concurrency and quota; duplicate record writes serialize or stop; per-item status/cancellation; no cross-tenant blocking or effect duplication. |

#### SF-22 first slice: actions with approval

Approved by the owner on 22 December 2026, at about 14:00 WAT, with these safety rules. Design in [ADR 0016](adr/0016-approved-actions.md).

A skill may change something on a website (`effect: "write"`), but only after a person approves the exact change for that one run.

1. **The exact change is shown first:** the site, the page, every field with the value it will fill in, and the button and request it will submit.
2. **One approval per run.** It covers that run with those exact values and expires after 15 minutes. It is bound to a hash of the contract, the version, the inputs, the planned change and the approver. If anything differs at run time (values, page, target request), the run stops and nothing is submitted.
3. **Only a Jira user can approve, in Jira.** Approval happens in the Taughtly app. Rovo and outside agents over MCP can ask but never approve. Schedules and Jira Automation can never run changing skills. The server enforces this.
4. **Tests make no real change.** A test runs up to the final submit and stops, after checking that the form and fields are found. The one exception is our own practice site, where a full test may submit.
5. **Hard limits, enforced on the server:** no payments, no deletes, no sign-in or credentials, no file uploads, only the skill's allowed sites, only the declared submit request (method and exact path). Every other non-GET request is blocked.
6. **Proof.** An audit record of who approved what and when, and the run, with a proof picture before and after the submit.
7. **Practice site only for the first version.** The made-up "Request a delivery update" form on supplier-demo.devfunsho.me. `/orders` stays exactly as it is.
| SF-45 / P0/P1 | File capability | Read/download/upload/generate approved data types; validated media/size, access/expiry, destination authorization; suspicious file quarantined or blocked; checksum/provenance; no arbitrary execution. |
| SF-46 / P1 | Execution learning and skill suggestions | Use only authorized sanitized outcomes within tenant; derive repair candidates, diagnose recurrent gaps, recommend teach without hidden browser surveillance; consent/review before material changes. |
| SF-47 / P0 | Cost-aware execution and quotas | Reserve metered budget, use deterministic first, cap model/work/browser resources, close on completion/pause, meter actual attempts; quota denial visible; no surprise paid overage. |
| SF-48 / P0 | Provider outage and fallback | Backoff/queue within expiry, fallback only pre-approved compatible provider and data policy; preserve status; no unknown write retries, no fabricated result. |

### 6.4 Ecosystem integration

| ID / Priority | Requirement | Acceptance criteria |
|---|---|---|
| SF-24 / P0 | Native Rovo agent and instruction skill | In actual Rovo, discover newly published skill, get contract, resolve inputs, execute and fetch verified result; create/test draft through permitted action; queued not success. |
| SF-25 / P0 | Native Atlassian MCP | Actual `rovo:mcp` manifest tools exercised by eligible agent; demonstrate dynamic registry and compatible client where enabled; no claim based on standalone server alone. |
| SF-26 / P0 | Jira context and write-back | Read authorized issue/fields/comments/linked items only needed; verified result posted once or configured field updated; access denied clearly separate from external result; no unapproved status transition. |
| SF-27 / P1 target | Assignable remote Rovo agent | Actual Jira assignment or supported mention/chat routes A2A task to authorized registry; validate token/callback and actor; async result/input/auth pause; evidence in Jira. |
| SF-28 / P1 target | Confluence procedure grounding | Read linked authorized SOP/page/version, create draft, compare policies, generate reviewed doc/report; changed page flags review; denied/private no data exposed. |
| SF-29 / P1 target | Teamwork Graph | Supported documented query consumes actual graph with required scopes; graph context materially affects skill ranking/verification; verify empty/denied results; ordinary REST alone not bonus. |
| SF-49 / P0 | External MCP interoperability | Managed endpoint authenticates scoped external client; generic tools and per-skill dynamic tools present only authorized latest/pinned versions; new skill without deploy; independently test compatible client. |
| SF-50 / P1 | Atlassian Automation | Actual supported trigger/event invokes configured skill or result action under explicit policy, validates event, dedupes, prevents feedback loop; document capability limits. |
| SF-51 / P1 | Jira extended operations | Configurable authorized comments, attachments, fields, transitions and follow-up items; exact effect preview, dedupe and separate delivery state; permission denial preserves run result. |
| SF-52 / P1 | Context-aware suggestions | Suggest relevant skill by actual task, team, SOP context and approved scope; ask if ambiguous and recommend teach when absent. Never imply unrestricted org access. |

### 6.5 Governance, distribution and operations

| ID / Priority | Requirement | Acceptance criteria |
|---|---|---|
| SF-31 / P0 | Audit, retention and deletion | Tenant-scoped create/version/grant/run/approval/revoke/delete events; sanitized evidence expiration, deletion requests; no raw secrets. |
| SF-32 / P0 | Emergency stop and budget | Suspend tenant/skill/connection; queued rejected and active halted before next effect; quotas enforced across retries and concurrency. |
| SF-33 / P0 | Connection/tenant isolation | Authenticated server-side scope, encrypted credential/session leases, no cross-tenant IDs/evidence; verify with negative tests. |
| SF-34 / P1 target | Marketplace review readiness | Real clean tenant install, truthful listing, privacy/security/terms/support, provisioning, test access; submit only when qualifying, actual ticket/listing evidence. |
| SF-53 / P0/P1 | Managed and self-host deployment | Cloudflare deploy path with own resources/keys and guided Forge setup; no required managed backend for self-host; validate fresh tenant; provider limits documented. |
| SF-54 / P0 | Companion/extension identity pairing | Auth via Forge session, one-use short-lived pairing, revocation, origin/tenant binding and scope; no global API secret in extension. |
| SF-55 / P0/P1 | BYOK/provider selection | Managed default no credentials configuration; optional user key stored in vault and allowed model/providers; respect egress, cost, retention; invalid key fails safely. |
| SF-56 / P1 | Auditable approvals and permissions | Immutable sanitized approval/grant log, actor/version/hash/timestamps, access-restricted audit export; exact effect and one-use validation on resume. |
| SF-57 / P1 | Uninstall and migration | Revoke installation, cancel pending, halt active before effect, disconnect credentials, retain/delete per policy; export safe portable workspace, rebind destination and retest; no active grants migrated blindly. |
| SF-58 / P1 | Documentation, release automation and open source | Apache 2.0 repo, licence notices, no sensitive data, pnpm install/run/test docs, ADRs, deployment, version release, supported operation matrix; clean build and installation. |
| SF-59 / P2 | Alternative local/Node and other providers | Core contracts run against portable adapter; independent Node/self-host deployment where supported; transparent capabilities, no cloud dependency in core; actual isolation and auth tests. |
| SF-60 / P0/P1 | Accessibility and localization foundations | Keyboard and labels, status announcements, desktop capture/mobile review, i18n keys/locales/time/currency; accessible errors; tests/report against WCAG target. |
| SF-61 / P1 | Commerce-ready quotas and transparency | Free managed trial/no card, usage dashboard and configurable caps; exact pricing not decided until benchmark, opt-in before charges; self-host/BYOK alternatives. |
| SF-62 / P1 | Early approval dependency management | Track real publisher accounts, extension and Marketplace review prerequisites/status and evidence; submit compliant builds earliest eligible; continue independent development. |
