# 0004: External MCP server — transport, scoped tokens, dynamic tools

- Status: accepted
- Date: 2026-12-21
- Affects: SF-25, SF-49, V08

## Context

Gate V08 ([feasibility](../feasibility.md)) requires a standard-transport external MCP server in `apps/mcp-server` with scoped, revocable access, dynamic per-skill tools that appear without redeploy, denial cases, and one recorded run from a real external agent. The tool contract is in [integrations section 9.2](../integrations.md); auth and negative-test requirements are in [security](../security.md) and section 9.3. Skill execution itself is a later milestone, so this spike must never fabricate a run.

API facts were checked with Context7 against the TypeScript SDK (`/modelcontextprotocol/typescript-sdk`) and cross-checked in the installed `@modelcontextprotocol/server` 2.6.0 type definitions: `createMcpHandler(factory, { legacy: 'stateless' })` is the documented Workers entry (fresh `McpServer` per request, `authInfo` passed through to the factory and to handlers as `ctx.http.authInfo`), `server.registerTool(name, { inputSchema, annotations }, handler)` validates arguments with Zod and returns `isError` results on failure, `fromJsonSchema` converts a JSON Schema document to a Standard Schema for dynamic tools, and `requireBearerAuth({ verifier })` is the web-standard bearer gate (401 `invalid_token`, generic challenge body).

## Decision

