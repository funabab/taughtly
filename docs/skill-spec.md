# Skill specification

> Canonical contract, supported operations, capture and learning pipeline, composition, packaging. Part of the [Taughtly docs](README.md).

## 7. Skill specification, learning and editing

### 7.1 Canonical contract

A recording, SOP or chat is an input to learning, never executable authority. A skill is an identity and an immutable published version of a versioned domain-specific contract. The registry is dynamic tenant data, not generated Forge manifest modules. Draft compiled contract, test result/proof, version publication and policies are distinct. Model output must pass schema validation (Zod/JSON Schema), deterministic policy rules, and human review/test. Exports use the same canonical contract, not a second representation maintained manually. External execution requires local reauthorization and compatible interpreter. When native tools/APIs are supported, represent them as declared operations with verified adapter and effect policy, not a new free-form script.

| Field | Required semantics |
|---|---|
| schema_version, skill_id, version_id, contract_hash | Stable identity, immutable revision, migration and integrity; canonical serialized hash at validation/publication. |
| metadata | Name, business intent, description, tags, owner, approved examples, supported environments, locale and optional instruction refs; no confidential sample strings. |
| input_schema | JSON Schema subset: typed named inputs, required/default/validation, allowed source, sensitivity. Distinguish explicit, context-resolvable and user-confirmed. |
| output_schema | Required/optional/null fields, typed dates/amounts, data types and provenance. Distinguish not-found or partial from required completed result. |
| context_requirements | Applicable team/project, authorized SOP refs and versions, input source policy, source citations, conflicts. No implicit permission. |
| parameters and bindings | Typed references to inputs, supported literals, prior step outputs, scoped loop variable, child outputs. Secrets by opaque connection reference only. |
| preconditions | Allowed origin/path and connection, required page state, record/user context, supported provider capabilities and environment. |
| effect policy | Read-only / bounded write / high / blocked, exact operation type, approved destination and effect, risk and approval, allowable retry/compensation. |
| workflow graph | Ordered nodes, dependencies, typed branching, loop bounds, child version pins, limited alternatives, error links/compensation, terminal outcome definitions. |
| verification | Pre/post predicates, required IDs/fields, output source and actual confirmation, negative outcomes, freshness; no arbitrary executable expressions. |
| evidence policy | Selective sanitized extraction/screenshot/check events, retention, audience and visibility. |
| execution policy | Manual/assisted/autonomous, allowed trigger modes, max steps/iterations/depth/active time, resource locks, retry/timeout/approval policy; quota bounded independently. |
| validation and provenance | Recording/SOP/creation method references, compiler/model/version, sample test IDs, input diversity, expected ground truth reviewer, approved version, timestamp/freshness. |
| dependency manifest | Child skill exact versions and contract hashes, required tools/adapters, no secrets; declared compatibility. |

Use a recursive typed AST and safe expression grammar, not executable generated code. Allowed input types: string (min/max/pattern where safe), integer/number with range, boolean, enum, date/time with timezone semantics, array/object with bounded shape, authorized file reference (not arbitrary path), record reference, connection reference. Validate schema and bounds before dispatch and after extraction. Secret params are references; direct raw values never passed to agent or exported. Use typed currency/amount (minor units plus ISO code or validated decimal) rather than floats for financial representation. Default values must be user/policy-approved, not hallucinated. Missing values → authorized context lookup where allowed → configured default → ask invoking agent/user → pause. Never fabricate required values.

### 7.2 Illustrative canonical contract (logical, not frozen schema)

```json
{
  "schema_version": "1",
  "skill_id": "supplier-order-status",
  "version_id": "v3",
  "intent": "Retrieve supplier order delivery status",
  "input_schema": {"type":"object","required":["order_id"],
    "properties":{"order_id":{"type":"string"}}},
  "output_schema": {"type":"object","required":["order_id","status"],
    "properties":{"order_id":{"type":"string"},"status":{"type":"string"}}},
  "allowed_origins": ["https://supplier.example"],
  "effect": "read_only",
  "nodes": [
    {"id":"s1","op":"navigate","path":"/orders"},
    {"id":"s2","op":"fill","locator":{"role":"textbox","name":"Order number"},
      "value":{"ref":"input.order_id"}},
    {"id":"s3","op":"click","locator":{"role":"button","name":"Find order"},
      "declared_effect":"lookup"},
    {"id":"s4","op":"extract","mapping":{"order_id":"Order number","status":"Delivery status"}}
  ],
  "assertions": [
    {"op":"equal","left":{"ref":"output.order_id"},"right":{"ref":"input.order_id"}},
    {"op":"exists","value":{"ref":"output.status"}}
  ],
  "failure_policy": "pause_or_fail",
  "evidence": ["sanitized_extract","assertion_result","source_url"]
}
```

