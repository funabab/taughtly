import { randomUUID } from 'node:crypto';
import Resolver, { type Request } from '@forge/resolver';
import type { Health, RegistryActor, RegistryResult, RegistryStore } from '@taughtly/contracts';
import { actorFrom } from './actor.js';
import { createRegistry, RegistryFailure, toResult } from './registry/service.js';

/** Resolvers behind the native Taughtly page. */
export function createResolver(store: RegistryStore) {
  const registry = createRegistry(store);
  const resolver = new Resolver();

  function define<T>(
    name: string,
    useCase: (actor: RegistryActor, payload: unknown) => Promise<T>,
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
        return useCase(actor, payload);
      });
    });
  }

  resolver.define('health', (): Health => ({ service: 'forge', status: 'ok' }));
  define('skills.list', async (actor) => ({
    accountId: actor.accountId,
    skills: await registry.list(actor),
  }));
  define('skills.create', (actor, payload) => registry.create(actor, payload));
  define('skills.publish', (actor, payload) => registry.publish(actor, payload));
  define('skills.delete', (actor, payload) => registry.remove(actor, payload));
  define('agentCalls.list', (actor) => store.listAgentCalls(actor.accountId));

  return resolver.getDefinitions();
}
