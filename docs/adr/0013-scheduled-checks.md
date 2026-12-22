# 0013: Scheduled checks with a Forge scheduled trigger, acting as the person who set them up

- Status: accepted. The owner approved the feature on 22 December 2026; the scope changes below still need the owner's approval before production.
- Date: 2026-12-22
- Affects: SF-24, SF-25, SF-26, V09

## Context

The owner approved scheduled checks on 22 December 2026: a person sets a published skill to run on a schedule with fixed inputs, such as "check PO-3003 every weekday at 08:00 and post the result to PROC-126". Each result goes to the work item exactly as a person's result does ([ADR 0009](0009-forge-runs.md)): a verified internal note or comment with the source, the time and the proof link ([ADR 0011](0011-proof-screenshots.md)).

The safety rules from that approval: read-only skills only; only the person who set it up, and only on work items they can edit; at most hourly, daily by default; easy to turn off; and stop when the day's cloud browser time runs out. Workers Free gives the whole account about 10 browser minutes a day, shared with judges.

We looked at three triggers:

1. **Jira Automation.** Issue #15 showed a rule can call the Taughtly agent, and the agent's own `add-result-to-work-item` ran with the rule actor's permissions. But Rovo turns a prompt into tool calls, so fixed inputs are not guaranteed, and each schedule would be a rule that a Jira administrator manages, not something one person sets up in Taughtly.
2. **The worker's cron.** The worker already runs every minute. But it holds no Atlassian identity: it would need to store tokens or call back into Forge for every comment.
3. **A Forge [scheduled trigger](https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/).** It runs inside the app, next to the registry and the existing add-result path. It has no user in session, but Forge [offline user impersonation](https://developer.atlassian.com/platform/forge/manifest-reference/permissions/) lets the app act as a named user for scopes that declare `allowImpersonation: true`. Jira then applies that person's own permissions.

## Decision

**A Forge scheduled trigger every five minutes looks for due checks.** `fiveMinute` is the shortest interval Forge offers, and one is allowed per app. Each pass reads the index of checks that are on, so it stays light. The checks themselves run at most hourly: a person picks daily (the default), weekdays or hourly, and a time in their own time zone.

**A slot runs once.** A due slot is the most recent local time, such as `2026-12-22 08:00`, that fell in the last hour and not before the check was turned on. The check claims the slot with a revision-conditioned write before it starts a run, and the run's idempotency key is the check ID and the slot, so a repeated trigger never starts a second run. Slots are local times, so a clock that goes back an hour cannot repeat one, and a slot missed by more than an hour is skipped, not run late.

**It acts as its owner, through the same path.** The run starts with the owner as the actor and only after `mypermissions` shows the owner may both edit and comment on the work item, asked as that person. The result then goes through the same `addResult` as a person's: one comment per run, the service desk API first for an internal note, the claim before the call, and `UNKNOWN_OUTCOME` instead of a retry. The comment says it came from a scheduled check. The trigger waits up to 100 seconds for the runs it started; a run that finishes later is added on the next pass, and one with no answer after 15 minutes counts as failed.

**Safety.**

| Rule | How |
|---|---|
| Read-only skills only | Set-up and every run refuse anything not published or not `read_only`. |
| Only its owner | Each person lists, turns off and deletes only their own checks. Runs and comments act as that person. |
| Only work items they can edit | Checked as the person in session at set-up, and as the owner before every run. If Jira says no, the check turns itself off and says why. |
| At most hourly, daily by default | Only daily, weekdays and hourly exist. A slot never runs twice. |
| Easy to turn off | Turn off and Delete on every row of "Your scheduled checks". Turning it on again never catches up on missed slots. It also turns itself off after 3 failed runs in a row, or when its skill is deleted. |
| Browser minutes | The worker still counts every run against its 570-second daily cap. Scheduled checks also count 45 seconds, the most one run may use, before each run, and stop for the day at 270 seconds, about half the cap, so people asking in person keep the rest. If the worker reports the cap is used up, every check skips until 00:00 UTC. A skipped run is not a failure. |

Each person can keep 5 checks.

**Scopes (owner approval needed for production).** The scopes became a map so that three can declare `allowImpersonation: true`:

- `read:jira-work`, **new**, only for `GET /rest/api/3/mypermissions`, the edit check. Classic scope from the API's own documentation.
- `write:jira-work` and `write:servicedesk-request`, unchanged scopes, now also usable offline for the comment.

`storage:app` and `read:jira-user` are unchanged and not used offline. Forge treats the change as a major version, so each site's administrator must accept the upgrade. Production is not deployed.

## Evidence

Unit tests cover slot timing (time zones, British Summer Time, weekends, hourly), set-up refusals, one person's checks staying theirs, one run per slot under repeated triggers, turning off, losing edit permission, a deleted skill, three failures, the daily share and the worker's cap, and a run finished after the trigger ended. `forge lint` passes once the major-version approval is given.

**Real check on the demo site, 22 December 2026.** Forge development 7.0.0 was deployed and installed at 13:01 UTC (the site administrator accepted `read:jira-work`), then 7.2.0 at 13:17 UTC after merging `m1/skill-versions`. The worker was not changed. Screenshots are in `docs/agents/evidence/`; the owner's name and picture are covered.

| Step | Result |
|---|---|
| Set up "Look up a supplier order", Order number PO-3003, on PROC-126, every day at 14:09 Africa/Lagos (13:09 UTC), from the Taughtly page | Saved. The edit check as the person in session passed. |
| The trigger found the slot | A run started at about 13:11 UTC, as the owner, with no one in session. |
| Result on PROC-126 | Comment `84909` at 13:11:09 UTC, by the owner's own account: "Look up a supplier order (Taughtly scheduled check, verified result)", Delivery status: Delayed, Order number: PO-3003, the source page, "Read: 2026-12-22 13:11 UTC", run `cc1e885a-4904-414a-82ac-7b8035065e74` and a proof link. PROC is not a service project, so Jira made a normal comment, as for a person. |
| Taughtly page afterwards | Last run "Added to PROC-126 as a normal comment…". Turn off worked, then Delete removed it. No scheduled check is left on the site. |

This used one cloud browser run. A first attempt saved 08:00 instead of 14:07 because the automated browser set the time box without React seeing it; that check was deleted before it ran. Typing the time worked.

A development deploy from another thread at 13:05 UTC did not include this work. The scheduled run at 13:11 still happened, and our redeploy at 13:17 put the trigger back for later runs. We did not find out why the trigger still ran in between.

## Consequences

- A check runs up to five minutes after its time, and a little later if the run is slow.
- Forge impersonation fails for deactivated people and people who lost access to the app; those checks fail three times and turn off.
- Scheduled checks get at most six runs a day on Workers Free, shared by everyone on the site. An hourly check uses all six.
- If the owner does not approve `read:jira-work` or offline impersonation, the fallback is Jira Automation as in issue #15, with its loss of fixed inputs.
