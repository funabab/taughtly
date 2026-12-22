# Architecture decision records

One file per decision, named `NNNN-short-title.md`. Spikes V01 to V14 in [feasibility.md](../feasibility.md) each end in a record here.

| ADR                              | Decision         | Status   |
| -------------------------------- | ---------------- | -------- |
| [0001](0001-baseline-tooling.md) | Baseline tooling | Accepted |
| [0002](0002-local-checks.md) | Local checks instead of CI during initial development | Accepted |
| [0003](0003-product-name.md) | Rename SkillForge to Taughtly | Accepted |
| [0004](0004-external-mcp-server.md) | External MCP server: transport, scoped tokens, dynamic tools | Accepted |
| [0005](0005-forge-skill-registry.md) | Skill registry in Forge, reached through fixed Rovo and MCP tools | Accepted |
| [0006](0006-cloud-runs.md) | Cloud runs: D1 as the only run state, one Browser Run session per run | Accepted |
| [0007](0007-recording-compiler.md) | Compile recordings into draft skills without AI | Accepted |
| [0008](0008-capture-extension.md) | Capture extension, pairing and recording storage | Accepted |
| [0009](0009-forge-runs.md) | Test, publish and run skills from Forge, and write results to Jira | Accepted |
| [0010](0010-one-worker-and-drafts.md) | One worker for runs and recordings, and recordings as skill drafts | Accepted |
| [0011](0011-proof-screenshots.md) | Proof screenshots in D1 behind signed, expiring links | Accepted |
| [0012](0012-teach-by-describing.md) | Teach a skill by describing it in Rovo chat | Accepted |
| [0013](0013-scheduled-checks.md) | Scheduled checks with a Forge scheduled trigger, acting as the person who set them up | Accepted |
| [0014](0014-skill-versions.md) | Edit a published skill, publish a new version and roll back | Accepted |
| [0015](0015-list-results.md) | Lists and tables as skill results, capped at 50 rows | Accepted |
| [0016](0016-approved-actions.md) | Actions with approval: one approved change per run, practice site only | Accepted |
| [0018](0018-signed-in-sites.md) | Skills on sites behind a sign-in, with a login a site admin stored | Accepted |
| [0019](0019-demo-clips.md) | Demo clips of new features, narrated with a local voice, served with byte ranges | Accepted |

## Template

```markdown
# NNNN: Title

- Status: proposed | accepted | superseded by NNNN
- Date: YYYY-MM-DD
- Affects: SF-xx, Vxx

## Context

What forced a decision, with links to official documentation.

## Decision

The chosen option and its limits.

## Evidence

Commands, environment and actual results. No secrets.

## Consequences

Trade-offs and the fallback if this stops working.
```
