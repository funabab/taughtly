/**
 * End-to-end check of the run API against a running Worker.
 *
 *   node scripts/verify-runs.ts --url <worker> --portal <https origin> --suite denied|core|pages|controls|writes|allowance|production|proof|lists|changes|refusals|expired|signin
 *
 * Browsers opened: denied 0, core 2, pages 5, controls 4, writes 3, allowance 0, production 0, proof 2,
 * signin 7 (also --leaks <file>), lists 3, changes 2 (a dry run on --other, which must not be a practice site, and one approved
 * submit), refusals 0. `expired --approval <id>` uses an approval made by an earlier `refusals` run.
 * `proof` saves the pictures it gets to --out, when given. The Worker decides which kind:
 * local Chrome under `wrangler dev`, real Browser Run when deployed.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { contractHash } from '../../../packages/skill-schema/src/hash.ts';
import { developmentToken } from './dev-token.ts';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8788' },
    portal: { type: 'string' },
    suite: { type: 'string', default: 'core' },
    out: { type: 'string' },
    leaks: { type: 'string' },
    other: { type: 'string' },
    approval: { type: 'string' },
  },
});
if (!args.portal) throw new Error('--portal is required');

// biome-ignore lint/suspicious/noExplicitAny: test code that asserts on raw responses.
type Json = Record<string, any>;
const template = JSON.parse(
  await readFile(
    join(import.meta.dirname, '../../../examples/skills/supplier-order-status.json'),
    'utf8',
  ),
) as Json;
const skill: Json = { ...template, allowed_origins: [args.portal] };
const tenant = 'verify-a';
let failures = 0;

function check(name: string, passed: boolean, detail: unknown = '') {
  if (!passed) failures += 1;
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  ${detail}`}`);
}

async function call(
  path: string,
  init: { body?: unknown; tenant?: string; token?: string; method?: string } = {},
) {
  const token = init.token ?? (await developmentToken(init.tenant ?? tenant));
  const response = await fetch(`${args.url}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  return { status: response.status, body: (await response.json()) as Json };
}

async function request(orderId: string, version: Json = skill, key: string = crypto.randomUUID()) {
  return {
    skill: version,
    contract_hash: await contractHash(version),
    inputs: { order_id: orderId },
    idempotency_key: key,
    actor_account_id: 'development-user',
  };
}

async function finish(runId: string, owner = tenant): Promise<Json> {
  const started = Date.now();
  while (Date.now() - started < 300_000) {
    const { body } = await call(`/v1/runs/${runId}`, { tenant: owner });
    if (body.run?.finished) return { ...body.run, waited_ms: Date.now() - started };
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error(`Run ${runId} did not finish`);
}

const at = (path: string): Json => ({
  ...skill,
  version_id: `v1-${path.split('/').pop()}`,
  nodes: [{ id: 'open', op: 'navigate', path }, ...skill.nodes.slice(1)],
});

async function core() {
  const first = await request('PO-1001');
  const burst = await Promise.all(
    Array.from({ length: 5 }, () => call('/v1/runs', { body: first })),
  );
  const ids = new Set(burst.map((r) => r.body.run?.run_id));
  check('5 simultaneous identical requests make 1 run', ids.size === 1 && !ids.has(undefined));
  check('only 1 is new', burst.filter((r) => r.status === 202).length === 1);
  const second = await call('/v1/runs', { body: await request('PO-2002') });

  const [a, b] = await Promise.all([
    finish(burst[0]?.body.run.run_id),
    finish(second.body.run.run_id),
  ]);
  check(
    'PO-1001 verified',
    a.status === 'succeeded' &&
      a.result.output.order_id === 'PO-1001' &&
      a.result.output.status === 'Delivered' &&
      a.result.output.items === 3,
    JSON.stringify(a.result ?? a.error),
  );
  check(
    'PO-2002 verified, different output',
    b.status === 'succeeded' &&
      b.result.output.order_id === 'PO-2002' &&
      b.result.output.status === 'In transit' &&
      b.result.output.items === 12,
    JSON.stringify(b.result ?? b.error),
  );
  console.log(`INFO  request to result: ${a.waited_ms} ms and ${b.waited_ms} ms`);
  const again = await call('/v1/runs', { body: first });
  check(
    'a late duplicate returns the finished run',
    again.status === 200 && again.body.duplicate && again.body.run.run_id === a.run_id,
  );
  const changed = await call('/v1/runs', { body: { ...first, inputs: { order_id: 'PO-3003' } } });
  check('same key, different input is a conflict', changed.status === 409);
  const other = await call(`/v1/runs/${a.run_id}`, { tenant: 'verify-b' });
  check('another tenant cannot read the run', other.status === 404);
}

type Case = [name: string, version: Json, order: string, expected: string, output?: Json];

const badPages: Case[] = [
  ['unknown order is a verified "not found"', skill, 'PO-9999', 'not_found'],
  ['stale page is not a success', at('/test/stale'), 'PO-2002', 'ASSERTION_FAILED'],
  ['redesigned page', at('/test/redesigned'), 'PO-1001', 'SELECTOR_CHANGED'],
  ['redirect to another site', at('/test/moved'), 'PO-1001', 'DOMAIN_BLOCKED'],
  ['sign-in page', at('/test/private'), 'PO-1001', 'AUTH_REQUIRED'],
];

const postSearch = at('/test/post-search');
const report = (section: string, fills: Json[], version: string): Json => {
  const inside = (role: string, name: string) => ({ role, name, within: section });
  const extract = (name: string) => ({ test_id: `report-${name}` });
  return {
    ...skill,
    skill_id: 'report',
    version_id: version,
    output_schema: {
      type: 'object',
      required: ['name', 'status', 'archived', 'totals'],
      properties: {
        name: { type: 'string' },
        status: { type: 'string' },
        archived: { type: 'boolean' },
        totals: { type: 'boolean' },
      },
    },
    nodes: [
      { id: 'open', op: 'navigate', path: '/reports' },
      ...fills.map((fill, i) => ({
        id: `fill-${i}`,
        op: 'fill',
        locator: inside(fill.role, fill.name),
        value: { literal: fill.value },
      })),
      {
        id: 'run',
        op: 'click',
        locator: inside('button', 'Run report'),
        declared_effect: 'lookup',
      },
      {
        id: 'read',
        op: 'extract',
        mapping: {
          name: extract('name'),
          status: extract('status'),
          archived: extract('archived'),
          totals: extract('totals'),
        },
      },
    ],
    assertions: [{ op: 'exists', value: { ref: 'output.name' } }],
  };
};
const status = (value: unknown) => ({ role: 'combobox', name: 'Delivery status', value });
const unscoped = report('Order report', [], 'unscoped');
delete unscoped.nodes[1].locator.within;

const controls: Case[] = [
  [
    'list, checkbox and switch in the second of two equal sections',
    report(
      'Return report',
      [
        status('In transit'),
        { role: 'checkbox', name: 'Include archived', value: true },
        { role: 'switch', name: 'Show totals', value: false },
      ],
      'v1',
    ),
    'PO-1001',
    'completed',
    { name: 'Return report', status: 'In transit', archived: true, totals: false },
  ],
  ['repeated button without a section', unscoped, 'PO-1001', 'SELECTOR_CHANGED'],
  [
    'list has no such option',
    report('Order report', [status('Lost')], 'v2'),
    'PO-1001',
    'UNSUPPORTED_OPERATION',
  ],
  [
    'list given a boolean',
    report('Order report', [status(true)], 'v3'),
    'PO-1001',
    'UNSUPPORTED_OPERATION',
  ],
];

const writes: Case[] = [
  ['hidden write behind a lookup', at('/test/hidden-write'), 'PO-1001', 'EFFECT_BLOCKED'],
  ['POST search that was not reviewed', postSearch, 'PO-1001', 'EFFECT_BLOCKED'],
  [
    'POST search allowed by the contract',
    { ...postSearch, lookup_requests: [{ method: 'POST', path: '/test/post-search' }] },
    'PO-1001',
    'completed',
  ],
];

/** One tenant per case, so the per-tenant cap does not queue them behind each other. */
async function runCases(suite: string, cases: Case[]) {
  const verify = async ([name, version, order, expected, output]: Case, i: number) => {
    const options = { tenant: `verify-${suite}-${i}` };
    const started = await call('/v1/runs', { ...options, body: await request(order, version) });
    if (!started.body.ok) return check(name, false, JSON.stringify(started.body.error));
    const run = await finish(started.body.run.run_id, options.tenant);
    const actual = run.result?.outcome ?? run.error?.code;
    const matches = !output || JSON.stringify(run.result?.output) === JSON.stringify(output);
    check(name, actual === expected && matches, `${run.status} ${actual}`);
  };
  await Promise.all(cases.map(verify));
}

