# SkillForge — Product Requirements Document

**Version:** 2.0 — Confirmed product baseline

**Date:** 21 December 2026

**Product:** SkillForge — Teach your AI agents by doing.

**Category:** Atlassian-first, open-source agent capability platform for general business teams, SMEs and solo entrepreneurs.

**Status:** Product decisions confirmed through eight discovery rounds (Q01–Q99). Engineering design details and third-party feasibility are subject to the explicit validation gates in this document; no capability is represented as implemented or tested yet.

**Supersedes:** PRD v1.0; in particular, cloud-browser-first recording, read-only-only MVP, PostgreSQL/Redis/NestJS/Next.js/Turborepo defaults, and the narrower skill lifecycle are replaced by the confirmed specification below.

**Navigation:** Sections 1–5 cover product direction, scope, experience and permissions; 6 lists functional requirements; 7–11 specify skills, execution, integrations, architecture and security; 12–18 cover metrics, validation, delivery and distribution; 19 maps all confirmed decisions. Word heading navigation and Markdown headings provide direct section access.

## 1. Executive summary and product direction

SkillForge converts human demonstrations, written procedures and conversational instructions into governed, reusable skills that AI agents can discover, compose and execute. A person can demonstrate a browser workflow using a lightweight extension, describe a procedure or collaborate with an exploration agent. SkillForge infers a typed contract, generates a bounded execution plan, asks about ambiguity, lets the user test and correct it, and publishes an immutable approved version. Rovo and compatible external agents can then use the capability with fresh inputs and authorized organizational context, even after the teaching browser is closed. Results are verified against explicit checks, reported with supporting evidence and optionally written back to Jira.

**Product promise:** Teach a task once by showing or explaining it. Let authorized agents perform it repeatedly, independently, with control and verifiable outcomes.

The differentiation is not just recording clicks, generating instructions or browsing autonomously. It is the complete lifecycle of business-taught, parameterized, tested, reusable, versioned and governable agent capabilities. A skill should remain useful with new data and reasonable interface changes. Repeated executions should improve reliability without silently changing the approved business action. Agent discovery, composition and portability make these assets reusable beyond a single chat, tool or browser session.

The product starts with browser-based work across authorized business websites, not a single industry or a specific portal. It is Atlassian-first: Forge owns the native workspace, skill governance and work context; Jira is a work surface, Confluence provides procedures, Rovo is an agent-facing interface, Teamwork Graph enriches selection, and Atlassian Automation can trigger capabilities. A Cloudflare-first remote data plane performs automation, orchestration and AI processing. MCP is the primary external interoperability standard; A2A is scoped to the native assignable-agent integration. No ACP integration is in scope. A portable skill package and provider-independent execution interfaces prevent lock-in.

**Delivery decision:** Build the complete product vision progressively, targeting a polished installable Codegeist-quality release rather than selecting features by the original contest deadline. Prioritize external approval/verification and feasibility blockers before dependent development. Submit genuinely compliant components for review as soon as eligible and continue other work during review; never represent an unimplemented or unreviewed capability as available.

## 2. Problem, users, market positioning and principles

### 2.1 Problem and opportunity

AI agents can understand business information but cannot reliably execute every procedure a team relies on. Many operational tools lack practical integrations, or their API-only approach requires technical setup. Teams resort to manual steps, instructions, repeated prompts, screenshots and brittle scripts. General browser agents can adapt but often need to rediscover the procedure, have uncertain effects, and provide weak evidence. A small company cannot maintain bespoke integrations for every task.

SkillForge closes the knowledge-to-execution gap: the person who understands the task teaches it, the platform converts it into a capability, and agents carry out approved work with the right inputs, constraints and evidence. External competition is market validation, not categorical disqualification. Do not claim that RPA, browser agents, workflow platforms or native Atlassian agents lack similar capabilities; audit current products before comparative marketing. The differentiation hypothesis is teaching simplicity, verified reuse, dynamic skill distribution, contextual agent delegation and deep Atlassian integration.

### 2.2 Target customers and jobs

| Persona | Job to be done | Representative use |
|---|---|---|
| Solo entrepreneur | Delegate repeated work without building an integration | Generate invoices, retrieve supplier status, run recurring reports |
| Operations / e-commerce team | Teach consistent procedures across tools | Check fulfilment, reconcile records, prepare supplier documents |
| Support team | Resolve requests with external system context | Retrieve order or subscription information and update Jira |
| Sales / finance / HR / general business | Teach external application work with approvals | Prepare quotation, collect permitted records, draft actions |
| AI-first technical team | Extend the capabilities of its agents without bespoke code | Teach internal dashboard or QA workflows and inspect evidence |
| Owner / administrator | Control who and what agents can access | Domains, policy, roles, quotas, connections, emergency stop |

General business teams are the primary market, regardless of department or team size; no single-industry dependency. SMB and solo onboarding is the UX bar: straightforward value proposition, no sales call, no code, no separate account at install, and no mandatory infrastructure or AI-provider setup for managed users. Technical teams are an adjacent audience, not the sole focus.

### 2.3 Goals and scope principles