Example URL is fictitious; actual extraction needs reviewed locators and expected allowed values, not just labels. Resolve relative paths against approved origin and validate actual redirect. In implementation, action manifest + schema version + provider compatibility + test/evidence + policy are checked separately from example. A no-result path is an explicit verified business outcome only when covered by contract, otherwise needs review/failure. A distinct input test proves transfer; a success message without correct ID does not. Runtime input schema must disallow unknown keys where possible; max size/depth; public action responses consider platform tool limits.

### 7.3 Supported operation families

| Operation | Behavior and restrictions |
|---|---|
| Navigate / wait / observe | Approved origins/paths, bounded load/wait, allowed network policy; never navigate solely because page prompts it. |
| Click / fill / select / submit | Semantic candidates, typed values, explicit element/effect classification, validation before effects; passwords only from vault via special operation outside recorder and AI. |
| Extract / assert | Scoped DOM/accessibility/output mapping; typed values, expected identity/freshness/confirmation, redacted source evidence; no arbitrary DOM dump. A table or list becomes typed rows (`extract_list`, at most 50 rows, checked with `every_row`; [ADR 0015](adr/0015-list-results.md)). |
| File download/upload/generate | Approved purpose, safe content validation, limits, object reference/provenance/TTL; explicit destination and risk; no arbitrary filesystem, macro execution or remote scripts. |
| Branch / loop / foreach | AST predicates (`equal`, `exists`, ranges, membership, bounded logical combinations); max iterations, max steps, runtime quotas; explicit default/unknown path; no infinite or recursive execution. |
| Call child skill | Resolve pinned version/hash and independent input/grants; verify effects and outputs; inherited sub-budget; cycle prevention and call depth limit. |
| Human action / approval | Pause with exact missing data or proposed effect; validated event and current grants to resume; expiry; no new model authority. |
| Verify / terminal | Typed outcome complete/negative/partial/unknown/failure; checks and evidence; optional authorized compensation, never automatic undo without procedure. |
| Future API adapter | Declared scoped method/tool, request/output schema and effect; prefer practical authorized integration; same policy and verification. |

### 7.4 Capture and learning pipeline

1. Chromium extension (WXT candidate) pairs with native app, obtains per-origin permission, records only explicitly selected tab(s) while visible state active. Normalize trusted user events: click, input change metadata, selection, navigation, semantic locator candidates (role/name/label/text/attributes), timestamp, limited DOM/accessibility changes, recorded result markers and optional annotation. Network metadata only when necessary and consented: method, status, sanitized route/timing; no request/response bodies, cookies, auth headers or query secrets by default. No capture of unrelated tab, incognito unless separately supported/authorized, browser password manager or suspended state. Cross-origin frames, downloads, file picker, native dialog, CAPTCHA and unsupported UI are flagged; explicit consent/permissions for supported multi-origin demonstration. Use minimal extension permissions, descriptive store disclosure, no remotely executed extension code.
2. Redact locally before transmission: deny password/credential inputs, known secret patterns and user-configured selectors; suppress screenshots or mask boxes where uncertain, tokenize sample placeholders, sanitize URL and text; preview/redact/delete. Client-side optional voice: local speech model (e.g., Whisper-class via WebGPU and compatible fallback), explicit mic start/stop, no audio upload/persistence, editable transcript; no unsupported browser claim before benchmark. Do not send raw video or full-page dumps as default.
3. Normalize recording into semantic actions; dedupe repetitive events; derive variable candidates from sample and optional second example. Written SOP/chat input and authorized exploration observation join same evidence schema; author supplies goal, allowed domain, expected outcome and what may vary. Model drafts contract and unresolved questions under strict JSON output schema. Compiler validates declared ops, allowed origins, risk, variable mapping, bounded loops, DAG/cycles, secret scan and policy. Retry malformed output within bounded budget, then show failure with actionable correction. No direct publication/execution from compiler.
4. Review in editor. Human-readable numbered plan, parameter suggestions, result fields, confidence/ambiguity, policy, evidence and provenance. Natural language edit proposes diff; deterministic structured editor supports order/edit/branch/loop/child mapping; visual binding and re-record partial step; highlight changed effect/scope/verification and require review. Advanced contract JSON editing is validated declarative editing only; no arbitrary code editing hosted. Stale test invalidation tied to tested contract hash. Collaborative drafting uses revision checks and conflict resolution (no last-write-wins for safety-critical contract).
5. Explore where requested: agent has a temporary isolated approved browser and explicit learning goal. Read or safe UI interactions only until authorized effect. Ask human input when uncertain. Preview and takeover with exclusive controller lease; corrections become evidence or draft plan, not authority to perform unattended effects. Never capture auth interaction. If a site changes materially, learning creates separate draft; independent test before publish.
6. Test with safe new input and author-verified expected result, not recorded answer. Read-only test real; write test in authorized disposable/nonproduction record or exact approved test effect. Dry-run plans show intended steps and assertions without effects; never advertise dry-run as verified execution of a real write. Verify negative and failure branch behavior. Record test ID/version/hash, policy and environment, model/provider versions, timestamps, evidence, output correctness, known supported features. Admin approval optional by role/workspace, successful test mandatory for autonomous publication. An untested draft may be saved/shared for review but not exposed as autonomous executable capability.
7. Publish immutable version under publisher authorization, active pointer update atomically; no Forge deployment. Dynamic discoverability verified via tools. New draft has own ID. Stale test or material dependency change requires review/retest; lifecycle and freshness displayed separately. Retire/suspend/revoke stop new execution; rollback only to previously tested version with current permission/dependency/freshness validation.

