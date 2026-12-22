# 0017: Live answers on Confluence pages, refreshed only on request

- Status: accepted for development only (Q100)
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

Platform checks, 22 December 2026:

- one-atlas-i6j6e.atlassian.net has Confluence (`/wiki` asks for a Confluence sign-in, and the signed-in browser shows the Confluence home page).
- `forge lint` on the merged manifest: "No issues found", with no scope approval and no major version. The deployed manifest's `permissions.scopes` are unchanged.
- After `forge deploy -e development` (version 7.9.0), `forge install -e development -s one-atlas-i6j6e.atlassian.net -p confluence` connected Confluence to the existing installation. `forge install list` shows one installation ID, `42293092-…`, for "Jira (required)" and "Confluence".

The real check, on the development site, used the published skill "Look up a supplier order" against supplier-demo.devfunsho.me. It made one cloud browser run.

1. Created the page "Taughtly demo: supplier order" in the IT Operations space, then inserted "Taughtly live answer (Development)" from the `/` menu. The dialog listed the one published read-only skill. Chose it, entered PO-3003 and saved. The editor showed "No answer yet" and started no run.
2. Published the page and pressed Refresh. The macro showed Delivery status "Delayed", read from supplier-demo.devfunsho.me at 13:53 UTC, with a proof screenshot link and v1 ([screenshot](../agents/evidence/confluence-1-refreshed.png)).
3. Reloaded the page twice, the second time at 13:54:15 UTC without pressing Refresh. Both times it showed the same answer read at 13:53, so it came from the saved record and no new run started ([screenshot](../agents/evidence/confluence-2-after-reload.png)).

The page stays on the site as a demo. Unit tests cover the rest with an in-memory store: a page view never starts a run, the cooldown and in-progress rules, failed refreshes keeping the last answer, other inputs never showing an old answer, only the starter reading their run, and refusing write skills, drafts, unknown skills and missing inputs.

## Consequences

- **Marketplace pricing.** The compatibility guide says apps compatible with several products "can only be listed on Marketplace as paid apps; free listings are not supported". Q72 says the managed offering is free for now. This conflicts with a free Marketplace listing and needs the owner's decision before this reaches production or a listing. The development and production install links are not affected.
- Production needs `forge deploy -e production` with this manifest, then `forge install` for Confluence on each site that wants the macro. Not done here.
- A list result is summarised as "N rows" in the macro. Showing the table is a follow-up.
- Proof links expire as in [ADR 0011](0011-proof-screenshots.md). After that the macro says "proof expired" and still shows the source and time.
- Anyone who can read the page sees the saved answer, even without access to the website the skill reads. That is the point of the feature, and the page's own restrictions decide who reads it.
- Roles and grants (SF-56) are still not built. When they are, "may run the skill" in `runnable()` is where to check them.
