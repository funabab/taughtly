import type { ResultComment } from '@taughtly/contracts';
import { expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestJira: request }) },
  route: (parts: TemplateStringsArray, ...values: string[]) => String.raw(parts, ...values),
}));
const { jiraWorkItems } = await import('./work-items.js');

const comment: ResultComment = {
  skillName: 'Order status',
  runId: 'r1',
  titles: { status: 'Status' },
  result: {
    outcome: 'completed',
    output: { status: 'Delayed' },
    evidence: { source_url: 'https://shop.example/orders', observed_at: 'now', checks: [] },
  },
};
const add = (response: Partial<Response>) => {
  request.mockResolvedValueOnce(response);
  return jiraWorkItems.addComment('SUP-1', comment);
};
const created = (body: unknown) => ({ ok: true, status: 201, json: async () => body });

it('asks for an internal comment, and believes only what Jira answers', async () => {
  expect(await add(created({ id: '1', jsdPublic: false }))).toEqual({
    added: true,
    visibility: 'internal',
  });
  expect(JSON.parse(request.mock.calls[0]?.[1].body).properties).toEqual([
    { key: 'sd.public.comment', value: { internal: true } },
  ]);
  // Our own property coming back proves nothing.
  const properties = [{ key: 'sd.public.comment', value: { internal: true } }];
  for (const body of [{ jsdPublic: true, properties }, { properties }, {}, null, 'x']) {
    expect(await add(created(body))).toEqual({ added: true, visibility: 'unconfirmed' });
  }
});

it('treats an unreadable answer as added, so nobody posts it twice', async () => {
  const json = async () => Promise.reject(new SyntaxError('bad'));
  expect(await add({ ok: true, status: 201, json })).toEqual({
    added: true,
    visibility: 'unconfirmed',
  });
});

it('separates a refusal from an unknown outcome', async () => {
  expect(await add({ ok: false, status: 403 })).toEqual({ added: false });
  await expect(add({ ok: false, status: 502 })).rejects.toThrow('502');
});