async function denied() {
  const valid = await request('PO-1001');
  const expectError = async (name: string, status: number, code: string, init: object) => {
    const response = await call('/v1/runs', { body: valid, ...init });
    check(name, response.status === status && response.body.error?.code === code, response.status);
  };
  await expectError('garbage token', 401, 'UNAUTHENTICATED', { token: 'a.b.c' });
  const token = await developmentToken(tenant);
  const [head, , signature] = token.split('.');
  const forged = Buffer.from(
    JSON.stringify({ iss: 'forge/invocation-token', app: { id: 'x' } }),
  ).toString('base64url');
  await expectError('altered token', 401, 'UNAUTHENTICATED', {
    token: `${head}.${forged}.${signature}`,
  });
  await expectError('wrong contract hash', 400, 'CONTRACT_INVALID', {
    body: { ...valid, contract_hash: '0'.repeat(64) },
  });
  const http = { ...skill, allowed_origins: ['http://169.254.169.254'] };
  await expectError('internal address', 400, 'CONTRACT_INVALID', {
    body: await request('PO-1001', http),
  });
  await expectError('wrong input type', 400, 'INPUT_INVALID', {
    body: { ...valid, inputs: { order_id: 7 } },
  });
  await expectError('caller-supplied tenant', 400, 'INPUT_INVALID', {
    body: { ...valid, tenant_id: 'someone' },
  });
}

