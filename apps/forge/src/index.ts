import api, { route } from '@forge/api';
import { createActions, type JiraUser } from './actions.js';
import { forgeStore } from './registry/forge-store.js';
import { createResolver } from './resolver.js';

async function fetchCurrentUser(): Promise<JiraUser> {
  const response = await api.asUser().requestJira(route`/rest/api/3/myself`);
  if (!response.ok) throw new Error(`Jira answered ${response.status} for the current user`);
  const { accountId, displayName } = (await response.json()) as JiraUser;
  return { accountId, displayName };
}

export const { discoverSkills, getSkillDetails, runSkill, checkIdentity } = createActions({
  store: forgeStore,
  fetchCurrentUser,
});

export const handler = createResolver(forgeStore);
