import type { RegistryActor } from '@taughtly/contracts';

/** The parts of Forge's invocation context that identify the caller. */
export interface InvocationContext {
  principal?: { accountId?: string };
  accountId?: string;
}

/**
 * Forge's function reference puts the caller in `principal`; its action and resolver references use
 * `accountId`. Both come from the platform. Tool inputs and the payload's own `context` do not count.
 */
export function actorFrom(context: InvocationContext | undefined): RegistryActor | undefined {
  const accountId = context?.principal?.accountId ?? context?.accountId;
  return accountId ? { accountId } : undefined;
}
