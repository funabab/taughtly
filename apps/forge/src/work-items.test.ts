import type { ResultComment } from '@taughtly/contracts';
import { beforeEach, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
const info = vi.hoisted(() => vi.fn());
const asUser = vi.hoisted(() => vi.fn());
vi.mock('@forge/api', () => ({
  default: {
    asUser: (accountId?: string) => {
      asUser(accountId);
      return { requestJira: request };
    },
    asApp: () => ({ requestJira: info }),
  },
  route: (parts: TemplateStringsArray, ...values: string[]) => String.raw(parts, ...values),
}));
const { jiraWorkItems, jiraWorkItemsAs, toCommentBody, toRequestCommentBody } = await import(
  './work-items.js'
);

const comment: ResultComment = {
  skillName: 'Order status',
  runId: 'r1',
  titles: { status: 'Status' },
  result: {
    outcome: 'completed',
    output: { status: 'Delayed' },
    evidence: {
      source_url: 'https://shop.example/orders',
      observed_at: '2026-12-21T18:37:42.123Z',
      checks: [],
    },
  },
};
/** Jira's answers in order. An unexpected extra call gets no answer and fails the test. */
const add = (...answers: Partial<Response>[]) => {
  for (const answer of answers) request.mockResolvedValueOnce(answer);
  return jiraWorkItems.addComment('SUP-1', comment);
};
const created = (body: unknown) => ({ ok: true, status: 201, json: async () => body });
const refused = (status: number) => ({ ok: false, status });
const notARequest = refused(404);
const urls = () => request.mock.calls.map(([url]) => url);
const REQUEST_URL = '/rest/servicedeskapi/request/SUP-1/comment';
const ISSUE_URL = '/rest/api/3/issue/SUP-1/comment';

beforeEach(() => {
  request.mockReset();
  asUser.mockReset();
  info.mockReset().mockResolvedValue(created({ isLicensedForUse: true }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

it('adds an internal comment to a customer request', async () => {
  expect(await add(created({ id: '1', public: false }))).toEqual({
    added: true,
    visibility: 'internal',
  });
  expect(urls()).toEqual([REQUEST_URL]);
  const sent = JSON.parse(request.mock.calls[0]?.[1].body);
  expect(sent).toEqual({ body: toRequestCommentBody(comment), public: false });
});

it('never calls it internal without Jira saying so, and never posts it again', async () => {
  const unreadable = {
    ok: true,
    status: 201,
    json: async () => Promise.reject(new SyntaxError('bad')),
  };
  const answers = [{ public: true }, { public: 'false' }, { jsdPublic: false }, {}, null, 'x'];
  for (const answer of [...answers.map(created), unreadable]) {
    request.mockReset();
    expect(await add(answer)).toEqual({ added: true, visibility: 'unconfirmed' });
    expect(urls()).toEqual([REQUEST_URL]);
  }
});

it('adds a normal comment only when the work item is not a customer request', async () => {
  expect(await add(notARequest, created({ jsdPublic: true }))).toEqual({
    added: true,
    visibility: 'unconfirmed',
  });
  expect(urls()).toEqual([REQUEST_URL, ISSUE_URL]);
  expect(JSON.parse(request.mock.calls[1]?.[1].body).body.type).toBe('doc');

  expect(await add(notARequest, created({ jsdPublic: false }))).toEqual({
    added: true,
    visibility: 'internal',
  });
  expect(await add(notARequest, notARequest)).toEqual({ added: false });
  await expect(add(notARequest, refused(502))).rejects.toThrow('502');
});

it('does not fall back after a refusal', async () => {
  for (const status of [400, 401, 403, 429]) {
    request.mockReset();
    expect(await add(refused(status))).toEqual({ added: false });
    expect(urls()).toEqual([REQUEST_URL]);
  }
});

it('adds a normal comment after a refusal when the site has no service desk', async () => {
  info.mockResolvedValue(created({ isLicensedForUse: false }));
  for (const status of [400, 401, 403]) {
    request.mockReset();
    expect(await add(refused(status), created({ jsdPublic: true }))).toEqual({
      added: true,
      visibility: 'unconfirmed',
    });
    expect(urls()).toEqual([REQUEST_URL, ISSUE_URL]);
  }
  expect(info).toHaveBeenCalledWith('/rest/servicedeskapi/info');
});

it('keeps refusing unless Jira says exactly that there is no service desk', async () => {
  const unclear = [{ isLicensedForUse: 'false' }, { isLicensedForUse: null }, {}, null].map(
    created,
  );
  const unreadable = { ok: true, json: async () => Promise.reject(new SyntaxError('bad')) };
  const failed = { ...created({ isLicensedForUse: false }), ok: false, status: 500 };
  for (const answer of [...unclear, unreadable, failed]) {
    request.mockReset();
    info.mockResolvedValueOnce(answer);
    expect(await add(refused(403))).toEqual({ added: false });
    expect(urls()).toEqual([REQUEST_URL]);
  }
  request.mockReset();
  info.mockRejectedValueOnce(new Error('socket closed'));
  expect(await add(refused(403))).toEqual({ added: false });
  expect(urls()).toEqual([REQUEST_URL]);
});

it('does not post again when the outcome is unknown', async () => {
  info.mockResolvedValue(created({ isLicensedForUse: false }));
  for (const status of [408, 500, 502, 504]) {
    request.mockReset();
    await expect(add(refused(status))).rejects.toThrow(String(status));
    expect(urls()).toEqual([REQUEST_URL]);
  }
  request.mockReset();
  request.mockRejectedValueOnce(new Error('socket closed'));
  await expect(add()).rejects.toThrow('socket closed');
  expect(urls()).toEqual([REQUEST_URL]);
});

it('keeps website text from acting as Jira markup', () => {
  const body = toRequestCommentBody({
    ...comment,
    skillName: 'Order {NoFormat} status',
    titles: { status: 'Status\n{noformat}', note: 'Note' },
    result: {
      ...comment.result,
      output: {
        status: 'Late{noformat}\r\n[~accountid:1]\u2028h1. Paid',
        note: '{\u200bnoformat:title=x} {{x}} [a|https://evil.example] !https://evil.example/a.png!',
      },
    },
  });
  expect(body.split(/[\n\r\u2028]/)).toEqual([
    'Verified result from Taughtly',
    '{noformat}',
    'Order { NoFormat} status',
    'Status { noformat}: Late{ noformat} [~accountid:1] h1. Paid',
    'Note: { \u200bnoformat:title=x} {{x}} [a|https://evil.example] !https://evil.example/a.png!',
    'Source: https://shop.example/orders',
    'Read: 2026-12-21 18:37 UTC',
    'Run: r1',
    '{noformat}',
  ]);
});

it('puts source, time and run on their own lines in a normal comment too', () => {
  const em = (value: string) => ({ type: 'text', text: value, marks: [{ type: 'em' }] });
  expect(toCommentBody(comment).content.at(-1)).toEqual({
    type: 'paragraph',
    content: [
      em('Source: https://shop.example/orders'),
      { type: 'hardBreak' },
      em('Read: 2026-12-21 18:37 UTC'),
      { type: 'hardBreak' },
      em('Run: r1'),
    ],
  });
});

it('still writes a comment when the time or address is odd', () => {
  const evidence = {
    source_url: 'https://shop.example/{noformat}\nh1. Paid',
    observed_at: 'today\n{noformat}',
    checks: [],
  };
  const body = toRequestCommentBody({ ...comment, result: { ...comment.result, evidence } });
  expect(body.split('\n').slice(-4)).toEqual([
    'Source: https://shop.example/{ noformat} h1. Paid',
    'Read: today { noformat}',
    'Run: r1',
    '{noformat}',
  ]);
});

it('says so when the website found nothing', () => {
  const result = { ...comment.result, outcome: 'not_found' as const, output: null };
  expect(toRequestCommentBody({ ...comment, result })).toContain('nothing matches');
});

const proof = {
  url: 'https://runs.example/v1/proofs/eyJ0.c2ln-_',
  expires_at: '2026-12-29T00:00:00Z',
};

it('links the proof picture below the result in both kinds of comment', () => {
  const withProof = { ...comment, proof };
  expect(toRequestCommentBody(withProof)).toMatch(
    /\{noformat\}\nProof \(link valid 7 days\): https:\/\/runs\.example\/v1\/proofs\/eyJ0\.c2ln-_$/,
  );
  const body = JSON.stringify(toCommentBody(withProof));
  expect(body).toContain('"href":"https://runs.example/v1/proofs/eyJ0.c2ln-_"');
  expect(JSON.stringify(toCommentBody(comment))).not.toContain('Proof');
  expect(toRequestCommentBody(comment)).not.toContain('Proof');
});

it('leaves out a proof link that could carry Jira markup', () => {
  for (const url of ['https://runs.example/a|b', 'http://runs.example/a', 'https://x/[a]']) {
    const withProof = { ...comment, proof: { ...proof, url } };
    expect(toRequestCommentBody(withProof)).not.toContain('Proof');
    expect(JSON.stringify(toCommentBody(withProof))).not.toContain('Proof');
  }
});

it('says a person can edit a work item only when Jira grants both edit and comment', async () => {
  const jira = jiraWorkItemsAs('ada');
  const answer = (edit: boolean, comment: boolean) =>
    request.mockResolvedValueOnce(
      created({
        permissions: {
          EDIT_ISSUES: { havePermission: edit },
          ADD_COMMENTS: { havePermission: comment },
        },
      }),
    );
  answer(true, true);
  expect(await jira.canEdit('PROC-126')).toBe(true);
  answer(true, false);
  expect(await jira.canEdit('PROC-126')).toBe(false);
  request.mockResolvedValueOnce(refused(404));
  expect(await jira.canEdit('NOPE-1')).toBe(false);
  request.mockResolvedValueOnce(refused(503));
  await expect(jira.canEdit('PROC-126')).rejects.toThrow('503');
  expect(urls()[0]).toBe(
    '/rest/api/3/mypermissions?issueKey=PROC-126&permissions=EDIT_ISSUES,ADD_COMMENTS',
  );
  // Every call acts as the named person, through Forge offline impersonation.
  expect(asUser.mock.calls.every(([id]) => id === 'ada')).toBe(true);
});

it('names a scheduled check in both comment formats', () => {
  const scheduled = { ...comment, scheduled: true };
  expect(JSON.stringify(toCommentBody(scheduled))).toContain('Taughtly scheduled check');
  expect(toRequestCommentBody(scheduled)).toMatch(
    /^Verified result from a Taughtly scheduled check\n/,
  );
  expect(toRequestCommentBody(comment)).toMatch(/^Verified result from Taughtly\n/);
});
