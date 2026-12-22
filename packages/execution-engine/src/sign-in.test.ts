import type { SignInOutcome, SkillPagePort, StoredLogin } from '@taughtly/contracts';
import { skillContractSchema } from '@taughtly/skill-schema';
import { expect, test } from 'vitest';
import { runSkill, SkillRunError } from './skill-runner.js';

const PASSWORD = 'test-pass-7Hq2vX9mKe';
const USERNAME = 'buyer@northwind.example';
const LOGIN_REF = 'login_abcdefghijklmnopqrstuvwxyz';

const skill = skillContractSchema.parse({
  schema_version: '1',
  skill_id: 'open-invoices',
  version_id: 'v1',
  title: 'Open invoices',
  intent: 'Read the first open invoice',
  input_schema: { type: 'object', properties: {} },
  output_schema: {
    type: 'object',
    required: ['invoice'],
    properties: { invoice: { type: 'string' } },
  },
  allowed_origins: ['https://portal.test'],
  effect: 'read_only',
  nodes: [
    { id: 's1', op: 'sign_in', login_ref: LOGIN_REF, path: '/sign-in' },
    { id: 's2', op: 'navigate', path: '/account' },
    { id: 's3', op: 'extract', mapping: { invoice: { test_id: 'invoice' } } },
  ],
  assertions: [{ op: 'exists', value: { ref: 'output.invoice' } }],
});

function page(outcome: SignInOutcome | Error, seen: StoredLogin[] = []): SkillPagePort {
  let url = 'about:blank';
  return {
    goto: async (to) => {
      url = to;
      return { status: 200, blocked: false };
    },
    currentUrl: () => url,
    fill: async () => {},
    click: async () => {},
    waitForAny: async () => 0,
    count: async () => 1,
    text: async () => 'INV-9001',
    hasPasswordField: async () => false,
    readList: async () => null,
    value: async () => '',
    formTarget: async () => null,
    allowSubmit: () => {},
    waitForSubmit: async () => ({ sent: false, status: null }),
    signIn: async (login) => {
      seen.push(login);
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
    blockedRequests: () => [],
  };
}

const opened: Array<[string, string]> = [];
const openLogin = async (ref: string, origin: string) => {
  opened.push([ref, origin]);
  return ref === LOGIN_REF ? { username: USERNAME, password: PASSWORD } : null;
};

async function failure(run: Promise<unknown>): Promise<SkillRunError> {
  try {
    await run;
  } catch (error) {
    if (error instanceof SkillRunError) return error;
    throw error;
  }
  throw new Error('The run did not fail');
}

test('signs in with the stored login for the step origin, then reads the page', async () => {
  const seen: StoredLogin[] = [];
  const result = await runSkill(skill, {}, page({ kind: 'signed_in' }, seen), {
    now: () => 0,
    openLogin: openLogin,
  });
  expect(result.output).toEqual({ invoice: 'INV-9001' });
  expect(opened.at(-1)).toEqual([LOGIN_REF, 'https://portal.test']);
  expect(seen).toEqual([{ username: USERNAME, password: PASSWORD }]);
  // The result, the evidence and every check name carry no login text.
  expect(JSON.stringify(result)).not.toContain(PASSWORD);
  expect(JSON.stringify(result)).not.toContain(USERNAME);
});

test('a deleted login fails clearly before the browser goes anywhere', async () => {
  const gone = async () => null;
  const error = await failure(
    runSkill(skill, {}, page({ kind: 'signed_in' }), { now: () => 0, openLogin: gone }),
  );
  expect(error.code).toBe('LOGIN_MISSING');
  expect(error.message).toContain('no longer exists');
  // Without a way to open logins at all, the same clear failure.
  const none = await failure(runSkill(skill, {}, page({ kind: 'signed_in' }), () => 0));
  expect(none.code).toBe('LOGIN_MISSING');
});

test.each([
  ['two_factor', 'a two-factor code'],
  ['remember_me', '"remember me"'],
  ['single_sign_on', 'single sign-on'],
] as const)('a site that asks for %s needs a person', async (reason, words) => {
  const error = await failure(
    runSkill(skill, {}, page({ kind: 'needs_person', reason }), {
      now: () => 0,
      openLogin: openLogin,
    }),
  );
  expect(error.code).toBe('NEEDS_PERSON');
  expect(error.message).toMatch(/^Needs a person: /);
  expect(error.message).toContain(words);
});

test('refused, missing form and browser errors never repeat the login', async () => {
  const leaky = new Error(`fill("${PASSWORD}") failed for ${USERNAME}`);
  const errors = await Promise.all(
    [{ kind: 'refused' } as const, { kind: 'no_form' } as const, leaky].map((outcome) =>
      failure(runSkill(skill, {}, page(outcome), { now: () => 0, openLogin: openLogin })),
    ),
  );
  expect(errors.map((e) => e.code)).toEqual(['SIGN_IN_REFUSED', 'AUTH_REQUIRED', 'AUTH_REQUIRED']);
  for (const error of errors) {
    const text = `${error.message} ${error.stack ?? ''} ${JSON.stringify(error)}`;
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain(USERNAME);
  }
});

test('the contract holds only an opaque reference', () => {
  const text = JSON.stringify(skill);
  expect(text).toContain(LOGIN_REF);
  expect(text).not.toContain(PASSWORD);
  expect(
    skillContractSchema.safeParse({
      ...skill,
      nodes: [
        { id: 's1', op: 'sign_in', login_ref: PASSWORD, path: '/sign-in' },
        ...skill.nodes.slice(1),
      ],
    }).success,
  ).toBe(false);
  expect(
    skillContractSchema.safeParse({
      ...skill,
      nodes: [{ id: 's1', op: 'sign_in', login_ref: LOGIN_REF, path: '/a', password: PASSWORD }],
    }).success,
  ).toBe(false);
});
