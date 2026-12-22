import { randomUUID } from 'node:crypto';
import type {
  AgentTool,
  RegistryActor,
  RegistryResult,
  RegistryStore,
  SkillDetailsData,
  SkillDrafterPort,
  SkillRunnerPort,
  WorkItemPort,
} from '@taughtly/contracts';
import { actorFrom, type InvocationContext } from './actor.js';
import { createDescribedDrafts } from './registry/describe.js';
import { createRuns } from './registry/runs.js';
import { createRegistry, RegistryFailure, toResult } from './registry/service.js';

type ActionPayload = Record<string, unknown>;

export interface JiraUser {
  accountId: string;
  displayName: string;
}

interface Dependencies {
  store: RegistryStore;
  runner: SkillRunnerPort;
  workItems: WorkItemPort;
  /** Replaces the real delay between status reads in tests. */
  wait?: (ms: number) => Promise<void>;
  /** Asks Jira who the caller is, using the caller's own token. */
  fetchCurrentUser: () => Promise<JiraUser>;
  /** Reads a described page and drafts its steps (ADR 0012). */
  drafter: SkillDrafterPort;
}

/** The functions behind the `action` modules, shared by the Rovo agent and `rovo:mcp`. */
export function createActions({ fetchCurrentUser, drafter, ...dependencies }: Dependencies) {
  const { store } = dependencies;
  const registry = createRegistry(store);
  const runs = createRuns({ ...dependencies, registry });
  const described = createDescribedDrafts({ registry, drafter });

  function action<T>(
    tool: AgentTool,
    useCase: (actor: RegistryActor, payload: ActionPayload) => Promise<T>,
    skillNamesOf: (data: T) => string[] = () => [],
  ) {
    return async (
      payload: ActionPayload,
      context?: InvocationContext,
    ): Promise<RegistryResult<T>> => {
      const requestId = randomUUID();
      const actor = actorFrom(context);
      const result = await toResult(requestId, () => {
        if (!actor) {
          throw new RegistryFailure({
            code: 'ACCESS_DENIED',
            message: 'Taughtly could not verify who is asking, so it returned nothing.',
          });
        }
        return useCase(actor, payload);
      });
      const outcome = result.ok ? 'ok' : result.error.code;
      // Traces the call without account IDs, queries or input values.
      console.log(
        JSON.stringify({
          event: 'agent.tool_call',
          requestId,
          tool,
          outcome,
          actorVerified: Boolean(actor),
          contextKeys: Object.keys(context ?? {}).sort(),
        }),
      );
      if (actor) {
        const skillNames = result.ok ? skillNamesOf(result.data) : [];
        await store
          .recordAgentCall({
            requestId,
            tool,
            actorAccountId: actor.accountId,
            skillNames,
            outcome,
            at: new Date().toISOString(),
          })
          // The person still gets their answer when only the activity entry fails.
          .catch((error: unknown) =>
            console.error(
              JSON.stringify({ event: 'agent.call_not_recorded', requestId, error: String(error) }),
            ),
          );
      }
      return result;
    };
  }

  return {
    discoverSkills: action(
      'discover-skills',
      (actor, payload) => registry.discover(actor, payload.query),
      (data) => data.matches.map(({ name }) => name),
    ),
    getSkillDetails: action(
      'get-skill-details',
      (actor, payload) => registry.details(actor, payload.skillId),
      (data: SkillDetailsData) => [data.name],
    ),
    runSkill: action(
      'run-skill',
      (actor, payload) => runs.runForAgent(actor, payload.skillId, payload.inputsJson),
      (data) => [data.skillName],
    ),
    checkChange: action(
      'check-change',
      (actor, payload) => runs.checkChangeForAgent(actor, payload.changeId),
      (data) => [data.skillName],
    ),
    checkRun: action(
      'check-run',
      (actor, payload) => runs.checkForAgent(actor, payload.runId),
      (data) => [data.skillName],
    ),
    addResultToWorkItem: action('add-result-to-work-item', (actor, { runId, issueKey }) =>
      runs.addResult(actor, { runId, issueKey }),
    ),
    draftSkill: action(
      'draft-skill',
      (actor, payload) => described.draft(actor, payload),
      (data) => (data.drafted ? [data.name] : []),
    ),
    checkIdentity: action('check-identity', async (actor) => {
      const user = await fetchCurrentUser();
      if (user.accountId !== actor.accountId) {
        throw new RegistryFailure({
          code: 'ACCESS_DENIED',
          message: 'Jira and Forge disagree about who is asking, so Taughtly stopped.',
        });
      }
      return { displayName: user.displayName, verifiedWithJira: true as const };
    }),
  };
}
