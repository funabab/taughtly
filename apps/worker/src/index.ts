import type { Health, OutboxMessage } from '@taughtly/contracts';
import { handleCapture, purgeCaptures } from './capture/handler.js';
import { handleRuns } from './runs/api.js';
import { consumeRuns, recoverRuns } from './runs/jobs.js';
import { PURGE_SCHEDULE } from './schedules.js';

export { RunStarter } from './runs/api.js';
export { BrowserSession } from './runs/browser-session.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') {
      return Response.json({ service: 'worker', status: 'ok' } satisfies Health);
    }
    if (pathname === '/v1/runs' || pathname.startsWith('/v1/runs/')) {
      return handleRuns(request, env);
    }
    return (await handleCapture(request, env)) ?? new Response('Not found', { status: 404 });
  },
  queue: consumeRuns,
  scheduled: ({ cron }, env) => (cron === PURGE_SCHEDULE ? purgeCaptures(env) : recoverRuns(env)),
} satisfies ExportedHandler<Env, OutboxMessage>;