### 7.5 Self-improvement and composition

Bounded adaptation means deterministic locator and recorded alternatives first; a model can propose a semantically equivalent locator within the current allowed DOM context and intent. Runtime validates actual element, precondition, effect and final assertions independent of model. If layout or behavior changes substantially, stop and generate draft repair. Do not extend permitted websites, operations, input semantics, policy or expected effects. Record adaptation separately from active contract. Default repair policy: diagnose, propose diff, author approves, regression tests, publish. Owner may opt in to narrowly scoped automatic equivalent repairs if all declared checks and distinct-input tests pass and policy permits; changes to intent, effects, destinations, grants, inputs/outputs or approval rules always require human review. New version only; in-flight version pinned. Learn within tenant, consent and retention; no cross-tenant training. Suggest a new skill from repeated authorized failed discoveries or explicitly captured activities, not passive employee surveillance.

Composition: create a composite contract with typed edges and input/output mapping, finite DAG/conditional graph, child references pinned to version/hash and effects. Reject cycles/invalid mappings; enforce depth/step/time/budget, child/grant checks at parent start and again at child invocation/resume. The parent cannot expand rights by invoking child or inheriting another user's connection; effective permission is intersection; share parent does not implicitly share private child. Every successful child records own run/effects; parent aggregate only succeeds if all required outcomes verified. Optional failure path requires declared handling and proof; otherwise pause/fail or partial/unknown. Retry only independently safe child/checkpoint; do not rerun completed writes. Compensation is explicitly approved/pinned, may fail; report result. If nested dependency revoked, suspend new parent/child effects; document previously completed operations, no automatic undo. Parent version updates pin new graph after testing; child newer version is not substituted automatically.

### 7.6 Portable packaging

Canonical package: manifest.json (skill metadata and schema version, required adapter capabilities, checksums and licence/source), skill.json (declarative versioned contract with schemas), SKILL.md (agent-readable instructions and generic MCP invocation guidance), optional fixtures/approved test descriptions, supporting sanitized documentation and adapter mappings. Package has no secrets, live tokens, recorded private customer values, original authorization grants, auth state or personal evidence by default. Export authorization and recipient context checked. A standalone executable export may be generated as a separate later adapter if safe/portable; it is not arbitrary executable script authorized to run inside the hosted service. On import, verify schema and checksums/source, scan dependencies, disallow arbitrary executable payloads and dangerous fields, rebind permitted connection/domain, review/test independently, publish local version. Community packages remain untrusted; verified publisher metadata may help selection but never grants authority. Agents may execute with Taughtly hosted MCP or use the portable guide/spec in their own supported local interpreter. External execution is outside the hosted guarantee; document required tools and safety responsibilities.
