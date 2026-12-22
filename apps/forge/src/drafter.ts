import { invokeRemote } from '@forge/api';
import {
  type DraftResponse,
  draftResponseSchema,
  type SkillDrafterPort,
} from '@taughtly/contracts';

const unavailable: DraftResponse = {
  ok: false,
  request_id: '',
  error: { code: 'PROVIDER_UNAVAILABLE', message: 'The page reader could not be reached.' },
};

/** Asks the runtime to read a described page. Forge signs the request, as for runs. */
export const forgeDrafter: SkillDrafterPort = {
  async draft(request) {
    try {
      const response = await invokeRemote('taughtly-api', {
        path: '/v1/drafts',
        method: 'POST',
        body: JSON.stringify(request),
        headers: { 'content-type': 'application/json' },
      });
      const parsed = draftResponseSchema.safeParse(await response.json());
      if (parsed.success && response.status !== 401) return parsed.data;
      console.error(
        JSON.stringify({ event: 'drafter.unexpected_answer', status: response.status }),
      );
    } catch (error) {
      console.error(JSON.stringify({ event: 'drafter.unreachable', error: String(error) }));
    }
    return unavailable;
  },
};
