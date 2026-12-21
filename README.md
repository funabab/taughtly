<img src="assets/icon.svg" width="64" height="64" alt="">

# Taughtly

**Teach your AI agents by doing.**

Taughtly is an open-source, Atlassian-first platform that turns the way people already work into skills AI agents can run. You show or describe a task once. Taughtly turns it into a typed, tested and versioned skill. Rovo and other authorized agents can then run it with new inputs and return results that have been checked.

> **Status: working prototype.** On 21 December 2026 the whole chain ran with real Jira, Rovo and cloud browsers: a recording became a tested, published skill, and its answer was added to a work item. Skills only read for now, and only our practice site has been tested from start to finish. Some of what follows is still planned. Progress is tracked against the [roadmap](docs/roadmap.md).

## The problem

Agents understand business information but often can't carry out the procedures a team depends on. Many tools have no practical integration, and small teams can't build one for every task. General browser agents have to rediscover the procedure each time and offer weak proof of what they did.

Taughtly lets the person who knows the task teach it, while the business keeps control of who can run it, where and with what approval.

## How it works

1. **Teach.** Record a workflow with the Chromium extension, paste a written procedure, or describe the goal in chat.
2. **Compile.** Taughtly drafts a typed contract with inputs, outputs, steps, allowed sites and checks, and asks about anything unclear.
3. **Test.** Run the draft with inputs that differ from the example. Autonomous skills must pass this step.
4. **Publish.** Release an immutable version, private by default. New skills need no app redeployment.
5. **Run.** An agent finds the skill and runs it in a temporary cloud browser. The browser used for teaching can be closed.
6. **Verify.** Results are checked against explicit assertions, stored with evidence and optionally written back to Jira.

## Principles

- **Evidence over confidence.** A run succeeds only when its required checks pass. Partial and unknown outcomes are reported as such.
- **People stay in control.** Consequential writes need approval of the exact effect. Critical operations are blocked in the first release.
- **Deterministic first.** Models help with interpretation and small interface changes, always within the approved contract.
- **Private by design.** Secrets are kept out of recordings, prompts, logs and exports.
- **Portable.** The core has no dependency on a single provider, and skills export to an open package format.

## Architecture

| Part              | Role                                                      | Built with                                    |
| ----------------- | --------------------------------------------------------- | --------------------------------------------- |
| Control plane     | Identity, skill registry, permissions, native Jira UI     | Atlassian Forge, React                        |
| Companion and API | Advanced editing, pairing, shared typed API               | TanStack Start, oRPC, Cloudflare Workers      |
| Recorder          | Captures approved browser events and redacts them locally | WXT, Chromium MV3                             |
| Execution         | Runs skills in isolated browsers and records evidence     | Cloudflare Workers, Browser Run, Playwright   |
| Agent access      | Tools for Rovo and external agents                        | `rovo:mcp`, MCP, A2A for the assignable agent |

See [architecture](docs/architecture.md) and [tech stack](docs/tech-stack.md) for details.

## Repository layout

```text
apps/
  forge/                Forge app: manifest, resolvers and native UI
  web/                  Companion web app and API
  browser-extension/    Chromium recorder
  worker/               Job runtime and run dispatch
  mcp-server/           External MCP adapter
packages/
  skill-schema/         Canonical skill contract and validation
  skill-compiler/       Recording, SOP or chat to draft skill
  execution-engine/     Interpreter, run lifecycle and approvals
  agent-orchestration/  Discovery, composition, repair and verification
  contracts/            Provider ports, API schemas and events
  adapters/             Cloudflare, Atlassian, AI, browser and test adapters
  shared-ui/            Shared React components
  shared-utils/         Small shared helpers
infrastructure/         D1 migrations and deployment notes
tests/                  Fixtures, provider contract tests and E2E tests
examples/               Sample portals and skill packages
docs/                   Product, design and engineering documentation
```

Most packages are empty entry points for now. They mark the agreed boundaries.

## Getting started

You need Node.js 22.23.4+, 24.22.1+ or 26.12.1+, and [pnpm](https://pnpm.io) 12.

```sh
pnpm install
npx skills install -a claude-code codex   # optional: restores the one skill that is not committed
pnpm exec playwright install chromium
pnpm dev                            # companion at http://localhost:3000
```

| Command              | What it does                                    |
| -------------------- | ----------------------------------------------- |
| `pnpm dev`           | Companion web app and API                       |
| `pnpm dev:worker`    | Execution worker on port 8788                   |
| `pnpm dev:mcp`       | MCP server on port 8789                         |
| `pnpm dev:extension` | Recorder extension with live reload             |
| `pnpm dev:forge-ui`  | Forge UI in a normal browser, without Jira data |
| `pnpm check`         | Lint, type check, unit tests and builds         |
| `pnpm test:e2e`      | Playwright tests                                |
| `pnpm format`        | Format and apply safe lint fixes                |

CI does not run automatically during initial development, so run `pnpm check` and `pnpm test:e2e` locally before you merge. [ADR 0002](docs/adr/0002-local-checks.md) explains how to turn it back on.

### Building the recorder

`pnpm dev:extension` starts the recorder with live reload. To build the zip that people install, give it the address of your worker:

```sh
WXT_API_URL=https://your-worker.example.com pnpm --filter @taughtly/browser-extension zip
```

The zip is written to `apps/browser-extension/.output`. The same source and address always give the same file. [Installing the recorder](docs/install-recorder.md) is the guide for people who use it.

### Connecting Atlassian

`apps/forge/manifest.yml` contains the maintainer's app ID, which only the maintainer can deploy. To work on your own copy, register a new app, which replaces the ID:

```sh
pnpm --filter @taughtly/forge forge login
pnpm --filter @taughtly/forge forge register
```

This needs an Atlassian account, an API token and a Developer Space. Then build and deploy:

```sh
pnpm --filter @taughtly/forge build
pnpm --filter @taughtly/forge forge deploy -e development
```

### Connecting Cloudflare

Local development needs no Cloudflare account. For remote commands, run `wrangler login`, then copy `.env.example` to `.env` in the app you are working on and set the account ID. Git ignores `.env` files.

## Working with AI agents

- [AGENTS.md](AGENTS.md) holds the short working rules. `CLAUDE.md` imports it.
- [Context7](https://context7.com) supplies current library documentation over MCP. It is configured in `.mcp.json` for Claude Code and `.codex/config.toml` for Codex. It works without a key at lower rate limits.
- Agent skills live in `.agents/skills` and are linked into `.claude/skills`. `skills-lock.json` pins their versions.
- `design-taste-frontend` is about 137 MB, so it is not committed. `npx skills install -a claude-code codex` restores it and takes about two minutes.

## Documentation

The [documentation index](docs/README.md) lists everything. Good places to start:

- [Product requirements](docs/prd.md): vision, users and scope
- [Design](docs/design.md): surfaces and user journeys
- [Functional requirements](docs/requirements.md): what must be built and how it is accepted
- [Security](docs/security.md): threats, privacy and retention
- [Roadmap](docs/roadmap.md): milestones and definition of done

## License

[Apache 2.0](LICENSE). Skills under `.agents/skills` belong to their authors and keep their own licenses.