/** A production Worker must refuse the token that a development Worker accepts. Starts nothing. */
async function production() {
  const read = await call('/v1/runs/00000000-0000-0000-0000-000000000000');
  check('development token cannot read a run', read.status === 401, read.status);
  // An empty request, so that a wrongly configured Worker still would not start a run.
  const start = await call('/v1/runs', { body: {} });
  check('development token cannot start a run', start.status === 401, start.status);
}

/** Each finished run links a picture of its page that only its signed link opens (ADR 0011). */
async function proof() {
  const cases: [string, Json, string][] = [
    ['verified result', skill, 'PO-1001'],
    ['failed run on the right site', at('/test/redesigned'), 'PO-1001'],
  ];
  for (const [name, version, orderId] of cases) {
    const { body } = await call('/v1/runs', { body: await request(orderId, version) });
    const run = await finish(body.run.run_id);
    const link = run.proof as { url: string; expires_at: string } | null;
    check(
      `${name}: run links a proof`,
      Boolean(link?.url),
      JSON.stringify(run.error ?? run.status),
    );
    if (!link) continue;
    const days = (Date.parse(link.expires_at) - Date.now()) / 86_400_000;
    check(`${name}: link expires in 7 days`, days > 6.9 && days <= 7, days.toFixed(3));
    const image = await fetch(link.url);
    const bytes = new Uint8Array(await image.arrayBuffer());
    check(
      `${name}: link opens a JPEG`,
      image.status === 200 &&
        image.headers.get('content-type') === 'image/jpeg' &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8,
      `${image.status} ${(bytes.length / 1024).toFixed(0)} KB`,
    );
    check(`${name}: picture is under 400 KB`, bytes.length < 400 * 1024, bytes.length);
    check(
      `${name}: picture is private`,
      image.headers.get('cache-control') === 'private, no-store',
    );
    const altered = await fetch(`${link.url.slice(0, -3)}AAA`);
    check(`${name}: an altered link is refused`, altered.status === 404, altered.status);
    const other = await call(`/v1/runs/${run.run_id}`, { tenant: 'verify-other' });
    check(`${name}: another site gets no link`, other.status === 404, other.status);
    if (args.out) {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(join(args.out, `proof-${name.replaceAll(' ', '-')}.jpg`), bytes);
    }
  }
}

