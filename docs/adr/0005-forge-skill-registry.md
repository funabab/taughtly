# 0005: Skill registry in Forge, reached through fixed Rovo and MCP tools

- Status: accepted for the registry. The proof in real Rovo chat is still open.
- Date: 2026-12-21
- Affects: SF-01, SF-14, SF-15, SF-24, SF-25, V01, A02, A03

## Context

A skill taught by a user must reach Rovo without a new deployment. Forge fixes its modules at deploy time: [`rovo:mcp`](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/) lists up to 50 [actions](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/), and [`rovo:skill`](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/) bundles static instruction files. Neither can be created at run time. [Feasibility V01](../feasibility.md) already approves generic static tools for this case.

## Decision

**Tools.** Four fixed actions read a live registry: `discover-skills`, `get-skill-details`, `run-skill` and `check-identity`. The Taughtly agent, one static `rovo:skill` playbook and `rovo:mcp` all use the same four. Forge actions accept flat values only, so `run-skill` takes the skill's inputs as JSON text and checks them against the stored schema.

**Records.** A registered skill wraps the canonical `skillContractSchema` with its hash, owner, status, latest test and revision. The registry assigns both IDs. Records are Forge custom entities, which Forge keeps separate for each installation, so the installation is the tenant boundary. Changes use a transaction that checks the revision.

**Access.** The caller comes only from the context Forge passes to the function, never from tool inputs. Atlassian's pages name two places for it (`context.principal.accountId` and `context.accountId`), so both are read. Drafts are visible to their owner only, and "not yours" gets the same answer as "does not exist". `check-identity` compares the caller with Jira's own answer for the user's token.

**Publishing.** Publishing needs a passed test of the exact contract hash (Q19). Nothing can record a test yet, so every skill is a draft for now. The Forge page has no publish button until testing works.

**Running.** `run-skill` checks access and inputs, then returns `EXECUTION_UNAVAILABLE` with `runStarted: false`. It never returns a run ID.

**Websites.** The registry refuses local, internal and IP addresses. This is only a first filter: a public name can still point to a private address, so the runtime must check the address it connects to.

**Activity.** Each tool call is stored for 30 days with its caller, tool, outcome and returned skill names, and only that caller can see it. Input values and search text are never stored. Logs leave out account IDs too.

**Packaging.** Forge's Webpack step cannot resolve the `.js` import paths in our TypeScript packages. The functions are bundled with Vite and uploaded through [manual packaging](https://developer.atlassian.com/platform/forge/manifest-reference/packaging/) (Preview). `pnpm build` loads the finished bundle, because Forge no longer checks it. `apps/forge` stays on TypeScript 6, because `forge lint` calls a TypeScript API that version 7 removed.

## Evidence

A temporary function ran on the demo site's Forge runtime (development 3.1.0, 2026-12-21 16:31 UTC) against real Forge storage, using two made-up callers. It was removed in the next deployment, along with its two records.

| Check | Result |
|---|---|
| Create two skills without a deployment, then list them as their owner | Both returned |
| Search "find invoices" | Only the invoice skill |
| Another caller lists, then asks for details by ID | Nothing, then `SKILL_NOT_FOUND` |
| Run with valid inputs | `EXECUTION_UNAVAILABLE`, `runStarted: false` |
| Publish without a test | `TEST_REQUIRED` |
| Replace and delete with an old revision | Both refused |

This does not prove V01. Still untested: Rovo choosing and calling the tools, `rovo:mcp`, a real person's identity, and the page inside Jira. They need a signed-in browser session. The steps are on [#8](https://github.com/funabab/taughtly/issues/8).

## Limits

- Roles and grants are not built. Any Jira user on the site can create private drafts.
- Search matches words, not meaning, and reads at most 500 published skills.
- A contract cannot be edited after saving. New versions come with the test flow.
- Agents triggered by automation rules cannot use `run-skill`, because Forge blocks `TRIGGER` actions there.
- `rovo:mcp`, `rovo:skill` and manual packaging are Preview features and can change at short notice.

## Fallback

If Rovo does not offer the agent on a site, the same actions stay available to custom agents in Rovo Studio through `rovo:mcp`. If neither works, the Forge page still manages the library, and the external MCP server ([ADR 0004](0004-external-mcp-server.md)) covers other clients.
