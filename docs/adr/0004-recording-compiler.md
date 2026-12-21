# 0004: Recording compiler (deterministic first slice)

- Status: accepted
- Date: 2026-12-21
- Affects: SF-08, V05

## Context

The capture extension emits a reviewed, redacted recording (`captureRecordingSchema`, issue #5) and the cloud runtime executes a skill contract (`skillContractSchema`, issue #10). Nothing connects the two. Section 7.4 of the [skill specification](../skill-spec.md) asks the learning pipeline to draft a contract plus unresolved questions, with human review before testing or publishing. This slice covers the deterministic part only: no AI model inference.

## Decision

- `compileRecording` in `packages/skill-compiler` is a pure, provider-neutral function: recording in, a draft contract plus typed questions and inferences out. No I/O, clock, randomness or model calls, so the same recording always compiles the same way.
- Steps follow recording order (sorted by `atMs`, stable for ties). Navigations resolve against the first approved origin, or as an absolute URL on another approved origin. Consecutive duplicate steps collapse.
- Locators use the most stable recorded information, in order: `test_id`, then role + accessible name, then accessible name as a label, then a CSS selector derived from the DOM id or field name. Fallbacks are marked and questioned. The recorded `within` scoping cannot be expressed in contract v1 and is flagged instead of dropped silently.
- Typed values become proposed required inputs (names slugified from the field, types inferred from the sample and control kind). Visible select choices and toggles stay constants. Every such judgement is an inference the reviewer can correct, paired with a question.
- The marked result becomes the output field, an extract step and an `exists` assertion. Recorded sample values are never asserted and never copied into the contract; they appear only in review questions. When the result is read from the same field an input fills, an equality assertion is added. With no marked (or a hidden, or an unlocatable) result, no draft is produced and a question says why.
- Hidden values become required inputs whose description states they are supplied at run time. Password and credential fields also raise a connection question. Nothing hidden is stored or echoed.
- `gap` events, download/new-tab clicks and unresolvable action locators become questions; the affected step is left out and named. Gaps alone do not block a draft.
- A draft is withheld only when a valid contract cannot be formed without guessing: malformed recording, no usable result, no usable https origin, more than 5 origins, more than 30 steps or assertions, or failed final schema validation.
- Allowed origins come only from the recording's approved origins, normalised to exact https origins. Page text is data: it can fill a locator name or a sample, never a step, site or permission.
- The output is always a draft (`version_id: v1` under a recording-derived `skill_id`). Testing and publishing stay outside the compiler.

Known contract limits, raised on issue #10 rather than worked around silently: there is no select or check operation (both draft as boolean/string fills), no scoped locator for `within`, and no sensitivity marker on input fields. Capture origins also allow plain http and paths (issue #5); the compiler normalises and questions those instead of copying them.

## Evidence

- `pnpm exec vitest run packages/skill-compiler/src/compile.test.ts`: 10 tests passed (two different hand-written recording fixtures, determinism and event-time ordering, hostile page text, hidden password, sign-in gap, malformed inputs, unapproved event origin, missing result, hidden result, http-only origins, unlocatable result). Every produced draft is re-parsed with `skillContractSchema` in the tests.
- `pnpm --filter @taughtly/skill-compiler typecheck`: passed.
- `pnpm check`: passed locally (see the pull request for this change).

Fixtures are hand-written in the capture schema's shape, not recordings made by the extension, which is not built yet.

## Consequences

- The Forge app can call `compileRecording` and render the draft steps, questions and inferences for correction (issue #8). Untested: real extension recordings, the runtime's fill semantics for select/toggle constants, and multi-origin flows beyond the absolute-URL navigation rule.
- If the runtime later defines select/check operations or scoped locators, the compiler mapping changes in one place and the questions for those steps can retire.
- Single-sample type inference will sometimes propose `integer` for an identifier. That is deliberate: the inference is labelled, and the editor is where a person fixes it (SF-08).
