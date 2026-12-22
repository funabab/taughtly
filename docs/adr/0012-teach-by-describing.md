# 0012: Teach a skill by describing it in Rovo chat

- Status: accepted
- Date: 2026-12-22
- Affects: SF-35, SF-07, SF-08, SF-24

## Context

The owner approved a third way to make a skill on 22 December 2026: a person describes a task in Rovo chat, and Taughtly saves a draft that they test and publish in the Taughtly page in Jira. Section 7.4 of the [skill specification](../skill-spec.md) already lets chat input join the learning pipeline, as long as the author gives the goal, the website, the result and what changes each time.

A description does not say which box to type in or which text is the answer. A recording does. The draft must still pass its test on the practice site without hand edits, and we may not add a model provider or API keys, so Rovo is the only model.

We looked at three ways to find the exact steps:

1. **Rovo writes the whole contract.** Rovo cannot see the page, so it would guess selectors. A guess that fails its test wastes browser time, and one that passes by luck is worse.
2. **The cloud browser opens the page and reads it.** It sees what a run sees, but each draft costs about 10 to 20 seconds of the 10 browser minutes a day that the Workers Free plan gives us, shared with judges.
3. **Read the page over plain HTTPS.** No browser time. It cannot read a page that builds its form with JavaScript.

## Decision

**Rovo handles the words; the page decides the steps.** A new Rovo action, `draft-skill`, takes flat values that Rovo pulls from the description: the page address, a name, the purpose, the names of the inputs with one real example of each, and the names of the results to read. Rovo never writes steps or selectors. If the person gave no example value, the skill tells Rovo to ask for one, because without it nobody can see where the answer appears.

**The Worker reads the page without a browser.** `POST /v1/drafts` on the existing Worker takes the same Forge token check as runs, and does its work in a stateless Durable Object, `DraftMaker`, for the same CPU reason as `RunStarter`. It sends up to three GET requests to the page's own origin: the page itself, the page's search for the example value, and the same search for a made-up value that should match nothing. It follows only same-origin redirects, reads at most 1 MB per page, waits at most 8 seconds per page, and never sends cookies. It uses no browser minutes and stores nothing.

**A pure compiler builds the draft.** `draftFromDescription` in `packages/skill-compiler` takes the three pages and the request and returns either a draft contract or a list of what is missing. It:

- picks the one form with a text field for each named input, matched by its label, and a submit button;
- fills each field by its label, then clicks the button by its role and name, so the steps read like the ones the recorder makes ([ADR 0007](0007-recording-compiler.md));
- finds each named result as a labelled value (a `dt` and its `dd`, a table header and its cell, or a `label` and its field) on the example's page that is not on the empty form, and points at it by test ID, then by DOM ID;
- adds a check that the record shown is the one asked for when a result shows the example value exactly;
- takes the "nothing found" message from the made-up search, when the site shows one with a test ID or DOM ID.

It does not guess. When a name matches no label, or more than one, or the value has no test ID or DOM ID, or the form sends its search with POST, the answer says so and lists what the page does show. Rovo repeats that and asks the person, and no draft is saved.

**The draft is an ordinary draft.** The registry stores it like any other: only its owner sees it, it cannot run, and publishing still needs a passed test of the exact contract. Allowed sites, the read-only effect and the runtime's own checks are unchanged. The test does not reuse the example value's result as its expected value; the person still types what they know the site shows.

**No new scopes.** The action is a new `action` module on the existing agent and calls the existing `taughtly-api` remote, so administrators see no new permission.

## Evidence

Checked end to end on 22 Dec 2026 on the development site (Worker `taughtly-dev-runs` version 5c05d417, Forge development 6.1.0) with the demo Jira site and the practice site. Screenshots are in `docs/agents/evidence/`.

| Description in Rovo chat | Draft saved | Test in the app, no edits | Notes |
|---|---|---|---|
| "Make a skill that looks up an order's delivery status on https://supplier-demo.devfunsho.me/orders. Input is the order number." | Yes, after one extra message | Passed: PO-2002 gives "In transit" | Rovo first called the action with no example order. The action asked for one; after "PO-1001 exists on the site." the draft was saved. Published, then Rovo answered "Delayed" for PO-3003 with a proof link. |
| "Teach Taughtly to check when a supplier order is expected to arrive … type the PO number (PO-1001 is a real one), and read the expected delivery date and the delivery status." | Yes, first message | Passed: PO-2002 gives "In transit" and expected delivery 2026-12-29 | Not published. |
| Asking for tracking number and carrier, which the page does not show | No, by design | Not applicable | Rovo listed what the page does show (Order number, Delivery status, Expected delivery, Items). |

Two of two described lookups produced a draft that passed its test without hand edits. Both needed one real example value. The sample is small; it shows the path works on a plain server-rendered page, not how often it works on other sites. Three real cloud browser runs were used.

All test skills were deleted afterwards; the original "Look up a supplier order" skill was kept.

## Consequences

- Pages that draw their form or results with JavaScript, need a sign-in, or search with POST cannot be described. The answer says the page could not be read and suggests recording the task instead.
- A result without a test ID or DOM ID cannot be drafted from a description, even though a recording might reach it by role. Adding role and text locators for values is possible later.
- The Worker now fetches public pages that a signed-in Jira user names. Each call needs a valid Forge token, sends only GETs to a public https origin, and returns only the draft or what is missing, never the page.
- The read is not the browser's view, so a page that differs between the two fails its test. The test catches it before publishing.