/**
 * Skills on a site behind a sign-in (ADR 0017), against the practice site's made-up demo login. Every
 * answer, run record and error is searched for the password and username.
 */
async function signin() {
  const config = await readFile(
    join(import.meta.dirname, '../../../examples/supplier-portal/wrangler.jsonc'),
    'utf8',
  );
  const demo = (name: string) => new RegExp(`"${name}": "([^"]+)"`).exec(config)?.[1] ?? '';
  const [username, password] = [demo('DEMO_USERNAME'), demo('DEMO_PASSWORD')];
  const seen: string[] = [];
  const clean = (name: string, value: unknown) => {
    const text = JSON.stringify(value);
    seen.push(text);
    check(`${name}: no password or username`, !text.includes(password) && !text.includes(username));
  };
  const store = async (owner: string, secret = password, origin = args.portal) => {
    const saved = await call('/v1/logins', {
      tenant: owner,
      body: { origin, username, password: secret, actor_account_id: 'development-admin' },
    });
    clean(`store a login for ${owner}`, saved.body);
    return saved.body.login?.login_ref as string;
  };
  const invoices = (loginRef: string, path = '/sign-in'): Json => ({
    schema_version: '1',
    skill_id: 'open-invoices',
    version_id: `v1-${path.split('/').at(-2) ?? 'plain'}`,
    title: 'First open invoice',
    intent: 'Read the first open invoice from the signed-in account page',
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
    output_schema: {
      type: 'object',
      required: ['first_invoice', 'open_invoices'],
      additionalProperties: false,
      properties: { first_invoice: { type: 'string' }, open_invoices: { type: 'string' } },
    },
    allowed_origins: [args.portal],
    effect: 'read_only',
    nodes: [
      { id: 's1', op: 'sign_in', login_ref: loginRef, path },
      { id: 's2', op: 'navigate', path: '/account' },
      {
        id: 's3',
        op: 'extract',
        mapping: {
          first_invoice: { test_id: 'first-open-invoice' },
          open_invoices: { test_id: 'open-invoice-count' },
        },
      },
    ],
    assertions: [{ op: 'exists', value: { ref: 'output.first_invoice' } }],
  });
  const run = async (version: Json, owner: string) => {
    const started = await call('/v1/runs', {
      tenant: owner,
      body: {
        skill: version,
        contract_hash: await contractHash(version),
        inputs: {},
        idempotency_key: crypto.randomUUID(),
        actor_account_id: 'development-user',
      },
    });
    if (!started.body.ok) return started.body;
    const finished = await finish(started.body.run.run_id, owner);
    clean(`run ${version.version_id} for ${owner}`, finished);
    if (args.out && finished.proof?.url) {
      const { writeFile } = await import('node:fs/promises');
      const bytes = new Uint8Array(await (await fetch(finished.proof.url)).arrayBuffer());
      await writeFile(join(args.out, `proof-${owner}.jpg`), bytes);
    }
    return finished;
  };

  const ref = await store('verify-signin');
  check('the login gets an opaque reference', /^login_[a-z0-9]{26}$/.test(ref ?? ''), ref);
  const listed = await call('/v1/logins', { tenant: 'verify-signin' });
  clean('list logins', listed.body);
  check('the login is listed for its site', listed.body.logins?.length === 1);
  const other = await call('/v1/logins', { tenant: 'verify-signin-other' });
  check('another site does not see it', other.body.logins?.length === 0);

  const good = await run(invoices(ref), 'verify-signin');
  check(
    'signed in and read "Your open invoices"',
    good.status === 'succeeded' && good.result?.output.first_invoice === 'INV-7001',
    JSON.stringify(good.result?.output ?? good.error),
  );
  if (good.proof?.url) {
    const bytes = new Uint8Array(await (await fetch(good.proof.url)).arrayBuffer());
    check('the proof is a picture of the result page', bytes[0] === 0xff && bytes.length > 1000);
    if (args.out) {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(join(args.out, 'proof-signed-in.jpg'), bytes);
    }
  }

  // Each case on its own site, so they run side by side.
  const cases: [string, () => Promise<Json>, string][] = [
    [
      'a wrong password is refused',
      async () =>
        run(
          invoices(await store('verify-signin-wrong', 'not-the-password')),
          'verify-signin-wrong',
        ),
      'SIGN_IN_REFUSED',
    ],
    [
      'a two-factor code needs a person',
      async () =>
        run(
          invoices(await store('verify-signin-2fa'), '/test/two-factor/sign-in'),
          'verify-signin-2fa',
        ),
      'NEEDS_PERSON',
    ],
    [
      'a required "remember me" needs a person',
      async () =>
        run(
          invoices(await store('verify-signin-remember'), '/test/remember-me/sign-in'),
          'verify-signin-remember',
        ),
      'NEEDS_PERSON',
    ],
    [
      'sign-in through Google needs a person',
      async () =>
        run(
          invoices(await store('verify-signin-sso'), '/test/single-sign-on/sign-in'),
          'verify-signin-sso',
        ),
      'NEEDS_PERSON',
    ],
  ];
  await Promise.all(
    cases.map(async ([name, start, code]) => {
      const result = await start();
      check(
        name,
        result.error?.code === code,
        `${result.status} ${result.error?.code} ${result.error?.message}`,
      );
    }),
  );

  const removed = await call(`/v1/logins/${ref}`, { tenant: 'verify-signin', method: 'DELETE' });
  check('an admin deletes the login', removed.status === 200, removed.status);
  const after = await call('/v1/logins', { tenant: 'verify-signin' });
  check('it is gone from the list', after.body.logins?.length === 0);
  const gone = await run(invoices(ref), 'verify-signin');
  check(
    'a skill that used it fails clearly',
    gone.error?.code === 'LOGIN_MISSING',
    `${gone.error?.code}: ${gone.error?.message}`,
  );
  for (const owner of [
    'verify-signin-wrong',
    'verify-signin-2fa',
    'verify-signin-remember',
    'verify-signin-sso',
  ]) {
    const { body } = await call('/v1/logins', { tenant: owner });
    for (const login of body.logins ?? []) {
      await call(`/v1/logins/${login.login_ref}`, { tenant: owner, method: 'DELETE' });
    }
  }
  if (args.leaks) {
    const text = await readFile(args.leaks, 'latin1');
    check(
      `${args.leaks} has no password`,
      !text.includes(password),
      `${text.length} bytes searched`,
    );
  }
}

