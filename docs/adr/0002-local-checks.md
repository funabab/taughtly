# 0002: Local checks instead of CI during initial development

- Status: accepted (owner decision)
- Date: 2026-12-21
- Affects: SF-58, M1

## Context

GitHub Actions runs cost money and slow down early development. The same checks run locally for free.

## Decision

`.github/workflows/ci.yml` has no automatic triggers. It runs only when someone starts it by hand from the Actions tab. `pnpm check` and `pnpm test:e2e` are run locally instead.

## Consequences

- Nothing on GitHub stops a broken change from being merged, so local checks must pass first.
- The [roadmap](../roadmap.md) lists CI under M1, and [security](../security.md) requires secret scanning in CI. Both are deferred, not dropped.
- Turn CI back on when the initial development phase ends, by restoring the `push` and `pull_request` triggers noted in the workflow file.