- G1: Turn a real human demonstration or SOP/chat instruction into a skill that transfers to previously unseen inputs with genuine independent test evidence.
- G2: Let Rovo and authorized MCP agents create, discover, inspect, invoke and monitor published skills without Forge redeployment per skill; contextual selection and delivery back to Jira are native behavior.
- G3: Use hybrid deterministic/agentic execution to minimize cost and maintain reliability; model decisions are constrained by a validated contract and policy.
- G4: Preserve the human's control: explicit site authorization, versioned publishing, approved connection use, safe adaptation, human takeover and precise completion states.
- G5: Support open-source self-hosting, a Cloudflare-first managed service and portable core interfaces; make it commercially sustainable with transparent quotas and optional BYOK.
- G6: Support broad legitimate business actions (read, extract, download/upload/generate files, fill/submit forms, create/update records, communicate under approval). Expand supported operations progressively; no unrestricted risky effects.
- G7: Deliver an original working Codegeist submission with meaningful Forge/Rovo/MCP/graph integration and an early compliant Marketplace review path.

**Non-goals for the first release:** general desktop/mobile OS control; uploaded screen recordings and Loom import; persistent video/audio recording or centralized audio transcription; ACP; arbitrary unrestricted browser autonomy, model-generated executable code in the hosted product, CAPTCHA/MFA bypass, destructive/high-critical financial or security actions; training on another tenant's private data; claiming universal website compatibility, unlimited free runs, or a production SLA before measurement. SkillForge complements, not replaces, native/API actions; use authorized API-backed operations where appropriate as the platform expands.

**Product and design rules:** Show, teach, test, publish, execute and verify. Prefer a name/intent, inputs and outcome over technical selectors. Context informs selection, not authorization. Test before autonomous execution. Evidence beats fluent guesses. Pin versions and grants. No hidden monitoring. All irreversible effects require explicit policies; use progressive disclosure. Use legitimate authorized websites and licensed content only. Design for self-service and cost transparency.

## 3. Release scope and delivery priorities

P0 means part of the core end-to-end product release; P1 means complete Codegeist-quality target or early enriched capability; P2 is planned expansion not blocking the first public release. P0 and enabled P1 must meet release gates. All four bonus integrations are intended; the actual operational capability must be proven before being claimed. Some P1 work needs to begin in M0 because of external access/review dependencies. This is prioritization of implementation, not a deadline-based reduction of the concept.

| Capability | Priority | Completion outcome |
|---|---|---|
| Forge native library, onboarding, Jira context/control, identity/roles, companion | P0 | Clean install; teach, test, publish, run, inspect and revoke in native UI |
| Chromium extension and structured demonstration capture | P0 | Local teaching with cloud execution independent of original browser; no raw video |
| SOP and conversational creation, AI compiler, review/editor | P0 | Draft from one or multiple demonstrated/instructed examples; authorized exploration; clarify inferred fields |
| Versioned registry, test lab, publication, discovery and portable package | P0 | Validated distinct inputs; publish without redeploy; private default; portable safe contract |
| Browser Run adapter, hybrid executor, asynchronous run state, verified output | P0 | Bounded reads and legitimate approved writes, file operations, pause/resume/cancel; no fabricated success |
| Rovo agent, native skill instruction, Forge actions and `rovo:mcp` | P0 | Dynamic discovery, create/test/execute/status via fixed native tools; real Rovo invocation |
| External managed MCP (generic and dynamic authorized tools) | P0 | Authenticated tenant-scoped discovery/calls; Rovo + reference external MCP client; secure delegation |
| Approval, vault, authorization, risk, audit, safe recovery and metering | P0 | Secure base; resource scope; no unsupported high-critical operation; no surprise costs |
| Human collaboration, bounded repair, skill composition, conditions / loops | P0/P1 | Basic teaching, takeover, deterministic predicates, finite iteration, composition in target; deeper optimizer later |
| Confluence SOP/version context, Teamwork Graph, assignable remote agent through A2A | P1 target | Real native context used and actual assigned task execution; validate plan/scopes immediately |
| Atlassian Automation events, schedules, batches, priority, suggestions | P1 target | Configured trigger/queue and scoped service identity, quota and dedupe; use authorized event history |
| Marketplace listing/review, extension review, deploy to Cloudflare path | P1 target | Start approval preparation in M0, submit first compliant builds when eligible; independent install and deployment |
| Local voice transcription, advanced repair/diff and collaboration | P1 | Optional client transcription, versioned approval, comments/review; no server audio |
| Community skill marketplace, local/other self-hosted Node worker, independent identity | P2 | Import, verify, publish templates; portable adapters; other tenancy modes |
| JSM, Bitbucket, additional browser families, API/desktop extensions, Loom | P2 | Validate native product support, extend interpreter and recording, defer video storage/transcription |

**Smallest complete P0:** A fresh Jira tenant publishes a genuinely recorded skill from Chromium or an instruction, tests with new data, lets a Rovo agent discover it without redeploy, executes a different input in a temporary cloud browser, returns verified result and authorized evidence, and can revoke it. At least two different learned procedures must execute; one benign approved write and one file-related action must be tested as supported before those are advertised. No mock AI result. **Target quality release (Q99):** Add the approved human collaboration, recovery, contextual Confluence/graph, A2A and MCP evidence, governance, installation, guided self-hosting, docs and listing/review evidence; achieve five reference workflows with real UI data and test coverage. If a third-party feature is infeasible, record precise limitation, implement compatible fallback, do not claim bonus, and seek owner decision if it changes agreed core scope. P2 is long-term, not quality-release gating.
