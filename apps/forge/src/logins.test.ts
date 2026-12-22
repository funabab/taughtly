import type { LoginResponse } from '@taughtly/contracts';
import { expect, test } from 'vitest';
import { createLogins } from './logins.js';
import { RegistryFailure } from './registry/service.js';

const PASSWORD = 'test-pass-7Hq2vX9mKe';
const actor = { accountId: 'acc-1' };
const summary = {
  login_ref: 'login_abcdefghijklmnopqrstuvwxyz',
  origin: 'https://portal.test',
  created_by: 'acc-1',
  created_at: '2026-12-22T14:00:00.000Z',
};

function setup(admin: boolean) {
  const calls: Array<{ path: string; method: string; body?: string }> = [];
  const logins = createLogins({
    isSiteAdmin: async () => admin,
    remote: async (path, init): Promise<LoginResponse> => {
      calls.push({ path, ...init });
      if (init.method === 'GET') return { ok: true, logins: [summary] };
      if (init.method === 'POST') return { ok: true, login: summary };
      return { ok: true };
    },
  });
  return { logins, calls };
}

const save = { origin: 'https://portal.test', username: 'buyer', password: PASSWORD };

test('only a site admin can store or delete a login, and nothing is sent otherwise', async () => {
  const { logins, calls } = setup(false);
  for (const attempt of [
    () => logins.save(actor, save),
    () => logins.remove(actor, { loginRef: summary.login_ref }),
  ]) {
    const error = await attempt().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RegistryFailure);
    expect((error as RegistryFailure).detail.code).toBe('ACCESS_DENIED');
    expect(JSON.stringify((error as RegistryFailure).detail)).not.toContain(PASSWORD);
  }
  expect(calls).toEqual([]);
  // Anyone may see which websites have a login, never the login itself.
  const listed = await logins.list(actor);
  expect(listed).toEqual({ isSiteAdmin: false, logins: [summary] });
});

test('an admin stores a login for one origin; the answer carries no password', async () => {
  const { logins, calls } = setup(true);
  const saved = await logins.save(actor, save);
  expect(JSON.stringify(saved)).not.toContain(PASSWORD);
  expect(calls[0]?.path).toBe('/v1/logins');
  expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ ...save, actor_account_id: 'acc-1' });
  await logins.remove(actor, { loginRef: summary.login_ref });
  expect(calls[1]).toEqual({ path: `/v1/logins/${summary.login_ref}`, method: 'DELETE' });
});

test('bad input is refused before anything is sent', async () => {
  const { logins, calls } = setup(true);
  await expect(logins.save(actor, { ...save, origin: 'http://portal.test' })).rejects.toThrow(
    'https address',
  );
  await expect(logins.save(actor, { ...save, password: '' })).rejects.toThrow('a password');
  await expect(logins.remove(actor, { loginRef: '../runs' })).rejects.toThrow('No such login');
  expect(calls).toEqual([]);
});
