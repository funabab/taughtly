import api, { route } from '@forge/api';
import type { ResultComment, WorkItemAccessPort, WorkItemPort } from '@taughtly/contracts';
import { readableTime } from './readable-time.js';
import { type ResultTable, rowCount, splitResult } from './result-table.js';

const text = (value: string, marks?: object[]) => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});
const paragraph = (...content: object[]) => ({ type: 'paragraph', content });

const sourceLines = ({ runId, result: { evidence } }: ResultComment) => [
  `Source: ${evidence.source_url}`,
  `Read: ${readableTime(evidence.observed_at)}`,
  `Run: ${runId}`,
];

/** Our own signed link, so it may be a real link. It stops working after 7 days (ADR 0011). */
const proofLabel = 'Proof (link valid 7 days): ';

/** One ADF table cell. A text node may not be empty, so an empty cell shows a dash. */
const tableCell = (type: 'tableHeader' | 'tableCell', value: string) => ({
  type,
  attrs: {},
  content: [paragraph(text(value || '–'))],
});

/** A list result as a real Jira table, under a line that says how many rows it has. */
const adfTable = (table: ResultTable) => [
  paragraph(text(`${table.title}: `, [{ type: 'strong' }]), text(rowCount(table))),
  ...(table.rows.length === 0
    ? []
    : [
        {
          type: 'table',
          attrs: { isNumberColumnEnabled: false, layout: 'align-start' },
          content: [
            {
              type: 'tableRow',
              content: table.headings.map((heading) => tableCell('tableHeader', heading)),
            },
            ...table.rows.map((row) => ({
              type: 'tableRow',
              content: row.map((value) => tableCell('tableCell', value)),
            })),
          ],
        },
      ]),
];

/** Page text only ever becomes plain text nodes, so it cannot add links, mentions or formatting. */
export function toCommentBody(comment: ResultComment) {
  const { skillName, result } = comment;
  const { values: pairs, tables } = splitResult(result, comment);
  const values = pairs.map(([title, value]) => ({
    type: 'listItem',
    content: [paragraph(text(`${title}: `, [{ type: 'strong' }]), text(value || '–'))],
  }));
  const nothing = result.outcome === 'not_found' || (values.length === 0 && tables.length === 0);
  return {
    type: 'doc',
    version: 1,
    content: [
      paragraph(
        text(skillName, [{ type: 'strong' }]),
        text(
          comment.scheduled
            ? ' (Taughtly scheduled check, verified result)'
            : ' (Taughtly, verified result)',
        ),
      ),
      ...(nothing
        ? [paragraph(text('The website reported that nothing matches.'))]
        : [
            ...(values.length ? [{ type: 'bulletList', content: values }] : []),
            ...tables.flatMap(adfTable),
          ]),
      paragraph(
        ...sourceLines(comment).flatMap((line, index) => [
          ...(index > 0 ? [{ type: 'hardBreak' }] : []),
          text(line, [{ type: 'em' }]),
        ]),
      ),
      ...(proofLink(comment)
        ? [
            paragraph(
              text(proofLabel, [{ type: 'em' }]),
              text('picture of the page', [{ type: 'link', attrs: { href: proofLink(comment) } }]),
            ),
          ]
        : []),
    ],
  };
}

/**
 * The same comment for the service desk API, which takes a string and reads it as Jira markup.
 * Everything we did not write ourselves goes in one `{noformat}` block, where markup, links and
 * mentions stay plain text. Jira does not wrap that block, so lines must be short. Each part keeps to its own line and cannot close the block.
 */
export function toRequestCommentBody(comment: ResultComment) {
  const { skillName, result } = comment;
  const line = (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  const { values: pairs, tables } = splitResult(result, comment);
  const values = pairs.map(([title, value]) => `${line(title)}: ${line(value) || '–'}`);
  const nothing = result.outcome === 'not_found' || (values.length === 0 && tables.length === 0);
  const block = [
    line(skillName),
    ...(nothing
      ? ['The website reported that nothing matches.']
      : [...values, ...tables.flatMap((table) => textTable(table, line))]),
    ...sourceLines(comment).map(line),
  ].join('\n');
  const contained = block.replace(/\{(?=[^\p{L}}]*noformat)/giu, '{ ');
  // Outside the block, so Jira makes it a link. Our own URL has no markup characters.
  const link = proofLink(comment);
  const proof = link ? `\n${proofLabel}${link}` : '';
  const heading = comment.scheduled
    ? 'Verified result from a Taughtly scheduled check'
    : 'Verified result from Taughtly';
  return `${heading}\n{noformat}\n${contained}\n{noformat}${proof}`;
}

const MAX_TEXT_COLUMN = 28;

/**
 * A list result as a plain-text table with padded columns, for the service desk API. It sits in the
 * same `{noformat}` block as the rest, so cell text can never become markup.
 */
function textTable(table: ResultTable, line: (value: string) => string): string[] {
  const fit = (value: string) => {
    const one = line(value) || '–';
    return one.length > MAX_TEXT_COLUMN ? `${one.slice(0, MAX_TEXT_COLUMN - 1)}…` : one;
  };
  const rows = [table.headings, ...table.rows].map((row) => row.map(fit));
  const widths = table.headings.map((_, index) =>
    Math.max(...rows.map((row) => row[index]?.length ?? 0)),
  );
  const format = (row: string[]) =>
    row
      .map((value, index) => value.padEnd(widths[index] ?? 0))
      .join(' | ')
      .trimEnd();
  const [headings = [], ...body] = rows;
  return [
    `${line(table.title)}: ${rowCount(table)}`,
    ...(body.length
      ? [
          format(headings),
          widths.map((width) => '-'.repeat(width)).join('-+-'),
          ...body.map(format),
        ]
      : []),
  ];
}

/** Only an https URL made of URL-safe characters, so Jira markup cannot hide in it. */
function proofLink({ proof }: ResultComment): string {
  const url = proof?.url ?? '';
  return /^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~/-]+$/.test(url) ? url : '';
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

/**
 * Jira as one person: the one in session, or with an account ID, a person who is not, through Forge
 * offline impersonation. Jira applies that person's own permissions either way (ADR 0013).
 */
export function jiraWorkItemsAs(accountId?: string): WorkItemPort & WorkItemAccessPort {
  const asUser = () => api.asUser(accountId);
  return {
    addComment: (issueKey, comment) => addComment(asUser(), issueKey, comment),

    async canEdit(issueKey) {
      const response = await asUser().requestJira(
        route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=EDIT_ISSUES,ADD_COMMENTS`,
      );
      // Jira answers 400 or 404 for a work item that does not exist or that this person cannot see.
      if (response.status >= 500 || response.status === 408) {
        throw new Error(`Jira answered ${response.status}`);
      }
      if (!response.ok) return false;
      const { permissions } = (await response.json()) as {
        permissions?: Record<string, { havePermission?: boolean }>;
      };
      return (
        permissions?.EDIT_ISSUES?.havePermission === true &&
        permissions?.ADD_COMMENTS?.havePermission === true
      );
    },
  };
}

export const jiraWorkItems: WorkItemPort = jiraWorkItemsAs();

async function addComment(
  asUser: ReturnType<typeof api.asUser>,
  issueKey: string,
  comment: ResultComment,
): ReturnType<WorkItemPort['addComment']> {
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
}