- **Transport.** Streamable HTTP at `POST/GET/DELETE /mcp` on the existing `apps/mcp-server` Worker (`/health` unchanged). One shared `createMcpHandler` with a per-request factory; the stateless legacy fallback serves 2025-era clients (Claude Code, Codex) and the modern path is handled by the SDK. No session state is kept server-side.
- **Tools.** Generic `discover_skills`, `get_skill_details`, `execute_skill` (section 9.2 names/shapes, scoped subset for this spike) plus one dynamic tool per granted skill, named `skill__<skillId>` with the schema of the active version, registered from registry records on every request. Publishing, re-versioning or retiring a record therefore changes `tools/list` on the next request with no redeploy. Dynamic handlers re-resolve the active version and revalidate inputs at call time, so version changes are honored on invoke. Generic tools are always registered for authenticated clients and enforce actions inside the handler; dynamic tools are listed only when the grant includes both `execute_skill` and that skill. Responses carry text JSON plus `structuredContent` with `ok`, a stable `code`, and `nextAction` where useful — never secrets (section 9.2).
- **Ports and fixture.** `SkillRegistryPort`, `AccessTokenStorePort`, `AccessGrant`, `SkillRecord` and `Clock` live provider-neutrally in `packages/contracts/src/mcp.ts`. `packages/skill-schema` is untouched (owned by the Forge registry spike V01/#8). The app ships a clearly labelled DEVELOPMENT FIXTURE (`apps/mcp-server/src/fixture.ts`): two synthetic `tenant-demo` skills (the first follows the fictitious example in [skill-spec](../skill-spec.md)) and in-memory registry/token-store implementations. The real Forge/D1-backed implementations replace the fixture behind the same ports.
- **Scoped tokens.** Opaque bearer tokens; only SHA-256 hashes are stored. A grant binds tenant, explicit skill list, actions (`discover_skills`/`get_skill_details`/`execute_skill`), expiry (epoch seconds) and optional revocation. The bearer gate authenticates every request; the factory re-resolves the grant per request and handlers recheck tenant/skill/action, so revocation and expiry apply to the very next call. Gate denials are a generic 401 `invalid_token` (no oracle); tool denials are typed envelopes, with missing, cross-tenant and ungranted skills all answering the same `not_found` (SF-14: unauthorized candidates stay invisible). Logs contain only event/tool/code/client/tenant/skill identifiers — never tokens, headers or inputs; SDK diagnostics are silenced.
- **No execution yet.** `execute_skill` and dynamic tools validate authorization and inputs, then return `isError` with `code: execution_not_available` and `status: not_available`. No run id, no fake progress, no success claim.
- **Fixture seeding.** The development tokens are public strings, so they are seeded only when `MCP_DEV_FIXTURE` is `true`, which only the local `dev` script sets. A deployed Worker without it rejects every token. They are seeded lazily on the first request of each isolate. (An earlier top-level-await seed returned 401 for every token under `wrangler dev`; lazy seeding fixed it and is robust across isolate lifecycles.)

## Evidence

Environment: macOS (Apple Silicon), Node v26.15.0, pnpm 12.25.1, `@modelcontextprotocol/server` 2.6.0, Claude Code 2.1.353. No deployment, no paid services; everything ran on localhost and the dev server was stopped afterwards.

Automated tests (`apps/mcp-server/src/index.test.ts`, 14 tests; full gate `pnpm check` exits 0: lint, typecheck, 15 tests, all builds including the Wrangler dry-run bundle):

- `tools/list` shows generic + dynamic tools; adding/removing registry records changes the listing on the next request without restarting the app.
- Missing token → 401; unknown token → 401 (`invalid_token`); service-level reasons distinguish `missing_token`/`unknown_token`.
- Wrong tenant: other-tenant client sees only its own skill; details/execute for this tenant's skills → `not_found`.
- Wrong scope: read-only grant gets `forbidden` on execute and no dynamic tools; narrow grant (one skill) sees/executes only that skill.
- Expired token (injected clock advanced past `expiresAt`) → 401 on the next call; revoked token → 401 on the next call after an initially successful list (recheck-per-call proof).
- Malformed input: missing/empty `skillId`, wrong-typed and missing required skill inputs, bad discovery cursor, and a malformed JSON body are all rejected (`isError` / `validation_error` / HTTP 400).
- Execute (generic and dynamic) returns `status: not_available`, `code: execution_not_available`, and no `runId`.
- No token or token hash appears in any response body, captured app log, or console output across a full flow including denials.

Recorded real-client run (temporary config only; `--strict-mcp-config` ignores the user's own MCP configuration and nothing was written to global or project settings; the temp file was deleted after the run):

```sh
pnpm --filter @taughtly/mcp-server dev   # localhost:8789, fixture registry/tokens
claude --strict-mcp-config --mcp-config <tempfile> -p "<ask for discover/details/execute>" \
  --allowedTools mcp__taughtly__discover_skills mcp__taughtly__get_skill_details mcp__taughtly__execute_skill
```

Claude Code 2.1.353 connected over Streamable HTTP and reported: `discover_skills` → `supplier-order-status` (v3, `read_only`) and `expense-report-summary` (v1, `read_only`); `get_skill_details` → versionId `v3`, effect `read_only`, required `order_id`, `testStatus: passed`; `execute_skill` → `status: "not_available"`, `code: "execution_not_available"`, and correctly told the user the skill did not run. Two earlier attempts are part of the record: the first returned 401 everywhere (the top-level-await seeding bug above, fixed by lazy seeding), the second was denied tool permission in headless mode until the tools were allow-listed. Codex 0.179.0 is installed but was not needed once Claude Code completed the run; only one real client is required by the gate.

## Consequences

- The fixture store is per-isolate in-memory: restarts forget runtime revocations, and multiple isolates would not share grants. Production must back both ports with durable storage (Forge policy + D1, per [architecture](../architecture.md)); the port shapes already allow that swap without touching tool code.
- There is no OAuth authorization server yet: no discovery (`oauth-protected-resource`), consent flow, dynamic registration or audience check (`expectedResource` unset). Tokens are pre-issued scoped credentials, suitable for the spike and for trusted configured clients. Clients that require a browser OAuth flow cannot use this endpoint until that work lands; the documented fallback for V08 is the native Rovo tool path (SF-25) and the portable skill package, not a claim of universal client support.
- Stateless serving means no server-initiated notifications; clients learn about listing changes by re-listing, which is how the dynamic-tool proof works.
- Only the discover/details/execute subset of the section 9.2 contract is exposed. `create_skill`, `test_skill`, `request_publish`, `get_execution_status`, `cancel_execution`, `post_result_to_jira` and `recommend_skill` remain unimplemented, as does execution itself; each needs its milestone before it may be advertised.
- Dynamic tool names derive from the skill id alone, so a new version keeps the name while its schema refreshes; handlers revalidate against the current version, and a breaking input change surfaces as `validation_error` rather than a silent mismatch.