// Skills that change data (ADR 0016). The person who approves is named in the development token.
const changeTemplate = JSON.parse(
  await readFile(
    join(import.meta.dirname, '../../../examples/skills/delivery-update-request.json'),
    'utf8',
  ),
) as Json;
const changeSkill: Json = { ...changeTemplate, allowed_origins: [args.portal] };
const approver = 'development-user';
const changeValues = { order_id: 'PO-3003', message: 'Please confirm the new delivery date.' };
const asPerson = async () => developmentToken(tenant, { principal: approver });

async function approve(inputs: Json = changeValues, version: Json = changeSkill) {
  const response = await fetch(`${args.url}/v1/approvals`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await asPerson()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ skill: version, contract_hash: await contractHash(version), inputs }),
  });
  return { status: response.status, body: (await response.json()) as Json };
}

async function startChange(change: Json = {}, version: Json = changeSkill) {
  return call('/v1/runs', {
    body: {
      skill: version,
      contract_hash: await contractHash(version),
      inputs: changeValues,
      idempotency_key: crypto.randomUUID(),
      actor_account_id: approver,
      ...change,
    },
  });
}

/** Refusals only: no browser is opened. Prints an approval ID for the expiry check later. */
async function refusals() {
  const none = await startChange();
  check(
    'no approval is refused',
    none.body.error?.code === 'APPROVAL_REQUIRED',
    none.body.error?.code,
  );
  const noPerson = await fetch(`${args.url}/v1/approvals`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await developmentToken(tenant)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      skill: changeSkill,
      contract_hash: await contractHash(changeSkill),
      inputs: changeValues,
    }),
  });
  check('a call that names no person cannot approve', noPerson.status === 403, noPerson.status);
  for (const trigger of ['schedule', 'automation']) {
    const fresh = await approve();
    const run = await startChange({ approval_id: fresh.body.approval?.approval_id, trigger });
    check(
      `a ${trigger} is refused even with an approval`,
      run.body.error?.code === 'ACCESS_DENIED',
      run.body.error?.code,
    );
  }
  const other = await approve();
  const changed = await startChange({
    approval_id: other.body.approval?.approval_id,
    inputs: { ...changeValues, message: 'Cancel the order.' },
  });
  check(
    'an approval used with other values is refused',
    changed.body.error?.code === 'APPROVAL_INVALID',
    changed.body.error?.code,
  );
  const someoneElse = await startChange({
    approval_id: other.body.approval?.approval_id,
    actor_account_id: 'someone-else',
  });
  check(
    'an approval used by another person is refused',
    someoneElse.body.error?.code === 'APPROVAL_INVALID',
    someoneElse.body.error?.code,
  );
  const later = await approve();
  console.log(
    `For the expiry check after ${later.body.approval?.expires_at}: --approval ${later.body.approval?.approval_id}`,
  );
}

