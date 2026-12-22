<img src="assets/icon.svg" width="64" height="64" alt="">

# Taughtly

**Do a task once. Then just ask for it.**

Taughtly records a task you do once in your browser and turns it into a tested skill. Rovo can then run that skill in a cloud browser with new inputs, and answer in Jira with the result, where it was read and when.

- **Website and recorder download:** [taughtly.devfunsho.me](https://taughtly.devfunsho.me)
- **Try it on your own Jira site:** [judge guide](docs/submission/judge-guide.md), about 10 minutes
- Built for Codegeist 2026, as a Forge app with a Rovo agent

## What works today

Everything below ran on real Jira sites, real Rovo and real cloud browsers on 21 and 22 December 2026. The supplier site in the demo is a practice site with made-up orders.

1. **Record.** The Chrome recorder captures a task on a website, such as looking up an order. It redacts what you type on your own computer, and sends only the steps.
2. **Create.** In Jira, the recording becomes a draft skill. The example you typed, such as `PO-1001`, becomes a blank to fill in, and the value you marked becomes the expected result.
3. **Test.** You run the draft with a different example. A cloud browser repeats the steps, and the skill can only be published when it finds exactly what you expected.
4. **Publish.** The tested version is saved and can't be changed. You don't need to redeploy the app.
5. **Ask.** In Rovo, the Taughtly agent finds the right skill, runs it and answers, for example "Delivery status: Delayed; Order number: PO-3003 (read from https://supplier-demo.devfunsho.me/orders at 2026-12-22 09:04 UTC)". It can add that answer to the work item as an internal note.

Also shown on the development install:

- **Other AI tools.** Claude Code connected through Atlassian's MCP endpoint, found the published skill and ran it ([#12](https://github.com/funabab/taughtly/issues/12)). A site admin has to turn on the app's tools first.
- **Jira Automation.** A rule ran the Taughtly agent when a work item was created, and the agent added the verified answer to it with nobody involved ([#15](https://github.com/funabab/taughtly/issues/15)).

### More features

All five are in the production app. The clips below were filmed on the development install on the demo Jira site, with made-up orders. Click one to watch the narrated version (voice by Kokoro-82M, made locally; captions on the website).

- **Scheduled checks.** A published skill can run every hour, every day or every weekday and add its verified result to a work item as a comment ([ADR 0013](docs/adr/0013-scheduled-checks.md)). Skills that change data can't be scheduled.

  [<img src="apps/web/public/clips/schedules.jpg" width="640" alt="Clip: a schedule is set up for PO-3003 on PROC-126, and a scheduled run's comment is shown">](https://taughtly.devfunsho.me/clips/schedules-narrated.mp4)

- **Versions and rollback.** Editing a published skill saves a new version that only you can see; Rovo keeps running the current one until you test and publish the new one. You can compare two versions and make an earlier one current again without a new test ([ADR 0014](docs/adr/0014-skill-versions.md)).

  [<img src="apps/web/public/clips/versions.jpg" width="640" alt="Clip: a skill is edited and published as v2, compared with v1, and rolled back to v1">](https://taughtly.devfunsho.me/clips/versions-narrated.mp4)

- **Lists and tables.** Ask a question with many answers, such as "Which supplier orders are delayed?", and the skill reads every row and answers with a table, its source and a proof link ([ADR 0015](docs/adr/0015-list-results.md)).

  [<img src="apps/web/public/clips/lists.jpg" width="640" alt="Clip: Rovo answers which supplier orders are delayed with a table of four orders">](https://taughtly.devfunsho.me/clips/lists-narrated.mp4)

- **Proof with every answer.** A Rovo answer, and the internal note it adds to a work item, end with a link to a picture of the page the result was read from. Proof links expire after 7 days.

  [<img src="apps/web/public/clips/proof-links.jpg" width="640" alt="Clip: Rovo answers about order PO-3003 with a proof link, which opens a picture of the supplier page">](https://taughtly.devfunsho.me/clips/proof-links-narrated.mp4)

- **Teach a skill by describing it.** You describe a lookup in Rovo chat with one real example value, and Taughtly reads the page and saves a draft skill that you test and publish as usual. It has been tested on one simple practice page, and the skills it makes only read.

  [<img src="apps/web/public/clips/teach-by-describing.jpg" width="640" alt="Clip: a lookup is described in Rovo chat, Taughtly saves a draft, and its test passes">](https://taughtly.devfunsho.me/clips/teach-by-describing-narrated.mp4)

## Limits today

- Skills **read** by default. A skill that sends a change runs only on the practice site, and a person approves the exact change on every run ([ADR 0016](docs/adr/0016-approved-actions.md)). Skills can't pay, delete or upload. Signing in to a site works only with a login a Jira site admin stored, and two-factor codes and single sign-on stop the run ([ADR 0018](docs/adr/0018-signed-in-sites.md), development install).
- Only the practice site has been tested from start to finish.
- Rovo needs a Jira site with Rovo turned on. Without it you can still record, test and publish.
- The recorder isn't in the Chrome Web Store yet. You load it from the website's zip.
- The cloud browser runs on Cloudflare's free plan, which allows about 10 browser minutes a day for everyone.

## Where it is going

The [product requirements](docs/prd.md) describe the full plan. These parts are **not built yet**: teaching from a written procedure, skills that sign in and make changes after a person approves the exact effect, the Jira agent connector (A2A), Confluence and Teamwork Graph, and exporting skills to an open format. Progress is tracked in the [roadmap](docs/roadmap.md).

## Principles

- **Evidence over confidence.** A run succeeds only when its checks pass. Partial and unknown outcomes are reported as such.
- **People stay in control.** Today skills only read. Writes will need approval of the exact effect.
- **Deterministic first.** A skill repeats the recorded steps. It doesn't guess its way around a website.
- **Private by design.** Secrets are kept out of recordings, prompts, logs and exports.
- **Portable.** The core packages don't depend on one provider.

## Architecture

| Part              | Role                                                      | Built with                                    |
| ----------------- | --------------------------------------------------------- | --------------------------------------------- |
| Control plane     | Identity, skill registry, permissions, native Jira UI     | Atlassian Forge, React                        |
| Companion and API | Advanced editing, pairing, shared typed API               | TanStack Start, oRPC, Cloudflare Workers      |
| Recorder          | Captures approved browser events and redacts them locally | WXT, Chromium MV3                             |
| Execution         | Runs skills in isolated browsers and records evidence     | Cloudflare Workers, Browser Run, Playwright   |
| Agent access      | Tools for Rovo and external agents                        | `rovo:agent`, `rovo:skill`, `rovo:mcp`        |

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

`agent-orchestration` is still an empty entry point. It marks an agreed boundary for later work.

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
