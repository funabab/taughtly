import type { Health } from '@taughtly/contracts';
import { type CaptureEnv, handleCapture, purgeCaptures } from './capture/handler.js';

export default {
  async fetch(request: Request, env: CaptureEnv): Promise<Response> {
    if (new URL(request.url).pathname === '/health') {
      return Response.json({ service: 'worker', status: 'ok' } satisfies Health);
    }
    const capture = await handleCapture(request, env);
    if (capture) return capture;
    return new Response('Not found', { status: 404 });
  },
  async scheduled(_controller: ScheduledController, env: CaptureEnv): Promise<void> {
    await purgeCaptures(env);
  },
};
