import type { Health, OutboxMessage } from '@taughtly/contracts';
import { handleCapture, purgeCaptures } from './capture/handler.js';
import { handleDrafts } from './drafts/api.js';
import { handleLogins } from './logins/api.js';
import { handleApprovals, handleRuns } from './runs/api.js';
import { consumeRuns, purgeFinishedRuns, recoverRuns } from './runs/jobs.js';
import { handleProof } from './runs/proofs.js';
import { PURGE_SCHEDULE } from './schedules.js';

export { DraftMaker } from './drafts/api.js';
export { RunStarter } from './runs/api.js';
export { BrowserSession } from './runs/browser-session.js';

/** One failing part must not stop the other. The next hour tries again. */
async function purge(env: Env): Promise<void> {
  const results = await Promise.allSettled([purgeCaptures(env), purgeFinishedRuns(env)]);
  const errors = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
  if (errors.length) throw new AggregateError(errors, `Cleanup failed: ${errors.join('; ')}`);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') {
      return Response.json({ service: 'worker', status: 'ok' } satisfies Health);
    }
    if (pathname === '/v1/runs' || pathname.startsWith('/v1/runs/')) {
      return handleRuns(request, env);
    }
    if (pathname === '/v1/logins' || pathname.startsWith('/v1/logins/')) {
      return handleLogins(request, env);
    }
    if (pathname === '/v1/drafts') return handleDrafts(request, env);
    if (pathname === '/v1/approvals') return handleApprovals(request, env);
    return (
      (await handleProof(request, env)) ??
      (await handleCapture(request, env)) ??
      new Response('Not found', { status: 404 })
    );
  },
  queue: consumeRuns,
  scheduled: ({ cron }, env) => (cron === PURGE_SCHEDULE ? purge(env) : recoverRuns(env)),
} satisfies ExportedHandler<Env, OutboxMessage>;
