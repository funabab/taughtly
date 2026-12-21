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

export const jiraWorkItems: WorkItemPort = {
  async addComment(issueKey, comment) {
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        body: toCommentBody(comment),
        // Keeps the result away from customers when the work item is a service request.
        properties: [{ key: 'sd.public.comment', value: { internal: true } }],
      }),
    });
    if (response.ok) return { added: true };
    if (response.status >= 500) throw new Error(`Jira answered ${response.status}`);
    return { added: false };
  },
};
