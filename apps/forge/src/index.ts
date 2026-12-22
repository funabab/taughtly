import api, { route } from '@forge/api';
import { createActions, type JiraUser } from './actions.js';
import { forgeDrafter } from './drafter.js';
import { forgeLiveAnswerStore } from './live-answer-store.js';
import { forgeLoginDependencies } from './logins.js';
import { forgeScheduleStore } from './registry/forge-schedule-store.js';
import { forgeStore } from './registry/forge-store.js';
import { createSchedules } from './registry/schedules.js';
import { createRegistry } from './registry/service.js';
import { createResolver } from './resolver.js';
import { forgeRunner } from './runner.js';
import { jiraWorkItems, jiraWorkItemsAs } from './work-items.js';

async function fetchCurrentUser(): Promise<JiraUser> {
  const response = await api.asUser().requestJira(route`/rest/api/3/myself`);
  if (!response.ok) throw new Error(`Jira answered ${response.status} for the current user`);
  const { accountId, displayName } = (await response.json()) as JiraUser;
  return { accountId, displayName };
}

const dependencies = { store: forgeStore, runner: forgeRunner, workItems: jiraWorkItems };

export const {
  discoverSkills,
  getSkillDetails,
  runSkill,
  checkRun,
  checkChange,
  addResultToWorkItem,
  checkIdentity,
  draftSkill,
} = createActions({ ...dependencies, fetchCurrentUser, drafter: forgeDrafter });

export const handler = createResolver({
  ...dependencies,
  logins: forgeLoginDependencies,
  liveAnswers: forgeLiveAnswerStore,
  schedules: forgeScheduleStore,
  jiraAs: jiraWorkItemsAs,
});

/** The `scheduledTrigger` module. It has no user in session: each check acts as its owner (ADR 0013). */
export async function runScheduledChecks() {
  const { started } = await createSchedules({
    ...dependencies,
    registry: createRegistry(forgeStore),
    schedules: forgeScheduleStore,
    jiraAs: jiraWorkItemsAs,
  }).tick();
  if (started > 0) console.log(JSON.stringify({ event: 'schedule.tick_left_pending', started }));
}