async function expired() {
  if (!args.approval) throw new Error('--approval is required');
  const run = await startChange({ approval_id: args.approval });
  check(
    'an approval older than 15 minutes is refused',
    run.body.error?.code === 'APPROVAL_EXPIRED',
    run.body.error?.code,
  );
}

async function changes() {
  if (!args.other)
    throw new Error(
      '--other is required: the same site under an address that is not a practice site',
    );
  const elsewhere = { ...changeSkill, allowed_origins: [args.other] };
  const test = await startChange({ purpose: 'test' }, elsewhere);
  check(
    'a test away from the practice site starts without an approval',
    test.status === 202,
    test.body.error ?? test.status,
  );
  if (test.body.run) {
    const run = await finish(test.body.run.run_id);
    check(
      'it is a dry run that stopped before the submit',
      run.result?.outcome === 'dry_run' && run.result?.change?.submitted === false,
      run.result ?? run.error,
    );
  }
  const given = await approve();
  check('a named person can approve', given.status === 201, given.body.error ?? given.status);
  const approvalId = given.body.approval?.approval_id;
  const started = await startChange({ approval_id: approvalId });
  check('the approved change starts', started.status === 202, started.body.error ?? started.status);
  const again = await startChange({ approval_id: approvalId });
  check(
    'the same approval cannot start a second run',
    again.body.error?.code === 'APPROVAL_INVALID',
    again.body.error?.code,
  );
  if (!started.body.run) return;
  const run = await finish(started.body.run.run_id);
  check(
    'the form was sent once and the confirmation read',
    run.status === 'succeeded' &&
      run.result?.change?.submitted === true &&
      /^UPD-/.test(run.result?.output?.reference ?? ''),
    run.result ?? run.error,
  );
  check('there is a picture before and after', Boolean(run.proof_before?.url && run.proof?.url), [
    run.proof_before?.url,
    run.proof?.url,
  ]);
  if (args.out && run.proof_before && run.proof) {
    const { writeFile } = await import('node:fs/promises');
    for (const [name, link] of [
      ['before', run.proof_before],
      ['after', run.proof],
    ] as const) {
      const bytes = new Uint8Array(await (await fetch(link.url)).arrayBuffer());
      await writeFile(join(args.out, `change-${name}.jpg`), bytes);
    }
  }
}

