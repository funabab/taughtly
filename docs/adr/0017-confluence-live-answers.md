# 0017: Live answers on Confluence pages, refreshed only on request

- Status: accepted
- Date: 2026-12-22
- Affects: section 9.5 of [integrations](../integrations.md), SF-12, Q72

## Context

The owner approved this feature on 22 December 2026: a person adds a Taughtly macro to a Confluence page, picks a published skill and its inputs (for example "Look up a supplier order" with PO-3003), and the page shows the verified result with its source, time and proof link, plus a Refresh button.

The rules: never run on a page view, because cloud browser minutes are scarce (about 10 a day on the free plan); run only when someone who may run the skill presses Refresh; only skills that read; only skills published on the same Atlassian site.

## Decision

**One Forge app, with Confluence as an optional product.** The manifest gains a `macro` module and `app.compatibility` with Jira required and Confluence optional. The [app compatibility guide](https://developer.atlassian.com/platform/forge/app-compatibility/) says the installation ID is shared across the products and the required product governs installation, upgrade and storage. So the macro's resolver reads the same Forge storage, and the same skills, as the Jira page. Install links with `product=jira` keep working, because Jira is still the product the app installs into first. Confluence is connected afterwards with `forge install` for that product.

**No new scopes.** The macro reads its page, instance and configuration from the invocation context Confluence passes. It calls no Confluence REST API, so it needs no Confluence scope. `forge lint` reported no scope change and no major version.

**Custom UI, in the existing resource.** The macro and its configuration dialog use the `ui` resource that the Jira page uses. `main.tsx` picks the screen from `moduleKey` and `extension.macro.isConfiguring`, and each screen is loaded on its own so the Jira page's bundle does not grow. The configuration is a custom dialog that saves `{ skillId, inputs }` with `view.submit`. Confluence keeps it on the macro, in the page, so the inputs are versioned with the page and anyone who can read the page can see them. The dialog says so.

**The saved answer.** Each macro has one record in Forge key-value storage, keyed by page ID and the macro's `localId`, both from the invocation context, never from the request. It holds the configuration the answer belongs to, the last verified result (values with their titles, source address, time read, proof link and its expiry, version), and any refresh in progress. An answer is shown only when its configuration matches the macro's current one, so changing the inputs never shows the old order's answer. Records expire after 90 days without a refresh.

**Page views never run anything.** `liveAnswer.read` only reads the saved record and checks whether the skill may run. It never calls the runtime.

**Refresh.** `liveAnswer.refresh` runs only when all of these hold:

- the viewer is signed in (Forge gives an account ID) and can see the skill;
- the skill is published, on this site's storage (a skill ID copied from another site is simply not found);
- the skill's effect is `read_only`. Anything else, including the `write` skills being added on another branch, is refused and left out of the dialog's list.

It reuses a refresh already running for the same viewer, refuses a second viewer while one is running, and refuses another refresh within 60 seconds of the last one. The run itself goes through the existing `runs.start`, so it checks inputs, records a `use` run for the viewer and uses the same runtime and proof screenshots as everything else.

**Saving the result.** The viewer's page reads the run every 2 seconds through `liveAnswer.check`, which only reads the viewer's own run. A verified result becomes the saved answer. A failure keeps the previous answer and shows why. A refresh left behind (the tab closed mid-run) stops blocking others after 3 minutes; its result is then not saved, and the next Refresh runs again.

## Evidence

Filled in from the real check below.

## Consequences

- **Marketplace pricing.** The compatibility guide says apps compatible with several products "can only be listed on Marketplace as paid apps; free listings are not supported". Q72 says the managed offering is free for now. This conflicts with a free Marketplace listing and needs the owner's decision before this reaches production or a listing. The development and production install links are not affected.
- Production needs `forge deploy -e production` with this manifest, then `forge install` for Confluence on each site that wants the macro. Not done here.
- A list result is summarised as "N rows" in the macro. Showing the table is a follow-up.
- Proof links expire as in [ADR 0011](0011-proof-screenshots.md). After that the macro says "proof expired" and still shows the source and time.
- Anyone who can read the page sees the saved answer, even without access to the website the skill reads. That is the point of the feature, and the page's own restrictions decide who reads it.
- Roles and grants (SF-56) are still not built. When they are, "may run the skill" in `runnable()` is where to check them.
