import api, { invokeRemote, route } from '@forge/api';
import {
  type LoginResponse,
  type LoginSummary,
  loginResponseSchema,
  type RegistryActor,
} from '@taughtly/contracts';
import { loginRefSchema, originSchema } from '@taughtly/skill-schema';
import { RegistryFailure } from './registry/service.js';

/**
 * Stored logins for sites behind a sign-in (ADR 0017). Anyone may see which websites have one;
 * only a Jira site admin, checked here on the server, may store or delete one. The username and
 * password pass straight to the runtime, which encrypts them, and never come back.
 */
export interface LoginDependencies {
  /** Asks Jira, as the person, whether they hold the global "Administer Jira" permission. */
  isSiteAdmin(): Promise<boolean>;
  remote(path: string, init: { method: string; body?: string }): Promise<LoginResponse | null>;
}

const failure = (
  code: 'ACCESS_DENIED' | 'INPUT_INVALID' | 'PROVIDER_UNAVAILABLE',
  message: string,
) => new RegistryFailure({ code, message });

export function createLogins({ isSiteAdmin, remote }: LoginDependencies) {
  async function requireAdmin(): Promise<void> {
    if (!(await isSiteAdmin().catch(() => false))) {
      throw failure('ACCESS_DENIED', 'Only a Jira site admin can store or delete a login.');
    }
  }

  async function ask(path: string, init: { method: string; body?: string }) {
    const answer = await remote(path, init);
    if (!answer)
      throw failure('PROVIDER_UNAVAILABLE', 'The Taughtly runtime could not be reached.');
    // The runtime's errors never contain the login, so they can be shown.
    if (!answer.ok) throw failure('INPUT_INVALID', answer.error);
    return answer;
  }

  return {
    async list(_actor: RegistryActor): Promise<{ isSiteAdmin: boolean; logins: LoginSummary[] }> {
      const [admin, answer] = await Promise.all([
        isSiteAdmin().catch(() => false),
        ask('/v1/logins', { method: 'GET' }),
      ]);
      return { isSiteAdmin: admin, logins: 'logins' in answer ? answer.logins : [] };
    },

    async save(actor: RegistryActor, payload: unknown): Promise<LoginSummary> {
      await requireAdmin();
      const { origin, username, password } = (payload ?? {}) as Record<string, unknown>;
      if (typeof origin !== 'string' || !originSchema.safeParse(origin).success) {
        throw failure(
          'INPUT_INVALID',
          'Enter the website as an https address, such as https://portal.example.',
        );
      }
      if (typeof username !== 'string' || !username || typeof password !== 'string' || !password) {
        throw failure('INPUT_INVALID', 'Enter a username and a password.');
      }
      const answer = await ask('/v1/logins', {
        method: 'POST',
        body: JSON.stringify({ origin, username, password, actor_account_id: actor.accountId }),
      });
      if (!('login' in answer)) throw failure('PROVIDER_UNAVAILABLE', 'The login was not saved.');
      return answer.login;
    },

    async remove(_actor: RegistryActor, payload: unknown): Promise<void> {
      await requireAdmin();
      const ref = (payload as { loginRef?: unknown } | undefined)?.loginRef;
      if (!loginRefSchema.safeParse(ref).success) throw failure('INPUT_INVALID', 'No such login.');
      await ask(`/v1/logins/${ref}`, { method: 'DELETE' });
    },
  };
}

/** The live dependencies. */
export const forgeLoginDependencies: LoginDependencies = {
  async isSiteAdmin() {
    const response = await api
      .asUser()
      .requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    if (!response.ok) return false;
    const body = (await response.json()) as {
      permissions?: { ADMINISTER?: { havePermission?: boolean } };
    };
    return body.permissions?.ADMINISTER?.havePermission === true;
  },
  async remote(path, init) {
    try {
      const response = await invokeRemote('taughtly-api', {
        path,
        ...init,
        headers: { 'content-type': 'application/json' },
      });
      const parsed = loginResponseSchema.safeParse(await response.json());
      if (parsed.success && response.status !== 401) return parsed.data;
      // Only the status: the request may have carried a password.
      console.error(JSON.stringify({ event: 'logins.unexpected_answer', status: response.status }));
    } catch {
      console.error(JSON.stringify({ event: 'logins.unreachable' }));
    }
    return null;
  },
};
