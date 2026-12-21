# 0003: Rename SkillForge to Taughtly

- Status: accepted (owner decision)
- Date: 2026-12-21
- Affects: Q83, A01, V14

## Context

SkillForge was a working name until an availability check. That check found conflicts:

- [skillforge.expert](https://skillforge.expert/) already sells a SkillForge that turns recorded tasks into skills for AI agents.
- A training company appears to hold [US registrations for SKILLFORGE](https://trademarks.justia.com/owners/skillforge-llc-6080881). This comes from search listings, not from the USPTO records.
- Several open-source projects for AI agent skills use the name.

## Decision

The product is called Taughtly. The code, packages, docs and GitHub repo use it.

## Evidence

Checked on 2026-12-21:

- An Atlassian Marketplace search found no app called Taughtly.
- The name is in use in education. [Taughtly Ltd](https://www.taughtly.co.uk/about-me/), a UK company, sells English lessons and resources. A small site, [taughtly.nanocorp.app](https://taughtly.nanocorp.app/), offers coding and AI courses to former teachers. Neither was found to offer agent or automation software.
- No Taughtly trademark turned up in web searches. The official registers were not checked.
- No registration was found for `taughtly.ai`, `taughtly.dev` or `taughtly.app`. `taughtly.com` is registered to someone else.
- The npm name `taughtly` was unused. The GitHub username `taughtly` is taken.

## Consequences

- This was a quick screen, not legal clearance. The two existing users make a proper trademark search, including the UK register, more important. A01 stays open until that is done, before any public launch.
- The Forge app was registered again as Taughtly in a new Taughtly Developer Space, so it has a new app ID. The first app and space, both named SkillForge, are no longer used.