/** List results read from the order list page (ADR 0015). */
async function lists() {
  const listSkill: Json = {
    ...JSON.parse(
      await readFile(
        join(import.meta.dirname, '../../../examples/skills/supplier-orders-by-status.json'),
        'utf8',
      ),
    ),
    allowed_origins: [args.portal],
  };
  // The cap test page has no filter, so it opens the page and reads the table.
  const many: Json = {
    ...listSkill,
    version_id: 'v1-many',
    nodes: [{ id: 's1', op: 'navigate', path: '/test/many-orders' }, listSkill.nodes.at(-1)],
    assertions: [{ op: 'exists', value: { ref: 'output.orders' } }],
  };
  const row = (number: string, status: string, expected: string, items: number) => ({
    order_number: number,
    delivery_status: status,
    expected_delivery: expected,
    items,
  });
  const cases: [string, Json, string, string, (run: Json) => boolean][] = [
    [
      'delayed orders, exact rows',
      listSkill,
      'Delayed',
      'completed',
      (run) =>
        JSON.stringify(run.result.output.orders) ===
          JSON.stringify([
            row('PO-3003', 'Delayed', '2027-01-08', 7),
            row('PO-4117', 'Delayed', '2027-01-12', 4),
            row('PO-4131', 'Delayed', '2027-01-15', 15),
            row('PO-4166', 'Delayed', '2027-01-20', 11),
          ]) && run.result.evidence.rows_on_page.orders === 4,
    ],
    [
      'orders in transit',
      listSkill,
      'In transit',
      'completed',
      (run) => run.result.output.orders.length === 4,
    ],
    [
      '73 rows on the page, 50 kept',
      many,
      'Delayed',
      'completed',
      (run) =>
        run.result.output.orders.length === 50 && run.result.evidence.rows_on_page.orders === 73,
    ],
    // Refused before a browser opens, because the input lists its allowed values.
    ['a status the list does not offer', listSkill, 'Lost', 'INPUT_INVALID', () => true],
  ];
  // One at a time: a local Chrome often fails to start when several launch together.
  for (const [i, [name, version, status, expected, matches]] of cases.entries()) {
    await (async () => {
      const owner = `verify-lists-${i}`;
      const started = await call('/v1/runs', {
        tenant: owner,
        body: {
          skill: version,
          contract_hash: await contractHash(version),
          inputs: { delivery_status: status },
          idempotency_key: crypto.randomUUID(),
          actor_account_id: 'development-user',
        },
      });
      if (!started.body.ok) {
        return check(name, started.body.error?.code === expected, started.body.error?.code);
      }
      const run = await finish(started.body.run.run_id, owner);
      const actual = run.result?.outcome ?? run.error?.code;
      check(name, actual === expected && matches(run), `${run.status} ${actual}`);
    })();
  }
}

const suites: Record<string, () => Promise<void>> = {
  signin,
  changes,
  refusals,
  expired,
  lists,
  proof,
  production,
  core,
  denied,
  pages: () => runCases('pages', badPages),
  controls: () => runCases('controls', controls),
  writes: () => runCases('writes', writes),
  // Needs a Worker started with a cap below one session: --var BROWSER_DAILY_CAP_SECONDS:20
  allowance: () =>
    runCases('allowance', [['no browser time left', skill, 'PO-1001', 'BROWSER_ALLOWANCE_USED']]),
};
const suite = suites[args.suite];
if (!suite) throw new Error(`Unknown suite ${args.suite}`);
await suite();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
