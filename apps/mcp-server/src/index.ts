import type { Health } from '@skillforge/contracts';

export default {
  fetch(request: Request): Response {
    if (new URL(request.url).pathname === '/health') {
      return Response.json({ service: 'mcp-server', status: 'ok' } satisfies Health);
    }
    return new Response('Not found', { status: 404 });
  },
};
