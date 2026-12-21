import api, { route } from '@forge/api';
import type { ResultComment, WorkItemPort } from '@taughtly/contracts';

const text = (value: string, marks?: object[]) => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});
const paragraph = (...content: object[]) => ({ type: 'paragraph', content });

/** Page text only ever becomes plain text nodes, so it cannot add links, mentions or formatting. */
export function toCommentBody({ skillName, runId, result, titles }: ResultComment) {
  const { outcome, output, evidence } = result;
  const values = Object.entries(output ?? {}).map(([name, value]) => ({
    type: 'listItem',
    content: [
      paragraph(
        text(`${titles[name] ?? name}: `, [{ type: 'strong' }]),
        text(String(value) || '–'),
      ),
    ],
  }));
  return {
    type: 'doc',
    version: 1,
    content: [
      paragraph(text(skillName, [{ type: 'strong' }]), text(' (Taughtly, verified result)')),
      outcome === 'not_found' || values.length === 0
        ? paragraph(text('The website reported that nothing matches.'))
        : { type: 'bulletList', content: values },
      paragraph(
        text(`Read from ${evidence.source_url} at ${evidence.observed_at}. Run ${runId}.`, [
          { type: 'em' },
        ]),
      ),
    ],
  };
}

/**
 * The same comment for the service desk API, which takes a string and seems to read it as Jira markup.
 * Everything we did not write ourselves goes in one `{noformat}` block, where markup, links and
 * mentions stay plain text. Each part keeps to its own line and cannot close the block.
 */
export function toRequestCommentBody({ skillName, runId, result, titles }: ResultComment) {
  const { outcome, output, evidence } = result;
  const line = (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  const values = Object.entries(output ?? {}).map(
    ([name, value]) => `${line(titles[name] ?? name)}: ${line(String(value)) || '–'}`,
  );
  const block = [
    line(skillName),
    ...(outcome === 'not_found' || values.length === 0
      ? ['The website reported that nothing matches.']
      : values),
    line(`Read from ${evidence.source_url} at ${evidence.observed_at}. Run ${runId}.`),
  ].join('\n');
  const contained = block.replace(/\{(?=[^\p{L}}]*noformat)/giu, '{ ');
  return `Verified result from Taughtly\n{noformat}\n${contained}\n{noformat}`;
}

const post = (body: object) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

type JiraResponse = Pick<Response, 'ok' | 'status' | 'json'>;

/** Reads the answer to a comment. `isInternal` gets Jira's own words, never what we asked for. */
async function readAnswer(
  response: JiraResponse,
  api: 'service_desk' | 'platform',
  isInternal: (created: Record<string, unknown>) => boolean,
): ReturnType<WorkItemPort['addComment']> {
  if (response.ok) {
    // The comment exists now, so an unreadable answer must not look like a failed one.
    const created = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    return { added: true, visibility: created && isInternal(created) ? 'internal' : 'unconfirmed' };
  }
  if (response.status >= 500 || response.status === 408) {
    throw new Error(`Jira answered ${response.status}`);
  }
  console.warn(JSON.stringify({ event: 'delivery.refused', api, status: response.status }));
  return { added: false };
}

export const jiraWorkItems: WorkItemPort = {
  async addComment(issueKey, comment) {
    const asUser = api.asUser();
    // Only this API is documented to add internal comments, and only on customer requests.
    const request = await asUser.requestJira(
      route`/rest/servicedeskapi/request/${issueKey}/comment`,
      post({ body: toRequestCommentBody(comment), public: false }),
    );
    // 404 is Jira's documented answer for "not a customer request", so nothing was added. Any other
    // answer is final: a second comment could be a duplicate, or one that customers can see.
    if (request.status !== 404) {
      return readAnswer(request, 'service_desk', (created) => created.public === false);
    }
    const response = await asUser.requestJira(
      route`/rest/api/3/issue/${issueKey}/comment`,
      post({
        body: toCommentBody(comment),
        // Not documented and not always honoured, but it can only help on a work item in a service
        // project that is not a customer request.
        properties: [{ key: 'sd.public.comment', value: { internal: true } }],
      }),
    );
    return readAnswer(response, 'platform', (created) => created.jsdPublic === false);
  },
};
