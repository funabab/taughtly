# Taughtly docs

These documents are PRD v2.0 split by topic. The product was renamed from SkillForge to Taughtly ([ADR 0003](adr/0003-product-name.md)). Otherwise the wording and section numbers are unchanged, so a reference such as "section 5.3" or "SF-22" still resolves through the tables below. Each document is the only home for its sections: edit it there, and do not restate it elsewhere.

| Document | PRD sections | Read it for |
|---|---|---|
| [prd.md](prd.md) | 1, 2, 3 | Vision, users, positioning, goals, non-goals and release scope (P0/P1/P2). |
| [design.md](design.md) | 4 | Onboarding, product surfaces, primary journeys, accessibility and localization. |
| [style-guide.md](style-guide.md) | none | Colours, type, components, icons and motion for the recorder and the web pages. |
| [governance.md](governance.md) | 5 | Roles and grants, credential lifecycle, risk levels, approvals, authorization precedence. |
| [requirements.md](requirements.md) | 6 | Implementation checklist: SF-01 to SF-62 with priorities and acceptance criteria. |
| [skill-spec.md](skill-spec.md) | 7 | Canonical contract, supported operations, capture and learning pipeline, composition, packaging. |
| [execution.md](execution.md) | 8 | Hybrid runtime, run states, evidence, retries, file handling, error codes. |
| [integrations.md](integrations.md) | 9 | Forge, Rovo, MCP tool contract, Jira, Confluence, Teamwork Graph, Automation, A2A. |
| [tech-stack.md](tech-stack.md) | 10.1, 10.2 | Confirmed stack, portability boundary and Cloudflare platform facts. |
| [architecture.md](architecture.md) | 10.3, 10.4, 10.6 | Service responsibilities, trust boundaries, data authority, provider ports and package layout. |
| [api.md](api.md) | 10.5 | Shared oRPC procedures, event catalogue and response conventions. |
| [security.md](security.md) | 11 | Threats with their negative tests, retention defaults, uninstall and deletion. |
| [quality.md](quality.md) | 12, 13 | Engineering targets, metering, product metrics, reference workflows W1-W5, test matrix E01-E18. |
| [feasibility.md](feasibility.md) | 14 | External approval gates A01-A08 and technical spikes V01-V14. |
| [review-status.md](review-status.md) | 14 | Live status of approval gates A01-A08. |
| [roadmap.md](roadmap.md) | 15, 18 | Milestones M0-M10, release gates, done criteria and status vocabulary. |
| [distribution.md](distribution.md) | 16, 17 | Commercial model, licensing, support, contest criteria and demo plan. |
| [decisions.md](decisions.md) | 19 | Confirmed owner decisions Q01-Q99. |
| [install-recorder.md](install-recorder.md) | none | Installing and using the recorder before it is in a store. |
| [submission/](submission/submission.md) | none | Codegeist 2026: form texts, video script, judge guide, video project and pictures. |
| [store-listing.md](store-listing.md) | none | Chrome Web Store text, permission reasons, privacy answers and pictures. |
| [references.md](references.md) | Appendix | Official documentation links and PRD version history. |
| [adr/](adr/README.md) | none | Architecture decision records written as spikes and choices are resolved. |
| [agents/](agents/issue-tracker.md) | none | How agent skills use the issue tracker, triage labels and domain docs. |

## Finding an ID

| Prefix | Meaning | Document |
|---|---|---|
| SF-xx | Functional requirement | [requirements.md](requirements.md) |
| Qxx | Confirmed owner decision | [decisions.md](decisions.md) |
| Axx | External approval gate | [feasibility.md](feasibility.md) |
| Vxx | Technical validation spike | [feasibility.md](feasibility.md) |
| Mx | Milestone | [roadmap.md](roadmap.md) |
| Wx | Reference workflow | [quality.md](quality.md) |
| Exx | Verification scenario | [quality.md](quality.md) |

Material product changes need the owner's confirmation (section 18, Q98). Technical choices within the confirmed constraints are recorded as ADRs.
