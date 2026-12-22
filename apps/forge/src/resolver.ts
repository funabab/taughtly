import { randomUUID } from 'node:crypto';
import Resolver, { type Request } from '@forge/resolver';
import type { Health, RegistryActor, RegistryResult } from '@taughtly/contracts';
import { compileRecording } from '@taughtly/skill-compiler';
import { actorFrom } from './actor.js';
import { createLiveAnswers, type LiveAnswerStore, type MacroPlace } from './live-answers.js';
import { createLogins, type LoginDependencies } from './logins.js';
import { createRuns } from './registry/runs.js';
import { createSchedules } from './registry/schedules.js';
import { createRegistry, RegistryFailure, toResult } from './registry/service.js';

type ResolverDependencies = Omit<Parameters<typeof createRuns>[0], 'registry'> &
  Omit<Parameters<typeof createSchedules>[0], 'registry'> & {
    liveAnswers: LiveAnswerStore;
    logins: LoginDependencies;
  };

/** The macro's page and instance, from the context Confluence passes. Absent outside a macro. */
interface MacroContext {
  localId?: unknown;
  extension?: { content?: { id?: unknown }; config?: unknown };
}

const PLACE_ID = /^[A-Za-z0-9-]{1,100}$/;

function macroOf(context: Request['context']): { place: MacroPlace; config: unknown } {
  const { localId, extension } = context as MacroContext;
  const pageId = extension?.content?.id;
  const place = { pageId: String(pageId ?? ''), localId: String(localId ?? '') };
  if (!PLACE_ID.test(place.pageId) || !PLACE_ID.test(place.localId)) {
    throw new RegistryFailure({
      code: 'INPUT_INVALID',
      message: 'This only works in a Taughtly macro on a saved Confluence page.',
    });
  }
  return { place, config: extension?.config };
}

/** Resolvers behind the native Taughtly page. */
export function createResolver(dependencies: ResolverDependencies) {
  const {
    store,
    liveAnswers: answers,
    logins: loginDependencies,
    ...runDependencies
  } = dependencies;
  const registry = createRegistry(store);
  const runs = createRuns({ ...runDependencies, store, registry });
  const checks = createSchedules({ ...runDependencies, store, registry });
  const liveAnswers = createLiveAnswers({ registry, runs, answers });
  const logins = createLogins(loginDependencies);
  const resolver = new Resolver();

  function define<T>(
    name: string,
    useCase: (actor: RegistryActor, payload: unknown, context: Request['context']) => Promise<T>,
  ) {
    resolver.define(name, ({ payload, context }: Request): Promise<RegistryResult<T>> => {
      const actor = actorFrom(context);
      return toResult(randomUUID(), () => {
        if (!actor) {
          throw new RegistryFailure({
            code: 'ACCESS_DENIED',
            message: 'Sign in to Jira to use Taughtly.',
          });
        }
        return useCase(actor, payload, context);
      });
    });
  }

  resolver.define('health', (): Health => ({ service: 'forge', status: 'ok' }));
  define('skills.list', async (actor) => ({
    accountId: actor.accountId,
    skills: await registry.list(actor),
  }));
  define('skills.create', (actor, payload) => registry.create(actor, payload));
  define('skills.edit', (actor, payload) => registry.edit(actor, payload));
  define('skills.discardEdit', (actor, payload) => registry.discardEdit(actor, payload));
  define('skills.publish', (actor, payload) => registry.publish(actor, payload));
  define('skills.rollback', (actor, payload) => registry.rollback(actor, payload));
  define('skills.versions', (actor, payload) => registry.versions(actor, payload));
  define('skills.delete', (actor, payload) => registry.remove(actor, payload));
  define('skills.test', (actor, payload) => runs.test(actor, payload));
  define('skills.run', (actor, payload) => runs.start(actor, payload));
  define('runs.check', (actor, payload) => runs.check(actor, payload));
  // Only this page can approve a change: it gets the approval from the runtime itself, with a token
  // that names the signed-in person, then starts the run with it here (ADR 0016).
  define('changes.list', (actor) => runs.listChanges(actor));
  define('changes.run', (actor, payload) => runs.runApproved(actor, payload));
  define('runs.addResult', (actor, payload) => runs.addResult(actor, payload));
  // The page reads the recording itself, because only its requests carry the person's identity.
  // Compiling is a pure step without access to anything, so it can take the recording as given.
  define('recordings.compile', async (_actor, payload) =>
    compileRecording((payload as { recording?: unknown } | undefined)?.recording),
  );
  define('logins.list', (actor) => logins.list(actor));
  define('logins.save', (actor, payload) => logins.save(actor, payload));
  define('logins.delete', (actor, payload) => logins.remove(actor, payload));
  // The Confluence macro (ADR 0017). Its page, instance and configuration come from the context.
  define('liveAnswer.options', (actor) => liveAnswers.options(actor));
  define('liveAnswer.read', (actor, _payload, context) => {
    const { place, config } = macroOf(context);
    return liveAnswers.read(actor, place, config);
  });
  define('liveAnswer.refresh', (actor, _payload, context) => {
    const { place, config } = macroOf(context);
    return liveAnswers.refresh(actor, place, config);
  });
  define('liveAnswer.check', (actor, payload, context) => {
    const { place, config } = macroOf(context);
    return liveAnswers.check(actor, place, config, payload);
  });
  // Scheduled checks (ADR 0013). Each person sees and changes only their own.
  define('schedules.list', (actor) => checks.list(actor));
  define('schedules.create', (actor, payload) => checks.create(actor, payload));
  define('schedules.setEnabled', (actor, payload) => checks.setEnabled(actor, payload));
  define('schedules.delete', (actor, payload) => checks.remove(actor, payload));
  define('agentCalls.list', (actor) => store.listAgentCalls(actor.accountId));

  return resolver.getDefinitions();
}
