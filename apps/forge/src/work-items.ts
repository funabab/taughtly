import api, { route } from '@forge/api';
import type { ResultComment, WorkItemPort } from '@taughtly/contracts';

const text = (value: string, marks?: object[]) => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});
const paragraph = (...content: object[]) => ({ type: 'paragraph', content });

/** Such as "2026-12-21 18:37 UTC". Must never throw: that would look like an unknown outcome. */
function readableTime(value: string) {
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return value;
  return `${time.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

const sourceLines = ({ runId, result: { evidence } }: ResultComment) => [
  `Source: ${evidence.source_url}`,
  `Read: ${readableTime(evidence.observed_at)}`,
  `Run: ${runId}`,
];

/** Page text only ever becomes plain text nodes, so it cannot add links, mentions or formatting. */
export function toCommentBody(comment: ResultComment) {
  const { skillName, result, titles } = comment;
  const { outcome, output } = result;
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
        ...sourceLines(comment).flatMap((line, index) => [
          ...(index > 0 ? [{ type: 'hardBreak' }] : []),
          text(line, [{ type: 'em' }]),
        ]),
      ),
    ],
  };
}

/**
 * The same comment for the service desk API, which takes a string and reads it as Jira markup.
 * Everything we did not write ourselves goes in one `{noformat}` block, where markup, links and
 * mentions stay plain text. Jira does not wrap that block, so lines must be short. Each part keeps to its own line and cannot close the block.
 */
export function toRequestCommentBody(comment: ResultComment) {
  const { skillName, result, titles } = comment;
  const { outcome, output } = result;
  const line = (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  const values = Object.entries(output ?? {}).map(
    ([name, value]) => `${line(titles[name] ?? name)}: ${line(String(value)) || '–'}`,
  );
  const block = [
    line(skillName),
    ...(outcome === 'not_found' || values.length === 0
      ? ['The website reported that nothing matches.']
      : values),
    ...sourceLines(comment).map(line),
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

/**
 * True only when Jira says the site has no Jira Service Management licence, so no customers can see
 * a comment. This is public information and needs no scope. Must never throw: the comment was
 * already refused, so the outcome is known.
 */
async function hasNoServiceDesk() {
  let licensed: unknown;
  try {
    const response = await api.asApp().requestJira(route`/rest/servicedeskapi/info`);
    if (response.ok) licensed = (await response.json())?.isLicensedForUse;
  } catch {
    // Stays unknown, so the refusal stands.
  }
  console.warn(JSON.stringify({ event: 'delivery.service_desk_checked', licensed }));
  return licensed === false;
}

export const jiraWorkItems: WorkItemPort = {
  async addComment(issueKey, comment) {
    const asUser = api.asUser();
    // Only this API is documented to add internal comments, and only on customer requests.
    const request = await asUser.requestJira(
      route`/rest/servicedeskapi/request/${issueKey}/comment`,
      post({ body: toRequestCommentBody(comment), public: false }),
    );
    // 404 is Jira's documented answer for "not a customer request". A site without Jira Service
    // Management may refuse instead. Nothing was added in either case. Any other answer is final: a
    // second comment could be a duplicate, or one that customers can see.
    const notARequest =
      request.status === 404 ||
      ([400, 401, 403].includes(request.status) && (await hasNoServiceDesk()));
    if (!notARequest) {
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
