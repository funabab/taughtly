# Review status register

> Live status of the outside approval gates A01-A08 (SF-62). Part of the [Taughtly docs](README.md).

Last updated: 21 December 2026. Nothing has been submitted for review yet. A submission is not an approval, so record only what has actually happened.

| Gate | Owner | Status | Evidence or blocker | Next action |
|---|---|---|---|---|
| A01 Name | Product owner | Open | No trademark conflict found, but the official registers could not be searched. A company named Taughtly Ltd exists ([ADR 0003](adr/0003-product-name.md)). The owner accepts the name for the hackathon and will rename if needed. | Search the UK, US and EU registers before a commercial launch ([#18](https://github.com/funabab/taughtly/issues/18)) |
| A02 Forge install | Engineering | In progress | Development version installed on the demo site and on `taughtly.atlassian.net`. Testing, publishing and running a skill work on the demo site's Forge runtime with real cloud browser runs ([ADR 0009](adr/0009-forge-runs.md)). Developer Space setup is incomplete. | Registry proof ([#8](https://github.com/funabab/taughtly/issues/8)); owner finishes the space ([#3](https://github.com/funabab/taughtly/issues/3)) |
| A03 Rovo, MCP, A2A, graph | Engineering | In progress | The owner confirmed Rovo is visible on the demo site. The Taughtly agent and MCP tools are deployed there, but no Taughtly skill has been called through Rovo yet. | [#8](https://github.com/funabab/taughtly/issues/8), then [#13](https://github.com/funabab/taughtly/issues/13) and [#14](https://github.com/funabab/taughtly/issues/14) |
| A04 Browser extension | Engineering, then product owner | In progress | A build works in Chrome from its release zip ([ADR 0008](adr/0008-capture-extension.md)). Pairing from real Jira is untested. The owner has a Chrome Web Store developer account. Nothing has been submitted. | Try it from real Jira ([#5](https://github.com/funabab/taughtly/issues/5)); finish the owner steps in the [listing draft](store-listing.md), then submit ([#7](https://github.com/funabab/taughtly/issues/7)) |
| A05 Marketplace | Product owner | Blocked | Needs a partner account and a qualifying build. The owner has a business email domain; account setup is deferred. | [#3](https://github.com/funabab/taughtly/issues/3), then [#9](https://github.com/funabab/taughtly/issues/9) |
| A06 External sign-in | Engineering | Not started | Waits for the cloud browser proof. | [#19](https://github.com/funabab/taughtly/issues/19) |
| A07 Cloudflare | Engineering | In progress | Wrangler has access to the development account. The account is on Workers Free: 10 browser minutes a day. Read-only skills run on real Browser Run ([ADR 0006](adr/0006-cloud-runs.md)). Sign-in, takeover and the V04 failure tests are open. | [#10](https://github.com/funabab/taughtly/issues/10), then costs ([#17](https://github.com/funabab/taughtly/issues/17)) |
| A08 Privacy and security | Engineering, then product owner | In progress | Draft privacy, terms and support pages are in `apps/web`. They are not published, and need the owner's details and a legal review. | [#6](https://github.com/funabab/taughtly/issues/6) |
