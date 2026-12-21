import type { Health, OutboxMessage } from '@taughtly/contracts';
import { handleRuns } from './runs/api.js';
import { consumeRuns, recoverRuns } from './runs/jobs.js';

export { RunStarter } from './runs/api.js';
export { BrowserSession } from './runs/browser-session.js';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') {
      return Response.json({ service: 'worker', status: 'ok' } satisfies Health);
    }
    if (pathname === '/v1/runs' || pathname.startsWith('/v1/runs/')) {
      return handleRuns(request, env);
    }
    return new Response('Not found', { status: 404 });
  },
  queue: consumeRuns,
  scheduled: (_controller, env) => recoverRuns(env),
} satisfies ExportedHandler<Env, OutboxMessage>;
