# SkillForge

Atlassian-first platform that turns human demonstrations, SOPs and chat into tested, versioned skills that agents can run.

- Start at [docs/README.md](docs/README.md). It maps every topic and ID (SF, Q, A, V, M, W, E) to one document. Read only the ones the task touches.
- `docs/` is the source of truth. If code or a platform limit disagrees with it, report the conflict instead of quietly changing either.
- Product scope, safety and commercial changes need the owner's approval. Record technical choices in `docs/adr/`.
- Core packages stay provider-neutral: Cloudflare and Forge imports belong in `packages/adapters` or `apps/`. Lint enforces this.
- Look up library and platform APIs with the Context7 MCP server before using them.
- Use pnpm only. Put versions shared by several packages in the `pnpm-workspace.yaml` catalog.
- Never commit secrets or real customer data, and never present mocked results as real.
- CI is off for now, so local checks are the only gate. Run `pnpm check` before calling work done, plus `pnpm test:e2e` for web changes.

## Agent skills

### Issue tracker

GitHub Issues in `funabab/skillforge`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.
