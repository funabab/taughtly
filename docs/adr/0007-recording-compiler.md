# 0007: Recording compiler (deterministic first slice)

- Status: accepted
- Date: 2026-12-21
- Affects: SF-08, V05

## Context

The capture extension emits a reviewed, redacted recording (`captureRecordingSchema`, issue #5) and the cloud runtime executes a skill contract (`skillContractSchema`, issue #10). Nothing connects the two. Section 7.4 of the [skill specification](../skill-spec.md) asks the learning pipeline to draft a contract plus unresolved questions, with human review before testing or publishing. This slice covers the deterministic part only: no AI model inference.

## Decision

- `compileRecording` in `packages/skill-compiler` is a pure, provider-neutral function: recording in, a draft contract plus typed questions and inferences out. No I/O, clock, randomness or model calls, so the same recording always compiles the same way.
- Steps follow recording order (sorted by `atMs`, stable for ties). Navigations resolve against the first approved origin, or as an absolute URL on another approved origin. Consecutive duplicate steps collapse. A page that opens within 10 seconds of a click, submit, choice or toggle is that action's result, so it gets no step of its own. Opening it again would lose the result, because the recorder removes query values. A page the person opened themselves keeps its step, and `confirm_page` asks about removed query values.
- Locators use the most stable recorded information, in order: `test_id`, then role + accessible name, then accessible name as a label, then a CSS selector derived from the DOM id or field name. Fallbacks are marked and questioned. The recorded `within` section is kept with role + name, and noted when another locator is used. A section named after a typed value is questioned. A marked result is named after the text beside it, which the page rarely uses as its accessible name, so it prefers a DOM id and is always questioned unless it has a test ID.
- Typed values become proposed required inputs (names slugified from the field). Types are inferred from the control kind only: numbers solely for numeric controls (`inputType: number` or role `spinbutton`), because digits typed into a text box are usually an identifier. Visible select choices and toggles stay constants, unless the recorded choice is only a redaction placeholder (such as `[email]`), which is never stored as a literal and instead becomes a proposed input. Every such judgement is an inference the reviewer can correct, paired with a question.
- The marked result becomes the output field (always typed string: extracted outputs are page text), an extract step and an `exists` assertion. Recorded sample values are never copied into the contract; they appear only in review questions. Verification is tied to an input in two deterministic ways, each adding an equality assertion: the result is read from the same field an input fills, or its recorded text exactly equals a typed input's recorded text (non-empty, no placeholder). When no output is tied either way, a question asks the user to also mark the identifier shown on the result page. With no marked (or a hidden, or an unlocatable) result, no draft is produced and a question says why.
- Secrets never become skill inputs, because an input travels through the agent surface and agents must never receive secrets. Hidden values with reasons `password`, `credential-field`, `one-time-code` or `payment` (and select choices recorded as secret placeholders) create no input and no step, withhold the draft, and raise a `connection_needed` question: the skill needs a signed-in connection, which contract v1 cannot express yet. `personal-id` and `user` hidden values may stay required inputs. Nothing hidden is stored or echoed.
- Contract v1 drafts are read-only, so writes must not be drafted as lookups. A clicked or submitted control whose name or test id contains a whole write-suggesting word (delete, save, create, add, order now, and similar) withholds the draft with a `possible_write` question. This word check is a safety net, not proof: it cannot see every write, and the user's confirmation plus the runtime's own effect enforcement still decide what may run. Every other non-link click drafted as a lookup also raises `confirm_effect`.
- A click immediately followed by a submit is one action in the recorder (which suppresses submits within 100 ms of their button click and otherwise targets the form), so the pair compiles to the click step alone.
- `gap` events, download/new-tab clicks and unresolvable action locators become questions; the affected step is left out and named. Gaps alone do not block a draft.
- A draft is withheld only when a valid contract cannot be formed without guessing or would misrepresent safety: malformed recording, no usable result, secret hidden values, write-suggesting controls, no usable https origin, more than 5 origins, more than 30 steps or assertions, or failed final schema validation.
- Allowed origins come only from the recording's approved origins, normalised to exact https origins. Page text is data: it can fill a locator name or a sample, never a step, site or permission.
- The output is always a draft (`version_id: v1` under a recording-derived `skill_id`). Testing and publishing stay outside the compiler.

Known contract limits, raised on issue #10 rather than worked around silently: there is no select or check operation (both draft as boolean/string fills), and no sensitivity marker on input fields. Capture origins also allow plain http and paths (issue #5); the compiler normalises and questions those instead of copying them.

## Evidence

- `pnpm exec vitest run packages/skill-compiler/src/compile.test.ts`: 19 tests passed (two different hand-written recording fixtures, determinism and event-time ordering, hostile page text, secret hidden values blocked for every connection reason and allowed for `personal-id`/`user`, write-suggesting controls blocked with whole-word false positives such as "Order status" and "Search address" covered, numeric typing only for numeric controls, value-tied and placeholder verification cases, placeholder select values, click+submit pairs, sign-in gap, malformed inputs, unapproved event origin, missing result, hidden result, http-only origins, unlocatable result). Every produced draft is re-parsed with `skillContractSchema` in the tests.
- `pnpm --filter @taughtly/skill-compiler typecheck`: passed.
- `pnpm check`: passed locally (see the pull request for this change).

Fixtures are hand-written in the capture schema's shape, not recordings made by the extension. Click/submit pairing was checked read-only against the recorder in the capture-extension worktree: it suppresses a submit within 100 ms of its button click, and otherwise emits the submit against the form element.

## Consequences

- The Forge app opens a recording as a draft and asks every question before the draft can be saved ([ADR 0010](0010-one-worker-and-drafts.md)). Two real recordings of our sample website compile to drafts. Untested: the runtime's fill semantics for select/toggle constants, and multi-origin flows beyond the absolute-URL navigation rule.
- If the runtime later defines select/check operations or scoped locators, the compiler mapping changes in one place and the questions for those steps can retire.
- Numeric typing is deliberately narrow (numeric controls only, outputs always string). A person who wants a number from a text field changes the type in the editor (SF-08).
- Recordings whose flow goes through sign-in or a secret field currently compile to `needs_answers` until the contract can express connections. That is intentional: a draft that silently routes around them would be a guess.
