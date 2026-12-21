import { invokeRemote } from '@forge/api';
import { type RunResponse, runResponseSchema, type SkillRunnerPort } from '@taughtly/contracts';

const unavailable = (message: string): RunResponse => ({
  ok: false,
  request_id: '',
  error: { code: 'PROVIDER_UNAVAILABLE', message },
});

/** Calls the runtime. Forge signs each request, and the runtime takes the site from that signature. */
async function call(path: string, init: { method: string; body?: string }): Promise<RunResponse> {
  try {
    const response = await invokeRemote('taughtly-runs', {
      path,
      ...init,
      headers: { 'content-type': 'application/json' },
    });
    const parsed = runResponseSchema.safeParse(await response.json());
    if (parsed.success && response.status !== 401) return parsed.data;
    console.error(JSON.stringify({ event: 'runner.unexpected_answer', status: response.status }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'runner.unreachable', error: String(error) }));
  }
  return unavailable('The cloud browser service could not be reached.');
}

export const forgeRunner: SkillRunnerPort = {
  start: (request) => call('/v1/runs', { method: 'POST', body: JSON.stringify(request) }),
  status: (runId) => call(`/v1/runs/${encodeURIComponent(runId)}`, { method: 'GET' }),
};
