import api, { route } from '@forge/api';
import { createActions, type JiraUser } from './actions.js';
import { forgeDrafter } from './drafter.js';
import { forgeLiveAnswerStore } from './live-answer-store.js';
import { forgeStore } from './registry/forge-store.js';
import { createResolver } from './resolver.js';
import { forgeRunner } from './runner.js';
import { jiraWorkItems } from './work-items.js';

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
  addResultToWorkItem,
  checkIdentity,
  draftSkill,
} = createActions({ ...dependencies, fetchCurrentUser, drafter: forgeDrafter });

export const handler = createResolver({ ...dependencies, liveAnswers: forgeLiveAnswerStore });
